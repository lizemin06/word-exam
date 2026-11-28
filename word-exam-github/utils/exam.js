// 出题、判卷与题型定义
const words = require('./words.js');

// 词库是可变目录：云端教材切换后 words.WORDS / words.UNITS 会被整体替换，
// 所以这里必须在每次调用时动态读取，不能在模块加载时缓存数组引用。
function allWords() { return words.WORDS; }
function allUnits() { return words.UNITS; }

// cn2en 为键盘输入题（看中文写英文），ipa 题型已移除
const TYPES = [
  { key: 'cn2en', label: '看中文写英文', short: '中译英', hint: '看中文意思，用键盘写出英文单词（不区分大小写）', audio: false, input: true },
  { key: 'en2cn', label: '看英文选中文', short: '英译中', hint: '看单词，选出正确的中文意思', audio: true, input: false },
  { key: 'listen', label: '听发音选词', short: '听音选词', hint: '点喇叭听发音，选出你听到的单词', audio: true, input: false },
  { key: 'spell', label: '看中文拼单词', short: '拼写', hint: '按正确顺序点亮字母，拼出这个单词', audio: true, input: false },
];

function shuffle(list) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
  }
  return arr;
}

function wordsInScope(scope, mistakeIds) {
  const WORDS = allWords();
  if (scope === 'mistakes') {
    const ids = mistakeIds || [];
    return WORDS.filter(function (w) { return ids.indexOf(w.id) >= 0; });
  }
  if (scope.indexOf('unit:') === 0) {
    const key = scope.slice(5);
    return WORDS.filter(function (w) { return (w.v + '-' + w.u) === key; });
  }
  if (scope && scope !== 'all') {
    // 其余一律按册次名过滤，云端教材可以用「上册 / 下册」以外的自定义册次
    return WORDS.filter(function (w) { return w.v === scope; });
  }
  return WORDS.slice();
}

function scopeLabel(scope) {
  const UNITS = allUnits();
  if (scope === 'all') return '全部单词';
  if (scope === 'mistakes') return '错词本';
  if (scope.indexOf('unit:') === 0) {
    const key = scope.slice(5);
    for (let i = 0; i < UNITS.length; i += 1) {
      if (UNITS[i].key === key) return UNITS[i].v + ' ' + UNITS[i].label;
    }
  }
  if (scope && scope !== 'all') return (words.gradeLabel || '') + scope;
  return '全部单词';
}

function distractors(pool, word, field, count) {
  const used = {};
  used[word[field]] = true;
  const candidates = [];
  for (let i = 0; i < pool.length; i += 1) {
    const value = pool[i][field];
    if (value && !used[value]) {
      used[value] = true;
      candidates.push(value);
    }
  }
  return shuffle(candidates).slice(0, count);
}

function buildQuestion(word, type, pool, index) {
  const q = {
    id: index + 1,
    type: type,
    typeLabel: '',
    hint: '',
    word: word,
    prompt: '',
    subPrompt: '',
    options: [],
    letters: [],
    answer: '',
    input: false,
  };
  for (let i = 0; i < TYPES.length; i += 1) {
    if (TYPES[i].key === type) {
      q.typeLabel = TYPES[i].short;
      q.hint = TYPES[i].hint;
      q.input = !!TYPES[i].input;
      break;
    }
  }
  let values = [];
  if (type === 'cn2en') {
    // 键盘输入题：不生成选项，避免看到答案
    q.prompt = word.cn;
    q.subPrompt = '请用键盘写出对应的英文单词';
    q.answer = word.w;
  } else if (type === 'en2cn') {
    q.prompt = word.w;
    q.subPrompt = word.ipa;
    q.answer = word.cn;
    values = [word.cn].concat(distractors(pool, word, 'cn', 3));
  } else if (type === 'listen') {
    q.prompt = '听一听，是哪个单词？';
    q.subPrompt = '点下方喇叭可反复播放';
    q.answer = word.w;
    values = [word.w].concat(distractors(pool, word, 'w', 3));
  } else {
    q.prompt = word.cn;
    q.subPrompt = word.ipa;
    q.answer = word.w;
    const chars = word.w.split('');
    q.letters = shuffle(chars.map(function (ch, i) { return { ch: ch, idx: i }; }));
  }
  const mixed = shuffle(values);
  q.options = mixed.map(function (text, i) { return { key: i, text: text }; });
  return q;
}

function generate(config) {
  const pool = wordsInScope(config.scope, config.mistakeIds);
  if (pool.length < 4) {
    return { error: '这个范围的单词太少（至少需要 4 个），请换一个范围或先去学习。', questions: [] };
  }
  let types = (config.types || []).filter(function (t) {
    for (let i = 0; i < TYPES.length; i += 1) if (TYPES[i].key === t) return true;
    return false;
  });
  if (!types.length) types = ['cn2en', 'en2cn'];
  const picked = shuffle(pool);
  const count = Math.max(1, Math.min(config.count || 10, 60));
  const questions = [];
  for (let i = 0; i < count; i += 1) {
    const word = picked[i % picked.length];
    let type = types[Math.floor(Math.random() * types.length)];
    // 短语不适合字母拼图，改为键盘写单词
    if (type === 'spell' && word.phrase) type = 'cn2en';
    questions.push(buildQuestion(word, type, pool, i));
  }
  return { error: '', questions: questions };
}

// 判卷统一规则：忽略大小写、首尾空格、中英文标点与撇号差异
function normalize(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .replace(/'/g, '')
    .replace(/[\s]+/g, ' ')
    .replace(/[.,!?;:，。！？；：、"“”]/g, '')
    .trim();
}

function sameAnswer(given, answer) {
  return normalize(given) === normalize(answer);
}

function grade(questions, answers) {
  let correct = 0;
  const wrongIds = [];
  const details = questions.map(function (q, i) {
    const given = answers[i] || '';
    const ok = sameAnswer(given, q.answer);
    if (ok) correct += 1;
    else if (wrongIds.indexOf(q.word.id) < 0) wrongIds.push(q.word.id);
    return {
      id: q.id,
      typeLabel: q.typeLabel,
      word: q.word,
      prompt: q.prompt,
      answer: q.answer,
      given: given,
      ok: ok,
    };
  });
  const total = questions.length;
  return {
    total: total,
    correct: correct,
    wrong: total - correct,
    score: total ? Math.round((correct / total) * 100) : 0,
    wrongIds: wrongIds,
    details: details,
  };
}

function levelOf(score) {
  if (score >= 95) return { text: '优秀', code: 'A+' };
  if (score >= 85) return { text: '良好', code: 'A' };
  if (score >= 75) return { text: '合格', code: 'B' };
  if (score >= 60) return { text: '及格', code: 'C' };
  return { text: '继续加油', code: 'D' };
}

function formatDuration(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return (m < 10 ? '0' : '') + m + ':' + (r < 10 ? '0' : '') + r;
}

function dateText(ts) {
  const d = new Date(ts || Date.now());
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

module.exports = {
  TYPES: TYPES,
  generate: generate,
  grade: grade,
  levelOf: levelOf,
  scopeLabel: scopeLabel,
  wordsInScope: wordsInScope,
  formatDuration: formatDuration,
  dateText: dateText,
  shuffle: shuffle,
  normalize: normalize,
  sameAnswer: sameAnswer,
};
