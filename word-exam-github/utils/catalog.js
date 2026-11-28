// 云端教材目录：按账号所属年级读取词库；管理员可在后台替换整套教材。
const { cloud, message } = require('./cloud');
const words = require('./words');

const DEFAULT_GRADE = 'pep_g3';

// 内置教材里已经人工润色过音节与拼读要点；云端行如果没带这两列，
// 同名词优先复用内置版本，新导入的词才走算法生成。
const BUILTIN_BY_WORD = {};
words.BUILTIN_WORDS.forEach(function (w) {
  BUILTIN_BY_WORD[String(w.w).toLowerCase()] = w;
});

const VOWELS = ['iː', 'ɪ', 'e', 'æ', 'ɑː', 'ɒ', 'ɔː', 'ʊ', 'uː', 'ʌ', 'ɜː', 'ə', 'eɪ', 'aɪ', 'ɔɪ', 'aʊ', 'əʊ', 'ɪə', 'eə', 'ʊə', 'i', 'u', 'ɛ', 'ɐ', 'ɔ', 'ɑ', 'a'];
const VRE = new RegExp(VOWELS.slice().sort(function (a, b) { return b.length - a.length; }).join('|'), 'g');

const PHON_TIPS = [
  ['θ', 'th 发 /θ/：舌尖轻放在上下齿之间送气，别读成 /s/。'],
  ['ð', 'th 发 /ð/：舌尖同样放在齿间，但要振动声带。'],
  ['ʃ', 'sh 发 /ʃ/：双唇稍向前，气流从舌面轻轻摩擦出来。'],
  ['tʃ', 'ch 发 /tʃ/：先憋一下再放开。'],
  ['dʒ', 'j / ge 发 /dʒ/：声带要一起振动。'],
  ['ŋ', 'ng 发 /ŋ/：舌根抬起，声音从鼻腔出来。'],
  ['eɪ', 'eɪ 是双元音：从 /e/ 滑到 /ɪ/，a_e、ai、ay 常这样读。'],
  ['aɪ', 'aɪ 是双元音：从 /a/ 滑到 /ɪ/，i_e、y 常这样读。'],
  ['əʊ', 'əʊ 是双元音：从 /ə/ 滑到 /ʊ/，o_e、oa、ow 常这样读。'],
  ['aʊ', 'aʊ 是双元音：从 /a/ 滑到 /ʊ/，ou、ow 常这样读。'],
  ['iː', 'iː 是长音：嘴角向两边拉开，读得比短音 /ɪ/ 更长。'],
  ['ɪ', 'ɪ 是短音：短而放松，不要拖长。'],
  ['uː', 'uː 是长音：双唇收圆向前突出并保持住。'],
  ['ʊ', 'ʊ 是短音：嘴唇放松、短促。'],
  ['ə', 'ə 是轻读的「呃」：不重读的音节常弱化成它。'],
  ['ː', '带 ː 的音是长音，要读得比短音明显长一点。'],
];
const SPELL_TIPS = [
  [/^[a-z]*[aiou][bcdfghjklmnpqrstvwxyz]e$/, '词尾的 e 不发音，它让前面的元音读字母本身的音。'],
  [/ee|ea/, 'ee / ea 常一起读 /iː/，两个字母只发一个音。'],
  [/sh/, 'sh 读 /ʃ/，不要分开读成 s + h。'],
  [/ch|tch/, 'ch / tch 读 /tʃ/。'],
  [/th/, 'th 读 /θ/ 或 /ð/，舌尖要轻轻碰到牙齿。'],
  [/ar/, 'ar 常读 /ɑː/，嘴巴张大。'],
  [/or/, 'or 常读 /ɔː/，双唇略圆。'],
  [/er|ir|ur/, 'er / ir / ur 常轻读成 /ə(r)/ 或 /ɜː/。'],
  [/oo/, 'oo 读 /uː/ 或 /ʊ/，嘴唇要收圆。'],
  [/ai|ay/, 'ai / ay 常读 /eɪ/。'],
  [/oa|ow/, 'oa / ow 常读 /əʊ/。'],
  [/oi|oy/, 'oi / oy 常读 /ɔɪ/。'],
  [/qu/, 'qu 读 /kw/，两个音要连起来。'],
  [/ck/, 'ck 只读一个 /k/。'],
  [/ng/, 'ng 读 /ŋ/，是鼻音。'],
];

