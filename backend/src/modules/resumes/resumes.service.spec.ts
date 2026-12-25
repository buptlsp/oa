import { PhoneCryptoUtil } from '../../common/security/phone-crypto.util';
import { ResumesService, Channel, ParseStatus } from './resumes.service';

const KEY = Buffer.alloc(32, 1).toString('base64');

function createFakePrisma() {
  const candidates: any[] = [];
  const resumes: any[] = [];
  const positions: any[] = [];
  return {
    recPosition: {
      findMany: jest.fn(async () => positions),
    },
    recCandidate: {
      findUnique: jest.fn(async ({ where }: any) => {
        const key = Object.keys(where)[0];
        return candidates.find((c) => String(c[key]) === String(where[key])) || null;
      }),
      create: jest.fn(async ({ data }: any) => {
        const c = { id: BigInt(candidates.length + 1), ...data };
        candidates.push(c);
        return c;
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const c = candidates.find((x) => String(x.id) === String(where.id));
        Object.assign(c, data);
        return c;
      }),
      delete: jest.fn(async ({ where }: any) => {
        const i = candidates.findIndex((x) => String(x.id) === String(where.id));
        if (i >= 0) candidates.splice(i, 1);
      }),
    },
    recResumeVersion: {
      findUnique: jest.fn(async ({ where, include }: any) => {
        const key = Object.keys(where)[0];
        const r = resumes.find((rv) => String(rv[key]) === String(where[key]));
        if (!r) return null;
        if (include?.candidate) {
          return { ...r, candidate: candidates.find((c) => String(c.id) === String(r.candidateId)) || null };
        }
        return r;
      }),
      create: jest.fn(async ({ data }: any) => {
        const r = { id: BigInt(resumes.length + 1), ...data };
        resumes.push(r);
        return r;
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const r = resumes.find((x) => String(x.id) === String(where.id));
        Object.assign(r, data);
        return r;
      }),
      count: jest.fn(async ({ where }: any) => resumes.filter((r) => String(r.candidateId) === String(where.candidateId)).length),
    },
    _state: { candidates, resumes, positions },
  };
}

function buildService(prisma: any, parsed: any = { name: '张三', phone: '13800001111', email: 'zs@example.com' }) {
  const parseService = {
    extractText: jest.fn().mockResolvedValue('简历文本'),
    parseStructured: jest.fn().mockResolvedValue(parsed),
  };
  const configService = { get: (k: string) => (k === 'STORAGE_PATH' ? '/tmp/oa-resume-test' : undefined) };
  return new ResumesService(prisma, configService as any, parseService as any, new PhoneCryptoUtil(KEY));
}

