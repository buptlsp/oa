import { Injectable } from '@nestjs/common';
import { BizException } from '../../common/errors';

/** 候选人阶段枚举（含待分配职位） */
export const Stage = {
  PENDING_ASSIGN: 'PENDING_ASSIGN', // 待分配职位（仅通过指定职位离开）
  PENDING_SCREEN: 'PENDING_SCREEN', // 待筛选
  INITIAL_SCREEN: 'INITIAL_SCREEN', // 初筛
  INTERVIEW: 'INTERVIEW', // 面试
  OFFER: 'OFFER',
  ONBOARDED: 'ONBOARDED', // 入职（终态）
  REJECTED: 'REJECTED', // 淘汰（旁路）
  DROPPED: 'DROPPED', // 放弃（旁路）
} as const;

export const StageLabel: Record<string, string> = {
  PENDING_ASSIGN: '待分配职位',
  PENDING_SCREEN: '待筛选',
  INITIAL_SCREEN: '初筛',
  INTERVIEW: '面试',
  OFFER: 'Offer',
  ONBOARDED: '入职',
  REJECTED: '淘汰',
  DROPPED: '放弃',
};

export const STAGE_LIST = [
  Stage.PENDING_SCREEN,
  Stage.INITIAL_SCREEN,
  Stage.INTERVIEW,
  Stage.OFFER,
  Stage.ONBOARDED,
];

/** 主流程严格逐级 + 旁路复活的状态机矩阵（服务端强制校验） */
const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  [Stage.PENDING_ASSIGN]: [], // 仅可通过「指定职位」进入待筛选
  [Stage.PENDING_SCREEN]: [Stage.INITIAL_SCREEN, Stage.REJECTED, Stage.DROPPED],
  [Stage.INITIAL_SCREEN]: [Stage.INTERVIEW, Stage.REJECTED, Stage.DROPPED],
  [Stage.INTERVIEW]: [Stage.OFFER, Stage.REJECTED, Stage.DROPPED],
  [Stage.OFFER]: [Stage.ONBOARDED, Stage.DROPPED],
  [Stage.ONBOARDED]: [],
  [Stage.REJECTED]: [Stage.OFFER, Stage.INTERVIEW],
  [Stage.DROPPED]: [Stage.OFFER, Stage.INTERVIEW],
};

export interface TransitionContext {
  /** 面试阶段流转 Offer 时：全部轮次评分是否 ≥ 阈值 */
  allRoundsPassed?: boolean;
  /** Offer 阶段流转入职时：是否存在已接受（ACCEPTED）的 Offer */
  offerAccepted?: boolean;
}

@Injectable()
export class CandidateStageService {
  /**
   * 校验 from -> to 流转是否合法；非法抛出状态机错误。
   * 特殊前置校验（面试→Offer 全部轮次通过、Offer→入职 需已接受）由调用方传入 context。
   */
  validateTransition(fromStage: string, toStage: string, context: TransitionContext = {}): void {
    if (!fromStage || !toStage) {
      throw BizException.stateMachine('缺少来源或目标阶段');
    }
    const allowed = ALLOWED_TRANSITIONS[fromStage] || [];
    if (!allowed.includes(toStage)) {
      const msg =
        fromStage === Stage.PENDING_ASSIGN
          ? '待分配职位仅可通过「指定职位」进入待筛选'
          : `候选人当前阶段为「${StageLabel[fromStage] || fromStage}」，不允许流转到「${StageLabel[toStage] || toStage}」（主流程严格逐级，仅可流转到下一阶段或旁路）`;
      throw BizException.stateMachine(msg);
    }
    if (fromStage === Stage.INTERVIEW && toStage === Stage.OFFER && !context.allRoundsPassed) {
      throw BizException.stateMachine('面试阶段全部轮次评分达标后才允许流转至 Offer');
    }
    if (fromStage === Stage.OFFER && toStage === Stage.ONBOARDED && !context.offerAccepted) {
      throw BizException.stateMachine('候选人存在已接受的 Offer 后才允许流转至入职');
    }
  }

  /** 判断目标阶段是否为主流程下一阶段（用于提示） */
  nextStage(stage: string): string | null {
    const idx = (STAGE_LIST as string[]).indexOf(stage);
    if (idx >= 0 && idx < STAGE_LIST.length - 1) return STAGE_LIST[idx + 1];
    return null;
  }
}
