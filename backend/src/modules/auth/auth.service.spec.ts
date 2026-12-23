import { AuthService } from './auth.service';
import { Role } from '../../common/security/roles.guard';

describe('AuthService（飞书登录与身份映射）', () => {
  function build() {
    const users: any[] = [];
    const prisma = {
      sysUser: {
        findUnique: jest.fn(async ({ where }: any) =>
          users.find((u) => (where.feishuUnionId ? u.feishuUnionId === where.feishuUnionId : String(u.id) === String(where.id))) || null,
        ),
        create: jest.fn(async ({ data }: any) => {
          const u = { id: 1n, ...data };
          users.push(u);
          return u;
        }),
      },
    };
    const feishu = {
      getUserInfoByCode: jest.fn().mockResolvedValue({ unionId: 'u-001', openId: 'o-001', name: '张三' }),
    };
    const jwtService = {
      signAsync: jest.fn().mockResolvedValue('signed-token'),
    };
    const configService = { get: (k: string) => (k === 'FRONTEND_URL' ? 'http://localhost:5173' : k === 'JWT_EXPIRE_HOURS' ? '2' : undefined) };
    const res: any = {
      req: { cookies: { oa_state: 'state-123' } },
      cookie: jest.fn(),
      redirect: jest.fn(),
      clearCookie: jest.fn(),
    };
    const svc = new AuthService(prisma as any, feishu as any, jwtService as any, configService as any);
    return { svc, prisma, feishu, res, users };
  }

  it('首次登录自动建档，默认角色=员工（REQ-014.2/006.8）', async () => {
    const { svc, res, users, feishu } = build();
    await svc.handleCallback('code-1', 'state-123', res);
    expect(feishu.getUserInfoByCode).toHaveBeenCalledWith('code-1');
    expect(users).toHaveLength(1);
    expect(users[0].role).toBe(Role.EMPLOYEE);
    expect(users[0].feishuUnionId).toBe('u-001');
    expect(res.cookie).toHaveBeenCalled();
    expect(res.redirect).toHaveBeenCalledWith('http://localhost:5173');
  });

  it('state 校验失败：拒绝登录（防 CSRF）', async () => {
    const { svc, res } = build();
    await expect(svc.handleCallback('code-1', 'wrong-state', res)).rejects.toThrow('state 校验失败');
    expect(res.cookie).not.toHaveBeenCalled();
  });

  it('既有用户登录：复用身份并加载角色菜单', async () => {
    const { svc, prisma, users } = build();
    users.push({ id: 9n, feishuUnionId: 'u-001', name: '张三', role: Role.HR, status: 1 });
    const me = await svc.me({ id: 9n, role: Role.HR, name: '张三', feishuUnionId: 'u-001' } as any);
    expect(me.user.role).toBe(Role.HR);
    expect(me.menus.some((m: [string, string]) => m[0] === 'positions')).toBe(true);
  });

  it('停用账号：拒绝进入（REQ-014.3）', async () => {
    const { svc, prisma, users } = build();
    users.push({ id: 9n, feishuUnionId: 'u-001', name: '张三', role: Role.EMPLOYEE, status: 0 });
    await expect(svc.me({ id: 9n, role: Role.EMPLOYEE, name: '张三', feishuUnionId: 'u-001' } as any)).rejects.toThrow('停用');
  });
});
