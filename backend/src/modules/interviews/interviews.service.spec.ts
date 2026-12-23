import { CandidateStageService, Stage } from '../candidates/candidate-stage.service';
import { InterviewsService } from './interviews.service';

function createFakePrisma() {
  const candidates: any[] = [];
  const rounds: any[] = [];
  const interviews: any[] = [];
  const feedbacks: any[] = [];
  const audits: any[] = [];
  const configs = [{ configKey: 'score.pass-threshold', configValue: '3.0' }];
  return {
    recCandidate: {
      findUnique: jest.fn(async ({ where }: any) => candidates.find((c) => String(c.id) === String(where.id)) || null),
      update: jest.fn(async ({ where, data }: any) => {
        const c = candidates.find((x) => String(x.id) === String(where.id));
        Object.assign(c, data);
        return c;
      }),
    },
    recPositionRound: {
      findUnique: jest.fn(async ({ where }: any) => {
        const cond = where.positionId_roundNo;
        return rounds.find((r) => String(r.positionId) === String(cond.positionId) && r.roundNo === cond.roundNo) || null;
      }),
    },
    recInterview: {
      findUnique: jest.fn(async ({ where }: any) => {
        const iv = interviews.find((x) => String(x.id) === String(where.id));
        if (!iv) return null;
        return { ...iv, feedback: feedbacks.find((f) => String(f.interviewId) === String(iv.id)) || null };
      }),
      findFirst: jest.fn(async ({ where }: any) => {
        const found = interviews.find(
          (iv) =>
            String(iv.candidateId) === String(where.candidateId) &&
            String(iv.positionId) === String(where.positionId) &&
            iv.roundNo === where.roundNo &&
            iv.status === where.status,
        );
        if (!found) return null;
        return { ...found, feedback: feedbacks.find((f) => String(f.interviewId) === String(found.id)) || null };
      }),
      create: jest.fn(async ({ data }: any) => {
        const iv = { id: BigInt(interviews.length + 1), ...data };
        interviews.push(iv);
        return iv;
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const iv = interviews.find((x) => String(x.id) === String(where.id));
        Object.assign(iv, data);
        return iv;
      }),
    },
    recInterviewFeedback: {
      create: jest.fn(async ({ data }: any) => {
        const f = { id: BigInt(feedbacks.length + 1), ...data };
        feedbacks.push(f);
        return f;
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const f = feedbacks.find((x) => String(x.id) === String(where.id));
        Object.assign(f, data);
        return f;
      }),
    },
    recStageAudit: { create: jest.fn(async ({ data }: any) => { audits.push(data); return data; }) },
    sysConfig: { findUnique: jest.fn(async () => configs[0]) },
    _state: { candidates, rounds, interviews, feedbacks, audits },
  };
}

function buildService(prisma: any) {
  return new InterviewsService(prisma, new CandidateStageService());
}

const hr = { id: 1n, role: 'HR', name: 'HR' } as any;

