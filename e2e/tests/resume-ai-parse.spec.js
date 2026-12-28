/** 简历 AI 解析失败诊断与 parse_error 落库（本次变更：火山方舟运行态调用修复 + 配置告警可观测性）：
 * - AI 调用 HTTP 401 → parseStatus=FAILED + parse_error 落库（可诊断错误串）+ 详情页「失败原因」列可见
 * - 重新解析（reparse）：失败后恢复 → SUCCESS + parse_error 清空 + 有效手机号提取
 * - AI 超时（AI_PROVIDER_TIMEOUT_MS 配置化生效）→ parse_error 含超时标识
 * - 补录手机号（patchPhone）→ parse_error 清空
 *
 * 前置：本地 mock 方舟（e2e/mocks/ark-mock-server.js，127.0.0.1:13000），
 * 后端 .env 配置 AI_PROVIDER_BASE_URL=http://127.0.0.1:13000/api/v3、AI_PROVIDER_TIMEOUT_MS=3000。
 */
const { test, expect } = require('@playwright/test');
const { loginAs } = require('../helpers/auth');
const { api, apiUploadFile } = require('../helpers/api');
const { makeCode, makeName, makePhone } = require('../helpers/data');
const { generateResume } = require('../helpers/resume-gen');
const { query } = require('../helpers/db');

const ARK_MOCK = 'http://127.0.0.1:13000';

async function setArkMode(mode) {
  const resp = await fetch(`${ARK_MOCK}/__mode`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode }),
  });
  expect(resp.ok).toBe(true);
}

async function createPublishedPosition(context) {
  const code = makeCode('POS');
  const name = makeName('AI解析');
  const pos = await api(context, 'post', '/api/positions', {
    code, name, department: '技术部', headcount: 1, keywords: name,
    rounds: [{ roundNo: 1, roundName: '一面', interviewerUserIds: [] }],
  });
  await api(context, 'post', `/api/positions/${pos.id}/publish`);
  return pos;
}

test.describe('简历 AI 解析失败诊断 / parse_error 落库（本次变更）', () => {
  test.beforeEach(async () => {
    await setArkMode('ok');
  });

  // 用例结束恢复 ok 模式，避免污染后续用例（回归上传需 mock 成功响应）
  test.afterEach(async () => {
    await setArkMode('ok');
  });

  test('AI 调用 401 → parseStatus=FAILED + parse_error 落库（HTTP 401 诊断）+ 详情页失败原因可见', async ({ browser }) => {
    const { page, context } = await loginAs(browser, 'HR');
    const pos = await createPublishedPosition(context);

    await setArkMode('fail_401');
    const phone = makePhone();
    const n = makeName('解析失败');
    const file = generateResume('/tmp/e2e-files/ai-fail-401.docx', { name: n, phone, email: `${n}@test.com` });
    const r = await apiUploadFile(context, file, pos.id, 'BOSS直聘');
    expect(r[0].parseStatus).toBe('FAILED');
    expect(r[0].parseError).toContain('HTTP 401');

    // 解析失败（无有效手机号）时按 resumeVersionId 查询 parse_error 落库
    const rows = await query(
      'SELECT parse_status, parse_error FROM rec_resume_version WHERE id = ?',
      [r[0].resumeVersionId],
    );
    expect(rows.length).toBe(1);
    expect(rows[0].parse_status).toBe('FAILED');
    expect(rows[0].parse_error).toContain('HTTP 401');
    expect(rows[0].parse_error).toContain('AuthenticationError');

    // 候选人详情页：简历版本「失败原因」列展示可诊断错误串
    await page.goto(`/candidates/${r[0].candidateId}`);
    const versionCard = page.locator('.el-card').filter({ hasText: '简历版本' });
    await expect(versionCard.getByText('解析失败', { exact: true })).toBeVisible();
    // 「失败原因」列展示可诊断错误串（HTTP 状态 + Ark error.code/message）
    await expect(versionCard.getByText('火山方舟调用失败 HTTP 401')).toBeVisible();
    await expect(versionCard.getByText(/AuthenticationError/)).toBeVisible();
  });

  test('重新解析：401 失败 → 恢复后 reparse → SUCCESS + parse_error 清空 + 有效手机号提取', async ({ browser }) => {
    const { context } = await loginAs(browser, 'HR');
    const pos = await createPublishedPosition(context);

    await setArkMode('fail_401');
    const phone = makePhone();
    const n = makeName('重试成功');
    const file = generateResume('/tmp/e2e-files/ai-reparse.docx', { name: n, phone, email: `${n}@test.com` });
    const r1 = await apiUploadFile(context, file, pos.id, '官网');
    expect(r1[0].parseStatus).toBe('FAILED');
    const resumeId = r1[0].resumeVersionId;

    await setArkMode('ok');
    const r2 = await api(context, 'post', `/api/resumes/${resumeId}/reparse`);
    expect(r2.parseStatus).toBe('SUCCESS');
    expect(r2.parseError).toBeNull();

    const rows = await query(
      'SELECT parse_status, parse_error, phone_masked FROM rec_resume_version WHERE id = ?',
      [resumeId],
    );
    expect(rows[0].parse_status).toBe('SUCCESS');
    expect(rows[0].parse_error).toBeNull();
    expect(rows[0].phone_masked).toBe(`${phone.slice(0, 3)}****${phone.slice(-4)}`);
  });

  test('AI 超时（AI_PROVIDER_TIMEOUT_MS 配置化生效）→ parse_error 含超时标识', async ({ browser }) => {
    const { context } = await loginAs(browser, 'HR');
    const pos = await createPublishedPosition(context);

    const phone = makePhone();
    const n = makeName('超时简历');
    const file = generateResume('/tmp/e2e-files/ai-slow.docx', {
      name: n, phone, email: `${n}@test.com`, extraText: 'MOCK_SLOW',
    });
    const r = await apiUploadFile(context, file, pos.id, '官网');
    expect(r[0].parseStatus).toBe('FAILED');
    expect(r[0].parseError).toContain('超时');

    const rows = await query(
      'SELECT parse_status, parse_error FROM rec_resume_version WHERE id = ?',
      [r[0].resumeVersionId],
    );
    expect(rows.length).toBe(1);
    expect(rows[0].parse_status).toBe('FAILED');
    expect(rows[0].parse_error).toContain('超时');
  });

  test('补录手机号（patchPhone）→ parseStatus=SUCCESS + parse_error 清空 + 手机号三字段落库', async ({ browser }) => {
    const { context } = await loginAs(browser, 'HR');
    const pos = await createPublishedPosition(context);

    await setArkMode('fail_401');
    const phone = makePhone();
    const n = makeName('补录');
    const file = generateResume('/tmp/e2e-files/ai-patchphone.docx', { name: n, phone, email: `${n}@test.com` });
    const r1 = await apiUploadFile(context, file, pos.id, '官网');
    expect(r1[0].parseStatus).toBe('FAILED');
    const resumeId = r1[0].resumeVersionId;

    const p2 = makePhone();
    const r2 = await api(context, 'post', `/api/resumes/${resumeId}/patch-phone`, { phone: p2 });
    expect(r2.merged).toBe(false);

    const rows = await query(
      'SELECT parse_status, parse_error, phone_masked FROM rec_resume_version WHERE id = ?',
      [resumeId],
    );
    expect(rows[0].parse_status).toBe('SUCCESS');
    expect(rows[0].parse_error).toBeNull();
    expect(rows[0].phone_masked).toBe(`${p2.slice(0, 3)}****${p2.slice(-4)}`);
  });
});
