import { PositionsService } from './positions.service';

function createFakePrisma() {
  const positions: any[] = [];
  const rounds: any[] = [];
  const roundInterviewers: any[] = [];
  return {
    sysUser: { count: jest.fn(async ({ where }: any) => (where?.id?.in?.length as number) || 1) },
    recPosition: {
      findUnique: jest.fn(async ({ where }: any) => positions.find((p) => String(p.id) === String(where.id)) || null),
      findMany: jest.fn(async ({ where }: any) => positions.filter((p) => !where?.status || p.status === where.status)),
      create: jest.fn(async ({ data }: any) => {
        const p = { id: BigInt(positions.length + 1), ...data };
        positions.push(p);
        return p;
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const p = positions.find((x) => String(x.id) === String(where.id));
        Object.assign(p, data);
        return p;
      }),
    },
    recPositionRound: {
      deleteMany: jest.fn(async () => {}),
      create: jest.fn(async ({ data }: any) => {
        const r = { id: BigInt(rounds.length + 1), ...data, interviewers: [] };
        rounds.push(r);
        return r;
      }),
      findMany: jest.fn(async () => rounds),
    },
    recPositionRoundInterviewer: {
      createMany: jest.fn(async ({ data }: any) => {
        data.forEach((d: any) => roundInterviewers.push(d));
      }),
    },
    _state: { positions, rounds, roundInterviewers },
  };
}

function buildService(prisma: any) {
  return new PositionsService(prisma);
}

const hr = { id: 1n, role: 'HR', name: 'HR' } as any;

describe('PositionsService（职位管理与轮次配置）', () => {
  it('创建职位（草稿）并配置轮次与每轮可选面试官（REQ-001.6）', async () => {
    const prisma = createFakePrisma();
    const svc = buildService(prisma);
    const result = await svc.create(
      {
        code: 'FE-001',
        name: '前端开发工程师',
        department: '研发部',
        headcount: 2,
        rounds: [
          { roundNo: 1, roundName: '一面', interviewerUserIds: [5, 6] },
          { roundNo: 2, roundName: '二面', interviewerUserIds: [7] },
        ],
      },
      hr,
    );
    expect(result.status).toBe('DRAFT');
    expect(prisma._state.rounds.length).toBe(2);
    expect(prisma._state.roundInterviewers.length).toBe(3);
  });

  it('轮次超过 5 轮或编号不连续：拒绝', async () => {
    const prisma = createFakePrisma();
    const svc = buildService(prisma);
    await expect(
      svc.create({ code: 'X1', name: 'X', rounds: [1, 2, 3, 4, 5, 6].map((roundNo) => ({ roundNo })) }, hr),
    ).rejects.toThrow('最多 5 轮');
    await expect(svc.create({ code: 'X2', name: 'X', rounds: [{ roundNo: 1 }, { roundNo: 3 }] }, hr)).rejects.toThrow('缺少第 2 轮');
  });

  it('草稿 → 发布 → 关闭 状态机（REQ-001.2/001.3）', async () => {
    const prisma = createFakePrisma();
    prisma._state.positions.push({ id: 1n, code: 'P1', name: '后端', status: 'DRAFT' });
    const svc = buildService(prisma);
    const published = await svc.publish(1n);
    expect(published.status).toBe('PUBLISHED');
    expect(published.publishedAt).toBeDefined();
    await expect(svc.publish(1n)).rejects.toThrow('仅草稿状态的职位可发布');
    const closed = await svc.close(1n);
    expect(closed.status).toBe('CLOSED');
    expect(closed.closedAt).toBeDefined();
  });

  it('发布中/已关闭职位不可编辑（保留匹配与留痕一致性）', async () => {
    const prisma = createFakePrisma();
    prisma._state.positions.push({ id: 1n, code: 'P1', name: '后端', status: 'PUBLISHED' });
    const svc = buildService(prisma);
    await expect(svc.update(1n, { name: '改名' })).rejects.toThrow('仅草稿状态的职位可编辑');
  });
});

describe('PositionsService.listPublishedForEmployee（员工只读发布中职位，REQ-006.3/006.8）', () => {
  it('仅返回发布中职位，且不含轮次/面试官配置（最小字段）', async () => {
    const prisma = createFakePrisma();
    prisma._state.positions.push({ id: 1n, code: 'P1', name: '后端', status: 'DRAFT' });
    prisma._state.positions.push({ id: 2n, code: 'P2', name: '产品经理', status: 'PUBLISHED' });
    prisma._state.positions.push({ id: 3n, code: 'P3', name: '前端', status: 'CLOSED' });
    const svc = buildService(prisma);
    const rows = await svc.listPublishedForEmployee();
    expect(rows).toHaveLength(1);
    expect(rows[0].name).toBe('产品经理');
    expect(rows[0].status).toBe('PUBLISHED');
    expect(rows[0]).not.toHaveProperty('rounds');
    expect(rows[0]).not.toHaveProperty('keywords');
  });
});
