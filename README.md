# oa

OA 人事系统（Web · 飞书登录）——本期聚焦**招聘流程管理**：

- 简历多渠道入库：邮箱自动拉取（IMAP，rd@chuanyuapp.com @ 飞书 imap.feishu.cn:993）/ AI 解析 / HR 批量上传 / 员工内推
- 职位管理：草稿 / 发布中 / 已关闭，关闭后不再接收新简历，存量候选人继续流转
- 候选人管理：手机号唯一标识（AES-256-GCM 加密存储 + HMAC 索引去重 + 掩码展示），阶段流转（待筛选→初筛→面试→Offer→入职，旁路淘汰/放弃）全程留痕
- 面试安排与反馈：按职位轮次逐轮评分（1-5 可小数），反馈提交后不可自行撤回，仅管理员可回退
- Offer 发放与结果记录、Offer 邮件发送（有邮箱可发、失败可重试）

## 结构

- `backend/`：NestJS + Prisma + MySQL 8（`src/modules` 按业务域组织）
- `frontend/`：Vue 3 + Vite + Element Plus SPA
- `docker-compose.yml`：mysql + backend + frontend(nginx) 一键部署

## 快速开始

```bash
cp backend/.env.example .env   # 填入飞书/IMAP/SMTP/AI/密钥凭证
docker-compose up -d --build   # 访问 http://localhost:8080
```

详见 `docs/deploy.md` 与 `backend/`、`frontend/` README。

## 技术设计

接口契约、数据模型、状态机与权限矩阵见共享产物《技术设计规格书（Spec）》（招聘流程管理）。
