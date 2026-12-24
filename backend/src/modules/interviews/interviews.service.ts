import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { BizException } from '../../common/errors';
import { AuthUser } from '../../common/security/jwt-auth.guard';
import { Role } from '../../common/security/roles.guard';
import { CandidateStageService, Stage } from '../candidates/candidate-stage.service';

export const InterviewMode = { ONLINE: 'ONLINE', OFFLINE: 'OFFLINE', PHONE: 'PHONE' } as const;
export const InterviewStatus = { PENDING_FEEDBACK: 'PENDING_FEEDBACK', FEEDBACK_SUBMITTED: 'FEEDBACK_SUBMITTED' } as const;

const MODE_LABEL: Record<string, string> = { ONLINE: '线上', OFFLINE: '线下', PHONE: '电话' };

@Injectable()
export class InterviewsService {
  constructor(
    private prisma: PrismaService,
    private stageService: CandidateStageService,
  ) {}

  /** 安排面试：候选人须处于 待筛选/初筛/面试；面试官须属于该轮可选集合；按轮次顺序推进 */
  async arrange(
    body: { candidateId: number; roundNo: number; interviewerUserId: number; scheduledAt: string; mode: string },
    operator: AuthUser,
  ) {
    const candidate = await this.prisma.recCandidate.findUnique({ where: { id: BigInt(body.candidateId) } });
    if (!candidate) throw BizException.notFound('候选人不存在');
    if (!candidate.currentPositionId) throw BizException.badRequest('候选人尚未指定职位，无法安排面试');
    if (![Stage.PENDING_SCREEN, Stage.INITIAL_SCREEN, Stage.INTERVIEW].includes(candidate.currentStage as any)) {
      throw BizException.stateMachine('仅待筛选/初筛/面试阶段的候选人可安排面试（旁路候选人请先通过阶段流转复活）');
    }

    const positionId = candidate.currentPositionId;
    const round = await this.prisma.recPositionRound.findUnique({
      where: { positionId_roundNo: { positionId, roundNo: body.roundNo } },
      include: { interviewers: true },
    });
    if (!round) throw BizException.badRequest(`职位未配置第 ${body.roundNo} 轮面试`);

    const interviewerId = BigInt(body.interviewerUserId);
    if (!round.interviewers.some((iv) => iv.interviewerUserId === interviewerId)) {
      throw BizException.badRequest('面试官须属于该轮可选面试官集合');
    }
    if (!Object.values(InterviewMode).includes(body.mode as any)) {
      throw BizException.badRequest('面试方式不合法');
    }

    // 轮次顺序：安排第 N 轮时，前 N-1 轮均须已反馈且评分 ≥ 阈值
    if (body.roundNo > 1) {
      const threshold = await this.getScoreThreshold();
      for (let r = 1; r < body.roundNo; r++) {
        const prevRound = await this.prisma.recPositionRound.findUnique({
          where: { positionId_roundNo: { positionId, roundNo: r } },
        });
        if (!prevRound) throw BizException.badRequest(`缺少第 ${r} 轮配置，无法安排第 ${body.roundNo} 轮`);
        const prevInterview = await this.prisma.recInterview.findFirst({
          where: { candidateId: candidate.id, positionId, roundNo: r, status: InterviewStatus.FEEDBACK_SUBMITTED },
          include: { feedback: true },
        });
        const fb = prevInterview?.feedback;
        if (!prevInterview || !fb || fb.revertedAt || Number(fb.score) < threshold) {
          throw BizException.badRequest(`第 ${r} 轮面试未通过（评分须 ≥ ${threshold}），无法安排第 ${body.roundNo} 轮`);
        }
      }
    }

    // 待筛选/初筛候选人安排面试 → 流转至面试阶段并留痕（REQ-011.2）
    let stageChanged = false;
    if (candidate.currentStage === Stage.PENDING_SCREEN || candidate.currentStage === Stage.INITIAL_SCREEN) {
      await this.prisma.recCandidate.update({ where: { id: candidate.id }, data: { currentStage: Stage.INTERVIEW } });
      await this.prisma.recStageAudit.create({
        data: {
          candidateId: candidate.id,
          operatorUserId: operator.id,
          fromStage: candidate.currentStage,
          toStage: Stage.INTERVIEW,
          action: 'TRANSITION',
          remark: `安排第 ${body.roundNo} 轮面试进入面试阶段`,
        },
      });
      stageChanged = true;
    }

    const interview = await this.prisma.recInterview.create({
      data: {
        candidateId: candidate.id,
        positionId,
        roundNo: body.roundNo,
        roundName: round.roundName,
        interviewerUserId: interviewerId,
        scheduledAt: new Date(body.scheduledAt),
        mode: body.mode,
        status: InterviewStatus.PENDING_FEEDBACK,
        createdBy: operator.id,
      },
    });
    return { id: interview.id, stageChanged };
  }

