/** 角色权限矩阵与最小化访问（REQ-015，服务端强制校验） */
const { test, expect } = require('@playwright/test');
const { loginAs } = require('../helpers/auth');

test.describe('权限矩阵（REQ-015）', () => {
  test('员工仅可访问员工内推，管理页返回无权限（前端 + 服务端 403）', async ({ browser }) => {
    const { page, context } = await loginAs(browser, 'EMPLOYEE');
    await page.goto('/positions');
    await expect(page.getByText('无权限访问')).toBeVisible();
    await page.goto('/resumes');
    await expect(page.getByText('无权限访问')).toBeVisible();
    // 员工内推页可访问
    await page.goto('/referral');
    await expect(page.getByText('员工内推上传（所有员工默认可内推）')).toBeVisible();
    // 服务端强制：403
    const resp1 = await context.request.get('/api/positions');
    expect(resp1.status()).toBe(403);
    const resp2 = await context.request.get('/api/candidates');
    expect(resp2.status()).toBe(403);
  });

  test('面试官仅可见我的面试，管理页返回无权限（服务端 403）', async ({ browser }) => {
    const { page, context } = await loginAs(browser, 'INTERVIEWER');
    await page.goto('/resumes');
    await expect(page.getByText('无权限访问')).toBeVisible();
    await page.goto('/myInterviews');
    await expect(page.getByText('反馈提交后不可自行撤回，仅管理员可回退（REQ-012）')).toBeVisible();
    const resp = await context.request.get('/api/candidates');
    expect(resp.status()).toBe(403);
  });

  test('HR 可见招聘管理全量菜单并可访问管理页（REQ-015.1）', async ({ browser }) => {
    const { page } = await loginAs(browser, 'HR');
    await page.goto('/positions');
    const menus = ['职位管理', '简历库', '待分配职位', '面试安排', 'Offer 管理', '邮件拉取记录'];
    for (const m of menus) {
      await expect(page.locator('.el-menu').getByText(m)).toBeVisible();
    }
    await expect(page.getByRole('button', { name: '新建职位' })).toBeVisible();
  });
});
