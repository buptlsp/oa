import { UsersService } from './users.service';

describe('UsersService（用户管理与角色调整）', () => {
  function build() {
    const users: any[] = [{ id: 1n, name: '张三', role: 'EMPLOYEE', status: 1 }];
    const prisma = {
      sysUser: {
        findMany: jest.fn(async ({ where }: any) => users.filter((u) => !where?.role || u.role === where.role)),
        findUnique: jest.fn(async ({ where }: any) => users.find((u) => String(u.id) === String(where.id)) || null),
        update: jest.fn(async ({ where, data }: any) => {
          const u = users.find((x) => String(x.id) === String(where.id));
          Object.assign(u, data);
          return u;
        }),
      },
    };
    return { svc: new UsersService(prisma as any), users };
  }

  it('管理员可将员工角色调整为 HR/面试官', async () => {
    const { svc, users } = build();
    await svc.updateRole(1n, 'INTERVIEWER');
    expect(users[0].role).toBe('INTERVIEWER');
    await svc.updateRole(1n, 'HR');
    expect(users[0].role).toBe('HR');
  });

  it('非法角色被拒绝', async () => {
    const { svc } = build();
    await expect(svc.updateRole(1n, 'SUPER')).rejects.toThrow('角色不合法');
  });
});
