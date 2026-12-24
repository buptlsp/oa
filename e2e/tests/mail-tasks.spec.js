/** 邮件拉取任务（REQ-003/016）：失败可见、任务明细、重试入口（IMAP 凭证缺失场景） */
const { test, expect } = require('@playwright/test');
const { loginAs } = require('../helpers/auth');
const { rowWith, expectMessage } = require('../helpers/ui');
const { query } = require('../helpers/db');

test.describe('邮件拉取记录（REQ-003/016）', () => {
  test('立即拉取在 IMAP 未配置时任务失败可见（REQ-003.3/003.4）', async ({ browser }) => {
    const { page } = await loginAs(browser, 'HR');
    await page.goto('/mail');
    const before = await query('SELECT COUNT(*) AS c FROM rec_mail_task');
    await page.getByRole('button', { name: '立即拉取' }).click();
    await expectMessage(page, '拉取任务已执行');
    // 任务列表出现新任务且状态为失败（IMAP 未配置 → 失败可见，不静默）
    await page.locator('.el-table__row').first().waitFor({ state: 'visible' });
    await expect(page.locator('.el-table__row').first().locator('text=失败')).toBeVisible();
    const after = await query('SELECT COUNT(*) AS c FROM rec_mail_task');
    expect(Number(after[0].c)).toBe(Number(before[0].c) + 1);
    const latest = await query('SELECT status, fail_count FROM rec_mail_task ORDER BY id DESC LIMIT 1');
    expect(latest[0].status).toBe('FAILED');
    expect(Number(latest[0].fail_count)).toBeGreaterThanOrEqual(1);
  });

  test('失败明细可见并提供重试入口（REQ-016.1/016.2）', async ({ browser }) => {
    // 前置：预置一条含失败明细的任务（模拟附件下载失败）
    const now = new Date();
    const task = await query(
      "INSERT INTO rec_mail_task (started_at, finished_at, status, total_mails, success_count, fail_count, created_at) VALUES (?, ?, 'PARTIAL_FAILED', 1, 0, 1, ?)",
      [now, now, now],
    );
    const item = await query(
      `INSERT INTO rec_mail_task_item (mail_task_id, message_id, subject, from_addr, received_at, attachment_name, status, error_message, created_at, updated_at)
       VALUES (?, 'E2E-msg-1', '应聘后端开发工程师', 'candidate@test.com', ?, 'resume.docx', 'DOWNLOAD_FAILED', '模拟附件下载失败（IMAP 未配置）', ?, ?)`,
      [task.insertId, now, now, now],
    );

    const { page } = await loginAs(browser, 'HR');
    await page.goto('/mail');
    // 任务行（按时间倒序最新任务）
    const taskRow = page.locator('.el-table__row').nth(0);
    await expect(taskRow.locator('text=部分失败')).toBeVisible();
    await taskRow.getByRole('button', { name: '明细' }).click();
    const dialog = page.locator('.el-dialog:visible').filter({ hasText: '拉取任务明细' }).last();
    await expect(dialog.locator('text=应聘后端开发工程师')).toBeVisible();
    await expect(dialog.locator('text=下载失败').first()).toBeVisible();
    await expect(dialog.locator('text=模拟附件下载失败（IMAP 未配置）')).toBeVisible();
    // 重试入口可见（REQ-016.2）
    const retryBtn = dialog.getByRole('button', { name: '重试' });
    await expect(retryBtn).toBeVisible();
    await retryBtn.click();
    // IMAP 未配置 → 原邮件不可重新下载 → 失败原因可见、失败记录保留（REQ-016.3）
    await expectMessage(page, '原邮件已不在收件箱，无法重新下载');
    const itemRow = await query('SELECT status, retry_count, error_message FROM rec_mail_task_item WHERE id = ?', [item.insertId]);
    expect(Number(itemRow[0].retry_count)).toBeGreaterThanOrEqual(1);
    expect(itemRow[0].status).toBe('DOWNLOAD_FAILED');
    await expect(dialog.locator('text=下载失败').first()).toBeVisible();
  });
});
