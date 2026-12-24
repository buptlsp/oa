import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer, { Transporter } from 'nodemailer';
import { PHONE_CRYPTO } from '../../common/common.module';
import { BizException } from '../../common/errors';
import { AuthUser } from '../../common/security/jwt-auth.guard';
import { PhoneCryptoUtil } from '../../common/security/phone-crypto.util';
import { CandidateStageService, Stage } from '../candidates/candidate-stage.service';
import { PrismaService } from '../../prisma/prisma.service';

export const OfferStatus = { ISSUED: 'ISSUED', ACCEPTED: 'ACCEPTED', REJECTED: 'REJECTED' } as const;
export const OfferEmailStatus = { NOT_SENT: 'NOT_SENT', SENT: 'SENT', FAILED: 'FAILED' } as const;

@Injectable()
export class OffersService {
  private readonly logger = new Logger(OffersService.name);

  constructor(
    private prisma: PrismaService,
    private configService: ConfigService,
    private stageService: CandidateStageService,
    @Inject(PHONE_CRYPTO) private crypto: PhoneCryptoUtil,
  ) {}

  async list() {
    const rows = await this.prisma.recOffer.findMany({
      orderBy: { issuedAt: 'desc' },
      include: {
        candidate: { include: { currentPosition: { select: { id: true, name: true } } } },
        position: true,
        emails: true,
      },
    });
    return rows.map((o) => ({
      id: o.id,
      candidateId: o.candidateId,
      candidateName: o.candidate.name,
      position: o.position ? { id: o.position.id, name: o.position.name } : null,
      salaryRange: o.salaryRange,
      status: o.status,
      issuedBy: o.issuedBy,
      issuedAt: o.issuedAt,
      resultAt: o.resultAt,
      resultRemark: o.resultRemark,
      emails: o.emails.map((e) => ({
        id: e.id,
        toEmail: e.toEmail,
        status: e.status,
        sentAt: e.sentAt,
        retryCount: e.retryCount,
        lastError: e.lastError,
      })),
    }));
  }

  /** 发放 Offer：候选人须处于 Offer 阶段；有邮箱则生成未发送的 Offer 邮件记录 */
  async issue(body: { candidateId: number; salaryRange?: string }, operator: AuthUser) {
    const candidate = await this.prisma.recCandidate.findUnique({ where: { id: BigInt(body.candidateId) } });
    if (!candidate) throw BizException.notFound('候选人不存在');
    if (candidate.currentStage !== Stage.OFFER) {
      throw BizException.stateMachine('仅 Offer 阶段的候选人可发放 Offer');
    }
    if (!candidate.currentPositionId) throw BizException.badRequest('候选人未指定职位');

    const offer = await this.prisma.recOffer.create({
      data: {
        candidateId: candidate.id,
        positionId: candidate.currentPositionId,
        salaryRange: body.salaryRange,
        status: OfferStatus.ISSUED,
        issuedBy: operator.id,
        issuedAt: new Date(),
      },
    });

    if (candidate.emailEncrypted) {
      try {
        const email = this.crypto.decrypt(candidate.emailEncrypted);
        await this.prisma.recOfferEmail.create({
          data: {
            offerId: offer.id,
            toEmail: email,
            subject: `【录用通知】${candidate.name || '候选人'} Offer`,
            status: OfferEmailStatus.NOT_SENT,
          },
        });
      } catch (e) {
        this.logger.warn(`候选人 ${candidate.id} 邮箱反解失败，跳过生成 Offer 邮件记录`);
      }
    }
    return this.detail(offer.id);
  }

