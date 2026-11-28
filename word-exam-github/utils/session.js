// 登录态引导：会话 → 账号档案 → 管理员身份 → 所属年级 → 云端词库
const { cloud, message, friendly } = require('./cloud');
const catalog = require('./catalog');
const store = require('./store');
const words = require('./words');
const records = require('./records');
const adminConfig = require('./admin-config');

function normalize(value) { return String(value || '').trim().toLowerCase(); }
function isPhone(value) { return /^1\d{10}$/.test(value); }
function isEmail(value) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value); }

// 登录标识：优先用认证会话里的邮箱/手机号，其次用本机记住的账号。
// 云端手机号可能带 +86 前缀，统一归一成 11 位，避免同一个账号出现两个分桶。
function resolveLoginKey(session) {
  const user = (session && session.user) || {};
  const raw = user.email || user.phone || user.email_address || '';
  let key = normalize(raw);
  if (/^\+?86/.test(key)) key = key.replace(/\D/g, '').slice(-11);
  return key || normalize(store.getLoginKey());
}

function identifier(account) {
  const value = String(account || '').trim();
  if (isPhone(value)) return { phone: value };
  if (isEmail(value)) return { email: normalize(value) };
  return null;
}

async function checkAdmin(uid, loginKey) {
  if (uid) {
    const byUid = await cloud.database.from('app_admins').select('owner_id').eq('owner_id', uid).limit(1);
    if (byUid.data && byUid.data.length) return true;
  }
  if (loginKey) {
    const byKey = await cloud.database.from('app_admins').select('owner_id').eq('login_key', loginKey).limit(1);
    if (byKey.data && byKey.data.length) return true;
  }
  return false;
}

// 只有白名单账号可以自动登记为管理员；其他账号一律是学生账号。
// 数据库 admins_insert 策略同样限制：首个管理员的 login_key 必须是白名单账号。
// owner_id 由数据库 DEFAULT auth.uid() 填充，前端不得伪造。
async function claimDesignatedAdmin(loginKey) {
  if (!adminConfig.isSuperAdmin(loginKey)) return false;
  const key = normalize(loginKey);
  const inserted = await cloud.database.from('app_admins')
    .insert({ login_key: key }).select('owner_id');
  if (!inserted.error && inserted.data && inserted.data.length) return true;
  // 已经登记过（例如并发登录或重复引导）也算管理员
  const again = await cloud.database.from('app_admins')
    .select('owner_id').eq('login_key', key).limit(1);
  return !!(again.data && again.data.length);
}

async function ensureAccount(loginKey, uid) {
  const key = loginKey || ('uid_' + (uid || 'guest'));
  const found = await cloud.database.from('app_accounts').select('*').eq('login_key', key).limit(1);
  if (found.data && found.data.length) return found.data[0];
  const payload = { login_key: key, display_name: '', grade_key: catalog.DEFAULT_GRADE };
  const created = await cloud.database.from('app_accounts').insert(payload).select();
  if (created.data && created.data.length) return created.data[0];
  const again = await cloud.database.from('app_accounts').select('*').eq('login_key', key).limit(1);
  if (again.data && again.data.length) return again.data[0];
  return Object.assign({ owner_id: uid }, payload);
}

async function bootstrap() {
  const result = {
    signedIn: false, uid: '', loginKey: '', isAdmin: false, isSuperAdmin: false,
    account: null, grades: [], grade: null,
    catalogSource: 'builtin', catalogCount: words.TOTAL,
    warning: '',
  };
  let sessionResult;
  try {
    sessionResult = await cloud.auth.getSession();
  } catch (e) {
    words.resetToBuiltin();
    result.warning = friendly(e, '云端连接失败，已使用内置教材，请检查网络后重试');
    return result;
  }
  if (sessionResult.error || !sessionResult.data || !sessionResult.data.user || sessionResult.data.user.isAnonymous) {
    words.resetToBuiltin();
    return result;
  }
  const session = sessionResult.data;
  const user = session.user || {};
  const uid = String(user.id || '');
  const loginKey = resolveLoginKey(session);
  store.setAccountScope(loginKey || uid);
  result.signedIn = true;
  result.uid = uid;
  result.loginKey = loginKey;
  result.isSuperAdmin = adminConfig.isSuperAdmin(loginKey);

  // 登录成功后，任何一步云端读取失败都只「降级」，不把用户踢回登录页。
  // 教室、家里、外出时网络不稳定，仍应能打开本机记录继续练习。
  let degraded = '';
  try {
    const account = await ensureAccount(loginKey, uid);
    result.account = account;

    let admin = await checkAdmin(uid, loginKey);
    if (!admin) admin = await claimDesignatedAdmin(loginKey);
    result.isAdmin = admin;

    if (admin) {
      const seeded = await catalog.ensureDefaultSeed();
      if (seeded.error) degraded = seeded.error;
    }

    const gradeResult = await catalog.listGrades();
    result.grades = gradeResult.grades;
    if (gradeResult.error) degraded = gradeResult.error;
    const grade = result.grades.filter(function (g) { return g.key === account.grade_key; })[0] || result.grades[0];
    result.grade = grade || { key: catalog.DEFAULT_GRADE, label: '三年级' };

    const loaded = await catalog.load(result.grade.key, result.grade.label);
    result.catalogSource = loaded.source;
    result.catalogCount = loaded.count;
    if (loaded.error) degraded = degraded ? degraded + '；' + loaded.error : loaded.error;
  } catch (e) {
    words.resetToBuiltin();
    result.catalogSource = 'builtin';
    result.catalogCount = words.TOTAL;
    result.grades = result.grades || [];
    result.grade = result.grade || { key: catalog.DEFAULT_GRADE, label: '三年级' };
    // 白名单管理员在云端短暂不可用时仍可进入后台，实际读写权限依旧由数据库 RLS 把关
    result.isAdmin = result.isAdmin || result.isSuperAdmin;
    degraded = '云端暂时连不上，已切换为内置三年级词表，本机记录仍可正常使用。' +
      friendly(e, '请检查网络后重试');
  }
  if (degraded) result.warning = degraded;

  // 断网期间排队在本机的答题记录、以及改造前的历史成绩，登录后自动补传；失败只留队列，不影响使用
  try {
    await records.syncAll({
      login_key: loginKey,
      display_name: (result.account && result.account.display_name) || '',
      grade_key: result.grade.key,
    });
  } catch (e) {
    // 补传失败不阻断启动
  }
  return result;
}

// 修改账号所属年级（本人或管理员），随后重新载入该年级词库
async function setGrade(gradeKey, gradeLabel) {
  const gd = (typeof getApp === 'function' && getApp().globalData) || {};
  const key = normalize(store.getLoginKey()) || normalize(gd.loginKey) || '';
  const { data, error } = await cloud.database.from('app_accounts')
    .update({ grade_key: gradeKey }).eq('login_key', key).select('grade_key');
  if (error) return { error: message(error, '切换教材失败') };
  if (!data || !data.length) return { error: '未找到账号档案，请重新登录后再试' };
  const loaded = await catalog.load(gradeKey, gradeLabel);
  return { error: loaded.error, count: loaded.count, source: loaded.source };
}

async function signOut() {
  await cloud.auth.signOut();
  store.setAccountScope('');
  words.resetToBuiltin();
}

module.exports = {
  normalize: normalize,
  isPhone: isPhone,
  isEmail: isEmail,
  identifier: identifier,
  bootstrap: bootstrap,
  setGrade: setGrade,
  signOut: signOut,
  isSuperAdmin: adminConfig.isSuperAdmin,
};