  async list(view: string, user: AuthUser) {
    const where: any = view === 'mine' ? { interviewerUserId: user.id } : {};
    const rows = await this.prisma.recInterview.findMany({
      where,
      orderBy: { scheduledAt: 'desc' },
      include: {
        candidate: { include: { currentPosition: { select: { id: true, name: true } } } },
        interviewer: { select: { id: true, name: true } },
        feedback: true,
      },
    });
    return rows.map((iv) => ({
      id: iv.id,
      candidateId: iv.candidateId,
      candidateName: iv.candidate.name,
      positionName: iv.candidate.currentPosition?.name || null,
      roundNo: iv.roundNo,
      roundName: iv.roundName,
      interviewer: iv.interviewer ? { id: iv.interviewer.id, name: iv.interviewer.name } : null,
      scheduledAt: iv.scheduledAt,
      mode: iv.mode,
      modeLabel: MODE_LABEL[iv.mode] || iv.mode,
      status: iv.status,
      feedback: iv.feedback
        ? {
            id: iv.feedback.id,
            score: iv.feedback.score,
            comment: iv.feedback.comment,
            submittedAt: iv.feedback.submittedAt,
            revertedAt: iv.feedback.revertedAt,
          }
        : null,
      createdBy: iv.createdBy,
    }));
  }

  /** 面试官提交反馈：仅被安排的面试官本人；评分 1-5 一位小数；提交后不可自撤回 */
  async submitFeedback(interviewId: bigint, body: { score: number; comment?: string }, user: AuthUser) {
    const interview = await this.prisma.recInterview.findUnique({ where: { id: interviewId } });
    if (!interview) throw BizException.notFound('面试记录不存在');
    if (user.role !== Role.ADMIN && interview.interviewerUserId !== user.id) throw BizException.forbidden('仅被安排的面试官本人可提交反馈');
    if (interview.status !== InterviewStatus.PENDING_FEEDBACK) {
      throw BizException.badRequest('该轮面试已提交反馈，不可重复提交（反馈提交后仅管理员可回退）');
    }
    this.assertScore(body.score);

    await this.prisma.recInterviewFeedback.create({
      data: {
        interviewId,
        score: body.score,
        comment: body.comment,
        submittedBy: user.id,
        submittedAt: new Date(),
      },
    });
    await this.prisma.recInterview.update({ where: { id: interviewId }, data: { status: InterviewStatus.FEEDBACK_SUBMITTED } });
    return { id: interviewId, score: body.score, status: InterviewStatus.FEEDBACK_SUBMITTED };
  }

  /** 管理员回退反馈：软删（置回退人/时间）+ 面试恢复待反馈 + 审计 */
  async revertFeedback(interviewId: bigint, body: { reason?: string }, user: AuthUser) {
    const interview = await this.prisma.recInterview.findUnique({
      where: { id: interviewId },
      include: { feedback: true },
    });
    if (!interview) throw BizException.notFound('面试记录不存在');
    if (interview.status !== InterviewStatus.FEEDBACK_SUBMITTED || !interview.feedback) {
      throw BizException.badRequest('该轮面试尚无已提交的反馈');
    }
    if (interview.feedback.revertedAt) throw BizException.badRequest('该反馈已被回退');

    await this.prisma.recInterviewFeedback.update({
      where: { id: interview.feedback.id },
      data: { revertedBy: user.id, revertedAt: new Date() },
    });
    await this.prisma.recInterview.update({ where: { id: interviewId }, data: { status: InterviewStatus.PENDING_FEEDBACK } });
    await this.prisma.recStageAudit.create({
      data: {
        candidateId: interview.candidateId,
        operatorUserId: user.id,
        fromStage: null,
        toStage: null as any,
        action: 'REVERT_FEEDBACK',
        remark: body.reason || `回退第 ${interview.roundNo} 轮面试反馈`,
      },
    });
    return { id: interviewId, status: InterviewStatus.PENDING_FEEDBACK };
  }

  private assertScore(score: number) {
    if (!Number.isFinite(score) || score < 1 || score > 5) {
      throw BizException.badRequest('评分须在 1~5 之间');
    }
    if (Math.round(score * 10) / 10 !== score) {
      throw BizException.badRequest('评分仅允许一位小数');
    }
  }

  private async getScoreThreshold(): Promise<number> {
    const cfg = await this.prisma.sysConfig.findUnique({ where: { configKey: 'score.pass-threshold' } });
    return Number(cfg?.configValue || 3.0);
  }
}