function cleanIpa(raw) {
  let s = String(raw || '').trim().replace(/^\/|\/$/g, '').split(/[,，;；]/)[0];
  s = s.replace(/\([^)]*\)/g, '');
  let out = '';
  let stressedAt = -1;
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (ch === 'ˈ' && stressedAt < 0) stressedAt = out.length;
    else if (ch !== 'ˌ' && !/[\s.·-]/.test(ch)) out += ch;
  }
  return { text: out, stressedAt: stressedAt };
}

function splitSyllables(ipa) {
  const parsed = cleanIpa(ipa);
  const text = parsed.text;
  if (!text) return [{ t: ipa || '', s: 0 }];
  const matches = [];
  VRE.lastIndex = 0;
  let m;
  while ((m = VRE.exec(text)) !== null) matches.push({ s: m.index, e: m.index + m[0].length });
  if (!matches.length) return [{ t: text, s: 0 }];
  const out = [];
  let start = 0;
  for (let i = 0; i < matches.length; i += 1) {
    let end;
    if (i + 1 < matches.length) {
      const gap = text.slice(matches[i].e, matches[i + 1].s);
      end = gap.length >= 2 ? matches[i].e + 1 : matches[i].e;
    } else {
      end = text.length;
    }
    out.push({ t: text.slice(start, end), s: 0 });
    start = end;
  }
  if (parsed.stressedAt >= 0 && out.length) out[0].s = 1;
  return out;
}

function buildTips(word, ipa, syls) {
  const tips = [];
  const lower = String(word || '').toLowerCase();
  if (syls.length > 1) {
    tips.push('共 ' + syls.length + ' 个音节，按 ' + syls.map(function (s) { return s.t; }).join('·') + ' 一拍一拍连起来读。');
  }
  for (let i = 0; i < SPELL_TIPS.length; i += 1) {
    if (SPELL_TIPS[i][0].test(lower)) { tips.push(SPELL_TIPS[i][1]); break; }
  }
  const ipaText = String(ipa || '');
  for (let i = 0; i < PHON_TIPS.length && tips.length < 3; i += 1) {
    if (ipaText.indexOf(PHON_TIPS[i][0]) >= 0) tips.push(PHON_TIPS[i][1]);
  }
  if (!tips.length) tips.push('跟着音标一个音一个音读，再看一遍单词的字母组合。');
  return tips.slice(0, 3);
}

