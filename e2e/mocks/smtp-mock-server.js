/**
 * SMTP Mock 服务 —— E2E 测试配套
 * 监听 127.0.0.1:1465，接收任意 TCP 数据（简化：不实现完整 SMTP 协议对话），
 * 将收到的内容追加写入 SMTP_LOG（默认 /home/gem/.agentnative/deploy/mocks/smtp-received.log），
 * 兼容 offers.spec.js 对 smtp-received.log 的读取断言。
 */
const net = require('net');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.SMTP_MOCK_PORT || 1465);
const LOG = process.env.SMTP_MOCK_LOG || '/home/gem/.agentnative/deploy/mocks/smtp-received.log';

const server = net.createServer((socket) => {
  socket.on('data', (chunk) => {
    fs.mkdirSync(path.dirname(LOG), { recursive: true });
    fs.appendFileSync(LOG, `[${new Date().toISOString()}] ${chunk.toString('utf8')}\n`);
  });
  socket.on('error', () => {});
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[smtp-mock] listening on 127.0.0.1:${PORT} (log=${LOG})`);
});
