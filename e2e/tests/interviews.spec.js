/** 面试闭环（REQ-011/012）：按轮次安排（面试官∈该轮集合）→ 候选人自动流转面试阶段 → 反馈提交（评分）→ 不可自撤回 → 管理员回退 */
const { test, expect } = require('@playwright/test');
const { loginAs } = require('../helpers/auth');
const { api, apiUploadFile } = require('../helpers/api');
const { pickSelectInDialog, fillDateTime, confirmDialog, expectMessage, rowWith } = require('../helpers/ui');
const { makeCode, makeName, makePhone } = require('../helpers/data');
const { generateResume } = require('../helpers/resume-gen');
const { query } = require('../helpers/db');

test.describe('面试安排与反馈（REQ-011/012）', () => {
  test('安排面试（轮次1/面试官甲）→自动流转面试阶段→面试官提交反馈→不可撤回→管理员回退', async ({ browser }) => {
    // 前置：发布职位（第1轮面试官=面试官甲）+ 候选人在待筛选（HR 上传）
    const hrCtx = (await loginAs(browser, 'HR')).context;
    const ivUser = (await query("SELECT id FROM sys_user WHERE role='INTERVIEWER' AND name='面试官甲'"))[0];
    const code = makeCode('POS');
    const posName = makeName('Java工程师');
    const pos = await api(hrCtx, 'post', '/api/positions', {
      code, name: posName, department: '技术部', headcount: 1,
      rounds: [{ roundNo: 1, roundName: '一面', interviewerUserIds: [Number(ivUser.id)] }],
    });
    await api(hrCtx, 'post', `/api/positions/${pos.id}/publish`);
    const phone = makePhone();
    const n = makeName('孙七');
    const file = generateResume('/tmp/e2e-files/iv.docx', { name: n, phone, email: `${n}@test.com` });
    const up = await apiUploadFile(hrCtx, file, pos.id, '官网');
    const candId = up[0].candidateId;
    await hrCtx.close();

    // HR 安排面试（UI）
    const hr = await loginAs(browser, 'HR');
    const page = hr.page;
    await page.goto('/interviews');
    await page.getByRole('button', { name: '安排面试' }).click();
    await pickSelectInDialog(page, '安排面试', 0, n);          // 候选人
    await pickSelectInDialog(page, '安排面试', 1, '第 1 轮（一面）'); // 轮次
    await pickSelectInDialog(page, '安排面试', 2, '面试官甲');  // 面试官（∈该轮集合）
    await fillDateTime(page, '2030-01-01 10:00:00');
    await page.getByRole('button', { name: '安排', exact: true }).click();
    await expectMessage(page, '面试安排成功');

    // 安排列表出现该面试（待反馈）
    const ivRow = rowWith(page, n);
    await expect(ivRow).toBeVisible();
    await expect(ivRow.locator('text=第 1 轮（一面）')).toBeVisible();
    await expect(ivRow.locator('text=待反馈')).toBeVisible();

    // 候选人自动流转至面试阶段并留痕（REQ-011.2）
    const cands = await query('SELECT current_stage FROM rec_candidate WHERE id = ?', [candId]);
    expect(cands[0].current_stage).toBe('INTERVIEW');
    const audits = await query('SELECT from_stage, to_stage FROM rec_stage_audit WHERE candidate_id = ? ORDER BY created_at', [candId]);
    expect(audits.map((a) => `${a.from_stage}->${a.to_stage}`)).toContain('PENDING_SCREEN->INTERVIEW');

    // 面试官“我的面试”可见（REQ-011.3）并提交反馈（评分 3.5）
    const iv = await loginAs(browser, 'INTERVIEWER');
    await iv.page.goto('/myInterviews');
    const mineRow = rowWith(iv.page, n);
    await expect(mineRow).toBeVisible();
    await expect(mineRow.locator('text=待反馈')).toBeVisible();
    await mineRow.getByRole('button', { name: '提交反馈' }).click();
    const fbDialog = iv.page.locator('.el-dialog:visible').filter({ hasText: '提交面试反馈' }).last();
    await fbDialog.locator('.el-input-number input').fill('3.5');
    await fbDialog.locator('textarea').fill('技术能力达标，沟通良好');
    await fbDialog.getByRole('button', { name: '提交', exact: true }).click();
    await confirmDialog(iv.page);
    await expectMessage(iv.page, '反馈已提交');
    await expect(rowWith(iv.page, n).locator('text=已提交 3.5 分')).toBeVisible();
    await expect(rowWith(iv.page, n).locator('text=不可撤回')).toBeVisible();

    // 服务端强制：重复提交反馈被拒（REQ-012.2 不可自撤回）
    const interviewRows = await query('SELECT id FROM rec_interview WHERE candidate_id = ?', [candId]);
    const interviewId = interviewRows[0].id;
    const again = await iv.context.request.post(`/api/interviews/${interviewId}/feedback`, { data: { score: 4, comment: '重复提交' } });
    expect([400, 422, 403].includes(again.status())).toBe(true);
    await iv.context.close();

    // 管理员回退反馈（REQ-012.3）→ 恢复待反馈 + 审计
    const admin = await loginAs(browser, 'ADMIN');
    await admin.page.goto('/interviews');
    const adminRow = rowWith(admin.page, n);
    await expect(adminRow.locator('text=已反馈 3.5 分')).toBeVisible();
    await adminRow.getByRole('button', { name: '回退反馈' }).click();
    await confirmDialog(admin.page, '确定');
    await expectMessage(admin.page, '已回退');
    await expect(rowWith(admin.page, n).locator('text=待反馈（已回退）')).toBeVisible();

    const fbRows = await query('SELECT reverted_by, reverted_at FROM rec_interview_feedback WHERE interview_id = ?', [interviewId]);
    expect(fbRows[0].reverted_by).toBeTruthy();
    expect(fbRows[0].reverted_at).toBeTruthy();
    const revertAudits = await query(
      "SELECT action FROM rec_stage_audit WHERE candidate_id = ? AND action = 'REVERT_FEEDBACK'",
      [candId],
    );
    expect(revertAudits.length).toBe(1);
  });
});
