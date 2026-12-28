# 招聘流程管理 E2E 测试（Playwright）

覆盖本次变更（buptlsp/oa `feat/recruitment-process-management-yyek`）实际影响功能范围：

| 用例文件 | 覆盖需求 |
|---|---|
| login.spec.js | REQ-014 登录页渲染、飞书 OAuth 凭证缺失提示、未登录拦截 |
| positions.spec.js | REQ-001/002 职位草稿/发布/关闭/轮次配置/状态筛选；关闭后停收新简历 |
| resumes-upload.spec.js | REQ-005/006/007/008/017 HR 批量上传、AI 解析、手机号加密掩码可反解、重复手机号合并 |
| resume-ai-parse.spec.js | 本次变更：AI 调用失败（HTTP 401/404）→ parseStatus=FAILED + parse_error 落库（可诊断错误串）+ 详情页「失败原因」列；重新解析成功清空 parse_error；AI 超时（AI_PROVIDER_TIMEOUT_MS 配置化）→ parse_error 含超时标识；补录手机号后 parse_error 清空 |
| referral.spec.js | REQ-006/015 员工内推（渠道/内推人/来源）、员工不可见简历库 |
| pending-assign.spec.js | REQ-004 邮箱投递未匹配→待分配→指定职位进入待筛选 |
| candidate-stage.spec.js | REQ-009/010 严格逐级、禁止跳级、旁路复活、流转留痕 |
| interviews.spec.js | REQ-011/012 面试安排（面试官∈该轮集合）、自动流转、反馈评分、不可撤回、管理员回退+审计 |
| offers.spec.js | REQ-013/018 Offer 发放/邮件发送/接受入职、拒绝放弃旁路、无邮箱禁发 |
| mail-tasks.spec.js | REQ-003/016 拉取失败可见、失败明细、重试入口（IMAP 凭证缺失场景） |
| permissions.spec.js | REQ-015 角色权限矩阵（前端无权限页 + 服务端 403） |

## 运行前提

- 测试环境入口：`http://127.0.0.1:8081`（前端 + `/api` 反代后端 3000，MySQL 3306）
- 系统浏览器：chromium/chrome（通过 `PLAYWRIGHT_CHROMIUM_PATH` 或系统探测自动选择）
- 测试用户：`sys_user` 需存在 ADMIN/HR/INTERVIEWER/EMPLOYEE 各一名（`e2e 数据初始化` 见测试报告）
- 外部依赖 mock（本次变更新增仓库内脚本，见 `e2e/mocks/`）：
  - AI 解析 mock：`node e2e/mocks/ark-mock-server.js`（127.0.0.1:13000，OpenAI 兼容；支持故障注入 MOCK_FAIL_401 / MOCK_FAIL_404 / MOCK_SLOW 与 `/__mode` 全局模式切换）
  - SMTP mock：`node e2e/mocks/smtp-mock-server.js`（127.0.0.1:1465，记录到 smtp-received.log）
- 后端 `.env` 测试配置：`AI_PROVIDER_BASE_URL=http://127.0.0.1:13000/api/v3`、`AI_PROVIDER_API_KEY=test-key-1234567890`、`AI_PROVIDER_TIMEOUT_MS=3000`（超时用例依赖）
- 飞书 OAuth / IMAP 凭证未配置（与部署记录一致）：飞书登录、真实邮箱拉取为受限项，登录态以服务端签发的等价 JWT Cookie 注入

## 运行

```bash
cd e2e && npm i && npx playwright test
# 仅本次变更影响范围的最小用例集合：
npx playwright test tests/resume-ai-parse.spec.js tests/resumes-upload.spec.js tests/referral.spec.js tests/mail-tasks.spec.js tests/candidate-stage.spec.js
```

报告：`e2e/playwright-report/index.html`（HTML）+ `e2e/test-results/results.json`。