describe('InterviewsService（面试安排与反馈）', () => {
  it('安排第 1 轮：待筛选候选人流转至面试阶段并留痕（REQ-011.2）', async () => {
    const prisma = createFakePrisma();
    prisma._state.candidates.push({ id: 1n, currentStage: Stage.PENDING_SCREEN, currentPositionId: 1n });
    prisma._state.rounds.push({ id: 1n, positionId: 1n, roundNo: 1, roundName: '一面' });
    // 每轮可选面试官：interviewers 列表
    prisma.recPositionRound.findUnique.mockImplementation(async ({ where }: any) => {
      const cond = where.positionId_roundNo;
      return (
        prisma._state.rounds.find((r: any) => String(r.positionId) === String(cond.positionId) && r.roundNo === cond.roundNo) || null
      );
    });
    const round = prisma._state.rounds[0];
    round.interviewers = [{ interviewerUserId: 5n }];

    const svc = buildService(prisma);
    const result = await svc.arrange({ candidateId: 1, roundNo: 1, interviewerUserId: 5, scheduledAt: '2026-12-24T10:00:00Z', mode: 'ONLINE' }, hr);
    expect(result.id).toBeDefined();
    expect(prisma._state.candidates[0].currentStage).toBe(Stage.INTERVIEW);
    expect(prisma._state.audits.length).toBe(1);
    expect(prisma._state.audits[0].toStage).toBe(Stage.INTERVIEW);
  });

  it('面试官不在该轮可选集合：拒绝（REQ-011.5）', async () => {
    const prisma = createFakePrisma();
    prisma._state.candidates.push({ id: 1n, currentStage: Stage.INTERVIEW, currentPositionId: 1n });
    const round = { id: 1n, positionId: 1n, roundNo: 1, roundName: '一面', interviewers: [{ interviewerUserId: 5n }] };
    prisma._state.rounds.push(round);
    const svc = buildService(prisma);
    await expect(
      svc.arrange({ candidateId: 1, roundNo: 1, interviewerUserId: 6, scheduledAt: '2026-12-24T10:00:00Z', mode: 'ONLINE' }, hr),
    ).rejects.toThrow('面试官须属于该轮可选面试官集合');
  });

  it('安排第 2 轮但第 1 轮未通过：拒绝（REQ-011.6）', async () => {
    const prisma = createFakePrisma();
    prisma._state.candidates.push({ id: 1n, currentStage: Stage.INTERVIEW, currentPositionId: 1n });
    prisma._state.rounds.push({ id: 1n, positionId: 1n, roundNo: 1, roundName: '一面', interviewers: [{ interviewerUserId: 5n }] });
    prisma._state.rounds.push({ id: 2n, positionId: 1n, roundNo: 2, roundName: '二面', interviewers: [{ interviewerUserId: 6n }] });
    const svc = buildService(prisma);
    await expect(
      svc.arrange({ candidateId: 1, roundNo: 2, interviewerUserId: 6, scheduledAt: '2026-12-24T10:00:00Z', mode: 'OFFLINE' }, hr),
    ).rejects.toThrow('第 1 轮面试未通过');
  });

  it('反馈提交：仅被安排的面试官本人；评分 1-5 一位小数校验（REQ-012.7）', async () => {
    const prisma = createFakePrisma();
    prisma._state.interviews.push({ id: 1n, candidateId: 1n, positionId: 1n, roundNo: 1, interviewerUserId: 5n, status: 'PENDING_FEEDBACK' });
    const svc = buildService(prisma);
    await expect(svc.submitFeedback(1n, { score: 4.5 }, { id: 6n, role: 'INTERVIEWER', name: 'X' } as any)).rejects.toThrow('仅被安排的面试官本人');
    await expect(svc.submitFeedback(1n, { score: 5.5 }, { id: 5n, role: 'INTERVIEWER', name: 'X' } as any)).rejects.toThrow('评分须在 1~5 之间');
    await expect(svc.submitFeedback(1n, { score: 4.55 }, { id: 5n, role: 'INTERVIEWER', name: 'X' } as any)).rejects.toThrow('一位小数');
    const r = await svc.submitFeedback(1n, { score: 4.5, comment: '表现优秀' }, { id: 5n, role: 'INTERVIEWER', name: 'X' } as any);
    expect(r.status).toBe('FEEDBACK_SUBMITTED');
    expect(prisma._state.feedbacks[0].score).toBe(4.5);
  });

  it('反馈提交后不可重复提交（不可自行撤回，REQ-012.2）', async () => {
    const prisma = createFakePrisma();
    prisma._state.interviews.push({ id: 1n, candidateId: 1n, positionId: 1n, roundNo: 1, interviewerUserId: 5n, status: 'FEEDBACK_SUBMITTED' });
    const svc = buildService(prisma);
    await expect(svc.submitFeedback(1n, { score: 4 }, { id: 5n, role: 'INTERVIEWER', name: 'X' } as any)).rejects.toThrow('不可重复提交');
  });

  it('管理员回退：反馈软删 + 面试恢复待反馈 + 审计（REQ-012.3）', async () => {
    const prisma = createFakePrisma();
    prisma._state.interviews.push({ id: 1n, candidateId: 1n, positionId: 1n, roundNo: 1, interviewerUserId: 5n, status: 'FEEDBACK_SUBMITTED' });
    prisma._state.feedbacks.push({ id: 1n, interviewId: 1n, score: 4, comment: 'ok', revertedAt: null });
    const svc = buildService(prisma);
    const admin = { id: 9n, role: 'ADMIN', name: 'Admin' } as any;
    const r = await svc.revertFeedback(1n, { reason: '反馈有误' }, admin);
    expect(r.status).toBe('PENDING_FEEDBACK');
    expect(prisma._state.feedbacks[0].revertedAt).toBeDefined();
    expect(prisma._state.audits.length).toBe(1);
    expect(prisma._state.audits[0].action).toBe('REVERT_FEEDBACK');
  });
});
