/** 登录态辅助：为指定角色创建带 oa_token Cookie 的浏览器上下文（飞书 OAuth 凭证未配置，直接签发等价 JWT） */
const jwt = require('jsonwebtoken');
const { loadEnv } = require('./env');
const { query } = require('./db');

const env = loadEnv();
const SECRET = env.JWT_SECRET;

const ROLES = { ADMIN: 'ADMIN', HR: 'HR', INTERVIEWER: 'INTERVIEWER', EMPLOYEE: 'EMPLOYEE' };

async function getUserByRole(role) {
  const rows = await query('SELECT id, name, role, feishu_union_id FROM sys_user WHERE role = ? AND status = 1 ORDER BY id LIMIT 1', [role]);
  if (!rows.length) throw new Error(`未找到角色 ${role} 的测试用户，请先执行数据初始化`);
  return rows[0];
}

function signToken(user) {
  return jwt.sign(
    { sub: String(user.id), role: user.role, name: user.name, feishuUnionId: user.feishu_union_id },
    SECRET,
    { expiresIn: '2h' },
  );
}

async function newContext(browser, role) {
  const user = await getUserByRole(role);
  const token = signToken(user);
  const context = await browser.newContext({ baseURL: 'http://127.0.0.1:8081' });
  await context.addCookies([
    { name: 'oa_token', value: token, url: 'http://127.0.0.1:8081', httpOnly: true, sameSite: 'Lax' },
  ]);
  return { context, user };
}

async function loginAs(browser, role) {
  const { context, user } = await newContext(browser, role);
  const page = await context.newPage();
  return { page, context, user };
}

module.exports = { loginAs, newContext, signToken, getUserByRole, ROLES };
