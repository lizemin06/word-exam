// 教材管理后台的数据操作（所有写操作由数据库 RLS 再次校验管理员身份）
const { cloud, message } = require('./cloud');
const catalog = require('./catalog');

async function listAccounts() {
  const [accounts, admins, grades] = await Promise.all([
    cloud.database.from('app_accounts').select('*').order('created_at', { ascending: true }).limit(500),
    cloud.database.from('app_admins').select('owner_id, login_key').limit(500),
    catalog.listGrades(true),
  ]);
  if (accounts.error) return { accounts: [], grades: grades.grades, error: message(accounts.error, '账号列表读取失败') };
  const adminMap = {};
  (admins.data || []).forEach(function (a) { adminMap[a.owner_id] = true; });
  const list = (accounts.data || []).map(function (a) {
    return {
      owner_id: a.owner_id,
      login_key: a.login_key,
      display_name: a.display_name || '',
      grade_key: a.grade_key,
      isAdmin: !!adminMap[a.owner_id],
      created_at: a.created_at,
    };
  });
  return { accounts: list, grades: grades.grades, error: '' };
}

async function setAccountGrade(loginKey, gradeKey) {
  const { data, error } = await cloud.database.from('app_accounts')
    .update({ grade_key: gradeKey }).eq('login_key', loginKey).select('login_key');
  if (error) return { error: message(error, '分配年级失败') };
  if (!data || !data.length) return { error: '没有修改权限，或该账号不存在' };
  return { error: '' };
}

async function setAdmin(ownerId, loginKey, makeAdmin) {
  if (makeAdmin) {
    const { error } = await cloud.database.from('app_admins')
      .insert({ owner_id: ownerId, login_key: loginKey || '' }).select('owner_id');
    if (error) {
      if (error.code === '23505') return { error: '' }; // 已经是管理员
      return { error: message(error, '设置管理员失败') };
    }
    return { error: '' };
  }
  const { error } = await cloud.database.from('app_admins').delete().eq('owner_id', ownerId).select('owner_id');
  return { error: error ? message(error, '取消管理员失败') : '' };
}

// 管理员读取全部答题数据；RLS 保证学生只能读到自己的记录
async function listExamRecords(limit) {
  const { data, error } = await cloud.database.from('app_exam_records')
    .select('*').order('created_at', { ascending: false }).limit(limit || 1000);
  if (error) return { records: [], error: message(error, '答题数据读取失败') };
  return { records: data || [], error: '' };
}

async function wordCount(gradeKey) {
  const { count, error } = await cloud.database.from('app_words')
    .select('id', { count: 'exact', head: true }).eq('grade_key', gradeKey);
  return { count: error ? 0 : (count || 0), error: error ? message(error) : '' };
}

// 按英文单词或中文意思模糊搜索当前教材；词量不大，一次取回后在本地过滤，
// 避免依赖服务端 ilike/or 语法，英文不区分大小写、中文支持任意位置匹配。
async function searchWords(gradeKey, keyword) {
  const { data, error } = await cloud.database.from('app_words')
    .select('id, word, ipa, cn, volume, unit_no, unit_title, sort_no')
    .eq('grade_key', gradeKey).order('sort_no', { ascending: true }).limit(2000);
  if (error) return { words: [], total: 0, error: message(error, '单词搜索失败') };
  const key = String(keyword || '').trim().toLowerCase();
  let list = (data || []).map(function (r) {
    return {
      id: r.id,
      word: String(r.word || ''),
      ipa: String(r.ipa || ''),
      cn: String(r.cn || ''),
      volume: String(r.volume || ''),
      unit_no: r.unit_no || 1,
      unit_title: String(r.unit_title || ''),
    };
  });
  if (key) {
    list = list.filter(function (r) {
      return r.word.toLowerCase().indexOf(key) >= 0 || r.cn.toLowerCase().indexOf(key) >= 0;
    });
  }
  return { words: list.slice(0, 80), total: list.length, error: '' };
}

// 只改汉语释义；写权限由 app_words 的 RLS 再校验一次管理员身份
async function updateWordCn(id, cn) {
  return catalog.updateWord(id, { cn: String(cn || '').trim() });
}

module.exports = {
  listAccounts: listAccounts,
  setAccountGrade: setAccountGrade,
  setAdmin: setAdmin,
  listExamRecords: listExamRecords,
  wordCount: wordCount,
  searchWords: searchWords,
  updateWordCn: updateWordCn,
};
