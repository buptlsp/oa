import { PositionsController } from './positions.controller';
import { PositionsService } from './positions.service';

describe('PositionsController（角色化职位列表访问）', () => {
  it('EMPLOYEE 指定 status=PUBLISHED：走 listPublishedForEmployee（只读发布中职位，REQ-006.3）', async () => {
    const service = {
      listPublishedForEmployee: jest.fn().mockResolvedValue([{ id: 1n, code: 'P1', name: '产品经理', status: 'PUBLISHED' }]),
      list: jest.fn(),
    };
    const controller = new PositionsController(service as any);
    const resp: any = await controller.list({ user: { role: 'EMPLOYEE' } } as any, 'PUBLISHED');
    expect(resp.code).toBe(0);
    expect(service.listPublishedForEmployee).toHaveBeenCalled();
    expect(service.list).not.toHaveBeenCalled();
  });

  it('EMPLOYEE 未指定 status（浏览全量/其他状态）：拒绝 403（最小化访问，REQ-015）', async () => {
    const service = { listPublishedForEmployee: jest.fn(), list: jest.fn() };
    const controller = new PositionsController(service as any);
    await expect(controller.list({ user: { role: 'EMPLOYEE' } } as any, undefined)).rejects.toThrow('仅可查看发布中职位');
    expect(service.listPublishedForEmployee).not.toHaveBeenCalled();
  });

  it('HR 请求职位列表：走全量 list 并透传状态筛选', async () => {
    const service = { listPublishedForEmployee: jest.fn(), list: jest.fn().mockResolvedValue([]) };
    const controller = new PositionsController(service as any);
    await controller.list({ user: { role: 'HR' } } as any, 'DRAFT');
    expect(service.list).toHaveBeenCalledWith('DRAFT');
    expect(service.listPublishedForEmployee).not.toHaveBeenCalled();
  });
});
