-- 简历 AI 解析失败原因落库：rec_resume_version.parse_error 持久化精确错误串（火山方舟运行态调用修复）
ALTER TABLE `rec_resume_version` ADD COLUMN `parse_error` VARCHAR(512) NULL;
