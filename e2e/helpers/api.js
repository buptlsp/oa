/** 后端 API 辅助：测试前置数据准备（登录态 Cookie 复用） */
const fs = require('fs');
const path = require('path');

async function api(context, method, url, body) {
  const opts = body !== undefined ? { data: body } : {};
  const resp = await context.request[method](url, opts);
  let json = null;
  try { json = await resp.json(); } catch (e) { /* ignore */ }
  if (resp.status() >= 400) {
    throw new Error(`${method.toUpperCase()} ${url} -> ${resp.status()} ${json ? JSON.stringify(json) : resp.statusText()}`);
  }
  return json ? json.data : null;
}

async function apiUploadFile(context, filePath, positionId, source) {
  const buffer = fs.readFileSync(filePath);
  const payload = {
    files: { name: 'resume.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer },
    positionId: String(positionId),
  };
  if (source) payload.source = source;
  const resp = await context.request.post('/api/resumes/upload', { multipart: payload });
  let json = null;
  try { json = await resp.json(); } catch (e) { /* ignore */ }
  if (resp.status() >= 400) {
    throw new Error(`POST /api/resumes/upload -> ${resp.status()} ${json ? JSON.stringify(json) : resp.statusText()}`);
  }
  return json ? json.data : null;
}

module.exports = { api, apiUploadFile };
