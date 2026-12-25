import { ImapMailPullerService } from './imap-mail-puller.service';

// imapflow 为 ESM-only 包（运行时动态 import），单测用 mock 替代
jest.mock('imapflow', () => ({
  ImapFlow: jest.fn().mockImplementation(() => ({
    connect: jest.fn().mockRejectedValue(new Error('AUTHENTICATE failed: 用户名或专用密码错误')),
    logout: jest.fn(),
  })),
}));

function createFakePrisma() {
  const tasks: any[] = [];
  return {
    recMailTask: {
      create: jest.fn(async ({ data }: any) => {
        const t = { id: 1n, ...data };
        tasks.push(t);
        return t;
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const t = tasks.find((x) => String(x.id) === String(where.id));
        Object.assign(t, data);
        return t;
      }),
    },
    _state: { tasks },
  };
}

function createFakeConfig() {
  return {
    get: (key: string) =>
      ({
        MAIL_IMAP_HOST: 'imap.feishu.cn',
        MAIL_IMAP_PORT: '993',
        MAIL_IMAP_USER: 'rd@chuanyuapp.com',
        MAIL_IMAP_PASSWORD: 'fake-password',
      } as any)[key],
  };
}

describe('ImapMailPullerService.pull（失败原因落库可观测）', () => {
  it('IMAP 连接/认证失败时任务标记 FAILED 并持久化 errorMessage', async () => {
    const prisma = createFakePrisma();
    const svc = new ImapMailPullerService(prisma as any, createFakeConfig() as any, {} as any);
    const result = await svc.pull();
    expect(result.taskId).toBe(1n);
    expect(prisma._state.tasks[0].status).toBe('FAILED');
    expect(prisma._state.tasks[0].errorMessage).toContain('AUTHENTICATE failed');
    expect(prisma._state.tasks[0].finishedAt).toBeInstanceOf(Date);
  });
});
