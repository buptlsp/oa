/** 掩码展示工具（前端仅展示掩码，反解权限在服务端） */
export function maskPhone(phone) {
  if (!phone) return '';
  if (phone.length < 7) return phone;
  return phone.slice(0, 3) + '****' + phone.slice(-4);
}

export function maskEmail(email) {
  if (!email) return '';
  const idx = email.indexOf('@');
  if (idx <= 0) return email;
  const local = email.slice(0, idx);
  const domain = email.slice(idx + 1);
  const maskedLocal = local.length <= 2 ? local[0] + '***' : local.slice(0, 2) + '***' + local.slice(-1);
  return maskedLocal + '@' + domain;
}
