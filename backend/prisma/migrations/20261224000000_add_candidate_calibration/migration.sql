-- 候选人字段校准：简历库手动编辑/校准 AI 提取信息（REQ-007/008）
ALTER TABLE `rec_candidate` ADD COLUMN `calibration_status` VARCHAR(20) NOT NULL DEFAULT 'PENDING';

CREATE TABLE `rec_candidate_field_log` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `candidate_id` BIGINT NOT NULL,
  `operator_user_id` BIGINT NULL,
  `field_name` VARCHAR(64) NOT NULL,
  `before_value` TEXT NULL,
  `after_value` TEXT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  INDEX `rec_candidate_field_log_candidate_id_idx` (`candidate_id`),
  CONSTRAINT `rec_candidate_field_log_candidate_id_fkey` FOREIGN KEY (`candidate_id`) REFERENCES `rec_candidate`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `rec_candidate_field_log_operator_user_id_fkey` FOREIGN KEY (`operator_user_id`) REFERENCES `sys_user`(`id`) ON DELETE SET NULL ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
