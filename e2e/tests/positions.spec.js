/** 职位管理（REQ-001/002）：创建草稿→配置轮次→发布→关闭→状态筛选；关闭后不可作为投递目标 */
const { test, expect } = require('@playwright/test');
const { loginAs } = require('../helpers/auth');
const { pickSelectInDialog, pickSelectMultipleInDialog, fillFormItem, confirmDialog, expectMessage, rowWith } = require('../helpers/ui');
const { makeCode, makeName } = require('../helpers/data');

test.describe('职位管理（REQ-001/002）', () => {
  test('HR 创建草稿职位（含面试轮次与可选面试官）→发布→关闭→状态筛选', async ({ browser }) => {
    const { page, context } = await loginAs(browser, 'HR');
    const code = makeCode('POS');
    const name = makeName('后端开发');

    await page.goto('/positions');
    await page.getByRole('button', { name: '新建职位' }).click();
    await fillFormItem(page, '新建职位', '职位编号', code);
    await fillFormItem(page, '新建职位', '职位名称', name);
    await fillFormItem(page, '新建职位', '部门', '技术部');
    await fillFormItem(page, '新建职位', '职位描述', 'E2E 测试职位');
    // 轮次 1 配置面试官
    const dialog = page.locator('.el-dialog:visible').filter({ hasText: '新建职位' }).last();
    await dialog.locator('.round-row input').first().fill('一面');
    await pickSelectMultipleInDialog(page, '新建职位', ['面试官甲']);
    await page.getByRole('button', { name: '保存' }).click();
    await expectMessage(page, '保存成功');

    // 列表出现草稿职位
    const row = rowWith(page, code);
    await expect(row).toBeVisible();
    await expect(row.locator('text=草稿')).toBeVisible();

    // 发布
    await row.getByRole('button', { name: '发布' }).click();
    await confirmDialog(page);
    await expectMessage(page, '已发布');
    await expect(rowWith(page, code).locator('text=发布中')).toBeVisible();

    // 状态筛选：发布中
    await page.locator('.el-radio-button').filter({ hasText: '发布中' }).click();
    await expect(rowWith(page, code)).toBeVisible();
    await page.locator('.el-radio-button').filter({ hasText: '全部' }).click();

    // 关闭
    await rowWith(page, code).getByRole('button', { name: '关闭' }).click();
    await confirmDialog(page);
    await expectMessage(page, '已关闭');
    await expect(rowWith(page, code).locator('text=已关闭')).toBeVisible();

    // 服务端校验：关闭后不可作为上传投递职位（REQ-002.1）
    const posList = await (await context.request.get('/api/positions?status=CLOSED')).json();
    const closed = posList.data.find((p) => p.code === code);
    expect(closed).toBeTruthy();
    const uploadResp = await context.request.post('/api/resumes/upload', {
      multipart: { positionId: String(closed.id) },
    });
    expect(uploadResp.status()).toBe(400);
    const pubList = await (await context.request.get('/api/positions?status=PUBLISHED')).json();
    expect(pubList.data.find((p) => p.code === code)).toBeFalsy();
  });
});
