// 超级管理员白名单
// 只有这里登记的账号会自动成为管理员，并在登录后直接进入管理后台。
// 其余账号一律是学生账号；如需增加管理员，由管理员在「教材与账号管理 → 账号与年级」里分配。
// 填写登录用的邮箱或 11 位手机号（小写、不带 +86 前缀）。
const SUPER_ADMIN_LOGIN_KEYS = ['15110504939'];

function normalizeKey(value) {
  let key = String(value || '').trim().toLowerCase();
  if (/^\+?86/.test(key)) key = key.replace(/\D/g, '').slice(-11);
  return key;
}

function isSuperAdmin(loginKey) {
  const key = normalizeKey(loginKey);
  return !!key && SUPER_ADMIN_LOGIN_KEYS.indexOf(key) >= 0;
}

module.exports = {
  SUPER_ADMIN_LOGIN_KEYS: SUPER_ADMIN_LOGIN_KEYS,
  normalizeKey: normalizeKey,
  isSuperAdmin: isSuperAdmin,
};
