// 学习记录保存在本机，并按登录账号分桶隔离：换账号不会串成绩、错词本和考试进度。
const KEYS = {
  progress: 'wm_progress',      // 未完成的试卷，用于「继续答题」
  records: 'wm_records',        // 成绩记录
  mistakes: 'wm_mistakes',      // 错词本
  learned: 'wm_learned',        // 已学过的单词
  settings: 'wm_settings',      // 发音口音（全局，不分账号）
  lastResult: 'wm_last_result', // 最近一次交卷的完整成绩单
  loginKey: 'wm_login_key',     // 本机记住的登录账号（全局）
  pendingReports: 'wm_pending_reports', // 待上传到云端的答题记录（断网兜底）
};

// 全局键不随账号切换，避免口音设置和账号记忆丢失
const GLOBAL_KEYS = [KEYS.settings, KEYS.loginKey];
let accountScope = '';

function setAccountScope(key) {
  const clean = String(key || '').replace(/[^a-zA-Z0-9_@.\-]/g, '_').slice(0, 64);
  accountScope = clean;
}

function getAccountScope() { return accountScope; }

function scoped(key) {
  if (!accountScope || GLOBAL_KEYS.indexOf(key) >= 0) return key;
  return 'acc_' + accountScope + '_' + key;
}

function read(key, fallback) {
  try {
    const value = wx.getStorageSync(scoped(key));
    if (value === '' || value === null || value === undefined) return fallback;
    return value;
  } catch (e) {
    return fallback;
  }
}

function write(key, value) {
  try {
    wx.setStorageSync(scoped(key), value);
    return true;
  } catch (e) {
    return false;
  }
}

function remove(key) {
  try {
    wx.removeStorageSync(scoped(key));
  } catch (e) {
    // 忽略
  }
}

function getLoginKey() { return read(KEYS.loginKey, ''); }
function setLoginKey(value) { return write(KEYS.loginKey, value); }

function getProgress() { return read(KEYS.progress, null); }
function saveProgress(data) { return write(KEYS.progress, data); }
function clearProgress() { remove(KEYS.progress); }

function getRecords() {
  const list = read(KEYS.records, []);
  return Object.prototype.toString.call(list) === '[object Array]' ? list : [];
}
function addRecord(record) {
  const list = getRecords();
  list.unshift(record);
  write(KEYS.records, list.slice(0, 50));
}
function clearRecords() { remove(KEYS.records); }
function saveRecords(list) { return write(KEYS.records, list); }

// 历史本机成绩补传成功后打标记，避免重复上传
function markRecordsSynced(ids) {
  const set = {};
  (ids || []).forEach(function (id) { set[id] = true; });
  const list = getRecords().map(function (r) {
    return set[r.id] ? Object.assign({}, r, { synced: true }) : r;
  });
  return write(KEYS.records, list);
}

function getPendingReports() {
  const list = read(KEYS.pendingReports, []);
  return Object.prototype.toString.call(list) === '[object Array]' ? list : [];
}
function savePendingReports(list) { return write(KEYS.pendingReports, list); }

function getMistakes() {
  const list = read(KEYS.mistakes, []);
  return Object.prototype.toString.call(list) === '[object Array]' ? list : [];
}
function addMistakes(ids) {
  const map = {};
  getMistakes().forEach(function (item) { map[item.id] = item; });
  (ids || []).forEach(function (id) {
    if (map[id]) {
      map[id].count += 1;
      map[id].at = Date.now();
    } else {
      map[id] = { id: id, count: 1, at: Date.now() };
    }
  });
  const list = Object.keys(map).map(function (key) { return map[key]; });
  list.sort(function (a, b) { return b.at - a.at; });
  write(KEYS.mistakes, list);
  return list;
}
function removeMistake(id) {
  write(KEYS.mistakes, getMistakes().filter(function (item) { return item.id !== id; }));
}
function clearMistakes() { remove(KEYS.mistakes); }

function getLearned() {
  const list = read(KEYS.learned, []);
  return Object.prototype.toString.call(list) === '[object Array]' ? list : [];
}
function markLearned(id) {
  const list = getLearned();
  if (list.indexOf(id) < 0) {
    list.push(id);
    write(KEYS.learned, list);
  }
  return list;
}

function getSettings() {
  const value = read(KEYS.settings, { accent: 'us' });
  return value && typeof value === 'object' ? value : { accent: 'us' };
}
function saveSettings(value) { return write(KEYS.settings, value); }

function getLastResult() { return read(KEYS.lastResult, null); }
function setLastResult(result) { return write(KEYS.lastResult, result); }

// 只重置当前账号的记录，不影响其他账号
function resetAll() {
  Object.keys(KEYS).forEach(function (name) {
    if (GLOBAL_KEYS.indexOf(KEYS[name]) < 0) remove(KEYS[name]);
  });
}

function overview() {
  return {
    recordCount: getRecords().length,
    mistakeCount: getMistakes().length,
    learnedCount: getLearned().length,
    progress: getProgress(),
  };
}

module.exports = {
  setAccountScope: setAccountScope,
  getAccountScope: getAccountScope,
  getLoginKey: getLoginKey,
  setLoginKey: setLoginKey,
  getProgress: getProgress,
  saveProgress: saveProgress,
  clearProgress: clearProgress,
  getRecords: getRecords,
  addRecord: addRecord,
  clearRecords: clearRecords,
  saveRecords: saveRecords,
  markRecordsSynced: markRecordsSynced,
  getPendingReports: getPendingReports,
  savePendingReports: savePendingReports,
  getMistakes: getMistakes,
  addMistakes: addMistakes,
  removeMistake: removeMistake,
  clearMistakes: clearMistakes,
  getLearned: getLearned,
  markLearned: markLearned,
  getSettings: getSettings,
  saveSettings: saveSettings,
  getLastResult: getLastResult,
  setLastResult: setLastResult,
  resetAll: resetAll,
  overview: overview,
};
