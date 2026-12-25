import { PhoneCryptoUtil } from '../../common/security/phone-crypto.util';
import { CandidatesService } from './candidates.service';
import { CandidateStageService } from './candidate-stage.service';
import { BizException } from '../../common/errors';

const KEY = Buffer.alloc(32, 1).toString('base64');

function createFakePrisma() {
  const candidates: any[] = [];
  const resumeVersions: any[] = [];
  const fieldLogs: any[] = [];
  return {
    recCandidate: {
      findUnique: jest.fn(async ({ where, include }: any) => {
        const c = candidates.find((x) => String(x.id) === String(where.id)) || null;
        if (c && include?.resumeVersions) {
          return { ...c, resumeVersions: resumeVersions.filter((r) => String(r.candidateId) === String(c.id)) };
        }
        return c;
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const c = candidates.find((x) => String(x.id) === String(where.id));
        Object.assign(c, data);
        return c;
      }),
    },
    recResumeVersion: {
      update: jest.fn(async ({ where, data }: any) => {
        const r = resumeVersions.find((x) => String(x.id) === String(where.id));
        Object.assign(r, data);
        return r;
      }),
    },
    recCandidateFieldLog: {
      create: jest.fn(async ({ data }: any) => {
        const l = { id: BigInt(fieldLogs.length + 1), ...data };
        fieldLogs.push(l);
        return l;
      }),
    },
    _state: { candidates, resumeVersions, fieldLogs },
  };
}

function buildService(prisma: any) {
  const stageService = {
    validateTransition: jest.fn(),
  } as unknown as CandidateStageService;
  const configService = { get: (k: string) => undefined };
  return new CandidatesService(prisma, stageService, configService as any, new PhoneCryptoUtil(KEY));
}

function seed(prisma: any, over: any = {}) {
  const c = {
    id: 1n,
    name: '张三',
    phoneMasked: '138****1111',
    emailMasked: 'zs@example.com',
    currentStage: 'PENDING_SCREEN',
    calibrationStatus: 'PENDING',
    ...over,
  };
  prisma._state.candidates.push(c);
  prisma._state.resumeVersions.push({
    id: 10n,
    candidateId: 1n,
    parseStatus: 'SUCCESS',
    parsedJson: {
      name: '张三',
      age: 28,
      highestEducation: '本科',
      educationExperiences: [{ school: 'A 大学', degree: '本科', major: '计算机' }],
      workExperiences: [{ company: 'X 公司', title: '工程师' }],
    },
  });
  return c;
}

describe('CandidatesService.updateProfile（简历库手动编辑/校准 AI 提取）', () => {
  it('编辑结构化字段与姓名：更新 parsedJson、写校准日志、标记已校准（REQ-007/008）', async () => {
    const prisma = createFakePrisma();
    const svc = buildService(prisma);
    seed(prisma);
    const operator = { id: 9n, role: 'HR', name: '张HR' } as any;

    const result = await svc.updateProfile(
      1n,
      {
        name: '张三丰',
        highestEducation: '硕士',
        workExperiences: [{ company: 'Y 公司', title: '高级工程师' }],
      },
      operator,
    );

    expect(result.calibrationStatus).toBe('CALIBRATED');
    expect(result.changedFields).toBe(3);
    const candidate = prisma._state.candidates[0];
    expect(candidate.calibrationStatus).toBe('CALIBRATED');
    expect(candidate.name).toBe('张三丰');
    const parsed = prisma._state.resumeVersions[0].parsedJson;
    expect(parsed.highestEducation).toBe('硕士');
    expect(parsed.workExperiences).toEqual([{ company: 'Y 公司', title: '高级工程师' }]);
    expect(prisma._state.fieldLogs).toHaveLength(3);
    expect(prisma._state.fieldLogs[0]).toMatchObject({ candidateId: 1n, operatorUserId: 9n, fieldName: 'name', beforeValue: '张三', afterValue: '张三丰' });
    const workLog = prisma._state.fieldLogs.find((l: any) => l.fieldName === 'workExperiences');
    expect(workLog.beforeValue).toContain('X 公司');
    expect(workLog.afterValue).toContain('Y 公司');
  });

  it('编辑邮箱：加密三字段更新并记录前后掩码（REQ-007）', async () => {
    const prisma = createFakePrisma();
    const svc = buildService(prisma);
    seed(prisma);
    const result = await svc.updateProfile(1n, { email: 'new@example.com' }, { id: 1n, role: 'ADMIN', name: '管理员' } as any);
    const candidate = prisma._state.candidates[0];
    expect(candidate.emailMasked).toBe('ne***w@example.com');
    expect(candidate.emailEncrypted).toBeTruthy();
    expect(candidate.emailHash).toBeTruthy();
    expect(prisma._state.fieldLogs[0].fieldName).toBe('email');
    expect(prisma._state.fieldLogs[0].beforeValue).toBe('zs@example.com');
    expect(prisma._state.fieldLogs[0].afterValue).toBe('ne***w@example.com');
    expect(result.calibrationStatus).toBe('CALIBRATED');
  });

  it('手机号不支持直接编辑：提示走补录/去重流程', async () => {
    const prisma = createFakePrisma();
    const svc = buildService(prisma);
    seed(prisma);
    await expect(svc.updateProfile(1n, { phone: '13800001111' }, { id: 1n, role: 'ADMIN', name: '管理员' } as any)).rejects.toThrow('补录');
  });

  it('不支持字段直接拒绝（防越权字段注入）', async () => {
    const prisma = createFakePrisma();
    const svc = buildService(prisma);
    seed(prisma);
    await expect(svc.updateProfile(1n, { currentStage: 'ONBOARDED' } as any, { id: 1n, role: 'ADMIN', name: '管理员' } as any)).rejects.toThrow(BizException);
  });

  it('候选人不存在：404', async () => {
    const prisma = createFakePrisma();
    const svc = buildService(prisma);
    await expect(svc.updateProfile(999n, { name: 'x' }, { id: 1n, role: 'ADMIN', name: '管理员' } as any)).rejects.toThrow('候选人不存在');
  });

  it('无实际变化：不写日志但仍标记已校准（保存即确认）', async () => {
    const prisma = createFakePrisma();
    const svc = buildService(prisma);
    seed(prisma);
    const result = await svc.updateProfile(1n, { name: '张三', highestEducation: '本科' }, { id: 1n, role: 'ADMIN', name: '管理员' } as any);
    expect(result.changedFields).toBe(0);
    expect(prisma._state.fieldLogs).toHaveLength(0);
    expect(prisma._state.candidates[0].calibrationStatus).toBe('CALIBRATED');
  });
});
