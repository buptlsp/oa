import { BizException } from '../../common/errors';
import { CandidateStageService, Stage } from './candidate-stage.service';

describe('CandidateStageService（阶段状态机：严格逐级 + 旁路复活）', () => {
  const svc = new CandidateStageService();

  it('主流程允许严格下一级流转', () => {
    expect(() => svc.validateTransition(Stage.PENDING_SCREEN, Stage.INITIAL_SCREEN)).not.toThrow();
    expect(() => svc.validateTransition(Stage.INITIAL_SCREEN, Stage.INTERVIEW)).not.toThrow();
    expect(() => svc.validateTransition(Stage.OFFER, Stage.ONBOARDED, { offerAccepted: true })).not.toThrow();
  });

  it('主流程拒绝跳级（待筛选 → Offer）并给出明确提示（REQ-009.2）', () => {
    try {
      svc.validateTransition(Stage.PENDING_SCREEN, Stage.OFFER);
      fail('应抛出状态机异常');
    } catch (e) {
      expect(e).toBeInstanceOf(BizException);
      expect((e as BizException).message).toContain('不允许流转');
    }
  });

  it('面试 → Offer 必须全部轮次评分达标（REQ-009.7）', () => {
    expect(() => svc.validateTransition(Stage.INTERVIEW, Stage.OFFER, { allRoundsPassed: false })).toThrow();
    expect(() => svc.validateTransition(Stage.INTERVIEW, Stage.OFFER, { allRoundsPassed: true })).not.toThrow();
  });

  it('Offer → 入职 必须存在已接受的 Offer（REQ-009.5/013.2）', () => {
    expect(() => svc.validateTransition(Stage.OFFER, Stage.ONBOARDED, { offerAccepted: false })).toThrow();
    expect(() => svc.validateTransition(Stage.OFFER, Stage.ONBOARDED, { offerAccepted: true })).not.toThrow();
  });

  it('旁路复活：淘汰/放弃 可转 Offer 或继续面试（REQ-009.4）', () => {
    expect(() => svc.validateTransition(Stage.REJECTED, Stage.OFFER)).not.toThrow();
    expect(() => svc.validateTransition(Stage.REJECTED, Stage.INTERVIEW)).not.toThrow();
    expect(() => svc.validateTransition(Stage.DROPPED, Stage.OFFER)).not.toThrow();
    expect(() => svc.validateTransition(Stage.DROPPED, Stage.INTERVIEW)).not.toThrow();
  });

  it('待分配职位仅可通过指定职位离开（REQ-004.3）', () => {
    expect(() => svc.validateTransition(Stage.PENDING_ASSIGN, Stage.PENDING_SCREEN)).toThrow();
    expect(() => svc.validateTransition(Stage.PENDING_ASSIGN, Stage.INITIAL_SCREEN)).toThrow();
  });

  it('入职为终态，不允许再流转', () => {
    expect(() => svc.validateTransition(Stage.ONBOARDED, Stage.OFFER)).toThrow();
  });

  it('旁路不允许直接流转初筛（仅 Offer/面试 可复活）', () => {
    expect(() => svc.validateTransition(Stage.REJECTED, Stage.INITIAL_SCREEN)).toThrow();
  });
});
