import { MailTaskService } from './mail-task.service';
import { MailItemStatus } from './imap-mail-puller.service';

const hr = { id: 1n, role: 'HR', name: 'HR' } as any;

function createFakePrisma() {
  const items: any[] = [];
  return {
    recMailTaskItem: {
      findUnique: jest.fn(async ({ where }: any) => items.find((it) => String(it.id) === String(where.id)) || null),
      update: jest.fn(async ({ where, data }: any) => {
        const it = items.find((x) => String(x.id) === String(where.id));
        for (const k of Object.keys(data)) {
          if (data[k] && typeof data[k] === 'object' && 'increment' in data[k]) {
            it[k] = (it[k] || 0) + data[k].increment;
          } else {
            it[k] = data[k];
          }
        }
        return it;
      }),
    },
    _state: { items },
  };
}

describe('MailTaskService（拉取失败可见与重试幂等）', () => {
  it('已成功的记录不可重试', async () => {
    const prisma = createFakePrisma();
    prisma._state.items.push({ id: 1n, mailTaskId: 1n, status: MailItemStatus.SUCCESS, messageId: 'm1' });
    const svc = new MailTaskService(prisma as any, {} as any, {} as any);
    await expect(svc.retryItem(1n, 1n, hr)).rejects.toThrow('无需重试');
  });

  it('按 Message-ID 重新拉取并导入成功（幂等 dedup_key 防重复建简历）', async () => {
    const prisma = createFakePrisma();
    prisma._state.items.push({ id: 1n, mailTaskId: 1n, status: MailItemStatus.PARSE_FAILED, messageId: 'm1', resumeVersionId: null });
    const importResume = jest.fn().mockResolvedValue({
      duplicated: false,
      resumeVersionId: 99n,
      candidateId: 1n,
      merged: false,
      parseStatus: 'SUCCESS',
      positionId: 1n,
    });
    const puller = {
      fetchByMessageId: jest.fn().mockResolvedValue({
        messageId: 'm1',
        subject: '应聘',
        fromAddr: 'a@x.com',
        receivedAt: new Date(),
        bodyText: '',
        attachments: [{ filename: 'r.pdf', content: Buffer.from('x') }],
      }),
    };
    const svc = new MailTaskService(prisma as any, puller as any, { importResume } as any);
    const r = await svc.retryItem(1n, 1n, hr);
    expect(r.status).toBe(MailItemStatus.SUCCESS);
    expect(importResume).toHaveBeenCalledWith(expect.objectContaining({ dedupKey: 'EMAIL:m1:r.pdf' }));
    expect(prisma._state.items[0].retryCount).toBe(1);
    expect(prisma._state.items[0].resumeVersionId).toBe(99n);
  });

  it('原邮件已不在收件箱且无简历可回退重解析：保持失败并提示', async () => {
    const prisma = createFakePrisma();
    prisma._state.items.push({ id: 1n, mailTaskId: 1n, status: MailItemStatus.DOWNLOAD_FAILED, messageId: 'm2', resumeVersionId: null });
    const puller = { fetchByMessageId: jest.fn().mockResolvedValue(null) };
    const svc = new MailTaskService(prisma as any, puller as any, {} as any);
    await expect(svc.retryItem(1n, 1n, hr)).rejects.toThrow('原邮件已不在收件箱');
    expect(prisma._state.items[0].status).toBe(MailItemStatus.DOWNLOAD_FAILED);
  });

  it('原邮件缺失但存在简历：回退为重新解析（REQ-016.2 兜底）', async () => {
    const prisma = createFakePrisma();
    prisma._state.items.push({ id: 1n, mailTaskId: 1n, status: MailItemStatus.PARSE_FAILED, messageId: 'm3', resumeVersionId: 5n });
    const puller = { fetchByMessageId: jest.fn().mockResolvedValue(null) };
    const reparse = jest.fn().mockResolvedValue({ candidateId: 5n, merged: false, parseStatus: 'SUCCESS', parseError: null });
    const svc = new MailTaskService(prisma as any, puller as any, { reparse } as any);
    const r = await svc.retryItem(1n, 1n, hr);
    expect(r.status).toBe(MailItemStatus.SUCCESS);
    expect(reparse).toHaveBeenCalledWith(5n, hr);
  });
});
