// 答题数据同步：交卷成绩、单词学习作答写入云端，供管理员后台按账号查看。
// 网络失败先落到本机队列，下次启动或切换页面自动补传，不阻塞答题、不丢成绩。
const { cloud, message } = require('./cloud');
const store = require('./store');

const TABLE = 'app_exam_records';
const BATCH = 20;
const MAX_QUEUE = 400;

let timer = null;
let flushing = false;
let firstQueueAt = 0;

function globalData() {
  return (typeof getApp === 'function' && getApp().globalData) || {};
}

function context() {
  const gd = globalData();
  const account = gd.account || {};
  return {
    login_key: String(gd.loginKey || store.getLoginKey() || ''),
    display_name: String(account.display_name || ''),
    grade_key: String((gd.grade && gd.grade.key) || account.grade_key || ''),
  };
}

function isSignedIn() { return !!globalData().signedIn; }

function newId() {
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 11);
}

function isConflict(error) {
  if (!error) return false;
  const code = String(error.code || '');
  const text = String(error.message || '');
  return code === '23505' || /duplicate key|unique constraint/i.test(text);
}

// 历史本机成绩里的 dateText 是「YYYY-MM-DD HH:mm」，转成可写入的 ISO 时间
function localTimeToIso(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/.exec(String(text || ''));
  if (!m) return '';
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
  try { return d.toISOString(); } catch (e) { return ''; }
}

function toRow(item) {
  const row = {
    login_key: String(item.login_key || ''),
    display_name: String(item.display_name || ''),
    grade_key: String(item.grade_key || ''),
    client_id: String(item.client_id || newId()),
    kind: String(item.kind || 'exam'),
    mode: String(item.mode || 'mock'),
    scope_label: String(item.scope_label || ''),
    total: Number(item.total) || 0,
    correct: Number(item.correct) || 0,
    score: Number(item.score) || 0,
    elapsed: Number(item.elapsed) || 0,
    auto_submit: item.auto_submit ? 1 : 0,
    level_text: String(item.level_text || ''),
    details: typeof item.details === 'string' ? item.details : JSON.stringify(item.details || []),
    wrong_words: String(item.wrong_words || ''),
    word: String(item.word || ''),
    word_cn: String(item.word_cn || ''),
    answer_text: String(item.answer_text || ''),
    unit_label: String(item.unit_label || ''),
  };
  // owner_id 不传，由数据库 DEFAULT auth.uid() 填充，防止伪造他人成绩
  if (item.created_at) row.created_at = item.created_at;
  return row;
}

function readQueue() { return store.getPendingReports(); }
function writeQueue(list) { store.savePendingReports(list.slice(-MAX_QUEUE)); }

// 顺序写入，返回成功条数；唯一键冲突说明之前已同步，跳过即可
async function insertRows(rows) {
  let sent = 0;
  let err = '';
  for (let i = 0; i < rows.length; i += BATCH) {
    const chunk = rows.slice(i, i + BATCH).map(toRow);
    const { error } = await cloud.database.from(TABLE).insert(chunk).select('id');
    if (!error) { sent += chunk.length; continue; }
    if (isConflict(error)) {
      for (let k = 0; k < chunk.length; k += 1) {
        const one = await cloud.database.from(TABLE).insert([chunk[k]]).select('id');
        if (!one.error || isConflict(one.error)) sent += 1;
        else { err = message(one.error, '答题记录同步失败'); break; }
      }
      if (err) break;
      continue;
    }
    err = message(error, '答题记录同步失败');
    break;
  }
  return { sent: sent, error: err };
}

async function flush(force) {
  if (flushing) return { sent: 0, error: '' };
  const list = readQueue();
  if (!list.length) return { sent: 0, error: '' };
  if (!force && !isSignedIn()) return { sent: 0, error: '' };
  flushing = true;
  try {
    const result = await insertRows(list);
    if (result.sent > 0) {
      const rest = list.slice(result.sent);
      writeQueue(rest);
      if (!rest.length) firstQueueAt = 0;
    }
    return result;
  } catch (e) {
    return { sent: 0, error: (e && e.message) || '答题记录同步失败' };
  } finally {
    flushing = false;
  }
}

function scheduleFlush(delay) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(function () {
    timer = null;
    flush().catch(function () {});
  }, delay || 900);
}

