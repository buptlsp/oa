/** 候选人阶段流转：严格逐级、旁路复活、流转留痕（REQ-009/010） */
const { test, expect } = require('@playwright/test');
const { loginAs } = require('../helpers/auth');
const { api, apiUploadFile } = require('../helpers/api');
const { confirmDialog, expectMessage, rowWith } = require('../helpers/ui');
const { makeCode, makeName, makePhone } = require('../helpers/data');
const { generateResume } = require('../helpers/resume-gen');
const { query } = require('../helpers/db');

test.describe('候选人阶段流转（REQ-009/010）', () => {
  test('待筛选→初筛→面试 严格逐级，禁止跳级，淘汰旁路可复活，全程留痕', async ({ browser }) => {
    const { page, context, user } = await loginAs(browser, 'HR');
    const code = makeCode('POS');
    const name = makeName('后端开发');
    const pos = await api(context, 'post', '/api/positions', {
      code, name, department: '技术部', headcount: 1,
      rounds: [{ roundNo: 1, roundName: '一面', interviewerUserIds: [] }],
    });
    await api(context, 'post', `/api/positions/${pos.id}/publish`);

    const phone = makePhone();
    const n = makeName('郑晓琳');
    const file = generateResume('/tmp/e2e-files/stage.docx', { name: n, phone, email: `${n}@test.com` });
    const up = await apiUploadFile(context, file, pos.id, '官网');
    const candId = up[0].candidateId;

    await page.goto(`/candidates/${candId}`);
    await expect(page.locator('.toolbar').locator('text=待筛选')).toBeVisible();

    // 待筛选阶段仅显示“流转至 初筛”，不允许跳级（UI 不展示 Offer 按钮）
    await expect(page.getByRole('button', { name: '流转至 初筛' })).toBeVisible();
    await expect(page.getByRole('button', { name: '流转至 Offer' })).toHaveCount(0);

    // 服务端强制：待筛选直接流转 Offer → 422 状态机拒绝（REQ-009.2）
    const badResp = await context.request.post(`/api/candidates/${candId}/stage`, { data: { toStage: 'OFFER' } });
    expect(badResp.status()).toBe(422);

    // 流转至初筛
    await page.getByRole('button', { name: '流转至 初筛' }).click();
    await confirmDialog(page);
    await expectMessage(page, '流转成功');
    await expect(page.locator('.toolbar').locator('text=初筛')).toBeVisible();

    // 流转至面试
    await page.getByRole('button', { name: '流转至 面试' }).click();
    await confirmDialog(page);
    await expectMessage(page, '流转成功');
    await expect(page.locator('.toolbar').locator('text=面试')).toBeVisible();

    // 淘汰（旁路）→ 旁路复活按钮出现
    await page.getByRole('button', { name: '淘汰', exact: true }).click();
    await confirmDialog(page);
    await expect(page.locator('.toolbar').locator('text=淘汰')).toBeVisible();
    await expect(page.getByRole('button', { name: '转 Offer（旁路复活）' })).toBeVisible();
    await expect(page.getByRole('button', { name: '继续面试（旁路复活）' })).toBeVisible();

    // 旁路复活：继续面试（REQ-009.4）
    await page.getByRole('button', { name: '继续面试（旁路复活）' }).click();
    await confirmDialog(page);
    await expect(page.locator('.toolbar').locator('text=面试')).toBeVisible();

    // 留痕完整性：操作人/前后阶段（REQ-010.1）
    const audits = await query(
      'SELECT from_stage, to_stage, operator_user_id FROM rec_stage_audit WHERE candidate_id = ? ORDER BY created_at',
      [candId],
    );
    const transitions = audits.map((a) => `${a.from_stage}->${a.to_stage}`);
    expect(transitions).toContain('PENDING_SCREEN->INITIAL_SCREEN');
    expect(transitions).toContain('INITIAL_SCREEN->INTERVIEW');
    expect(transitions).toContain('INTERVIEW->REJECTED');
    expect(transitions).toContain('REJECTED->INTERVIEW');
    for (const a of audits) expect(String(a.operator_user_id)).toBe(String(user.id));

    // UI 时间线展示
    const timeline = page.locator('.el-timeline-item');
    await expect(timeline.first()).toBeVisible();
    await expect(page.getByText(/待筛选 → 初筛/).first()).toBeVisible();
  });
});
