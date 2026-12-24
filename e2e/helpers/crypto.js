/** 与后端 PhoneCryptoUtil 一致的 AES-256-GCM 加解密 / HMAC 索引 / 掩码（用于结果校验） */
const crypto = require('crypto');
const { loadEnv } = require('./env');

const env = loadEnv();
const key = Buffer.from(env.PHONE_MASTER_KEY || '', 'base64');

function decrypt(payload) {
  const buf = Buffer.from(payload, 'base64');
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const ct = buf.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
}
function hash(plain) {
  return crypto.createHmac('sha256', key).update(plain, 'utf8').digest('hex');
}
module.exports = { decrypt, hash, key };
