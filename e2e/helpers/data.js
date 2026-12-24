/** 测试数据生成：唯一职位编码/姓名/手机号 */
let seq = 0;
function rid(len = 6) {
  seq += 1;
  return (Date.now().toString(36).slice(-4) + seq + Math.random().toString(36).slice(2, 6)).slice(0, len);
}
function makePhone() {
  const d = String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
  return '138' + d; // 11 位大陆手机号
}
function makeName(prefix = '测试') {
  return `${prefix}${rid(6)}`;
}
function makeCode(prefix = 'POS') {
  return `${prefix}-${rid(6)}`.toUpperCase();
}
module.exports = { rid, makePhone, makeName, makeCode };
