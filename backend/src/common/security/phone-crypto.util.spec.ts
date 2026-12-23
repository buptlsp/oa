import { PhoneCryptoUtil } from './phone-crypto.util';

describe('PhoneCryptoUtil（手机号/邮箱加密、索引与掩码）', () => {
  const key = Buffer.alloc(32, 1).toString('base64');
  const util = new PhoneCryptoUtil(key);

  it('AES-256-GCM 可逆加密回环：明文不落库，可反解（REQ-008.1）', () => {
    const phone = '13800138000';
    const encrypted = util.encrypt(phone);
    expect(encrypted).not.toContain(phone);
    expect(encrypted.length).toBeGreaterThan(20);
    expect(util.decrypt(encrypted)).toBe(phone);
  });

  it('同一明文每次加密密文不同（随机 IV），但索引一致（REQ-008.4）', () => {
    const phone = '13912345678';
    const c1 = util.encrypt(phone);
    const c2 = util.encrypt(phone);
    expect(c1).not.toEqual(c2);
    expect(util.decrypt(c1)).toBe(phone);
    expect(util.decrypt(c2)).toBe(phone);
    expect(util.hash(phone)).toEqual(util.hash(phone));
    expect(util.hash(phone)).toHaveLength(64);
  });

  it('密文被篡改后反解抛错（GCM 认证）', () => {
    const phone = '13800138000';
    const encrypted = util.encrypt(phone);
    const buf = Buffer.from(encrypted, 'base64');
    buf[buf.length - 1] = buf[buf.length - 1] === 0 ? 1 : 0;
    expect(() => util.decrypt(buf.toString('base64'))).toThrow();
  });

  it('手机号掩码：138****1001（REQ-008.2）', () => {
    expect(util.maskPhone('13810001001')).toBe('138****1001');
    expect(util.maskPhone('123456')).toBe('123456');
    expect(util.maskPhone('')).toBe('');
  });

  it('邮箱掩码：仅保留前两位与域名（PII 最小化）', () => {
    expect(util.maskEmail('zhangsan@kookapp.cn')).toBe('zh***n@kookapp.cn');
    expect(util.maskEmail('a@b.cn')).toBe('a***@b.cn');
    expect(util.maskEmail('')).toBe('');
  });

  it('密钥非 32 字节时拒绝初始化（防误配）', () => {
    expect(() => new PhoneCryptoUtil(Buffer.alloc(16, 1).toString('base64'))).toThrow();
  });
});
