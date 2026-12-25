/**
 * 火山方舟（OpenAI 兼容）Mock 服务 —— E2E 测试配套
 * 监听 127.0.0.1:13000，路径 POST /api/v3/chat/completions（对应 AI_PROVIDER_BASE_URL=http://127.0.0.1:13000/api/v3）
 *
 * 故障注入（用于验证 parse_error 可诊断错误串）：
 * - 请求体 user content 含 `MOCK_FAIL_401` → HTTP 401 + Ark 标准错误体 AuthenticationError
 * - 请求体 user content 含 `MOCK_FAIL_404` → HTTP 404 + Ark 标准错误体 ModelNotFound
 * - 请求体 user content 含 `MOCK_SLOW` → 延迟 MOCK_SLOW_MS（默认 6000ms），模拟慢模型触发客户端超时
 * - Authorization 头非 `Bearer <ARK_MOCK_API_KEY>`（默认 test-key-1234567890）→ HTTP 401 InvalidApiKey
 * - 全局故障模式（POST /__mode {"mode":"ok"|"fail_401"|"fail_404"}）→ 所有请求按该模式返回
 * - 其它请求 → 200，从 user content 提取姓名/电话/邮箱并返回结构化 JSON
 *
 * 控制接口（供测试用例切换故障）：
 * - GET  /__status → {mode, requestCount}
 * - POST /__mode   {"mode":"ok"} 等
 */
const http = require('http');

const PORT = Number(process.env.ARK_MOCK_PORT || 13000);
const API_KEY = process.env.ARK_MOCK_API_KEY || 'test-key-1234567890';
const SLOW_MS = Number(process.env.ARK_MOCK_SLOW_MS || 6000);

let mode = 'ok';
let requestCount = 0;

function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) });
  res.end(payload);
}

function parseBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => (data += c));
    req.on('end', () => {
      try { resolve(JSON.parse(data)); } catch (e) { resolve(null); }
    });
  });
}

function extractFromText(text) {
  const name = (text.match(/姓名[：:]\s*([^\n\r]+)/) || [])[1] || '测试候选人';
  const phone = (text.match(/1[3-9]\d{9}/) || [])[0] || null;
  const email = (text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/) || [])[0] || null;
  return {
    name: name.trim(),
    phone,
    email,
    age: 28,
    highest_education: '本科',
    education_experiences: [{ school: '测试大学', degree: '本科', major: '计算机科学', start_date: '2016-09', end_date: '2020-06' }],
    work_experiences: [{ company: '测试科技', title: '后端工程师', start_date: '2020-07', end_date: null, description: '负责后端服务开发' }],
  };
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/__status') {
    return sendJson(res, 200, { mode, requestCount });
  }
  if (req.method === 'POST' && req.url === '/__mode') {
    const body = await parseBody(req);
    if (body && ['ok', 'fail_401', 'fail_404'].includes(body.mode)) {
      mode = body.mode;
      return sendJson(res, 200, { mode, requestCount });
    }
    return sendJson(res, 400, { error: { code: 'BadMode', message: 'mode must be ok|fail_401|fail_404' } });
  }
  if (req.method === 'POST' && req.url === '/api/v3/chat/completions') {
    requestCount += 1;
    const body = await parseBody(req);

    // API Key 校验
    const auth = req.headers.authorization || '';
    if (auth !== `Bearer ${API_KEY}`) {
      return sendJson(res, 401, { error: { code: 'InvalidApiKey', message: 'Invalid API key provided' } });
    }

    const userContent = (body && body.messages && body.messages.find((m) => m.role === 'user') || {}).content || '';

    // 故障注入：显式标记优先于全局模式
    if (userContent.includes('MOCK_FAIL_401') || mode === 'fail_401') {
      return sendJson(res, 401, { error: { code: 'AuthenticationError', message: 'Invalid API key provided' } });
    }
    if (userContent.includes('MOCK_FAIL_404') || mode === 'fail_404') {
      return sendJson(res, 404, { error: { code: 'ModelNotFound', message: `The model '${body && body.model}' does not exist` } });
    }
    if (userContent.includes('MOCK_SLOW')) {
      await new Promise((r) => setTimeout(r, SLOW_MS));
    }

    const parsed = extractFromText(userContent);
    return sendJson(res, 200, {
      id: 'chatcmpl-mock',
      object: 'chat.completion',
      model: body && body.model,
      choices: [{ index: 0, message: { role: 'assistant', content: JSON.stringify(parsed) }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 10, completion_tokens: 30, total_tokens: 40 },
    });
  }
  return sendJson(res, 404, { error: { code: 'NotFound', message: `No route for ${req.method} ${req.url}` } });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[ark-mock] listening on http://127.0.0.1:${PORT} (mode=${mode}, slow_ms=${SLOW_MS})`);
});
