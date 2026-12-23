import { PhoneCryptoUtil } from '../../common/security/phone-crypto.util';
import { CandidateStageService, Stage } from '../candidates/candidate-stage.service';
import { OffersService, OfferStatus } from './offers.service';

const KEY = Buffer.alloc(32, 1).toString('base64');
const crypto = new PhoneCryptoUtil(KEY);

function createFakePrisma() {
  const candidates: any[] = [];
  const offers: any[] = [];
  const emails: any[] = [];
  const audits: any[] = [];
  const configs = [{ configKey: 'offer.email.retry-limit', configValue: '5' }];
  return {
    recCandidate: {
      findUnique: jest.fn(async ({ where }: any) => candidates.find((c) => String(c.id) === String(where.id)) || null),
      update: jest.fn(async ({ where, data }: any) => {
        const c = candidates.find((x) => String(x.id) === String(where.id));
        Object.assign(c, data);
        return c;
      }),
    },
    recOffer: {
      findUnique: jest.fn(async ({ where }: any) => {
        const o = offers.find((x) => String(x.id) === String(where.id));
        if (!o) return null;
        return {
          ...o,
          candidate: candidates.find((c) => String(c.id) === String(o.candidateId)) || null,
          position: null,
          emails: emails.filter((e) => String(e.offerId) === String(o.id)),
        };
      }),
      findMany: jest.fn(async () =>
        offers.map((o) => ({
          ...o,
          candidate: candidates.find((c) => String(c.id) === String(o.candidateId)) || null,
          position: null,
          emails: emails.filter((e) => String(e.offerId) === String(o.id)),
        })),
      ),
      create: jest.fn(async ({ data }: any) => {
        const o = { id: BigInt(offers.length + 1), ...data, emails: [] };
        offers.push(o);
        return o;
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const o = offers.find((x) => String(x.id) === String(where.id));
        Object.assign(o, data);
        return o;
      }),
    },
    recOfferEmail: {
      create: jest.fn(async ({ data }: any) => {
        const e = { id: BigInt(emails.length + 1), ...data };
        emails.push(e);
        return e;
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const e = emails.find((x) => String(x.id) === String(where.id));
        Object.assign(e, data);
        return e;
      }),
    },
    recStageAudit: { create: jest.fn(async ({ data }: any) => { audits.push(data); return data; }) },
    sysConfig: { findUnique: jest.fn(async () => configs[0]) },
    _state: { candidates, offers, emails, audits },
  };
}

function buildService(prisma: any) {
  const configService = { get: (k: string) => (k.startsWith('OFFER_SMTP') ? undefined : undefined) };
  return new OffersService(prisma, configService as any, new CandidateStageService(), crypto);
}

const hr = { id: 1n, role: 'HR', name: 'HR' } as any;

describe('OffersService（Offer 发放与结果记录）', () => {
  it('非 Offer 阶段候选人发放 Offer：拒绝（REQ-009.7）', async () => {
    const prisma = createFakePrisma();
    prisma._state.candidates.push({ id: 1n, currentStage: Stage.INTERVIEW, currentPositionId: 1n });
    const svc = buildService(prisma);
    await expect(svc.issue({ candidateId: 1, salaryRange: '20k' }, hr)).rejects.toThrow('仅 Offer 阶段的候选人可发放 Offer');
  });

  it('Offer 阶段发放：创建 Offer（已发放）+ 有邮箱则生成未发送邮件记录（REQ-013.1/018.1）', async () => {
    const prisma = createFakePrisma();
    prisma._state.candidates.push({
      id: 1n,
      currentStage: Stage.OFFER,
      currentPositionId: 1n,
      emailEncrypted: crypto.encrypt('candidate@example.com'),
    });
    const svc = buildService(prisma);
    const result: any = await svc.issue({ candidateId: 1, salaryRange: '20k-25k' }, hr);
    expect(result.status).toBe(OfferStatus.ISSUED);
    expect(prisma._state.emails.length).toBe(1);
    expect(prisma._state.emails[0].status).toBe('NOT_SENT');
    expect(prisma._state.emails[0].toEmail).toBe('candidate@example.com');
  });

  it('记录结果为拒绝：Offer 置为已拒绝，候选人流转放弃（旁路）并留痕（REQ-013.3）', async () => {
    const prisma = createFakePrisma();
    prisma._state.candidates.push({ id: 1n, currentStage: Stage.OFFER, currentPositionId: 1n });
    prisma._state.offers.push({ id: 1n, candidateId: 1n, positionId: 1n, status: OfferStatus.ISSUED });
    const svc = buildService(prisma);
    await svc.recordResult(1n, { result: 'REJECTED', remark: '候选人放弃' }, hr);
    expect(prisma._state.offers[0].status).toBe(OfferStatus.REJECTED);
    expect(prisma._state.candidates[0].currentStage).toBe(Stage.DROPPED);
    expect(prisma._state.audits.length).toBe(1);
  });

  it('候选人无邮箱：禁止发送 Offer 邮件（REQ-018.3）', async () => {
    const prisma = createFakePrisma();
    prisma._state.candidates.push({ id: 1n, currentStage: Stage.OFFER, currentPositionId: 1n, emailEncrypted: null });
    prisma._state.offers.push({ id: 1n, candidateId: 1n, positionId: 1n, status: OfferStatus.ISSUED });
    const svc = buildService(prisma);
    await expect(svc.sendEmail(1n, hr)).rejects.toThrow('候选人不具备邮箱');
  });

  it('SMTP 未配置：发送失败落 FAILED 并累计重试次数，可再次重试（REQ-018.4）', async () => {
    const prisma = createFakePrisma();
    prisma._state.candidates.push({ id: 1n, currentStage: Stage.OFFER, currentPositionId: 1n, emailEncrypted: crypto.encrypt('c@example.com') });
    const offer = { id: 1n, candidateId: 1n, positionId: 1n, status: OfferStatus.ISSUED };
    prisma._state.offers.push(offer);
    prisma._state.emails.push({ id: 1n, offerId: 1n, toEmail: 'c@example.com', status: 'NOT_SENT', retryCount: 0, lastError: null });
    const svc = buildService(prisma);
    const r = await svc.sendEmail(1n, hr);
    expect(r.status).toBe('FAILED');
    expect(prisma._state.emails[0].retryCount).toBe(1);
    expect(prisma._state.emails[0].status).toBe('FAILED');
    expect(prisma._state.emails[0].lastError).toContain('SMTP');
  });
});
