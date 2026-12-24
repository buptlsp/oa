import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { RolesGuard } from '../../common/security/roles.guard';
import { PositionsController } from './positions.controller';
import { PositionsService } from './positions.service';

/** 回归测试：E2E 反馈 P0 —— EMPLOYEE GET /api/positions 403 阻断员工内推 */
describe('PositionsController + RolesGuard（员工可读发布中职位，REQ-006.3/006.8/015）', () => {
  const mockService = {
    listPublishedForEmployee: jest.fn(),
    list: jest.fn(),
    create: jest.fn(),
  };

  async function build() {
    const moduleRef = await Test.createTestingModule({
      controllers: [PositionsController],
      providers: [{ provide: PositionsService, useValue: mockService }],
    }).compile();
    const controller = moduleRef.get(PositionsController);
    const guard = new RolesGuard(new Reflector());
    const ctxOf = (user: any, handler: string) =>
      ({
        getHandler: () => (controller as any)[handler],
        getClass: () => PositionsController,
        switchToHttp: () => ({ getRequest: () => ({ user }) }),
      }) as unknown as ExecutionContext;
    return { controller, guard, ctxOf };
  }

  beforeEach(() => jest.clearAllMocks());

  it('EMPLOYEE 访问 GET /positions：通过守卫（原 403），仅返回发布中职位', async () => {
    mockService.listPublishedForEmployee.mockResolvedValue([{ id: 1n, code: 'P1', name: '产品经理', status: 'PUBLISHED' }]);
    const { controller, guard, ctxOf } = await build();
    expect(guard.canActivate(ctxOf({ role: 'EMPLOYEE' }, 'list'))).toBe(true);
    const resp: any = await controller.list({ user: { role: 'EMPLOYEE' } } as any, 'PUBLISHED');
    expect(resp.code).toBe(0);
    expect(resp.data).toHaveLength(1);
    expect(resp.data[0].name).toBe('产品经理');
    expect(mockService.listPublishedForEmployee).toHaveBeenCalled();
    expect(mockService.list).not.toHaveBeenCalled();
  });

  it('EMPLOYEE 访问 GET /positions/:id（详情含轮次配置）：守卫拒绝', async () => {
    const { guard, ctxOf } = await build();
    expect(() => guard.canActivate(ctxOf({ role: 'EMPLOYEE' }, 'detail'))).toThrow();
  });

  it('EMPLOYEE 访问写接口（POST 创建职位）：守卫拒绝（写操作仍仅 ADMIN/HR）', async () => {
    const { guard, ctxOf } = await build();
    expect(() => guard.canActivate(ctxOf({ role: 'EMPLOYEE' }, 'create'))).toThrow();
  });

  it('HR 访问职位列表：通过守卫并透传状态筛选', async () => {
    mockService.list.mockResolvedValue([]);
    const { controller, guard, ctxOf } = await build();
    expect(guard.canActivate(ctxOf({ role: 'HR' }, 'list'))).toBe(true);
    await controller.list({ user: { role: 'HR' } } as any, 'DRAFT');
    expect(mockService.list).toHaveBeenCalledWith('DRAFT');
  });
});
