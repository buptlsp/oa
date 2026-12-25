-- 邮件拉取任务失败原因落库：失败原因在「邮件拉取记录」页可观测（邮箱拉取失败缺陷修复）
ALTER TABLE `rec_mail_task` ADD COLUMN `error_message` VARCHAR(512) NULL;
