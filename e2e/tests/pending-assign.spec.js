/** 邮箱投递未匹配职位 → 待分配 → HR 指定发布中职位进入待筛选（REQ-004） */
const { test, expect } = require('@playwright/test');
const { loginAs } = require('../helpers/auth');
const { api } = require('../helpers/api');
const { pickSelectInDialog, expectMessage, rowWith } = require('../helpers/ui');
const { makeCode, makeName, makePhone } = require('../helpers/data');
const { query } = require('../helpers/db');

// 加密辅助（与后端一致）
const crypto = require('crypto');
const { loadEnv } = require('../helpers/env');
const env = loadEnv();
const KEY = Buffer.from(env.PHONE_MASTER_KEY, 'base64');
function enc(plain) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, ct]).toString('base64');
}
function hm(plain) {
  return crypto.createHmac('sha256', KEY).update(plain, 'utf8').digest('hex');
}

test.describe('待分配职位（REQ-004）', () => {
  test('邮箱投递未匹配简历在待分配入口展示，HR 指定职位后进入待筛选', async ({ browser }) => {
    // 前置：发布中职位 + 一条 channel=EMAIL、positionId=NULL 的候选人（模拟邮箱投递匹配失败）
    const hrCtx = (await loginAs(browser, 'HR')).context;
    const code = makeCode('POS');
    const posName = makeName('前端开发');
    const pos = await api(hrCtx, 'post', '/api/positions', {
      code, name: posName, department: '前端部', headcount: 1, keywords: posName,
      rounds: [{ roundNo: 1, roundName: '一面', interviewerUserIds: [] }],
    });
    await api(hrCtx, 'post', `/api/positions/${pos.id}/publish`);

    const phone = makePhone();
    const name = makeName('赵六');
    const masked = `${phone.slice(0, 3)}****${phone.slice(-4)}`;
    const now = new Date();
    const cand = await query(
      `INSERT INTO rec_candidate (name, phone_hash, phone_encrypted, phone_masked, current_stage, current_position_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'PENDING_ASSIGN', NULL, ?, ?)`,
      [name, hm(phone), enc(phone), masked, now, now],
    );
    const candId = cand.insertId;
    await query(
      `INSERT INTO rec_resume_version (candidate_id, channel, source, position_id, file_path, parse_status, dedup_key, imported_at, created_at, updated_at)
       VALUES (?, 'EMAIL', '邮箱投递', NULL, '/tmp/e2e/mock-email-resume.docx', 'SUCCESS', ?, ?, ?, ?)`,
      [candId, `E2E:EMAIL:mock-${phone}`, now, now, now],
    );
    await hrCtx.close();

    // UI：待分配页
    const { page } = await loginAs(browser, 'HR');
    await page.goto('/unassigned');
    const row = rowWith(page, name);
    await expect(row).toBeVisible();
    await expect(row.locator('text=邮箱投递').first()).toBeVisible(); // 渠道/来源（单元格各一）

    // 指定发布中职位 → 进入待筛选
    await row.getByRole('button', { name: '指定职位' }).click();
    await pickSelectInDialog(page, '指定发布中职位', 0, posName);
    await page.getByRole('button', { name: '指定并进入待筛选' }).click();
    await expectMessage(page, '已指定，进入待筛选');

    // 简历库验证：阶段=待筛选、职位=指定职位
    await page.goto('/resumes');
    await page.getByPlaceholder('姓名 / 掩码手机号').fill(name);
    await page.getByRole('button', { name: '查询' }).click();
    const r2 = rowWith(page, name);
    await expect(r2).toBeVisible();
    await expect(r2.locator('text=待筛选')).toBeVisible();
    await expect(r2.locator(`text=${posName}`)).toBeVisible();

    // 留痕：指定职位操作（ASSIGN_POSITION）
    const audits = await query(
      'SELECT action, from_stage, to_stage FROM rec_stage_audit WHERE candidate_id = ? ORDER BY created_at',
      [candId],
    );
    expect(audits.some((a) => a.action === 'ASSIGN_POSITION' && a.from_stage === 'PENDING_ASSIGN' && a.to_stage === 'PENDING_SCREEN')).toBe(true);
  });
});
