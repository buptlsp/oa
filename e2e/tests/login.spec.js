/** 登录：登录页渲染与飞书 OAuth 凭证缺失提示（REQ-014） */
const { test, expect } = require('@playwright/test');
const { expectMessage } = require('../helpers/ui');

test.describe('登录（REQ-014）', () => {
  test('登录页正常渲染，飞书登录在凭证缺失时给出明确失败提示', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'OA 人事系统' })).toBeVisible();
    await expect(page.getByText('招聘流程管理')).toBeVisible();
    const btn = page.getByRole('button', { name: '飞书登录' });
    await expect(btn).toBeVisible();
    await btn.click();
    await expectMessage(page, '获取飞书登录链接失败，请检查服务配置');
  });

  test('未登录访问受保护页面跳转登录页', async ({ page }) => {
    await page.goto('/positions');
    await expect(page.getByRole('heading', { name: 'OA 人事系统' })).toBeVisible();
  });
});