  /** 记录 Offer 结果：ACCEPTED → 可流转入职；REJECTED → 候选人流转放弃（旁路） */
  async recordResult(offerId: bigint, body: { result: string; remark?: string }, operator: AuthUser) {
    const offer = await this.prisma.recOffer.findUnique({ where: { id: offerId } });
    if (!offer) throw BizException.notFound('Offer 不存在');
    if (offer.status !== OfferStatus.ISSUED) throw BizException.badRequest('仅已发放状态的 Offer 可记录结果');
    if (![OfferStatus.ACCEPTED, OfferStatus.REJECTED].includes(body.result as any)) {
      throw BizException.badRequest('Offer 结果仅支持 ACCEPTED/REJECTED');
    }

    await this.prisma.recOffer.update({
      where: { id: offerId },
      data: { status: body.result, resultBy: operator.id, resultAt: new Date(), resultRemark: body.remark },
    });

    if (body.result === OfferStatus.REJECTED) {
      const candidate = await this.prisma.recCandidate.findUnique({ where: { id: offer.candidateId } });
      if (candidate && candidate.currentStage === Stage.OFFER) {
        this.stageService.validateTransition(candidate.currentStage, Stage.DROPPED);
        await this.prisma.recCandidate.update({ where: { id: candidate.id }, data: { currentStage: Stage.DROPPED } });
        await this.prisma.recStageAudit.create({
          data: {
            candidateId: candidate.id,
            operatorUserId: operator.id,
            fromStage: candidate.currentStage,
            toStage: Stage.DROPPED,
            action: 'TRANSITION',
            remark: 'Offer 被拒绝，候选人流转至放弃（旁路）',
          },
        });
      }
    }
    return this.detail(offerId);
  }

  /** 发送 Offer 邮件：候选人须有邮箱；SMTP 发送并记录状态，失败可重试 */
  async sendEmail(offerId: bigint, operator: AuthUser) {
    const offer = await this.prisma.recOffer.findUnique({
      where: { id: offerId },
      include: { candidate: true, emails: true },
    });
    if (!offer) throw BizException.notFound('Offer 不存在');
    if (offer.emails.length === 0) {
      throw BizException.badRequest('候选人不具备邮箱，无法发送 Offer 邮件');
    }
    const emailRecord = offer.emails[0];
    const retryLimit = Number(
      (await this.prisma.sysConfig.findUnique({ where: { configKey: 'offer.email.retry-limit' } }))?.configValue || 5,
    );
    if (emailRecord.status === OfferEmailStatus.SENT) {
      throw BizException.badRequest('Offer 邮件已发送成功，无需重复发送');
    }
    if (emailRecord.retryCount >= retryLimit) {
      throw BizException.badRequest(`邮件重试次数已达上限（${retryLimit} 次）`);
    }

    try {
      await this.sendSmtp(emailRecord.toEmail, emailRecord.subject || `【录用通知】Offer`);
      await this.prisma.recOfferEmail.update({
        where: { id: emailRecord.id },
        data: { status: OfferEmailStatus.SENT, sentAt: new Date(), retryCount: emailRecord.retryCount + 1, lastError: null },
      });
      return { id: emailRecord.id, status: OfferEmailStatus.SENT, sentAt: new Date() };
    } catch (e: any) {
      await this.prisma.recOfferEmail.update({
        where: { id: emailRecord.id },
        data: {
          status: OfferEmailStatus.FAILED,
          retryCount: emailRecord.retryCount + 1,
          lastError: (e?.message || '发送失败').slice(0, 500),
        },
      });
      return { id: emailRecord.id, status: OfferEmailStatus.FAILED, lastError: e?.message || '发送失败' };
    }
  }

  private async sendSmtp(toEmail: string, subject: string) {
    const host = this.configService.get<string>('OFFER_SMTP_HOST');
    const port = Number(this.configService.get<string>('OFFER_SMTP_PORT') || 465);
    const user = this.configService.get<string>('OFFER_SMTP_USER');
    const pass = this.configService.get<string>('OFFER_SMTP_PASSWORD');
    if (!host || !user || !pass) throw new Error('Offer 邮件 SMTP 未配置');

    const transporter: Transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
      connectionTimeout: 10000,
    });
    const template =
      this.configService.get<string>('OFFER_EMAIL_TEMPLATE') ||
      `尊敬的候选人：\n\n恭喜您！您已通过我司面试，我们诚挚地邀请您加入。\n\n此邮件由系统自动发送，请勿直接回复。`;
    await transporter.sendMail({ from: user, to: toEmail, subject, text: template });
  }

  private async detail(offerId: bigint) {
    const rows = await this.list();
    return rows.find((o) => o.id === offerId) || null;
  }
}
