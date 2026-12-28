import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PHONE_CRYPTO } from '../../common/common.module';
import { PhoneCryptoUtil } from '../../common/security/phone-crypto.util';
import { PrismaService } from '../../prisma/prisma.service';
import { BizException } from '../../common/errors';
import { AuthUser } from '../../common/security/jwt-auth.guard';
import { CandidateStageService, Stage } from './candidate-stage.service';

@Injectable()
export class CandidatesService {
  constructor(
    private prisma: PrismaService,
    private stageService: CandidateStageService,
    private configService: ConfigService,
    @Inject(PHONE_CRYPTO) private crypto: PhoneCryptoUtil,
  ) {}

  async list(query: { stage?: string; channel?: string; source?: string; keyword?: string; page?: number; pageSize?: number }) {
    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 20));

    const ands: any[] = [];
    if (query.stage) ands.push({ currentStage: query.stage });
    if (query.channel) ands.push({ resumeVersions: { some: { channel: query.channel } } });
    if (query.source) ands.push({ resumeVersions: { some: { source: query.source } } });
    if (query.keyword) {
      ands.push({
        OR: [{ name: { contains: query.keyword } }, { phoneMasked: { contains: query.keyword } }],
      });
    }
    const where = ands.length ? { AND: ands } : {};

    const [total, rows] = await Promise.all([
      this.prisma.recCandidate.count({ where }),
      this.prisma.recCandidate.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          currentPosition: { select: { id: true, name: true, status: true } },
          resumeVersions: { orderBy: { importedAt: 'desc' }, take: 1 },
        },
      }),
    ]);

    return {
      total,
      page,
      pageSize,
      items: rows.map((c) => ({
        id: c.id,
        name: c.name,
        phoneMasked: c.phoneMasked,
        emailMasked: c.emailMasked,
        currentStage: c.currentStage,
        stageLabel: this.stageLabel(c.currentStage),
        position: c.currentPosition ? { id: c.currentPosition.id, name: c.currentPosition.name } : null,
        channel: c.resumeVersions[0]?.channel || null,
        source: c.resumeVersions[0]?.source || null,
        referrerUserId: c.resumeVersions[0]?.referrerUserId || null,
        parseStatus: c.resumeVersions[0]?.parseStatus || null,
        calibrationStatus: c.calibrationStatus,
        updatedAt: c.updatedAt,
        createdAt: c.createdAt,
      })),
    };
  }

  async detail(id: bigint, viewerRole: string) {
    const candidate = await this.prisma.recCandidate.findUnique({
      where: { id },
      include: {
        currentPosition: true,
        resumeVersions: {
          orderBy: { importedAt: 'desc' },
          include: { referrer: { select: { id: true, name: true } } },
        },
        stageAudits: { orderBy: { createdAt: 'desc' }, include: { operator: { select: { id: true, name: true } } } },
        fieldLogs: { orderBy: { createdAt: 'desc' }, include: { operator: { select: { id: true, name: true } } } },
        interviews: {
          orderBy: [{ roundNo: 'asc' }, { createdAt: 'asc' }],
          include: {
            interviewer: { select: { id: true, name: true } },
            feedback: true,
          },
        },
        offers: { include: { emails: true } },
      },
    });
    if (!candidate) throw BizException.notFound('候选人不存在');

    const latest = candidate.resumeVersions[0]?.parsedJson as any;
    return {
      id: candidate.id,
      name: candidate.name,
      phoneMasked: candidate.phoneMasked,
      emailMasked: candidate.emailMasked,
      currentStage: candidate.currentStage,
      stageLabel: this.stageLabel(candidate.currentStage),
      position: candidate.currentPosition
        ? { id: candidate.currentPosition.id, name: candidate.currentPosition.name, status: candidate.currentPosition.status }
        : null,
      calibrationStatus: candidate.calibrationStatus,
      structured: latest
        ? {
            name: latest.name ?? candidate.name,
            phoneMasked: latest.phone ? this.maskPhone(latest.phone) : candidate.phoneMasked,
            emailMasked: latest.email ? this.maskEmail(latest.email) : candidate.emailMasked,
            age: latest.age,
            highestEducation: latest.highestEducation,
            educationExperiences: latest.educationExperiences || [],
            workExperiences: latest.workExperiences || [],
          }
        : null,
      resumeVersions: candidate.resumeVersions.map((v) => ({
        id: v.id,
        channel: v.channel,
        source: v.source,
        positionId: v.positionId,
        referrer: v.referrer ? { id: v.referrer.id, name: v.referrer.name } : null,
        fileType: v.fileType,
        parseStatus: v.parseStatus,
        parseError: v.parseError,
        importedAt: v.importedAt,
        createdAt: v.createdAt,
      })),
      stageAudits: candidate.stageAudits.map((a) => ({
        id: a.id,
        fromStage: a.fromStage,
        toStage: a.toStage,
        action: a.action,
        remark: a.remark,
        operator: a.operator ? { id: a.operator.id, name: a.operator.name } : null,
        createdAt: a.createdAt,
      })),
      fieldLogs: candidate.fieldLogs.map((l) => ({
        id: l.id,
        fieldName: l.fieldName,
        beforeValue: l.beforeValue,
        afterValue: l.afterValue,
        operator: l.operator ? { id: l.operator.id, name: l.operator.name } : null,
        createdAt: l.createdAt,
      })),
      interviews: candidate.interviews.map((iv) => ({
        id: iv.id,
        roundNo: iv.roundNo,
        roundName: iv.roundName,
        interviewer: iv.interviewer ? { id: iv.interviewer.id, name: iv.interviewer.name } : null,
        scheduledAt: iv.scheduledAt,
        mode: iv.mode,
        status: iv.status,
        feedback: iv.feedback
          ? {
              id: iv.feedback.id,
              score: iv.feedback.score,
              comment: iv.feedback.comment,
              submittedBy: iv.feedback.submittedBy,
              submittedAt: iv.feedback.submittedAt,
              revertedAt: iv.feedback.revertedAt,
            }
          : null,
      })),
      offers: candidate.offers.map((o) => ({
        id: o.id,
        salaryRange: o.salaryRange,
        status: o.status,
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
      })),
    };
  }

  /**
   * 简历库手动编辑/校准 AI 提取字段（REQ-007/008）：
   * - 支持字段：name / email / age / highestEducation / educationExperiences / workExperiences
   * - 手机号走既有补录/去重流程（patch-phone），此处拒绝
   * - 仅记录实际发生变化的字段（before/after），保存即标记已校准（CALIBRATED）
   */
  async updateProfile(candidateId: bigint, body: any, operator: AuthUser) {
    const candidate = await this.prisma.recCandidate.findUnique({
      where: { id: candidateId },
      include: { resumeVersions: { orderBy: { importedAt: 'desc' }, take: 1 } },
    });
    if (!candidate) throw BizException.notFound('候选人不存在');

    const bodyObj = body || {};
    if ('phone' in bodyObj) {
      throw BizException.badRequest('手机号请使用补录/去重流程（patch-phone），此处不支持直接编辑');
    }
    const allowed = ['name', 'email', 'age', 'highestEducation', 'educationExperiences', 'workExperiences'];
    for (const k of Object.keys(bodyObj)) {
      if (!allowed.includes(k)) throw BizException.badRequest(`不支持编辑字段：${k}`);
    }

    const logs: Array<{ fieldName: string; beforeValue: string | null; afterValue: string | null }> = [];
    const candData: Record<string, unknown> = {};

    if (bodyObj.name !== undefined) {
      const before = candidate.name ?? null;
      const after = String(bodyObj.name).trim() || null;
      if (before !== after) {
        candData.name = after;
        logs.push({ fieldName: 'name', beforeValue: before, afterValue: after });
      }
    }
    if (bodyObj.email !== undefined) {
      const email = String(bodyObj.email).trim() || '';
      const emailHash = email ? this.crypto.hash(email) : null;
      const emailEncrypted = email ? this.crypto.encrypt(email) : null;
      const emailMasked = email ? this.crypto.maskEmail(email) : null;
      if (candidate.emailMasked !== emailMasked) {
        candData.emailHash = emailHash;
        candData.emailEncrypted = emailEncrypted;
        candData.emailMasked = emailMasked;
        logs.push({ fieldName: 'email', beforeValue: candidate.emailMasked, afterValue: emailMasked });
      }
    }

    // 结构化字段写入最新简历版本的 parsedJson（校准 AI 提取结果）
    const latest = candidate.resumeVersions[0];
    if (latest) {
      const parsed = (latest.parsedJson as Record<string, unknown>) || {};
      const structuredKeys = ['age', 'highestEducation', 'educationExperiences', 'workExperiences'] as const;
      for (const key of structuredKeys) {
        if (bodyObj[key] === undefined) continue;
        const before = parsed[key] ?? null;
        const after = bodyObj[key];
        if (JSON.stringify(before) !== JSON.stringify(after)) {
          parsed[key] = after;
          logs.push({ fieldName: key, beforeValue: before == null ? null : JSON.stringify(before), afterValue: after == null ? null : JSON.stringify(after) });
        }
      }
      if (Object.keys(candData).length > 0 || structuredKeys.some((k) => bodyObj[k] !== undefined)) {
        await this.prisma.recResumeVersion.update({
          where: { id: latest.id },
          data: { parsedJson: parsed as object },
        });
      }
    }

    await this.prisma.recCandidate.update({
      where: { id: candidateId },
      data: { ...candData, calibrationStatus: 'CALIBRATED' },
    });

    for (const log of logs) {
      await this.prisma.recCandidateFieldLog.create({
        data: {
          candidateId,
          operatorUserId: operator.id,
          fieldName: log.fieldName,
          beforeValue: log.beforeValue,
          afterValue: log.afterValue,
        },
      });
    }

    return {
      id: candidateId,
      calibrationStatus: 'CALIBRATED',
      changedFields: logs.length,
      logs: logs.map((l) => ({ fieldName: l.fieldName, beforeValue: l.beforeValue, afterValue: l.afterValue })),
      operator: operator.name,
    };
  }

  /** 阶段流转：状态机校验 + 特殊前置校验 + 留痕 */
  async transition(candidateId: bigint, toStage: string, remark: string | undefined, operator: AuthUser) {
    const candidate = await this.prisma.recCandidate.findUnique({ where: { id: candidateId } });
    if (!candidate) throw BizException.notFound('候选人不存在');

    const context: { allRoundsPassed?: boolean; offerAccepted?: boolean } = {};
    if (candidate.currentStage === Stage.INTERVIEW && toStage === Stage.OFFER) {
      context.allRoundsPassed = await this.allRoundsPassed(candidate);
    }
    if (candidate.currentStage === Stage.OFFER && toStage === Stage.ONBOARDED) {
      context.offerAccepted = await this.hasAcceptedOffer(candidateId);
    }

    this.stageService.validateTransition(candidate.currentStage, toStage, context);

    await this.prisma.recCandidate.update({ where: { id: candidateId }, data: { currentStage: toStage } });
    await this.prisma.recStageAudit.create({
      data: {
        candidateId,
        operatorUserId: operator.id,
        fromStage: candidate.currentStage,
        toStage,
        action: 'TRANSITION',
        remark,
      },
    });
    return { id: candidateId, fromStage: candidate.currentStage, toStage, operator: operator.name };
  }

  /** 待分配指定职位：PENDING_ASSIGN → PENDING_SCREEN，职位须发布中 */
  async assignPosition(candidateId: bigint, positionId: bigint, operator: AuthUser) {
    const candidate = await this.prisma.recCandidate.findUnique({ where: { id: candidateId } });
    if (!candidate) throw BizException.notFound('候选人不存在');
    if (candidate.currentStage !== Stage.PENDING_ASSIGN) {
      throw BizException.stateMachine('仅待分配职位的候选人可执行指定职位');
    }
    const position = await this.prisma.recPosition.findUnique({ where: { id: positionId } });
    if (!position || position.status !== 'PUBLISHED') {
      throw BizException.badRequest('指定职位必须为发布中职位');
    }

    await this.prisma.recCandidate.update({
      where: { id: candidateId },
      data: { currentStage: Stage.PENDING_SCREEN, currentPositionId: positionId },
    });
    await this.prisma.recStageAudit.create({
      data: {
        candidateId,
        operatorUserId: operator.id,
        fromStage: Stage.PENDING_ASSIGN,
        toStage: Stage.PENDING_SCREEN,
        action: 'ASSIGN_POSITION',
        remark: `指定职位：${position.name}`,
      },
    });
    return { id: candidateId, positionId, toStage: Stage.PENDING_SCREEN };
  }

  /** 面试阶段流转 Offer 前置校验：全部轮次已反馈且评分 ≥ 阈值 */
  async allRoundsPassed(candidate: { id: bigint; currentPositionId: bigint | null }): Promise<boolean> {
    if (!candidate.currentPositionId) return false;
    const rounds = await this.prisma.recPositionRound.findMany({
      where: { positionId: candidate.currentPositionId },
      orderBy: { roundNo: 'asc' },
    });
    if (rounds.length === 0) return true;
    const threshold = await this.getScoreThreshold();
    const interviews = await this.prisma.recInterview.findMany({
      where: { candidateId: candidate.id, status: 'FEEDBACK_SUBMITTED' },
      include: { feedback: true },
    });
    const passedRounds = new Set<number>();
    for (const iv of interviews) {
      const fb = iv.feedback;
      if (fb && !fb.revertedAt && Number(fb.score) >= threshold) passedRounds.add(iv.roundNo);
    }
    return rounds.every((r) => passedRounds.has(r.roundNo));
  }

  private async hasAcceptedOffer(candidateId: bigint): Promise<boolean> {
    const offer = await this.prisma.recOffer.findFirst({ where: { candidateId, status: 'ACCEPTED' } });
    return !!offer;
  }

  private async getScoreThreshold(): Promise<number> {
    const cfg = await this.prisma.sysConfig.findUnique({ where: { configKey: 'score.pass-threshold' } });
    return Number(cfg?.configValue || 3.0);
  }

  private stageLabel(stage: string): string {
    const labels: Record<string, string> = {
      PENDING_ASSIGN: '待分配职位',
      PENDING_SCREEN: '待筛选',
      INITIAL_SCREEN: '初筛',
      INTERVIEW: '面试',
      OFFER: 'Offer',
      ONBOARDED: '入职',
      REJECTED: '淘汰',
      DROPPED: '放弃',
    };
    return labels[stage] || stage;
  }

  private maskPhone(phone: string): string {
    if (!phone || phone.length < 7) return phone || '';
    return phone.slice(0, 3) + '****' + phone.slice(-4);
  }

  private maskEmail(email: string): string {
    if (!email || !email.includes('@')) return email || '';
    const [local, domain] = email.split('@');
    const maskedLocal = local.length <= 2 ? local[0] + '***' : local.slice(0, 2) + '***' + local.slice(-1);
    return maskedLocal + '@' + domain;
  }
}
