/** Element Plus 组件交互辅助 */
const { expect } = require('@playwright/test');

/** 在指定弹窗内按索引点击 el-select 并选择选项（候选/轮次/面试官等） */
async function pickSelectInDialog(page, dialogTitle, index, optionText) {
  const dialog = page.locator('.el-dialog:visible').filter({ hasText: dialogTitle }).last();
  const select = dialog.locator('.el-select').nth(index);
  await select.click();
  const dropdown = page.locator('.el-select-dropdown:visible').first();
  const option = dropdown.locator('.el-select-dropdown__item', { hasText: optionText }).first();
  await expect(option).toBeVisible({ timeout: 8000 });
  await option.click();
}

/** 在弹窗内多选 el-select 中勾选多个选项（如可选面试官） */
async function pickSelectMultipleInDialog(page, dialogTitle, optionTexts) {
  const dialog = page.locator('.el-dialog:visible').filter({ hasText: dialogTitle }).last();
  const select = dialog.locator('.round-row .el-select').first();
  await select.click();
  const dropdown = page.locator('.el-select-dropdown:visible').first();
  for (const t of optionTexts) {
    const option = dropdown.locator('.el-select-dropdown__item', { hasText: t }).first();
    await expect(option).toBeVisible({ timeout: 8000 });
    await option.click();
  }
  await page.keyboard.press('Escape');
  await page.locator('.el-select-dropdown:visible').first().waitFor({ state: 'hidden' }).catch(() => {});
}

/** 填充弹窗内 el-form-item（按 label 的 for 属性精确定位输入框） */
async function fillFormItem(page, dialogTitle, labelText, value) {
  const dialog = page.locator('.el-dialog:visible').filter({ hasText: dialogTitle }).last();
  const label = dialog.locator('label.el-form-item__label', { hasText: labelText }).first();
  const forId = await label.getAttribute('for');
  if (!forId) throw new Error(`表单项「${labelText}」缺少 for 关联`);
  await dialog.locator(`#${forId}`).fill(value);
}

/** 填充 el-date-picker（datetime） */
async function fillDateTime(page, value) {
  const input = page.locator('.el-date-editor input').first();
  await input.click();
  await input.fill(value);
  await input.press('Enter');
}

/** 上传文件 */
async function uploadFiles(page, filePaths) {
  await page.setInputFiles('input[type="file"]', Array.isArray(filePaths) ? filePaths : [filePaths]);
}

/** 点击 ElMessageBox 确认按钮，并等待浮层关闭避免遮挡后续操作 */
async function confirmDialog(page, buttonText = '确定') {
  const btn = page.locator('.el-message-box__btns button', { hasText: buttonText }).first();
  await expect(btn).toBeVisible({ timeout: 8000 });
  await btn.click();
  await page.locator('.el-overlay-message-box, .el-overlay.is-message-box').first().waitFor({ state: 'hidden' }).catch(() => {});
}

/** 断言 ElMessage 提示出现 */
async function expectMessage(page, text) {
  const msg = page.locator('.el-message:visible').filter({ hasText: text }).first();
  await expect(msg).toBeVisible({ timeout: 8000 });
}

/** 在表格中定位包含指定文本的行 */
function rowWith(page, text) {
  return page.locator('.el-table__row').filter({ hasText: text }).first();
}

module.exports = { pickSelectInDialog, pickSelectInCard, pickSelectMultipleInDialog, fillFormItem, fillDateTime, uploadFiles, confirmDialog, expectMessage, rowWith };

/** 在 el-card 容器内按索引点击 el-select 并选择选项（如员工内推页） */
async function pickSelectInCard(page, cardTitle, index, optionText) {
  const card = page.locator('.el-card:visible').filter({ hasText: cardTitle }).last();
  const select = card.locator('.el-select').nth(index);
  await select.click();
  const dropdown = page.locator('.el-select-dropdown:visible').first();
  const option = dropdown.locator('.el-select-dropdown__item', { hasText: optionText }).first();
  await expect(option).toBeVisible({ timeout: 8000 });
  await option.click();
}