function parseJsonField(value) {
  if (Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(String(value || '[]'));
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}

function derive(raw, index) {
  const w = String(raw.word || raw.w || '').trim();
  const ipa = String(raw.ipa || '').trim();
  const cn = String(raw.cn || '').trim();
  const volume = String(raw.volume || raw.v || '上册').trim() || '上册';
  const unitNo = Math.max(1, parseInt(raw.unit_no || raw.u, 10) || 1);
  const unitTitle = String(raw.unit_title || raw.unit || ('Unit ' + unitNo)).trim();
  const builtin = BUILTIN_BY_WORD[w.toLowerCase()];
  let syls = parseJsonField(raw.syls);
  if (!syls.length) syls = builtin && builtin.syls ? builtin.syls : splitSyllables(ipa);
  let tips = parseJsonField(raw.tips);
  if (!tips.length) tips = builtin && builtin.tips ? builtin.tips : buildTips(w, ipa, syls);
  const speak = String(raw.speak || w).toLowerCase().replace(/[^a-z ]/g, '').trim();
  return {
    id: raw.id || index + 1,
    v: volume, u: unitNo, unit: unitTitle,
    w: w, ipa: ipa, cn: cn,
    syl: syls.map(function (s) { return s.t; }).join('·'),
    syls: syls, speak: speak, tips: tips,
    phrase: /\s/.test(w) ? 1 : 0,
  };
}

function buildUnitsVolumes(list) {
  const seen = {};
  const units = [];
  const volumeSet = {};
  list.forEach(function (w) {
    const key = w.v + '-' + w.u;
    if (!seen[key]) {
      seen[key] = { key: key, v: w.v, u: w.u, label: 'Unit ' + w.u, title: w.unit || ('Unit ' + w.u), count: 0 };
      units.push(seen[key]);
    }
    seen[key].count += 1;
    volumeSet[w.v] = true;
  });
  units.sort(function (a, b) {
    if (a.v !== b.v) return a.v < b.v ? -1 : 1;
    return a.u - b.u;
  });
  const volumes = [{ key: 'all', label: '全部' }];
  Object.keys(volumeSet).sort().forEach(function (v) {
    volumes.push({ key: v, label: v });
  });
  return { units: units, volumes: volumes };
}

// 解析从 Excel 复制粘贴的表格：单词 / 音标 / 中文 / 册次 / 单元号 / 单元标题（后三列可省略）
function parsePasted(text) {
  const rows = [];
  const errors = [];
  String(text || '').split(/\r?\n/).forEach(function (line, i) {
    const raw = line.trim();
    if (!raw) return;
    const parts = (raw.indexOf('\t') >= 0 ? raw.split('\t') : raw.split(',')).map(function (p) { return p.trim().replace(/^"|"$/g, ''); });
    if (/单词|^word$|音标|释义|中文|phonetic/i.test(parts[0] + parts[1] + parts[2])) return;
    const word = parts[0] || '';
    if (!word) { errors.push('第 ' + (i + 1) + ' 行缺少单词'); return; }
    if (!/^[a-zA-Z][a-zA-Z'\- ]*$/.test(word)) { errors.push('第 ' + (i + 1) + ' 行单词格式不对：' + word); return; }
    rows.push({
      word: word,
      ipa: parts[1] || '',
      cn: parts[2] || '',
      volume: parts[3] || '',
      unit_no: parts[4] || '',
      unit_title: parts[5] || '',
    });
  });
  return { rows: rows, errors: errors };
}

function toRow(w, gradeKey, sortNo) {
  return {
    grade_key: gradeKey,
    volume: w.v,
    unit_no: w.u,
    unit_title: w.unit || '',
    word: w.w,
    ipa: w.ipa || '',
    cn: w.cn || '',
    syl: w.syl || '',
    syls: JSON.stringify(w.syls || []),
    speak: w.speak || '',
    tips: JSON.stringify(w.tips || []),
    phrase: w.phrase ? 1 : 0,
    sort_no: sortNo,
  };
}

async function listGrades(includeInactive) {
  let query = cloud.database.from('app_grades').select('*');
  if (!includeInactive) query = query.eq('active', true);
  const { data, error } = await query.order('sort_no', { ascending: true }).order('key', { ascending: true });
  if (error) return { grades: [], error: message(error, '教材列表读取失败') };
  const grades = (data || []).slice();
  if (!grades.length && !includeInactive) {
    const all = await listGrades(true);
    return all;
  }
  if (!grades.length) {
    grades.push({ key: DEFAULT_GRADE, label: '三年级', publisher: '人教版 PEP · 2024新版', note: '内置默认教材', sort_no: 1, active: true });
  }
  return { grades: grades, error: '' };
}

async function load(gradeKey, gradeLabel) {
  const key = gradeKey || DEFAULT_GRADE;
  const { data, error } = await cloud.database
    .from('app_words').select('*').eq('grade_key', key).order('sort_no', { ascending: true }).limit(2000);
  if (error) {
    words.resetToBuiltin();
    return { source: 'builtin', count: words.TOTAL, error: message(error, '云端词库读取失败，已使用内置教材') };
  }
  if (!data || !data.length) {
    words.resetToBuiltin();
    return key === DEFAULT_GRADE
      ? { source: 'builtin', count: words.TOTAL, error: '' }
      : { source: 'builtin', count: words.TOTAL, error: '「' + (gradeLabel || key) + '」还没有导入词库，暂时显示内置三年级词表；请让老师在后台导入教材' };
  }
  const list = data.map(function (raw, i) { return derive(raw, i); });
  const built = buildUnitsVolumes(list);
  words.applyCatalog(list, built.units, built.volumes, 'cloud', key, gradeLabel || '');
  return { source: 'cloud', count: list.length, error: '' };
}

async function createGrade(grade) {
  const { error } = await cloud.database.from('app_grades').insert({
    key: grade.key, label: grade.label, publisher: grade.publisher || '',
    note: grade.note || '', sort_no: grade.sort_no || 0, active: true,
  });
  return { error: error ? message(error, '新增教材失败') : '' };
}

async function updateGrade(key, patch) {
  const { data, error } = await cloud.database.from('app_grades').update(patch).eq('key', key).select('key');
  if (error) return { error: message(error, '更新教材失败') };
  if (!data || !data.length) return { error: '没有修改权限，请确认当前账号是管理员' };
  return { error: '' };
}

async function insertWords(gradeKey, rows, replace) {
  let offset = 0;
  if (replace) {
    const { error: delError } = await cloud.database.from('app_words').delete().eq('grade_key', gradeKey).select('id');
    if (delError) return { count: 0, error: message(delError, '清空旧教材失败') };
  } else {
    const last = await cloud.database.from('app_words').select('sort_no')
      .eq('grade_key', gradeKey).order('sort_no', { ascending: false }).limit(1);
    if (!last.error && last.data && last.data.length) offset = (Number(last.data[0].sort_no) || 0) + 1;
  }
  const payload = rows.map(function (r, i) { return toRow(derive(r, i), gradeKey, offset + i); });
  for (let i = 0; i < payload.length; i += 40) {
    const chunk = payload.slice(i, i + 40);
    const { data, error } = await cloud.database.from('app_words').insert(chunk).select('id');
    if (error) return { count: i, error: message(error, '导入失败：' + (error.code === '42501' ? '当前账号没有教材管理权限' : '请检查数据格式')) };
    if (!data || !data.length) return { count: i, error: '导入被拒绝，请确认当前账号是管理员' };
  }
  return { count: payload.length, error: '' };
}

// 把内置 225 词写进云端（管理员在后台可随时恢复）
async function seedBuiltin(gradeKey) {
  return insertWords(gradeKey, words.BUILTIN_WORDS, true);
}

// 首个管理员登录时自动把内置教材写进云端，之后所有账号都读同一套云端词库。
// 只有云端该年级为空才初始化，老师后续替换过的教材不会被覆盖。
async function ensureDefaultSeed() {
  const { count, error } = await cloud.database.from('app_words')
    .select('id', { count: 'exact', head: true }).eq('grade_key', DEFAULT_GRADE);
  if (error) return { error: message(error, '教材初始化检查失败') };
  if (count) return { error: '' };
  const result = await seedBuiltin(DEFAULT_GRADE);
  return { error: result.error, count: result.count };
}

async function deleteWord(id) {
  const { data, error } = await cloud.database.from('app_words').delete().eq('id', id).select('id');
  if (error) return { error: message(error, '删除失败') };
  if (!data || !data.length) return { error: '没有删除权限或该词已不存在' };
  return { error: '' };
}

async function updateWord(id, patch) {
  const { data, error } = await cloud.database.from('app_words').update(patch).eq('id', id).select('id');
  if (error) return { error: message(error, '保存失败') };
  if (!data || !data.length) return { error: '没有修改权限或该词已不存在' };
  return { error: '' };
}

// 新增年级教材时，把现有教材整套复制过去当模板，老师再粘贴替换即可。
// 直接搬运云端行（含已保存的音节、拼读要点），不重新推导，避免丢失人工修改。
async function copyGrade(fromKey, toKey) {
  if (!fromKey || !toKey || fromKey === toKey) return { count: 0, error: '请选择不同的源教材和目标教材' };
  const { data, error } = await cloud.database.from('app_words')
    .select('*').eq('grade_key', fromKey).order('sort_no', { ascending: true }).limit(2000);
  if (error) return { count: 0, error: message(error, '读取源教材失败') };
  if (!data || !data.length) return { count: 0, error: '源教材还没有单词，无法复制' };
  const del = await cloud.database.from('app_words').delete().eq('grade_key', toKey).select('id');
  if (del.error) return { count: 0, error: message(del.error, '清空目标教材失败') };
  const payload = data.map(function (r, i) {
    return {
      grade_key: toKey,
      volume: r.volume,
      unit_no: r.unit_no,
      unit_title: r.unit_title,
      word: r.word,
      ipa: r.ipa,
      cn: r.cn,
      syl: r.syl,
      syls: r.syls,
      speak: r.speak,
      tips: r.tips,
      phrase: r.phrase,
      sort_no: i,
    };
  });
  for (let i = 0; i < payload.length; i += 40) {
    const chunk = payload.slice(i, i + 40);
    const { data: inserted, error: insertError } = await cloud.database.from('app_words').insert(chunk).select('id');
    if (insertError) return { count: i, error: message(insertError, '复制教材失败：请确认当前账号是管理员') };
    if (!inserted || !inserted.length) return { count: i, error: '复制被拒绝，请确认当前账号是管理员' };
  }
  return { count: payload.length, error: '' };
}

module.exports = {
  DEFAULT_GRADE: DEFAULT_GRADE,
  copyGrade: copyGrade,
  parsePasted: parsePasted,
  derive: derive,
  toRow: toRow,
  buildUnitsVolumes: buildUnitsVolumes,
  listGrades: listGrades,
  load: load,
  createGrade: createGrade,
  updateGrade: updateGrade,
  insertWords: insertWords,
  seedBuiltin: seedBuiltin,
  ensureDefaultSeed: ensureDefaultSeed,
  deleteWord: deleteWord,
  updateWord: updateWord,
};
