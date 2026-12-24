/** Offer 闭环（REQ-013/018）：发放→Offer 邮件发送→结果记录→接受流转入职 / 拒绝流转放弃；无邮箱禁发 */
const { test, expect } = require('@playwright/test');
const { loginAs } = require('../helpers/auth');
const { api, apiUploadFile } = require('../helpers/api');
const { pickSelectInDialog, confirmDialog, expectMessage, rowWith } = require('../helpers/ui');
const { makeCode, makeName, makePhone } = require('../helpers/data');
const { generateResume } = require('../helpers/resume-gen');
const { query } = require('../helpers/db');
const fs = require('fs');

async function setupOfferReadyCandidate(browser, context, { posId, name, phone, email }) {
  const file = generateResume('/tmp/e2e-files/offer.docx', { name, phone, email });
  const up = await apiUploadFile(context, file, posId, '官网');
  const candId = up[0].candidateId;
  const ivUser = (await query("SELECT id FROM sys_user WHERE role='INTERVIEWER' AND name='面试官甲'"))[0];
  const iv = await api(context, 'post', '/api/interviews', {
    candidateId: candId, roundNo: 1, interviewerUserId: Number(ivUser.id),
    scheduledAt: '2030-02-01T10:00:00.000Z', mode: 'ONLINE',
  });
  // 反馈只能由被安排的面试官提交（REQ-012）
  const ivCtx = (await loginAs(browser, 'INTERVIEWER')).context;
  await api(ivCtx, 'post', `/api/interviews/${iv.id}/feedback`, { score: 4, comment: '通过' });
  await ivCtx.close();
  await api(context, 'post', `/api/candidates/${candId}/stage`, { toStage: 'OFFER' });
  return candId;
}

