import { RolesGuard } from './roles.guard';
import { BizException } from '../errors';

describe('RolesGuard（角色权限服务端强制校验，REQ-015.5）', () => {
  function buildGuard(required: string[]) {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(required),
    } as any;
    const guard = new RolesGuard(reflector);
    return guard;
  }

  function context(user: any) {
    return {
      getHandler: jest.fn(),
      getClass: jest.fn(),
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    } as any;
  }

  it('员工访问简历库接口（ADMIN/HR）：拒绝（REQ-015.2）', () => {
    const guard = buildGuard(['ADMIN', 'HR']);
    expect(() => guard.canActivate(context({ role: 'EMPLOYEE' }))).toThrow(BizException);
  });

  it('面试官访问管理接口：拒绝（REQ-015.3）', () => {
    const guard = buildGuard(['ADMIN', 'HR']);
    expect(() => guard.canActivate(context({ role: 'INTERVIEWER' }))).toThrow(BizException);
  });

  it('管理员/HR 访问管理接口：通过', () => {
    expect(buildGuard(['ADMIN', 'HR']).canActivate(context({ role: 'ADMIN' }))).toBe(true);
    expect(buildGuard(['ADMIN', 'HR']).canActivate(context({ role: 'HR' }))).toBe(true);
  });

  it('面试反馈回退仅管理员（REQ-015.4）', () => {
    expect(() => buildGuard(['ADMIN']).canActivate(context({ role: 'HR' }))).toThrow(BizException);
    expect(buildGuard(['ADMIN']).canActivate(context({ role: 'ADMIN' }))).toBe(true);
  });
});
