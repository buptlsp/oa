# 部署说明（OA 人事系统-招聘流程管理）

## 1. 前置条件

- Docker + Docker Compose（MySQL 8 / Node 22 / Nginx 镜像）
- 外部凭证（部署时通过环境变量注入，不落代码库）：
  - 飞书自建应用：`FEISHU_APP_ID / FEISHU_APP_SECRET / FEISHU_REDIRECT_URI`
  - IMAP：`MAIL_IMAP_HOST / PORT / USER / PASSWORD`（rd@chuanyuapp.com @ imap.feishu.cn:993 收件箱只读权限；专用密码仅部署环境配置）
  - SMTP：`OFFER_SMTP_HOST / PORT / USER / PASSWORD`（仅发信权限）
  - AI 解析（OpenAI 兼容）：`AI_PROVIDER_BASE_URL / API_KEY / MODEL`
  - 密钥：`PHONE_MASTER_KEY`（`openssl rand -base64 32`，AES-256-GCM/HMAC 主密钥）、`JWT_SECRET`

## 2. 启动

```bash
# 准备 .env（示例见 backend/.env.example）
cp .env.example .env   # 填入上述凭证
docker-compose up -d --build
```

- backend 容器启动时自动执行 `prisma migrate deploy` 首次建库建表（含 `sys_config` 初始数据见 prisma/seed.ts）。
- 访问 `http://localhost:8080`，飞书登录（回调地址需与飞书应用配置一致）。

## 3. 验证清单（对照 Spec §6）

1. 飞书登录 → 首次登录自动建档（默认员工），管理员在「用户管理」调整角色。
2. 职位：草稿 → 发布 → 关闭；关闭后邮箱匹配/内推不可指向该职位。
3. 邮箱拉取：配置 IMAP 后等待 cron（默认每 5 分钟）或调用 `POST /api/mail-tasks/run`；失败明细在「邮件拉取记录」页可见可重试（幂等）。
4. 简历：HR 批量上传 / 员工内推（渠道与内推人正确）；AI 解析手机号 → 加密存储 + 掩码展示；解析失败可补录/重试。
5. 面试：按职位轮次安排（面试官限该轮集合）→ 面试官「我的面试」提交 1-5 评分 → 全部轮次达标才可流转 Offer → 管理员可回退反馈。
6. Offer：发放 → 有邮箱可发送 Offer 邮件（失败可重试）→ 记录结果 → 接受后流转入职。
7. AI 解析启动告警与方舟直测（验收标准 3/2 前置）：
   ```bash
   # 启动期配置告警应可见（占位符/缺失时输出 warn，就绪时输出 [config] AI 简历解析配置已就绪）
   journalctl -u oa-backend | grep '\[config\]' | tail -10
   # curl 直测方舟端点，隔离应用层因素，定位精确错误（401/403=Key 无效；404/400=Model/接入点无效；超时=慢模型）
   KEY=$(grep '^AI_PROVIDER_API_KEY=' /opt/oa/backend/.env | cut -d= -f2)
   MODEL=$(grep '^AI_PROVIDER_MODEL=' /opt/oa/backend/.env | cut -d= -f2)
   curl -sS -m 35 -w '\nHTTP %{http_code} in %{time_total}s\n' \
     https://ark.cn-beijing.volces.com/api/v3/chat/completions \
     -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
     -d "{\"model\":\"$MODEL\",\"messages\":[{\"role\":\"user\",\"content\":\"hi\"}],\"max_tokens\":8}"
   # 解析失败原因查询（修复后 parse_error 落库）
   mysql -e "SELECT id, candidate_id, channel, parse_status, parse_error, imported_at FROM oa.rec_resume_version WHERE parse_status='FAILED' ORDER BY imported_at DESC LIMIT 20;"
   ```

## 4. 灰度与回滚

- 灰度按功能维度：登录 → 职位 → 简历入库 → 面试 → Offer 邮件，逐步开放；观察邮件拉取任务记录与日志。
- 回滚：`docker-compose` 指定上一版本镜像 tag 重新部署（前后端同版本回滚，避免契约不一致）；新表随版本保留不删。
- 测试环境如需清理数据：按 `prisma/schema.prisma` 依赖顺序 DROP 表（非默认操作）。

## 5. 数据与密钥

- 简历附件落盘 `oa-resume-storage` 卷（`/data/oa/resumes`）。
- `PHONE_MASTER_KEY` 轮换：本期不做自动轮换（R5）；生产建议 KMS 管理 + 版本化密钥与存量重加密脚本。
