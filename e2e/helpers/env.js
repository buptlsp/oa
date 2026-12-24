/** 读取 backend/.env 中的关键配置（JWT 密钥 / 加密主密钥），供测试辅助脚本使用 */
const fs = require('fs');
const path = require('path');

const ENV_PATH = path.resolve(__dirname, '../../backend/.env');
function loadEnv() {
  const env = {};
  if (fs.existsSync(ENV_PATH)) {
    for (const line of fs.readFileSync(ENV_PATH, 'utf8').split('\n')) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m) env[m[1]] = m[2];
    }
  }
  return env;
}
module.exports = { loadEnv, ENV_PATH };
