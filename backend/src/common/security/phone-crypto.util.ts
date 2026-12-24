import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'crypto';

/**
 * 手机号/邮箱 PII 加解密工具：
 * - AES-256-GCM 随机 12 字节 IV 可逆加密（密文+IV+tag Base64 存储）
 * - HMAC-SHA256 确定性索引（phone_hash，承载唯一标识/去重）
 * - 掩码生成（默认展示，最小化访问）
 */
export class PhoneCryptoUtil {
  private readonly key: Buffer;

  constructor(masterKeyBase64: string) {
    this.key = Buffer.from(masterKeyBase64, 'base64');
    if (this.key.length !== 32) {
      throw new Error('PHONE_MASTER_KEY 必须是 Base64 编码的 32 字节密钥');
    }
  }

  encrypt(plain: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return Buffer.concat([iv, tag, ct]).toString('base64');
  }

  decrypt(payload: string): string {
    const buf = Buffer.from(payload, 'base64');
    if (buf.length < 29) throw new Error('密文格式不正确');
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const ct = buf.subarray(28);
    const decipher = createDecipheriv('aes-256-gcm', this.key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
  }

  hash(plain: string): string {
    return createHmac('sha256', this.key).update(plain, 'utf8').digest('hex');
  }

  maskPhone(phone: string): string {
    if (!phone) return '';
    if (phone.length < 7) return phone;
    return phone.slice(0, 3) + '****' + phone.slice(-4);
  }

  maskEmail(email: string): string {
    if (!email) return '';
    const idx = email.indexOf('@');
    if (idx <= 0) return email;
    const local = email.slice(0, idx);
    const domain = email.slice(idx + 1);
    const maskedLocal = local.length <= 2 ? local[0] + '***' : local.slice(0, 2) + '***' + local.slice(-1);
    return maskedLocal + '@' + domain;
  }
}