describe('ResumesService（多渠道入库与去重合并）', () => {
  it('新手机号：新建候选人（待筛选）+ 简历版本，手机号加密不落明文（REQ-005.3/006.1）', async () => {
    const prisma = createFakePrisma();
    const svc = buildService(prisma);
    const result = await svc.importResume({
      buffer: Buffer.from('fake pdf'),
      originalname: 'resume.pdf',
      channel: Channel.HR_UPLOAD,
      source: 'BOSS直聘',
      positionId: 10n,
      createdBy: 1n,
    });
    expect(result.parseStatus).toBe(ParseStatus.SUCCESS);
    expect(result.merged).toBe(false);
    const candidate = prisma._state.candidates[0];
    expect(candidate.currentStage).toBe('PENDING_SCREEN');
    expect(candidate.phoneHash).toBeDefined();
    expect(candidate.phoneEncrypted).not.toContain('13800001111');
    expect(new PhoneCryptoUtil(KEY).decrypt(candidate.phoneEncrypted)).toBe('13800001111');
    expect(candidate.phoneMasked).toBe('138****1111');
    const resume = prisma._state.resumes[0];
    expect(resume.channel).toBe(Channel.HR_UPLOAD);
    expect(resume.source).toBe('BOSS直聘');
    expect(resume.positionId).toBe(10n);
    // parsed_json 不落明文手机号/邮箱（REQ-008.1）
    expect(resume.parsedJson.phone).toBeUndefined();
    expect(resume.parsedJson.email).toBeUndefined();
    expect(resume.parsedJson.name).toBe('张三');
  });

  it('重复手机号：合并到既有候选人档案，保留阶段与留痕（REQ-007.2/007.3）', async () => {
    const prisma = createFakePrisma();
    const svc = buildService(prisma);
    await svc.importResume({
      buffer: Buffer.from('fake1'), originalname: 'a.pdf', channel: Channel.HR_UPLOAD, positionId: 10n, createdBy: 1n,
    });
    const existing = prisma._state.candidates[0];
    existing.currentStage = 'INITIAL_SCREEN';

    const result = await svc.importResume({
      buffer: Buffer.from('fake2'), originalname: 'b.pdf', channel: Channel.EMAIL, source: '邮箱投递', createdBy: 0n,
    });
    expect(result.merged).toBe(true);
    expect(result.candidateId).toBe(existing.id);
    expect(prisma._state.resumes).toHaveLength(2);
    expect(prisma._state.resumes[1].channel).toBe(Channel.EMAIL);
    expect(prisma._state.candidates[0].currentStage).toBe('INITIAL_SCREEN'); // 阶段保持不变
  });

  it('无手机号：建占位候选人 + parse_status=FAILED，供 HR 补录（REQ-005.2）', async () => {
    const prisma = createFakePrisma();
    const svc = buildService(prisma, { name: '李四', phone: undefined });
    const result = await svc.importResume({
      buffer: Buffer.from('fake'), originalname: 'c.pdf', channel: Channel.HR_UPLOAD, positionId: 10n, createdBy: 1n,
    });
    expect(result.parseStatus).toBe(ParseStatus.FAILED);
    const candidate = prisma._state.candidates[0];
    expect(candidate.phoneHash).toBeFalsy();
  });

  it('幂等：dedup_key 命中直接返回，不重复建简历（REQ-016.2）', async () => {
    const prisma = createFakePrisma();
    const svc = buildService(prisma);
    const dedupKey = 'EMAIL:msg-1:resume.pdf';
    await svc.importResume({ buffer: Buffer.from('x'), originalname: 'resume.pdf', channel: Channel.EMAIL, createdBy: 0n, dedupKey });
    const second = await svc.importResume({ buffer: Buffer.from('x'), originalname: 'resume.pdf', channel: Channel.EMAIL, createdBy: 0n, dedupKey });
    expect(second.duplicated).toBe(true);
    expect(prisma._state.resumes).toHaveLength(1);
    expect(prisma._state.candidates).toHaveLength(1);
  });

  it('补录手机号命中既有候选人：简历并入既有档案并删除空档案', async () => {
    const prisma = createFakePrisma();
    const svc = buildService(prisma, { name: '王五', phone: undefined });
    await svc.importResume({ buffer: Buffer.from('x'), originalname: 'c.pdf', channel: Channel.HR_UPLOAD, positionId: 10n, createdBy: 1n });
    const placeholder = prisma._state.candidates[0];
    // 先建一个同手机号的候选人（第二次导入命中手机号）
    (svc as any).parseService.parseStructured = jest.fn().mockResolvedValue({ name: '张三', phone: '13800001111', email: 'zs@example.com' });
    await svc.importResume({ buffer: Buffer.from('y'), originalname: 'd.pdf', channel: Channel.HR_UPLOAD, positionId: 10n, createdBy: 1n });
    const existing = prisma._state.candidates[1];

    const r = await svc.patchPhone(prisma._state.resumes[0].id, '13800001111', { id: 1n, role: 'HR', name: 'HR' } as any);
    expect(r.merged).toBe(true);
    expect(r.candidateId).toBe(existing.id);
    expect(prisma._state.candidates.some((c: any) => c.id === placeholder.id)).toBe(false);
  });

  it('邮箱职位匹配：唯一命中发布中职位；多命中/无命中返回 null（待分配）', async () => {
    const prisma = createFakePrisma();
    prisma._state.positions.push({ id: 1n, name: '前端开发工程师', keywords: null, status: 'PUBLISHED' });
    prisma._state.positions.push({ id: 2n, name: '后端开发工程师', keywords: 'java,go', status: 'PUBLISHED' });
    const svc = buildService(prisma);
    expect(await svc.matchPosition('应聘后端开发工程师', '')).toBe(2n);
    expect(await svc.matchPosition('前端和后端都行', '')).toBeNull();
    expect(await svc.matchPosition('随便投的', '')).toBeNull();
  });

  it('邮箱投递未匹配职位：候选人进入待分配职位（REQ-004.2）', async () => {
    const prisma = createFakePrisma();
    const svc = buildService(prisma);
    const result = await svc.importResume({
      buffer: Buffer.from('x'), originalname: 'r.pdf', channel: Channel.EMAIL, createdBy: 0n, subject: '无职位主题',
    });
    expect(result.positionId).toBeNull();
    expect(prisma._state.candidates[0].currentStage).toBe('PENDING_ASSIGN');
    expect(prisma._state.resumes[0].source).toBe('邮箱投递');
  });

  it('解析调用失败：rec_resume_version.create 携带 parseError 落库（验收 1 可查）', async () => {
    const prisma = createFakePrisma();
    const svc = buildService(prisma, { name: '张三', phone: '13800001111', email: 'zs@example.com' });
    (svc as any).parseService.parseStructured = jest
      .fn()
      .mockRejectedValue(new Error('火山方舟调用失败 HTTP 401 AuthenticationError: invalid api key'));
    const result = await svc.importResume({
      buffer: Buffer.from('fake'), originalname: 'e.pdf', channel: Channel.HR_UPLOAD, positionId: 10n, createdBy: 1n,
    });
    expect(result.parseStatus).toBe(ParseStatus.FAILED);
    expect(result.parseError).toContain('HTTP 401');
    expect(prisma._state.resumes[0].parseStatus).toBe(ParseStatus.FAILED);
    expect(prisma._state.resumes[0].parseError).toContain('HTTP 401');
  });

  it('重新解析失败：parse_error 写入可诊断错误串', async () => {
    const prisma = createFakePrisma();
    const svc = buildService(prisma, { name: '张三', phone: '13800001111', email: 'zs@example.com' });
    (svc as any).parseService.parseStructured = jest
      .fn()
      .mockRejectedValue(new Error('火山方舟调用失败 HTTP 404 ModelNotFound: model not found'));
    await svc.importResume({ buffer: Buffer.from('fake'), originalname: 'e.pdf', channel: Channel.HR_UPLOAD, positionId: 10n, createdBy: 1n });
    const resume = prisma._state.resumes[0];
    expect(resume.parseError).toContain('HTTP 404');

    (svc as any).parseService.parseStructured = jest
      .fn()
      .mockRejectedValue(new Error('火山方舟调用失败 HTTP 401 AuthenticationError: invalid api key'));
    const r = await svc.reparse(resume.id, { id: 1n, role: 'HR', name: 'HR' } as any);
    expect(r.parseStatus).toBe(ParseStatus.FAILED);
    expect(prisma._state.resumes[0].parseError).toContain('HTTP 401');
  });

  it('重新解析成功：parse_status=SUCCESS 且 parse_error 置 NULL', async () => {
    const prisma = createFakePrisma();
    const svc = buildService(prisma, { name: '张三', phone: '13800001111', email: 'zs@example.com' });
    (svc as any).parseService.parseStructured = jest.fn().mockRejectedValue(new Error('boom'));
    await svc.importResume({ buffer: Buffer.from('fake'), originalname: 'e.pdf', channel: Channel.HR_UPLOAD, positionId: 10n, createdBy: 1n });
    const resume = prisma._state.resumes[0];
    expect(resume.parseStatus).toBe(ParseStatus.FAILED);
    expect(resume.parseError).toBe('boom');

    (svc as any).parseService.parseStructured = jest
      .fn()
      .mockResolvedValue({ name: '张三', phone: '13800001111', email: 'zs@example.com' });
    const r = await svc.reparse(resume.id, { id: 1n, role: 'HR', name: 'HR' } as any);
    expect(r.parseStatus).toBe(ParseStatus.SUCCESS);
    expect(r.parseError).toBeNull();
    expect(prisma._state.resumes[0].parseStatus).toBe(ParseStatus.SUCCESS);
    expect(prisma._state.resumes[0].parseError).toBeNull();
  });

  it('补录手机号成功：parse_error 清空', async () => {
    const prisma = createFakePrisma();
    const svc = buildService(prisma, { name: '李四', phone: undefined });
    (svc as any).parseService.parseStructured = jest.fn().mockRejectedValue(new Error('火山方舟调用超时（>30000ms）'));
    await svc.importResume({ buffer: Buffer.from('x'), originalname: 'c.pdf', channel: Channel.HR_UPLOAD, positionId: 10n, createdBy: 1n });
    const resume = prisma._state.resumes[0];
    expect(resume.parseStatus).toBe(ParseStatus.FAILED);
    expect(resume.parseError).toContain('火山方舟调用超时');

    const r = await svc.patchPhone(resume.id, '13800001111', { id: 1n, role: 'HR', name: 'HR' } as any);
    expect(r.merged).toBe(false);
    expect(prisma._state.resumes[0].parseStatus).toBe(ParseStatus.SUCCESS);
    expect(prisma._state.resumes[0].parseError).toBeNull();
  });
});
