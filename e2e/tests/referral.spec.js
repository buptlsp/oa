/** 员工内推上传（REQ-006.2/006.3/006.4/006.8/015）：
 * 预期：渠道=员工内推、记录内推人、来源=内推、员工不可见简历库。
 * 现状：员工无法加载发布中职位列表（GET /api/positions 仅 ADMIN/HR），内推表单无职位可选 → 流程被阻断（业务缺陷）。 */
const { test, expect } = require('@playwright/test');
const { loginAs } = require('../helpers/auth');
const { api } = require('../helpers/api');
const { pickSelectInCard, uploadFiles, rowWith } = require('../helpers/ui');
const { makeCode, makeName, makePhone } = require('../helpers/data');
const { generateResume } = require('../helpers/resume-gen');
const { query } = require('../helpers/db');

test.describe('员工内推（REQ-006/015）', () => {
  test('员工选择发布中职位上传简历→内推记录正确（渠道/内推人/来源）', async ({ browser }) => {
    // 前置：HR 创建并发布职位
    const hrCtx = (await loginAs(browser, 'HR')).context;
    const code = makeCode('POS');
    const name = makeName('产品经理');
    const pos = await api(hrCtx, 'post', '/api/positions', {
      code, name, department: '产品部', headcount: 2,
      rounds: [{ roundNo: 1, roundName: '一面', interviewerUserIds: [] }],
    });
    await api(hrCtx, 'post', `/api/positions/${pos.id}/publish`);
    await hrCtx.close();

    // 员工登录
    const { page, context, user } = await loginAs(browser, 'EMPLOYEE');

    // 缺陷证据 1（REQ-006.3）：员工应能获取发布中职位以选择投递职位，实际 403
    const posResp = await context.request.get('/api/positions?status=PUBLISHED');
    expect(posResp.status(), '员工获取发布中职位列表应成功（否则内推表单无职位可选）').toBe(200);

    // 员工内推页：投递职位下拉应为空以外的发布中职位选项
    await page.goto('/referral');
    await expect(page.getByText('员工内推上传（所有员工默认可内推）')).toBeVisible();

    const phone = makePhone();
    const n = makeName('王五');
    const file = generateResume('/tmp/e2e-files/referral.docx', { name: n, phone, email: `${n}@test.com` });
    // 缺陷证据 2：职位下拉无选项，无法完成内推上传（REQ-006.2/006.8 被阻断）
    await pickSelectInCard(page, '员工内推上传（所有员工默认可内推）', 0, name);

    await uploadFiles(page, file);
    await page.getByRole('button', { name: '提交内推' }).click();
    await expect(rowWith(page, n)).toBeVisible();

    // 若流程可达，校验渠道/内推人/来源（当前因 403 不可达）
    const masked = `${phone.slice(0, 3)}****${phone.slice(-4)}`;
    const rows = await query(
      `SELECT rv.channel, rv.source, rv.referrer_user_id FROM rec_resume_version rv
       JOIN rec_candidate c ON c.id = rv.candidate_id WHERE c.phone_masked = ?`,
      [masked],
    );
    expect(rows.length).toBe(1);
    expect(rows[0].channel).toBe('EMPLOYEE_REFERRAL');
    expect(rows[0].source).toBe('内推');
    expect(String(rows[0].referrer_user_id)).toBe(String(user.id));

    // 员工不可见简历库（REQ-006.4）：服务端 403（此条为预期行为）
    const resp = await context.request.get('/api/candidates');
    expect(resp.status()).toBe(403);
  });
});