function enqueue(row, immediate) {
  const list = readQueue();
  const item = Object.assign({}, context(), row, { client_id: row.client_id || newId() });
  list.push(item);
  writeQueue(list);
  if (immediate) {
    firstQueueAt = 0;
    if (timer) { clearTimeout(timer); timer = null; }
    flush().catch(function () {});
  } else {
    // 连续答题时合并上传，但队列攒够 8 条或超过 5 秒就立刻发，避免一直不落云端
    const now = Date.now();
    if (!firstQueueAt) firstQueueAt = now;
    if (list.length >= 8 || now - firstQueueAt > 5000) {
      firstQueueAt = 0;
      if (timer) { clearTimeout(timer); timer = null; }
      flush().catch(function () {});
    } else {
      scheduleFlush(900);
    }
  }
}

// 交卷：写汇总 + 逐题明细（题目、正确答案、学生答案、对错）
function reportExam(payload) {
  const record = payload.record || {};
  const grade = payload.grade || {};
  const details = (grade.details || []).map(function (d, i) {
    return {
      no: i + 1,
      type: d.typeLabel || '',
      prompt: d.prompt || '',
      word: (d.word && d.word.w) || '',
      cn: (d.word && d.word.cn) || '',
      answer: d.answer || '',
      given: d.given || '',
      ok: !!d.ok,
    };
  });
  const wrong = details.filter(function (d) { return !d.ok && d.word; })
    .map(function (d) { return d.word; });
  const uniqueWrong = wrong.filter(function (w, i) { return wrong.indexOf(w) === i; });

  enqueue({
    client_id: 'exam_' + (record.id || Date.now()) + '_' + newId(),
    kind: 'exam',
    mode: payload.mode || record.mode || 'mock',
    scope_label: record.scopeLabel || '',
    total: record.total || grade.total || 0,
    correct: record.correct || grade.correct || 0,
    score: record.score || 0,
    elapsed: record.elapsed || 0,
    auto_submit: !!payload.auto,
    level_text: record.level || '',
    details: JSON.stringify(details),
    wrong_words: uniqueWrong.slice(0, 40).join('、'),
  }, true);
}

// 单词学习：每揭晓一题写一条，短时间内的多条会合并成一次上传
function reportStudy(payload) {
  enqueue({
    kind: 'study',
    mode: payload.mode === 'write' ? 'study-write' : 'study-choice',
    scope_label: payload.unitLabel || '',
    unit_label: payload.unitLabel || '',
    total: 1,
    correct: payload.ok ? 1 : 0,
    score: payload.ok ? 100 : 0,
    word: payload.word || '',
    word_cn: payload.cn || '',
    answer_text: payload.given || '',
  }, false);
}

// 改造前只存在本机的历史成绩，登录后补传（只有汇总，没有逐题明细）
async function syncLocalRecords(ctx) {
  const pending = store.getRecords().filter(function (r) { return !r.synced; }).slice(0, 50);
  if (!pending.length) return { count: 0, error: '' };
  const scope = store.getAccountScope() || 'local';
  const rows = pending.map(function (r) {
    return Object.assign({}, ctx, {
      client_id: 'local_' + scope + '_' + r.id,
      kind: 'exam',
      mode: r.mode || 'mock',
      scope_label: r.scopeLabel || '',
      total: r.total || 0,
      correct: r.correct || 0,
      score: r.score || 0,
      elapsed: r.elapsed || 0,
      auto_submit: !!r.auto,
      level_text: r.level || '',
      details: '[]',
      created_at: localTimeToIso(r.dateText),
    });
  });
  const result = await insertRows(rows);
  if (result.sent > 0) {
    const ids = pending.slice(0, result.sent).map(function (r) { return r.id; });
    store.markRecordsSynced(ids);
  }
  return { count: result.sent, error: result.error };
}

// 每次云端引导完成后兜底补传；失败不影响登录与做题
async function syncAll(ctx) {
  const info = ctx || context();
  const out = { records: 0, queued: 0, error: '' };
  try {
    const local = await syncLocalRecords(info);
    out.records = local.count;
    out.error = local.error;
    const queued = await flush(true);
    out.queued = queued.sent;
    if (!out.error) out.error = queued.error;
  } catch (e) {
    out.error = (e && e.message) || '答题记录同步失败';
  }
  return out;
}

module.exports = {
  reportExam: reportExam,
  reportStudy: reportStudy,
  flush: flush,
  syncAll: syncAll,
};