test.describe('Offer 发放与结果（REQ-013/018）', () => {
  async function ivId() {
    return (await query("SELECT id FROM sys_user WHERE role='INTERVIEWER' AND name='面试官甲'"))[0].id;
  }
  test('发放 Offer→发送 Offer 邮件（SMTP 成功）→记录接受→流转入职', async ({ browser }) => {
    const hrCtx = (await loginAs(browser, 'HR')).context;
    const code = makeCode('POS');
    const posName = makeName('资深后端');
    const pos = await api(hrCtx, 'post', '/api/positions', {
      code, name: posName, department: '技术部', headcount: 1,
      rounds: [{ roundNo: 1, roundName: '一面', interviewerUserIds: [Number(await ivId())] }],
    });
    await api(hrCtx, 'post', `/api/positions/${pos.id}/publish`);
    const phone = makePhone();
    const n = makeName('周八');
    const candId = await setupOfferReadyCandidate(browser, hrCtx, { posId: pos.id, name: n, phone, email: `${n}@test.com` });
    await hrCtx.close();

    const { page, context } = await loginAs(browser, 'HR');
    // 候选人为 Offer 阶段（前置已流转）
    await page.goto(`/candidates/${candId}`);
    await expect(page.locator('.toolbar').locator('text=Offer')).toBeVisible();

    // 发放 Offer
    await page.getByRole('button', { name: '发放 Offer' }).click();
    await page.locator('.el-dialog:visible').filter({ hasText: '发放 Offer' }).last().locator('input').fill('20k-25k');
    await page.getByRole('button', { name: '发放', exact: true }).click();
    await expectMessage(page, 'Offer 已发放');
    await expect(page.locator('.el-card').filter({ hasText: 'Offer' }).locator('text=ISSUED')).toBeVisible();
    await expect(page.locator('.el-card').filter({ hasText: 'Offer' }).locator('text=未发送')).toBeVisible();

    // 发送 Offer 邮件（REQ-018，mock SMTP）
    await page.locator('.el-card').filter({ hasText: 'Offer' }).getByRole('button', { name: '发送', exact: true }).click();
    await expectMessage(page, '发送完成');
    await expect(page.locator('.el-card').filter({ hasText: 'Offer' }).locator('text=已发送')).toBeVisible();
    const smtpLog = fs.readFileSync('/home/gem/.agentnative/deploy/mocks/smtp-received.log', 'utf8');
    expect(smtpLog).toContain('MESSAGE RECEIVED');

    // 记录结果：接受（REQ-013.2）→ 允许流转入职
    await page.locator('.el-card').filter({ hasText: 'Offer' }).getByRole('button', { name: '记录结果' }).click();
    const resultDialog = page.locator('.el-dialog:visible').filter({ hasText: '记录 Offer 结果' }).last();
    await resultDialog.locator('.el-radio', { hasText: '接受' }).click();
    await resultDialog.getByRole('button', { name: '保存' }).click();
    await expectMessage(page, '结果已记录');
    await expect(page.locator('.el-card').filter({ hasText: 'Offer' }).locator('text=ACCEPTED')).toBeVisible();

    // 流转入职（OFFER→ONBOARDED，需 Offer 已接受）
    await page.getByRole('button', { name: '流转至 入职' }).click();
    await confirmDialog(page);
    await expectMessage(page, '流转成功');
    await expect(page.locator('.toolbar').locator('text=入职')).toBeVisible();
    await expect(page.getByText('入职为招聘流程终点')).toBeVisible();

    const stage = (await query('SELECT current_stage FROM rec_candidate WHERE id = ?', [candId]))[0].current_stage;
    expect(stage).toBe('ONBOARDED');
  });

  test('记录拒绝→候选人流转放弃（旁路）；无邮箱候选人禁发 Offer 邮件', async ({ browser }) => {
    const hrCtx = (await loginAs(browser, 'HR')).context;
    const code = makeCode('POS');
    const posName = makeName('测试开发');
    const pos = await api(hrCtx, 'post', '/api/positions', {
      code, name: posName, department: '质量部', headcount: 1,
      rounds: [{ roundNo: 1, roundName: '一面', interviewerUserIds: [Number(await ivId())] }],
    });
    await api(hrCtx, 'post', `/api/positions/${pos.id}/publish`);

    // 有邮箱候选人：拒绝 → 放弃旁路
    const n1 = makeName('吴九');
    const cand1 = await setupOfferReadyCandidate(browser, hrCtx, { posId: pos.id, name: n1, phone: makePhone(), email: `${n1}@test.com` });
    await api(hrCtx, 'post', '/api/offers', { candidateId: cand1, salaryRange: '18k-22k' });

    // 无邮箱候选人（简历不含邮箱 → 解析 email=null）
    const n2 = makeName('冯十');
    const f2 = generateResume('/tmp/e2e-files/no-email.docx', { name: n2, phone: makePhone(), email: null });
    const up2 = await apiUploadFile(hrCtx, f2, pos.id, '官网');
    const cand2 = up2[0].candidateId;
    const ivUser = (await query("SELECT id FROM sys_user WHERE role='INTERVIEWER' AND name='面试官甲'"))[0];
    const iv2 = await api(hrCtx, 'post', '/api/interviews', {
      candidateId: cand2, roundNo: 1, interviewerUserId: Number(ivUser.id),
      scheduledAt: '2030-02-01T10:00:00.000Z', mode: 'ONLINE',
    });
    const ivCtx2 = (await loginAs(browser, 'INTERVIEWER')).context;
    await api(ivCtx2, 'post', `/api/interviews/${iv2.id}/feedback`, { score: 4, comment: '通过' });
    await ivCtx2.close();
    await api(hrCtx, 'post', `/api/candidates/${cand2}/stage`, { toStage: 'OFFER' });
    const offer2 = await api(hrCtx, 'post', '/api/offers', { candidateId: cand2, salaryRange: '15k-18k' });
    // 无邮箱 → 不生成 Offer 邮件记录
    const emailRows = await query('SELECT id FROM rec_offer_email WHERE offer_id = ?', [offer2.id]);
    expect(emailRows.length).toBe(0);
    await hrCtx.close();

    const { page } = await loginAs(browser, 'HR');
    // 无邮箱候选人在 Offer 管理页显示“不可发送”（REQ-018.3）
    await page.goto('/offers');
    const row2 = rowWith(page, n2);
    await expect(row2).toBeVisible();
    await expect(row2.locator('text=候选人无邮箱，不可发送')).toBeVisible();

    // 拒绝路径（UI）：Offer 管理页记录拒绝
    const row1 = rowWith(page, n1);
    await expect(row1).toBeVisible();
    await row1.getByRole('button', { name: '记录结果' }).click();
    const dlg = page.locator('.el-dialog:visible').filter({ hasText: '记录 Offer 结果' }).last();
    await dlg.locator('.el-radio', { hasText: '拒绝' }).click();
    await dlg.locator('.el-form-item').filter({ hasText: '备注' }).locator('input').fill('候选人薪资预期不匹配');
    await dlg.getByRole('button', { name: '保存' }).click();
    await expectMessage(page, '结果已记录');
    await expect(rowWith(page, n1).locator('text=已拒绝')).toBeVisible();

    // 候选人流转放弃（旁路）
    const stage1 = (await query('SELECT current_stage FROM rec_candidate WHERE id = ?', [cand1]))[0].current_stage;
    expect(stage1).toBe('DROPPED');
    await page.goto(`/candidates/${cand1}`);
    await expect(page.locator('.toolbar').locator('text=放弃')).toBeVisible();
    const audit = (await query(
      "SELECT remark FROM rec_stage_audit WHERE candidate_id = ? AND to_stage = 'DROPPED' ORDER BY created_at DESC LIMIT 1",
      [cand1],
    ))[0];
    expect(audit.remark).toContain('Offer 被拒绝');
  });
});
