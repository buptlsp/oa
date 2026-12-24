/** 简历多渠道入库-核心：HR 批量上传 + AI 解析 + 手机号加密掩码 + 重复手机号合并（REQ-005/006/007/008/017） */
const { test, expect } = require('@playwright/test');
const { loginAs } = require('../helpers/auth');
const { api, apiUploadFile } = require('../helpers/api');
const { pickSelectInDialog, uploadFiles, expectMessage, rowWith } = require('../helpers/ui');
const { makeCode, makeName, makePhone } = require('../helpers/data');
const { generateResume } = require('../helpers/resume-gen');
const { query } = require('../helpers/db');
const { decrypt, hash } = require('../helpers/crypto');

test.describe('简历 HR 上传 / AI 解析 / 加密（REQ-005/006/008/017）', () => {
  test('HR 批量上传→AI 解析成功→掩码展示→数据库加密可反解', async ({ browser }) => {
    const { page, context } = await loginAs(browser, 'HR');
    const code = makeCode('POS');
    const name = makeName('后端开发');
    // 前置：发布中职位（API）
    const pos = await api(context, 'post', '/api/positions', {
      code, name, department: '技术部', headcount: 1, keywords: name,
      rounds: [{ roundNo: 1, roundName: '一面', interviewerUserIds: [] }],
    });
    await api(context, 'post', `/api/positions/${pos.id}/publish`);

    // 生成两份唯一简历（docx）
    const p1 = makePhone();
    const n1 = makeName('张三');
    const f1 = generateResume('/tmp/e2e-files/hr1.docx', { name: n1, phone: p1, email: `${n1}@test.com` });
    const p2 = makePhone();
    const n2 = makeName('李四');
    const f2 = generateResume('/tmp/e2e-files/hr2.docx', { name: n2, phone: p2, email: `${n2}@test.com` });

    // UI：批量上传 2 份（渠道=HR 上传，来源=BOSS直聘）
    await page.goto('/resumes');
    await page.getByRole('button', { name: 'HR 上传简历' }).click();
    await pickSelectInDialog(page, 'HR 上传简历（可一次多份）', 0, name);
    await pickSelectInDialog(page, 'HR 上传简历（可一次多份）', 1, 'BOSS直聘');
    await uploadFiles(page, [f1, f2]);
    await page.getByRole('button', { name: '上传入库' }).click();
    await expectMessage(page, '上传入库完成');

    // 简历库出现 2 个候选人：渠道=HR 上传、来源=BOSS直聘、掩码手机号、阶段=待筛选
    for (const n of [n1, n2]) {
      await page.getByPlaceholder('姓名 / 掩码手机号').fill(n);
      await page.getByRole('button', { name: '查询' }).click();
      const row = rowWith(page, n);
      await expect(row).toBeVisible();
      await expect(row.locator('text=HR 上传')).toBeVisible();
      await expect(row.locator('text=BOSS直聘')).toBeVisible();
      await expect(row.locator('text=待筛选')).toBeVisible();
      await expect(row.locator(`text=🔒 ${p1.slice(0, 3)}****${p1.slice(-4)}`).or(row.locator(`text=🔒 ${p2.slice(0, 3)}****${p2.slice(-4)}`))).toBeVisible();
    }

    // 候选人详情：结构化信息展示 + 掩码
    await page.getByPlaceholder('姓名 / 掩码手机号').fill(n1);
    await page.getByRole('button', { name: '查询' }).click();
    await rowWith(page, n1).click();
    await expect(page.getByText(`🔒 ${p1.slice(0, 3)}****${p1.slice(-4)}`)).toBeVisible();
    await expect(page.getByText('本科').first()).toBeVisible();
    await expect(page.getByText('测试大学').first()).toBeVisible();
    await expect(page.getByText('测试科技').first()).toBeVisible();
    await expect(page.locator('.el-card').filter({ hasText: '简历版本' }).locator('text=HR 上传')).toBeVisible();

    // 数据库校验：手机号密文非明文、可反解、HMAC 索引（REQ-008）
    const masked = `${p1.slice(0, 3)}****${p1.slice(-4)}`;
    const cands = await query('SELECT phone_encrypted, phone_hash, phone_masked FROM rec_candidate WHERE phone_masked = ?', [masked]);
    expect(cands.length).toBe(1);
    const c = cands[0];
    expect(c.phone_encrypted).toBeTruthy();
    expect(c.phone_encrypted).not.toBe(p1); // 明文不落库
    expect(decrypt(c.phone_encrypted)).toBe(p1); // 可反解
    expect(c.phone_hash).toBe(hash(p1)); // 确定性索引
    const versions = await query(
      "SELECT channel, source, parse_status FROM rec_resume_version WHERE candidate_id = (SELECT id FROM rec_candidate WHERE phone_masked = ?)",
      [masked],
    );
    expect(versions.length).toBe(1);
    expect(versions[0].channel).toBe('HR_UPLOAD');
    expect(versions[0].source).toBe('BOSS直聘');
    expect(versions[0].parse_status).toBe('SUCCESS');
  });

  test('重复手机号上传合并为同一档案并追加简历版本（REQ-007）', async ({ browser }) => {
    const { page, context } = await loginAs(browser, 'HR');
    const code = makeCode('POS');
    const name = makeName('后端开发');
    const pos = await api(context, 'post', '/api/positions', {
      code, name, department: '技术部', headcount: 1,
      rounds: [{ roundNo: 1, roundName: '一面', interviewerUserIds: [] }],
    });
    await api(context, 'post', `/api/positions/${pos.id}/publish`);

    const phone = makePhone();
    const n = makeName('陈一鸣');
    const fa = generateResume('/tmp/e2e-files/dup-a.docx', { name: n, phone, email: 'dup-a@test.com' });
    const fb = generateResume('/tmp/e2e-files/dup-b.docx', { name: n, phone, email: 'dup-b@test.com' });

    await apiUploadFile(context, fa, pos.id, '官网');
    const r1 = await apiUploadFile(context, fb, pos.id, '官网');
    expect(r1[0].merged).toBe(true); // 第二次上传命中既有手机号 → 合并

    const masked = `${phone.slice(0, 3)}****${phone.slice(-4)}`;
    const cands = await query('SELECT id, current_stage FROM rec_candidate WHERE phone_masked = ?', [masked]);
    expect(cands.length).toBe(1); // 同一手机号只有一个档案
    const versions = await query(
      'SELECT channel, source FROM rec_resume_version WHERE candidate_id = ? ORDER BY imported_at',
      [cands[0].id],
    );
    expect(versions.length).toBe(2); // 追加为新简历版本
    expect(versions.map((v) => v.source)).toEqual(['官网', '官网']);
    expect(cands[0].current_stage).toBe('PENDING_SCREEN'); // 阶段保留

    // UI 验证：详情页简历版本显示 2 条
    await page.goto(`/candidates/${cands[0].id}`);
    const versionCard = page.locator('.el-card').filter({ hasText: '简历版本（重复手机号合并为同一档案）' });
    await expect(versionCard.locator('.el-table__row').nth(1)).toBeVisible();
    await expect(versionCard.locator('text=HR 上传').first()).toBeVisible();
  });
});
