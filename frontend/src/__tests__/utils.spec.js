import { describe, it, expect } from 'vitest';
import { maskPhone, maskEmail } from '../utils/mask';
import { ROLE_MENUS, STAGE_LABELS } from '../utils/roleMenus';

describe('掩码工具（前端仅展示掩码）', () => {
  it('手机号掩码 138****1001', () => {
    expect(maskPhone('13810001001')).toBe('138****1001');
  });
  it('邮箱掩码保留前两位与域名', () => {
    expect(maskEmail('zhangsan@kookapp.cn')).toBe('zh***n@kookapp.cn');
  });
});

describe('角色菜单（对齐原型 ROLE_MENUS）', () => {
  it('面试官仅我的面试，员工仅员工内推（REQ-015.1）', () => {
    expect(ROLE_MENUS.INTERVIEWER).toEqual([['myInterviews', '我的面试']]);
    expect(ROLE_MENUS.EMPLOYEE).toEqual([['referral', '员工内推']]);
  });
  it('HR 与管理员可见招聘管理全量菜单', () => {
    for (const key of ['positions', 'resumes', 'unassigned', 'interviews', 'offers', 'mail']) {
      expect(ROLE_MENUS.HR.some((m) => m[0] === key)).toBe(true);
      expect(ROLE_MENUS.ADMIN.some((m) => m[0] === key)).toBe(true);
    }
  });
  it('阶段枚举完整（含待分配与旁路）', () => {
    expect(STAGE_LABELS.PENDING_ASSIGN).toBe('待分配职位');
    expect(STAGE_LABELS.REJECTED).toBe('淘汰');
    expect(STAGE_LABELS.DROPPED).toBe('放弃');
    expect(STAGE_LABELS.ONBOARDED).toBe('入职');
  });
});
