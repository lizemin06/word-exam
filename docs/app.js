/* 单词小考场 · H5 版
 * 数据：window.WORD_BANK（由人教版 PEP 2024 新版三年级上下册 225 词生成）
 * 无框架、无外部依赖；成绩/错词/进度存 localStorage。
 */
(function () {
  'use strict';

  var BANK = window.WORD_BANK || { WORDS: [], UNITS: [], VOLUMES: [], gradeLabel: '三年级' };
  var WORDS = BANK.WORDS || [];
  var UNITS = BANK.UNITS || [];
  var GRADE = BANK.gradeLabel || '三年级';
  var VOLUMES = [{ key: '上册', label: '三年级上册' }, { key: '下册', label: '三年级下册' }];

  var TYPES = [
    { key: 'cn2en', label: '看中文写英文', short: '中译英', hint: '看中文意思，用键盘写出英文单词（不区分大小写）', audio: false, input: true },
    { key: 'en2cn', label: '看英文选中文', short: '英译中', hint: '看单词，选出正确的中文意思', audio: true, input: false },
    { key: 'listen', label: '听发音选词', short: '听音选词', hint: '点喇叭听发音，选出你听到的单词', audio: true, input: false },
    { key: 'spell', label: '看中文拼单词', short: '拼写', hint: '按正确顺序点亮字母，拼出这个单词', audio: true, input: false }
  ];

  var LS_KEY = 'wordexam.h5.v1';
  var store = loadStore();
  var view = document.getElementById('view');
  var cleanups = [];
  var exam = null;
  var study = null;
  var lastResult = null;

  /* ---------------- 基础工具 ---------------- */

  function loadStore() {
    var base = { accent: 'us', mistakes: [], learned: {}, records: [], progress: null };
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (!raw) return base;
      var obj = JSON.parse(raw);
      base.accent = obj.accent === 'uk' ? 'uk' : 'us';
      base.mistakes = Array.isArray(obj.mistakes) ? obj.mistakes : [];
      base.learned = obj.learned && typeof obj.learned === 'object' ? obj.learned : {};
      base.records = Array.isArray(obj.records) ? obj.records : [];
      base.progress = obj.progress || null;
    } catch (e) { /* 忽略损坏的本地数据 */ }
    return base;
  }

  function saveStore() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(store)); } catch (e) { /* 隐私模式忽略 */ }
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function shuffle(list) {
    var arr = list.slice();
    for (var i = arr.length - 1; i > 0; i -= 1) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  function normalize(value) {
    return String(value == null ? '' : value)
      .trim().toLowerCase()
      .replace(/[\u2018\u2019`\u00b4]/g, "'")
      .replace(/'/g, '')
      .replace(/\s+/g, ' ')
      .replace(/[.,!?;:\uff0c\u3002\uff01\uff1f\uff1b\uff1a\u3001"\u201c\u201d]/g, '')
      .trim();
  }

  function sameAnswer(a, b) { return normalize(a) === normalize(b); }

  function fmtDuration(sec) {
    var s = Math.max(0, Math.floor(sec || 0));
    var m = Math.floor(s / 60);
    var r = s % 60;
    return (m < 10 ? '0' : '') + m + ':' + (r < 10 ? '0' : '') + r;
  }

  function dateText(ts) {
    var d = new Date(ts || Date.now());
    function p(n) { return n < 10 ? '0' + n : '' + n; }
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function levelOf(score) {
    if (score >= 95) return { text: '优秀', code: 'A+' };
    if (score >= 85) return { text: '良好', code: 'A' };
    if (score >= 75) return { text: '合格', code: 'B' };
    if (score >= 60) return { text: '及格', code: 'C' };
    return { text: '继续加油', code: 'D' };
  }

  function wordById(id) {
    for (var i = 0; i < WORDS.length; i += 1) if (WORDS[i].id === id) return WORDS[i];
    return null;
  }

  function learn(word) { store.learned[word.id] = true; saveStore(); }
  function addMistake(word) {
    if (store.mistakes.indexOf(word.id) < 0) { store.mistakes.push(word.id); saveStore(); }
  }
  function removeMistake(id) {
    var i = store.mistakes.indexOf(id);
    if (i >= 0) { store.mistakes.splice(i, 1); saveStore(); }
  }
  function learnedCount() { return Object.keys(store.learned).length; }
  function mistakeWords() {
    return store.mistakes.map(wordById).filter(Boolean);
  }

  function toast(msg) {
    var el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    el.style.cssText = 'position:fixed;left:50%;bottom:36px;transform:translateX(-50%);background:rgba(15,23,42,.88);color:#fff;' +
      'padding:10px 18px;border-radius:999px;font-size:14px;z-index:99;pointer-events:none;transition:opacity .3s';
    document.body.appendChild(el);
    setTimeout(function () { el.style.opacity = '0'; }, 1400);
    setTimeout(function () { el.remove(); }, 1800);
  }

  /* ---------------- 发音 ---------------- */

  function speak(text, accent) {
    if (!('speechSynthesis' in window)) { toast('这个浏览器不支持语音朗读'); return; }
    var t = String(text || '').replace(/[\u00b7\u2022]/g, ' ').trim();
    if (!t) return;
    var u = new SpeechSynthesisUtterance(t);
    var lang = (accent || store.accent) === 'uk' ? 'en-GB' : 'en-US';
    u.lang = lang;
    u.rate = 0.82;
    u.pitch = 1;
    try {
      var voices = window.speechSynthesis.getVoices() || [];
      var pick = null;
      for (var i = 0; i < voices.length; i += 1) {
        if (voices[i].lang && voices[i].lang.replace('_', '-').toLowerCase() === lang.toLowerCase()) { pick = voices[i]; break; }
      }
      if (!pick) {
        for (var k = 0; k < voices.length; k += 1) {
          if (voices[k].lang && voices[k].lang.toLowerCase().indexOf('en') === 0) { pick = voices[k]; break; }
        }
      }
      if (pick) u.voice = pick;
    } catch (e) { /* 忽略 */ }
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  }

  function speakWord(word, other) {
    var accent = other ? (store.accent === 'uk' ? 'us' : 'uk') : store.accent;
    speak(word.speak || word.w, accent);
  }

  /* ---------------- 出题与判卷 ---------------- */

  function wordsInScope(scope) {
    if (scope === 'mistakes') return mistakeWords();
    if (scope && scope.indexOf('unit:') === 0) {
      var key = scope.slice(5);
      return WORDS.filter(function (w) { return (w.v + '-' + w.u) === key; });
    }
    if (scope && scope !== 'all') return WORDS.filter(function (w) { return w.v === scope; });
    return WORDS.slice();
  }

  function scopeLabel(scope) {
    if (scope === 'all') return '全部单词';
    if (scope === 'mistakes') return '错词本';
    if (scope && scope.indexOf('unit:') === 0) {
      var key = scope.slice(5);
      for (var i = 0; i < UNITS.length; i += 1) {
        if (UNITS[i].key === key) return UNITS[i].v + ' ' + UNITS[i].label;
      }
    }
    if (scope && scope !== 'all') return GRADE + scope;
    return '全部单词';
  }

  function distractors(pool, word, field, count) {
    var used = {};
    used[word[field]] = true;
    var out = [];
    for (var i = 0; i < pool.length; i += 1) {
      var v = pool[i][field];
      if (v && !used[v]) { used[v] = true; out.push(v); }
    }
    return shuffle(out).slice(0, count);
  }

  function buildQuestion(word, type, pool, index) {
    var q = {
      id: index + 1, type: type, typeLabel: '', hint: '', word: word,
      prompt: '', subPrompt: '', options: [], letters: [], answer: '', input: false
    };
    for (var i = 0; i < TYPES.length; i += 1) {
      if (TYPES[i].key === type) { q.typeLabel = TYPES[i].short; q.hint = TYPES[i].hint; q.input = !!TYPES[i].input; break; }
    }
    var values = [];
    if (type === 'cn2en') {
      q.prompt = word.cn; q.subPrompt = '请用键盘写出对应的英文单词'; q.answer = word.w;
    } else if (type === 'en2cn') {
      q.prompt = word.w; q.subPrompt = word.ipa; q.answer = word.cn;
      values = [word.cn].concat(distractors(pool, word, 'cn', 3));
    } else if (type === 'listen') {
      q.prompt = '听一听，是哪个单词？'; q.subPrompt = '点下方喇叭可反复播放'; q.answer = word.w;
      values = [word.w].concat(distractors(pool, word, 'w', 3));
    } else {
      q.prompt = word.cn; q.subPrompt = word.ipa; q.answer = word.w;
      q.letters = shuffle(word.w.split('').map(function (ch, idx) { return { ch: ch, idx: idx }; }));
    }
    q.options = shuffle(values).map(function (text, i) { return { key: i, text: text, keyText: 'ABCD'[i] }; });
    return q;
  }

  function generate(config) {
    var pool = wordsInScope(config.scope);
    if (pool.length < 4) {
      return { error: '这个范围的单词太少（至少需要 4 个），请换一个范围。', questions: [] };
    }
    var types = (config.types || []).filter(function (t) { return TYPES.some(function (x) { return x.key === t; }); });
    if (!types.length) types = ['cn2en', 'en2cn'];
    var picked = shuffle(pool);
    var count = Math.max(1, Math.min(Number(config.count) || 10, 60));
    var questions = [];
    for (var i = 0; i < count; i += 1) {
      var word = picked[i % picked.length];
      var type = types[Math.floor(Math.random() * types.length)];
      if (type === 'spell' && word.phrase) type = 'cn2en';
      questions.push(buildQuestion(word, type, pool, i));
    }
    return { error: '', questions: questions };
  }

  function grade(questions, answers) {
    var correct = 0;
    var wrongIds = [];
    var details = questions.map(function (q, i) {
      var given = answers[i] || '';
      var ok = sameAnswer(given, q.answer);
      if (ok) correct += 1;
      else if (wrongIds.indexOf(q.word.id) < 0) wrongIds.push(q.word.id);
      return { id: q.id, typeLabel: q.typeLabel, word: q.word, prompt: q.prompt, answer: q.answer, given: given, ok: ok };
    });
    var total = questions.length;
    return {
      total: total, correct: correct, wrong: total - correct,
      score: total ? Math.round((correct / total) * 100) : 0,
      wrongIds: wrongIds, details: details
    };
  }

  function sylHtml(word) {
    var parts = (word.syls || []).map(function (s) {
      return '<span class="wc-syl-item' + (s.s === 1 ? ' stress' : '') + '">' + esc(s.t) + '</span>';
    });
    return parts.join('<span class="wc-syl-sep">·</span>');
  }

  /* ---------------- 路由 ---------------- */

  function parseHash() {
    var raw = location.hash.replace(/^#/, '') || '/';
    var qi = raw.indexOf('?');
    var path = qi >= 0 ? raw.slice(0, qi) : raw;
    var query = {};
    if (qi >= 0) {
      raw.slice(qi + 1).split('&').forEach(function (pair) {
        if (!pair) return;
        var kv = pair.split('=');
        query[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1] || '');
      });
    }
    return { path: path === '' ? '/' : path, query: query };
  }

  function go(hash) { location.hash = hash; }

  function setNav(path) {
    var links = document.querySelectorAll('[data-nav]');
    for (var i = 0; i < links.length; i += 1) {
      var href = links[i].getAttribute('href').replace(/^#/, '');
      var on = (path === '/' && href === '/') ||
        (href !== '/' && path.indexOf(href.split('?')[0]) === 0);
      links[i].className = on ? 'on' : '';
    }
  }

  function render() {
    cleanups.forEach(function (fn) { try { fn(); } catch (e) { } });
    cleanups = [];
    var route = parseHash();
    setNav(route.path);
    var page = ROUTES[route.path] || ROUTES['/'];
    var out = page(route.query);
    view.innerHTML = out.html;
    if (out.mount) out.mount(view);
    window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
  }

  /* ---------------- 首页 ---------------- */

  function homeView() {
    var total = WORDS.length;
    var learned = learnedCount();
    var mistakes = store.mistakes.length;
    var records = store.records.length;
    var p = store.progress;
    var progressText = '';
    if (p && p.questions && p.questions.length) {
      var done = (p.answers || []).filter(function (a) { return a !== '' && a !== null && a !== undefined; }).length;
      progressText = (p.mode === 'formal' ? '正式考试' : '模拟考试') + ' · 已答 ' + done + ' / ' + p.questions.length + ' 题 · ' + (p.scopeLabel || '全部单词');
    }

    var html = '' +
      '<section class="hero">' +
      '  <div class="hero-top"><span class="brand">单词小考场</span><span class="brand-tag">人教版 PEP · 2024 新版</span></div>' +
      '  <p class="hero-sub">' + esc(GRADE) + ' · 考查 + 记忆 + 发音教学 · 共 ' + total + ' 词</p>' +
      '  <div class="stat-row">' +
      '    <div class="stat"><b class="stat-num">' + total + '</b><span class="stat-label">单词</span></div>' +
      '    <div class="stat"><b class="stat-num">' + UNITS.length + '</b><span class="stat-label">单元</span></div>' +
      '    <div class="stat"><b class="stat-num">' + learned + '</b><span class="stat-label">已学</span></div>' +
      '    <div class="stat"><b class="stat-num">' + mistakes + '</b><span class="stat-label">错词</span></div>' +
      '  </div>' +
      '</section>';

    if (progressText) {
      html += '<section class="card resume">' +
        '<div><b class="resume-title">有一场考试还没结束</b><span class="resume-desc">' + esc(progressText) + '</span></div>' +
        '<div class="resume-actions">' +
        '<button class="btn btn-primary" data-act="resume">继续答题</button>' +
        '<button class="btn btn-ghost" data-act="discard">放弃</button>' +
        '</div></section>';
    }

    html += '<div class="section-head"><span class="section-title">记忆与复习</span><span class="section-note">先学再考，效果更好</span></div>' +
      '<section class="fun-grid">' +
      '<button class="card fun-card" data-act="go" data-to="#/study-select"><span class="fun-icon icon-blue">学</span><span><b class="fun-title">单词学习</b><span class="fun-desc">先选册次和单元，再逐张作答</span></span></button>' +
      '<button class="card fun-card" data-act="go" data-to="#/mistakes"><span class="fun-icon icon-orange">错</span><span><b class="fun-title">错词本</b><span class="fun-desc">' + mistakes + ' 个待复习</span></span></button>' +
      '<button class="card fun-card" data-act="go" data-to="#/records"><span class="fun-icon icon-green">绩</span><span><b class="fun-title">成绩记录</b><span class="fun-desc">' + records + ' 场考试</span></span></button>' +
      '</section>';

    html += '<div class="section-head"><span class="section-title">开始考查</span><span class="section-note">两种模式，规则完全不同</span></div>' +
      '<section class="mode-grid">' +
      '<button class="mode-card mode-mock" data-act="go" data-to="#/setup?mode=mock">' +
      '  <div class="mode-head"><span class="mode-badge">练</span><span class="mode-kicker">PRACTICE · 模拟考试</span></div>' +
      '  <b class="mode-title">边答边学</b>' +
      '  <span class="mode-desc">看中文写单词或选答案，答完立刻讲解：发音、音标、音节重音和拼读要点，错了马上进错词本。</span>' +
      '  <div class="mode-foot"><span>题量自定义 · 可反复听 · 随时结束</span><span class="mode-arrow">→</span></div>' +
      '</button>' +
      '<button class="mode-card mode-formal" data-act="go" data-to="#/setup?mode=formal">' +
      '  <div class="mode-head"><span class="mode-badge badge-red">考</span><span class="mode-kicker">FORMAL EXAM · 正式考试</span></div>' +
      '  <b class="mode-title">闭卷计时</b>' +
      '  <span class="mode-desc">试卷抬头、密封线、自定义时长与答题卡；答题中不显示音标和答案，交卷后统一出分。</span>' +
      '  <div class="mode-foot"><span>时长自定义 · 答题卡 · 成绩单</span><span class="mode-arrow">→</span></div>' +
      '</button>' +
      '</section>';

    html += '<section class="card block">' +
      '<div class="setting-row"><div><b class="setting-title">发音口音</b><span class="setting-desc">单词卡、模拟考试和错词本里播放</span></div>' +
      '<button class="btn btn-soft" data-act="accent">' + (store.accent === 'uk' ? '英式发音' : '美式发音') + '</button></div>' +
      '<div class="divider"></div>' +
      '<div class="setting-row"><div><b class="setting-title">本机记录</b><span class="setting-desc">成绩 ' + records + ' 条 · 错词 ' + mistakes + ' 个 · 已学 ' + learned + ' 词</span></div>' +
      '<button class="btn btn-danger" data-act="reset">重置</button></div>' +
      '</section>' +
      '<p class="foot" style="border:0;margin-top:20px">成绩、错词本与学习进度只保存在这台设备的浏览器里；换设备或清缓存会丢失。</p>';

    return { html: html };
  }

  /* ---------------- 选册次 / 选单元 ---------------- */

  function studySelectView() {
    var vol = studySelectVol;
    var units = UNITS.filter(function (u) { return u.v === vol; });
    if (!units.some(function (u) { return u.key === studySelectUnit; })) studySelectUnit = units[0] && units[0].key;
    var cur = units.filter(function (u) { return u.key === studySelectUnit; })[0] || units[0];

    var volHtml = VOLUMES.map(function (v) {
      var list = UNITS.filter(function (u) { return u.v === v.key; });
      var cnt = list.reduce(function (s, u) { return s + u.count; }, 0);
      return '<button class="vol-card' + (v.key === vol ? ' vol-on' : '') + '" data-act="pick-vol" data-vol="' + esc(v.key) + '">' +
        '<span class="vol-name">' + esc(v.label) + '</span>' +
        '<span class="vol-count">' + cnt + ' 词 · ' + list.length + ' 个单元</span>' +
        '<span class="vol-tag">' + (v.key === vol ? '✓ 已选择' : '点此选择') + '</span></button>';
    }).join('');

    var unitHtml = units.map(function (u) {
      return '<button class="unit-card' + (u.key === studySelectUnit ? ' unit-on' : '') + '" data-act="pick-unit" data-key="' + esc(u.key) + '">' +
        '<span class="unit-label">' + esc(u.label) + '</span>' +
        '<span class="unit-title">' + esc(u.title.replace(/^Unit \d+\s*/, '')) + '</span>' +
        '<span class="unit-count">' + u.count + ' 词</span></button>';
    }).join('');

    var modeHtml = [
      { key: 'choice', name: '① 选出答案', desc: '看中文意思，从 4 个单词里选出正确的一个' },
      { key: 'write', name: '② 键盘拼写', desc: '看中文意思，用键盘把英文单词打出来' }
    ].map(function (m) {
      return '<button class="mode-item' + (studyMode === m.key ? ' on' : '') + '" data-act="pick-mode" data-mode="' + m.key + '">' +
        '<b class="mode-name">' + m.name + '</b><span class="mode-desc">' + m.desc + '</span></button>';
    }).join('');

    var html = '' +
      '<section style="margin-top:14px">' +
      '<span class="kicker">STEP 1 / 2 · 选择册次</span>' +
      '<h1 class="head-title">今天学哪一册？</h1>' +
      '<p class="head-desc">先选册次和单元，再进入单词卡。每张卡片先让你选出或写出答案，答完才显示正确单词、音标和发音教学。</p>' +
      '<span class="head-stat">已学 ' + learnedCount() + ' 词</span>' +
      '</section>' +
      '<section class="card block"><div class="block-head"><b class="block-title">1 · 册次</b></div><div class="vol-grid">' + volHtml + '</div></section>' +
      '<section class="card block"><div class="block-head"><b class="block-title">2 · 单元</b>' +
      '<span class="block-note">' + (cur ? esc(cur.title) + ' · ' + cur.count + ' 词' : '') + '</span></div>' +
      '<div class="unit-grid">' + unitHtml + '</div></section>' +
      '<section class="card block"><div class="block-head"><b class="block-title">3 · 答题方式</b></div>' +
      '<div class="mode-grid">' + modeHtml + '</div>' +
      '<span class="block-tip">两种方式都是「先作答、后揭晓」，答错会自动加入错词本。</span></section>' +
      '<div class="start-bar"><div class="summary"><b class="summary-line">' + (cur ? esc(cur.title) + ' · ' + cur.count + ' 词' : '请选择单元') + '</b>' +
      '<span class="summary-sub">答完一张卡，才会出现正确单词和发音教学</span></div>' +
      '<button class="btn btn-primary start-btn" data-act="start-study"' + (cur ? '' : ' disabled') + '>开始学习 →</button></div>';

    return { html: html };
  }

  /* ---------------- 单词卡 ---------------- */

  function studyView() {
    if (!study || !study.list.length) { go('#/study-select'); return { html: '' }; }
    var word = study.list[study.index];
    var progressText = (study.index + 1) + ' / ' + study.list.length;
    var unitTitle = word.unit;

    var html = '<section style="margin-top:14px">' +
      '<span class="kicker">STEP 2 / 2 · 单词卡</span>' +
      '<h1 class="head-title">先作答，再看答案</h1>' +
      '<p class="head-desc">每张卡片先给出中文意思，请你选出或写出英文单词；作答后才会显示正确单词、音标、音节和发音教学。</p>' +
      '</section>' +
      '<div class="card block" style="display:flex;justify-content:space-between;align-items:center;gap:12px">' +
      '<div><b>' + esc(unitTitle) + '</b><div class="record-sub">' + progressText + ' · 已学 ' + learnedCount() + ' 词</div></div>' +
      '<button class="btn btn-soft" data-act="go" data-to="#/study-select">← 换册次 / 单元</button>' +
      '</div>' +
      '<div class="chip-row" style="margin:0 0 12px">' +
      '<button class="chip' + (study.mode === 'choice' ? ' on' : '') + '" data-act="study-mode" data-mode="choice">① 选出答案</button>' +
      '<button class="chip' + (study.mode === 'write' ? ' on' : '') + '" data-act="study-mode" data-mode="write">② 键盘拼写</button>' +
      '</div>';

    if (!study.revealed) {
      html += '<div class="card quiz-card">' +
        '<div class="wc-top"><span>' + progressText + '</span><span>' + esc(word.v) + ' · Unit ' + word.u + '</span></div>' +
        '<span class="quiz-cap">这个意思用英语怎么说？</span>' +
        '<b class="quiz-cn">' + esc(word.cn) + '</b>';
      if (study.mode === 'choice') {
        html += '<div class="quiz-options">' + study.options.map(function (o, i) {
          return '<button class="quiz-option" data-act="study-choose" data-text="' + esc(o) + '">' +
            '<span class="qo-key">' + 'ABCD'[i] + '</span><span>' + esc(o) + '</span></button>';
        }).join('') + '</div>';
      } else {
        html += '<div class="quiz-write">' +
          '<input class="quiz-input" id="study-input" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="在这里用键盘打出英文单词" />' +
          '<span class="quiz-tip">大小写不区分 · 短语中间加空格 · 不会可以点下面「直接看答案」</span>' +
          '<button class="btn btn-primary" data-act="study-submit-write" style="width:100%">确认答案</button></div>';
      }
      html += '<div class="quiz-actions"><button class="btn btn-ghost quiz-skip" data-act="study-reveal">不会 · 直接看答案</button></div></div>';
    } else {
      var ok = study.ok;
      html += '<div class="result-banner ' + (ok ? 'banner-ok' : 'banner-no') + '">' +
        '<b class="banner-title">' + (ok ? '✓ 答对了' : '再看一遍正确答案') + '</b>' +
        (ok ? '' : '<span class="banner-given">你的答案：' + esc(study.picked || '未作答') + '</span>') + '</div>' +
        '<div class="card word-card">' +
        '<div class="wc-top"><span>' + progressText + '</span><span>' + esc(word.v) + ' · Unit ' + word.u + '</span></div>' +
        '<b class="wc-word">' + esc(word.w) + '</b>' +
        '<div class="wc-audio"><button class="audio-main" data-act="play">▶ 听发音（' + (store.accent === 'uk' ? '英式' : '美式') + '）</button>' +
        '<button class="audio-alt" data-act="play-other">另一种口音</button></div>' +
        '<span class="wc-ipa">' + esc(word.ipa) + '</span>' +
        '<div class="wc-syl"><span class="wc-syl-label">音节拆分</span>' + sylHtml(word) + '</div>' +
        '<div class="wc-meaning"><b class="wc-cn">' + esc(word.cn) + '</b></div></div>' +
        '<div class="card tips"><b class="tips-title">发音教学要点</b>' +
        (word.tips || []).map(function (t) { return '<div class="tip-row"><span class="tip-dot">·</span><span class="tip-text">' + esc(t) + '</span></div>'; }).join('') +
        '<span class="tips-foot">主重音音节用橙色标出，读得更响、更长一点。</span></div>';
    }

    html += '<div class="control-bar">' +
      '<button class="btn btn-ghost" data-act="study-prev"' + (study.index === 0 ? ' disabled' : '') + '>上一个</button>' +
      (study.revealed ? '<button class="btn ' + (study.marked ? 'btn-danger' : 'btn-outline') + '" data-act="study-mark">' + (study.marked ? '移出错词本' : '没记住') + '</button>' : '') +
      '<button class="btn btn-primary" data-act="study-next">' + (study.index >= study.list.length - 1 ? '学完了' : '下一个 →') + '</button>' +
      '</div>';

    return {
      html: html,
      mount: function (root) {
        var input = root.querySelector('#study-input');
        if (input) { input.focus(); }
      }
    };
  }

  function ensureStudyData() {
    if (!study) return;
    var word = study.list[study.index];
    var pool = wordsInScope(study.vol + '-' + word.u);
    if (pool.length < 4) pool = WORDS;
    var others = shuffle(pool.filter(function (w) { return w.id !== word.id; })).slice(0, 3).map(function (w) { return w.w; });
    study.options = shuffle([word.w].concat(others));
    study.revealed = false;
    study.picked = '';
    study.ok = false;
    study.marked = store.mistakes.indexOf(word.id) >= 0;
  }

  /* ---------------- 出题设置 ---------------- */

  var setupState = null;

  function setupView(query) {
    var mode = query.mode === 'formal' ? 'formal' : 'mock';
    if (!setupState || setupState.mode !== mode) {
      setupState = {
        mode: mode, scope: 'all', count: mode === 'formal' ? 20 : 10,
        duration: 15, types: ['cn2en', 'en2cn', 'spell'], candidate: '', vol: '上册', unit: ''
      };
    }
    var s = setupState;
    var poolCount = wordsInScope(s.scope).length;

    var scopes = [
      { key: 'all', label: '全部单词' },
      { key: '上册', label: '三年级上册' },
      { key: '下册', label: '三年级下册' }
    ];
    if (store.mistakes.length) scopes.push({ key: 'mistakes', label: '错词本' });

    var scopeHtml = scopes.map(function (sc) {
      return '<button class="chip' + (s.scope === sc.key ? ' on' : '') + '" data-act="scope" data-key="' + esc(sc.key) + '">' +
        esc(sc.label) + ' · ' + wordsInScope(sc.key).length + '</button>';
    }).join('');

    var volUnits = UNITS.filter(function (u) { return u.v === s.vol; });
    var volTabs = VOLUMES.map(function (v) {
      return '<button class="volume-tab' + (s.vol === v.key ? ' on' : '') + '" data-act="setup-vol" data-vol="' + esc(v.key) + '">' + esc(v.label) + '</button>';
    }).join('');
    var unitChips = volUnits.map(function (u) {
      return '<button class="chip' + (s.scope === 'unit:' + u.key ? ' on' : '') + '" data-act="scope" data-key="unit:' + esc(u.key) + '">' +
        esc(u.label) + ' · ' + u.count + '词</button>';
    }).join('');

    var counts = [5, 10, 15, 20, 30];
    var countHtml = counts.map(function (n) {
      return '<button class="chip' + (s.count === n ? ' on' : '') + '" data-act="setup-count" data-value="' + n + '">' + n + ' 题</button>';
    }).join('');

    var typeHtml = TYPES.map(function (t) {
      var on = s.types.indexOf(t.key) >= 0;
      return '<button class="type-item' + (on ? ' on' : '') + '" data-act="setup-type" data-key="' + t.key + '">' +
        '<span class="check-box">' + (on ? '✓' : '') + '</span>' +
        '<span class="type-text"><b class="type-title">' + t.label + '</b><span class="type-hint">' + t.hint + '</span></span></button>';
    }).join('');

    var durations = [10, 15, 20, 30, 45];
    var durHtml = durations.map(function (n) {
      return '<button class="chip' + (s.duration === n ? ' on' : '') + '" data-act="setup-duration" data-value="' + n + '">' + n + ' 分钟</button>';
    }).join('');

    var rules = [
      '交卷后统一出分，答题过程中不显示音标与正确答案。',
      '考试中途离开会暂存进度，下次可以从首页「继续答题」接着做。',
      '时间到会自动交卷，未作答的题按错题处理。',
      '答错的单词会自动进入错词本，方便之后专项复习。'
    ];

    var html = '<section style="margin-top:14px">' +
      '<span class="kicker">' + (mode === 'formal' ? 'FORMAL EXAM · 正式考试' : 'PRACTICE · 模拟考试') + '</span>' +
      '<h1 class="head-title">' + (mode === 'formal' ? '闭卷计时，交卷出分' : '边答边学，即时讲解') + '</h1>' +
      '<p class="head-desc">' + (mode === 'formal'
        ? '看中文写英文、听音选词或拼写；答题中不显示答案，交卷后统一看成绩单。'
        : '每题作答后立刻讲解发音、音标与拼读要点，适合先把词记牢。') + '</p></section>' +

      '<section class="card block"><div class="block-head"><b class="block-title">1 · 考查范围</b>' +
      '<span class="block-note">当前 ' + poolCount + ' 词</span></div>' +
      '<div class="chip-row">' + scopeHtml + '</div>' +
      '<div class="sub-block"><span class="sub-label">或按单元单独考查</span>' +
      '<div class="volume-tabs">' + volTabs + '</div>' +
      '<div class="chip-row">' + unitChips + '</div></div></section>' +

      '<section class="card block"><div class="block-head"><b class="block-title">2 · 题量（自定义）</b>' +
      '<span class="block-note">可填 1 ~ 60 题</span></div>' +
      '<div class="num-stepper">' +
      '<button class="step-btn" data-act="setup-count-step" data-delta="-1">−</button>' +
      '<input class="num-input" id="count-input" type="number" min="1" max="60" value="' + s.count + '" />' +
      '<span class="num-unit">题</span>' +
      '<button class="step-btn" data-act="setup-count-step" data-delta="1">＋</button></div>' +
      '<span class="quick-label">常用题量（点一下即可填入）</span><div class="chip-row">' + countHtml + '</div>' +
      '<span class="block-tip">题数超过所选范围的单词数时，会随机重复抽词。</span></section>' +

      '<section class="card block"><div class="block-head"><b class="block-title">3 · 题型</b>' +
      '<span class="block-note">可多选，随机出题</span></div>' +
      '<div class="type-list">' + typeHtml + '</div></section>';

    if (mode === 'formal') {
      html += '<section class="card block"><div class="block-head"><b class="block-title">4 · 考场设置</b>' +
        '<span class="block-note">时长自定义</span></div>' +
        '<span class="sub-label">考试时长（分钟）</span>' +
        '<div class="num-stepper">' +
        '<button class="step-btn" data-act="setup-dur-step" data-delta="-1">−</button>' +
        '<input class="num-input" id="dur-input" type="number" min="1" max="120" value="' + s.duration + '" />' +
        '<span class="num-unit">分钟</span>' +
        '<button class="step-btn" data-act="setup-dur-step" data-delta="5">＋</button></div>' +
        '<span class="quick-label">常用时长（点一下即可填入）</span><div class="chip-row">' + durHtml + '</div>' +
        '<span class="block-tip">可填 1 ~ 120 分钟，时间到会自动交卷。</span>' +
        '<span class="sub-label name-label">考生姓名（选填，显示在试卷抬头）</span>' +
        '<input class="name-input" id="name-input" maxlength="12" placeholder="例如：小明" value="' + esc(s.candidate) + '" />' +
        '<div class="rules"><b class="rules-title">考场须知</b>' +
        rules.map(function (r, i) { return '<div class="rule-item"><span class="rule-dot">' + (i + 1) + '</span><span class="rule-text">' + r + '</span></div>'; }).join('') +
        '</div></section>';
    }

    html += '<div class="start-bar"><div class="summary">' +
      '<b class="summary-line">' + esc(scopeLabel(s.scope)) + ' · ' + s.count + ' 题</b>' +
      '<span class="summary-sub">' + (mode === 'formal' ? '限时 ' + s.duration + ' 分钟 · 交卷出分' : '不限时 · 每题即时讲解') + '</span></div>' +
      '<button class="btn start-btn ' + (mode === 'formal' ? 'start-formal' : 'btn-primary') + '" data-act="start-exam">' +
      (mode === 'formal' ? '开始正式考试' : '开始模拟练习') + '</button></div>';

    return {
      html: html,
      mount: function (root) {
        var c = root.querySelector('#count-input');
        if (c) c.addEventListener('input', function () { s.count = Math.max(1, Math.min(60, Number(this.value) || 1)); });
        var d = root.querySelector('#dur-input');
        if (d) d.addEventListener('input', function () { s.duration = Math.max(1, Math.min(120, Number(this.value) || 1)); });
        var n = root.querySelector('#name-input');
        if (n) n.addEventListener('input', function () { s.candidate = this.value.slice(0, 12); });
      }
    };
  }

  /* ---------------- 考试 ---------------- */

  function startExam() {
    var s = setupState;
    if (!s.types.length) { toast('至少选一种题型'); return; }
    if (s.scope === 'mistakes' && store.mistakes.length < 4) { toast('错词太少了，先做几套题再来'); return; }
    var res = generate({ scope: s.scope, types: s.types, count: s.count });
    if (res.error) { toast(res.error); return; }
    exam = {
      mode: s.mode,
      questions: res.questions,
      answers: res.questions.map(function () { return ''; }),
      index: 0,
      revealed: res.questions.map(function () { return false; }),
      startTs: Date.now(),
      duration: s.duration * 60,
      scopeLabel: scopeLabel(s.scope),
      candidate: s.candidate || '',
      submitted: false,
      spellPicked: []
    };
    store.progress = null;
    saveStore();
    go('#/exam');
  }

  function examView() {
    if (!exam) { go('#/'); return { html: '' }; }
    var q = exam.questions[exam.index];
    var isFormal = exam.mode === 'formal';
    var total = exam.questions.length;
    var answered = exam.answers.filter(function (a) { return a !== ''; }).length;
    var revealed = isFormal ? !!exam.answers[exam.index] : exam.revealed[exam.index];
    var ok = revealed && sameAnswer(exam.answers[exam.index], q.answer);

    var html = '';

    if (isFormal) {
      html += '<section class="paper-head"><div class="paper-title-row">' +
        '<b class="paper-title">人教版 PEP 三年级英语 · 单词测试卷</b>' +
        '<span class="timer" id="timer">' + fmtDuration(exam.duration - Math.floor((Date.now() - exam.startTs) / 1000)) + '</span></div>' +
        '<div class="paper-meta"><span>姓名：' + esc(exam.candidate || '__________') + '</span>' +
        '<span>范围：' + esc(exam.scopeLabel) + '</span><span>共 ' + total + ' 题</span></div>' +
        '<div class="seal-line"><span>密 封 线 内 不 要 答 题</span></div></section>' +
        '<div class="exam-tools"><span class="tool-hint">第 ' + (exam.index + 1) + ' 题 / 共 ' + total + ' 题 · ' + q.typeLabel + '</span>' +
        '<button class="tool-btn" data-act="sheet">答题卡 ' + answered + '/' + total + '</button></div>';
    } else {
      var pct = Math.round(((exam.index) / total) * 100);
      html += '<section class="mock-head"><div style="display:flex;justify-content:space-between">' +
        '<b class="mock-kicker">模拟考试 · 边答边学</b><span class="mock-timer" id="timer">' + fmtDuration(Math.floor((Date.now() - exam.startTs) / 1000)) + '</span></div>' +
        '<div class="progress-track"><div class="progress-fill" style="width:' + pct + '%"></div></div>' +
        '<span class="mock-progress">第 ' + (exam.index + 1) + ' / ' + total + ' 题 · 已答 ' + answered + ' 题 · ' + esc(exam.scopeLabel) + '</span></section>';
    }

    html += '<div class="card question-card"><div class="q-head"><span class="q-no">第 ' + (exam.index + 1) + ' 题</span>' +
      '<span class="q-type">' + q.typeLabel + '</span></div>' +
      '<span class="q-hint">' + q.hint + '</span>' +
      '<b class="q-prompt">' + esc(q.prompt) + '</b>' +
      (!isFormal && q.subPrompt ? '<span class="q-sub">' + esc(q.subPrompt) + '</span>' : '');

    if (q.type === 'listen') {
      html += '<div class="audio-row"><button class="audio-btn" data-act="play-q">🔊 播放发音</button></div>';
    }

    if (q.input) {
      var shown = exam.answers[exam.index] || '';
      html += '<div class="write-area"><span class="write-cap">用键盘打出英文单词</span>' +
        '<input class="write-input' + (revealed ? (ok ? ' ok' : ' bad') : '') + '" id="exam-input" autocomplete="off" autocapitalize="off" spellcheck="false" ' +
        'value="' + esc(shown) + '" ' + (isFormal ? '' : revealed ? 'disabled' : '') + ' placeholder="在这里输入英文单词" />' +
        '<span class="write-tip">大小写不区分 · 短语中间加空格 · 撇号可省略（如 oclock）</span>' +
        (revealed ? '<span class="write-state ' + (ok ? 'state-ok' : 'state-no') + '">' + (ok ? '✓ 写对了' : '✕ 正确答案：' + esc(q.answer)) + '</span>' : '') +
        '<div class="write-actions">' +
        (!revealed ? '<button class="btn btn-primary" data-act="submit-write">确认答案</button>' : '') +
        (isFormal ? '<button class="btn btn-outline" data-act="next">下一题 →</button>' : '') +
        '</div></div>';
    } else if (q.type === 'spell') {
      html += '<div class="spell-area"><div class="spell-slots">' +
        (exam.spellPicked.length === 0 ? '<span class="spell-placeholder">点下方字母，按顺序拼出单词（点已选字母可撤销）</span>' : '') +
        exam.spellPicked.map(function (p, i) {
          return '<span class="spell-slot" data-act="spell-remove" data-pos="' + i + '">' + esc(p.ch) + '</span>';
        }).join('') + '</div>' +
        '<div class="letter-grid">' + q.letters.map(function (L) {
          var used = exam.spellPicked.some(function (p) { return p.idx === L.idx; });
          return '<span class="letter' + (used ? ' letter-used' : '') + '" data-act="spell-tap" data-idx="' + L.idx + '">' + esc(L.ch) + '</span>';
        }).join('') + '</div>' +
        '<div class="spell-actions"><button class="btn btn-ghost" data-act="spell-clear">清空</button>' +
        '<button class="btn btn-primary" data-act="submit-spell">确认拼写</button></div></div>';
    } else {
      html += '<div class="options">' + q.options.map(function (o) {
        var state = '';
        if (revealed) {
          if (sameAnswer(o.text, q.answer)) state = ' option-right';
          else if (sameAnswer(o.text, exam.answers[exam.index] || '')) state = ' option-wrong';
        }
        var mark = state === ' option-right' ? '<span class="option-mark">✓</span>' : (state === ' option-wrong' ? '<span class="option-mark">✕</span>' : '');
        return '<button class="option' + state + '" data-act="choose" data-text="' + esc(o.text) + '">' +
          '<span class="option-key">' + o.keyText + '</span><span class="option-text">' + esc(o.text) + '</span>' + mark + '</button>';
      }).join('') + '</div>';
    }

    html += '</div>';

    if (!isFormal && revealed) {
      var w = q.word;
      html += '<section class="teach-card"><div class="teach-head ' + (ok ? 'teach-ok' : 'teach-no') + '">' +
        '<b class="teach-badge">' + (ok ? '答对了' : '再看一遍') + '</b>' +
        '<span class="teach-answer">正确答案 ' + esc(q.answer) + '</span></div>' +
        '<div class="teach-body"><div class="teach-word-row"><b class="teach-word">' + esc(w.w) + '</b>' +
        '<button class="play-circle" data-act="play">▶</button></div>' +
        '<span class="teach-ipa">' + esc(w.ipa) + '</span>' +
        '<div class="syl-row"><span class="syl-label">音节拆分</span>' + sylHtml(w) + '</div>' +
        '<span class="teach-cn">' + esc(w.cn) + '</span>' +
        (!ok && q.input ? '<span class="teach-mine">你写的是：' + esc(exam.answers[exam.index] || '未作答') + '</span>' : '') +
        '<div class="tips" style="border:0;padding:0;margin-top:12px"><b class="tips-title">发音教学要点</b>' +
        (w.tips || []).map(function (t) { return '<div class="tip-row"><span class="tip-dot">·</span><span class="tip-text">' + esc(t) + '</span></div>'; }).join('') +
        '</div>' +
        '<div class="teach-actions"><button class="btn btn-soft" data-act="play-other">听另一种口音</button>' +
        '<button class="btn btn-primary" data-act="next">' + (exam.index >= total - 1 ? '完成练习' : '下一题 →') + '</button></div></div></section>';
    }

    html += '<div class="foot-bar">' +
      '<button class="btn btn-ghost foot-btn" data-act="prev"' + (exam.index === 0 ? ' disabled' : '') + '>上一题</button>' +
      (isFormal ? '<button class="btn btn-outline foot-btn" data-act="sheet">答题卡</button>'
        : '<button class="btn btn-outline foot-btn" data-act="skip">跳过</button>') +
      '<button class="btn foot-btn ' + (isFormal ? 'foot-submit' : 'btn-primary') + '" data-act="submit-exam">' +
      (isFormal ? '交卷' : '结束练习') + '</button></div>' +
      '<div class="exit-row"><span class="exit-link" data-act="exit">暂存并退出 · 下次可「继续答题」</span></div>';

    return {
      html: html,
      mount: function (root) {
        var input = root.querySelector('#exam-input');
        if (input) {
          input.addEventListener('input', function () {
            if (!exam) return;
            exam.answers[exam.index] = this.value;
          });
          if (!isFormal) input.focus();
        }
        var timerEl = root.querySelector('#timer');
        var tick = function () {
          if (!exam || exam.submitted) return;
          var elapsed = Math.floor((Date.now() - exam.startTs) / 1000);
          if (isFormal) {
            var left = exam.duration - elapsed;
            if (timerEl) {
              timerEl.textContent = fmtDuration(left);
              if (left <= 60) timerEl.className = 'timer timer-danger';
            }
            if (left <= 0) { submitExam(true); }
          } else if (timerEl) {
            timerEl.textContent = fmtDuration(elapsed);
          }
        };
        var id = setInterval(tick, 500);
        cleanups.push(function () { clearInterval(id); });
        tick();
      }
    };
  }

  function submitExam(auto) {
    if (!exam) return;
    if (!auto) {
      var unanswered = exam.answers.filter(function (a) { return a === ''; }).length;
      var msg = exam.mode === 'formal'
        ? (unanswered ? '还有 ' + unanswered + ' 题没作答，确定交卷吗？' : '确定交卷并查看成绩吗？')
        : '结束练习并查看本次结果？';
      if (!window.confirm(msg)) return;
    }
    var res = grade(exam.questions, exam.answers);
    res.questions = exam.questions;
    res.mode = exam.mode;
    res.scopeLabel = exam.scopeLabel;
    res.durationSec = Math.floor((Date.now() - exam.startTs) / 1000);
    res.candidate = exam.candidate;
    res.ts = Date.now();
    res.wrongIds.forEach(function (id) {
      var w = wordById(id);
      if (w) addMistake(w);
    });
    exam.questions.forEach(function (qq, i) {
      if (exam.answers[i]) learn(qq.word);
    });
    store.records.unshift({
      ts: res.ts, mode: res.mode, scopeLabel: res.scopeLabel,
      total: res.total, correct: res.correct, score: res.score, durationSec: res.durationSec
    });
    store.records = store.records.slice(0, 100);
    store.progress = null;
    saveStore();
    lastResult = res;
    exam = null;
    go('#/result');
  }

  /* ---------------- 成绩单 ---------------- */

  function resultView() {
    if (!lastResult) {
      return {
        html: '<div class="empty-state"><span class="empty-icon">📄</span><b class="empty-title">还没有可显示的成绩</b>' +
          '<span class="empty-desc">先做一套题，交卷后这里会出现成绩单。</span>' +
          '<div style="margin-top:18px"><button class="btn btn-primary" data-act="go" data-to="#/setup?mode=mock">开始模拟考试</button></div></div>'
      };
    }
    var r = lastResult;
    var lv = levelOf(r.score);
    var html = '<section class="result-hero" style="margin-top:14px">' +
      '<div class="result-score">' + r.score + '</div>' +
      '<span class="result-level">' + lv.text + ' · ' + lv.code + '</span>' +
      '<div class="result-meta"><div><b>' + r.total + '</b>题量</div><div><b>' + r.correct + '</b>答对</div><div><b>' + r.wrong + '</b>答错</div></div>' +
      '</section>' +
      '<div class="card block"><div class="record-sub">' + (r.mode === 'formal' ? '正式考试' : '模拟考试') + ' · ' + esc(r.scopeLabel) +
      ' · 用时 ' + fmtDuration(r.durationSec) + ' · ' + dateText(r.ts) + '</div>' +
      '<div style="display:flex;gap:10px;margin-top:14px;flex-wrap:wrap">' +
      '<button class="btn btn-primary" data-act="go" data-to="#/setup?mode=' + (r.mode === 'formal' ? 'formal' : 'mock') + '">再来一次</button>' +
      '<button class="btn btn-ghost" data-act="go" data-to="#/mistakes">看错词本</button>' +
      '<button class="btn btn-ghost" data-act="go" data-to="#/records">成绩记录</button></div></div>' +
      '<div class="section-head"><span class="section-title">逐题对照</span><span class="section-note">答错的已自动进入错词本</span></div>' +
      '<section class="card">';

    r.details.forEach(function (d) {
      html += '<div class="detail-row"><span class="detail-no">' + d.id + '</span>' +
        '<div class="detail-main"><b class="detail-word">' + esc(d.word.w) + '</b>' +
        '<span class="detail-sub">' + esc(d.word.ipa) + ' · ' + esc(d.word.cn) + '</span>' +
        (d.ok ? '' : '<span class="detail-sub" style="color:var(--red)">你的答案：' + esc(d.given || '未作答') + '</span>') +
        '</div><span class="detail-mark ' + (d.ok ? 'mark-ok' : 'mark-no') + '">' + (d.ok ? '✓' : '✕') + '</span></div>';
    });

    html += '</section>';
    return { html: html };
  }

  /* ---------------- 错词本 ---------------- */

  function mistakesView() {
    var list = mistakeWords();
    var html = '<section style="margin-top:14px"><span class="kicker">REVIEW · 错词本</span>' +
      '<h1 class="head-title">错词本</h1>' +
      '<p class="head-desc">答错或标记「没记住」的单词都收在这里，可听发音、可专项考。</p></section>';

    if (!list.length) {
      return {
        html: html + '<div class="empty-state"><span class="empty-icon">🎉</span><b class="empty-title">错词本是空的</b>' +
          '<span class="empty-desc">继续保持，或者去做一套题试试。</span>' +
          '<div style="margin-top:18px"><button class="btn btn-primary" data-act="go" data-to="#/setup?mode=mock">去练习</button></div></div>'
      };
    }

    html += '<div class="card block" style="display:flex;justify-content:space-between;align-items:center;gap:12px">' +
      '<div><b>' + list.length + ' 个错词</b><div class="record-sub">按错误累积排序，随时可以移出</div></div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
      '<button class="btn btn-primary" data-act="review-mistakes">只考这些词</button>' +
      '<button class="btn btn-danger" data-act="clear-mistakes">清空</button></div></div>' +
      '<section class="card">';

    list.forEach(function (w) {
      html += '<div class="mistake-row"><div style="flex:1;min-width:0">' +
        '<b class="mistake-word">' + esc(w.w) + '</b>' +
        '<div class="mistake-sub">' + esc(w.ipa) + ' · ' + esc(w.cn) + ' · ' + esc(w.v) + ' Unit ' + w.u + '</div></div>' +
        '<button class="icon-btn" data-act="play-word" data-id="' + w.id + '" title="听发音">🔊</button>' +
        '<button class="icon-btn" data-act="drop-word" data-id="' + w.id + '" title="移出错词本">✓</button></div>';
    });

    html += '</section>';
    return { html: html };
  }

  /* ---------------- 成绩记录 ---------------- */

  function recordsView() {
    var list = store.records;
    var html = '<section style="margin-top:14px"><span class="kicker">RECORDS · 成绩记录</span>' +
      '<h1 class="head-title">成绩记录</h1>' +
      '<p class="head-desc">最近 100 场考试的成绩，只保存在本机。</p></section>';

    if (!list.length) {
      return {
        html: html + '<div class="empty-state"><span class="empty-icon">📊</span><b class="empty-title">还没有考试记录</b>' +
          '<span class="empty-desc">做完一套题，成绩会自动记在这里。</span>' +
          '<div style="margin-top:18px"><button class="btn btn-primary" data-act="go" data-to="#/setup?mode=formal">开始正式考试</button></div></div>'
      };
    }

    html += '<section class="card">';
    list.forEach(function (rec) {
      var lv = levelOf(rec.score);
      html += '<div class="record-row"><div class="record-score">' + rec.score + '</div>' +
        '<div class="record-main"><b class="record-title">' + (rec.mode === 'formal' ? '正式考试' : '模拟考试') + ' · ' + esc(rec.scopeLabel) + '</b>' +
        '<div class="record-sub">' + rec.correct + '/' + rec.total + ' 题 · ' + lv.text + ' · 用时 ' + fmtDuration(rec.durationSec) + ' · ' + dateText(rec.ts) + '</div></div></div>';
    });
    html += '</section><div style="margin-top:16px;text-align:center">' +
      '<button class="btn btn-danger" data-act="clear-records">清空成绩记录</button></div>';
    return { html: html };
  }

  /* ---------------- 路由表 ---------------- */

  var ROUTES = {
    '/': homeView,
    '/study-select': studySelectView,
    '/study': studyView,
    '/setup': setupView,
    '/exam': examView,
    '/result': resultView,
    '/mistakes': mistakesView,
    '/records': recordsView
  };

  /* ---------------- 交互 ---------------- */

  var studySelectVol = '上册';
  var studySelectUnit = '上册-1';
  var studyMode = 'choice';

  function startStudy() {
    var units = UNITS.filter(function (u) { return u.v === studySelectVol; });
    var u = units.filter(function (x) { return x.key === studySelectUnit; })[0];
    if (!u) { toast('请先选择单元'); return; }
    var list = WORDS.filter(function (w) { return (w.v + '-' + w.u) === u.key; });
    if (!list.length) { toast('这个单元还没有单词'); return; }
    study = { vol: studySelectVol, unit: u.key, list: list, index: 0, mode: studyMode, revealed: false, ok: false, picked: '', options: [], marked: false };
    ensureStudyData();
    go('#/study');
  }

  function studyAnswer(given) {
    var word = study.list[study.index];
    study.picked = given;
    study.ok = sameAnswer(given, word.w);
    study.revealed = true;
    learn(word);
    if (!study.ok) addMistake(word);
    study.marked = store.mistakes.indexOf(word.id) >= 0;
    render();
  }

  function studyNext() {
    if (!study) return;
    if (study.index >= study.list.length - 1) {
      toast('这一册学完了，换个单元继续吧');
      go('#/study-select');
      return;
    }
    study.index += 1;
    ensureStudyData();
    render();
  }

  function saveProgressAndExit() {
    if (!exam) { go('#/'); return; }
    store.progress = {
      mode: exam.mode,
      questions: exam.questions,
      answers: exam.answers,
      index: exam.index,
      revealed: exam.revealed,
      startTs: exam.startTs,
      duration: exam.duration,
      scopeLabel: exam.scopeLabel,
      candidate: exam.candidate
    };
    saveStore();
    exam = null;
    toast('进度已暂存，可从首页继续');
    go('#/');
  }

  function resumeExam() {
    var p = store.progress;
    if (!p) { go('#/'); return; }
    exam = {
      mode: p.mode, questions: p.questions, answers: p.answers || [], index: p.index || 0,
      revealed: p.revealed || p.questions.map(function () { return false; }),
      startTs: p.startTs || Date.now(), duration: p.duration || 900,
      scopeLabel: p.scopeLabel || '全部单词', candidate: p.candidate || '',
      submitted: false, spellPicked: []
    };
    store.progress = null;
    saveStore();
    go('#/exam');
  }

  document.addEventListener('click', function (ev) {
    var el = ev.target.closest('[data-act]');
    if (!el) return;
    var act = el.dataset.act;
    var q = exam;

    switch (act) {
      case 'go': go(el.dataset.to); break;
      case 'accent':
        store.accent = store.accent === 'uk' ? 'us' : 'uk';
        saveStore(); render();
        toast(store.accent === 'uk' ? '已切换英式发音' : '已切换美式发音');
        break;
      case 'reset':
        if (!window.confirm('将清除本机所有成绩记录、错词本、学习进度和未完成的考试，确定吗？')) return;
        store = { accent: store.accent, mistakes: [], learned: {}, records: [], progress: null };
        saveStore(); render(); toast('已重置');
        break;
      case 'resume': resumeExam(); break;
      case 'discard':
        if (!window.confirm('放弃这场考试？当前进度会被清除，成绩不会记录。')) return;
        store.progress = null; saveStore(); render(); toast('已放弃');
        break;

      case 'pick-vol':
        studySelectVol = el.dataset.vol;
        var list = UNITS.filter(function (u) { return u.v === studySelectVol; });
        studySelectUnit = list[0] ? list[0].key : '';
        render();
        break;
      case 'pick-unit': studySelectUnit = el.dataset.key; render(); break;
      case 'pick-mode': studyMode = el.dataset.mode; render(); break;
      case 'start-study': startStudy(); break;

      case 'study-mode':
        study.mode = el.dataset.mode; study.revealed = false; render();
        break;
      case 'study-choose': studyAnswer(el.dataset.text); break;
      case 'study-submit-write': {
        var inp = document.getElementById('study-input');
        studyAnswer(inp ? inp.value : '');
        break;
      }
      case 'study-reveal': studyAnswer(''); break;
      case 'study-prev':
        if (study.index > 0) { study.index -= 1; ensureStudyData(); render(); }
        break;
      case 'study-next': studyNext(); break;
      case 'study-mark': {
        var w = study.list[study.index];
        if (store.mistakes.indexOf(w.id) >= 0) { removeMistake(w.id); study.marked = false; toast('已移出错词本'); }
        else { addMistake(w); study.marked = true; toast('已加入错词本'); }
        render();
        break;
      }
      case 'play': {
        var cur = act === 'play' && q && q.questions ? q.questions[q.index].word : (study ? study.list[study.index] : null);
        if (cur) speakWord(cur, false);
        break;
      }
      case 'play-other': {
        var cur2 = q && q.questions ? q.questions[q.index].word : (study ? study.list[study.index] : null);
        if (cur2) speakWord(cur2, true);
        break;
      }
      case 'play-q':
        if (q && q.questions) speakWord(q.questions[q.index].word, false);
        break;
      case 'play-word':
        var pw = wordById(Number(el.dataset.id));
        if (pw) speakWord(pw, false);
        break;
      case 'drop-word': removeMistake(Number(el.dataset.id)); render(); break;
      case 'clear-mistakes':
        if (!window.confirm('清空错词本？')) return;
        store.mistakes = []; saveStore(); render(); toast('已清空');
        break;
      case 'review-mistakes':
        setupState = { mode: 'mock', scope: 'mistakes', count: Math.min(20, Math.max(4, store.mistakes.length)), duration: 15, types: ['cn2en', 'en2cn'], candidate: '', vol: '上册', unit: '' };
        go('#/setup?mode=mock');
        break;
      case 'clear-records':
        if (!window.confirm('清空全部成绩记录？')) return;
        store.records = []; saveStore(); render(); toast('已清空');
        break;

      case 'scope': setupState.scope = el.dataset.key; render(); break;
      case 'setup-vol': setupState.vol = el.dataset.vol; render(); break;
      case 'setup-count': setupState.count = Number(el.dataset.value); render(); break;
      case 'setup-duration': setupState.duration = Number(el.dataset.value); render(); break;
      case 'setup-type': {
        var i = setupState.types.indexOf(el.dataset.key);
        if (i >= 0) setupState.types.splice(i, 1); else setupState.types.push(el.dataset.key);
        render();
        break;
      }
      case 'setup-count-step': setupState.count = Math.max(1, Math.min(60, setupState.count + Number(el.dataset.delta))); render(); break;
      case 'setup-dur-step': setupState.duration = Math.max(1, Math.min(120, setupState.duration + Number(el.dataset.delta))); render(); break;
      case 'start-exam': startExam(); break;

      case 'choose': {
        if (!q) return;
        q.answers[q.index] = el.dataset.text;
        if (q.mode === 'mock') { q.revealed[q.index] = true; learn(q.questions[q.index].word); if (!sameAnswer(el.dataset.text, q.questions[q.index].answer)) addMistake(q.questions[q.index].word); }
        render();
        break;
      }
      case 'submit-write': {
        var box = document.getElementById('exam-input');
        if (!q || !box) return;
        q.answers[q.index] = box.value;
        if (q.mode === 'mock') {
          q.revealed[q.index] = true;
          learn(q.questions[q.index].word);
          if (!sameAnswer(box.value, q.questions[q.index].answer)) addMistake(q.questions[q.index].word);
        }
        render();
        break;
      }
      case 'spell-tap': {
        if (!q) return;
        var idx = Number(el.dataset.idx);
        var L = q.questions[q.index].letters.filter(function (x) { return x.idx === idx; })[0];
        if (!L) return;
        if (q.spellPicked.some(function (p) { return p.idx === idx; })) return;
        q.spellPicked.push({ ch: L.ch, idx: idx });
        render();
        break;
      }
      case 'spell-remove': {
        if (!q) return;
        q.spellPicked.splice(Number(el.dataset.pos), 1);
        render();
        break;
      }
      case 'spell-clear':
        if (!q) return;
        q.spellPicked = []; render();
        break;
      case 'submit-spell': {
        if (!q) return;
        var ans = q.spellPicked.map(function (p) { return p.ch; }).join('');
        q.answers[q.index] = ans;
        if (q.mode === 'mock') {
          q.revealed[q.index] = true;
          learn(q.questions[q.index].word);
          if (!sameAnswer(ans, q.questions[q.index].answer)) addMistake(q.questions[q.index].word);
        }
        q.spellPicked = [];
        render();
        break;
      }
      case 'prev':
        if (!q) return;
        q.index = Math.max(0, q.index - 1);
        q.spellPicked = [];
        render();
        break;
      case 'next':
        if (!q) return;
        if (q.index >= q.questions.length - 1) {
          if (q.mode === 'mock') { submitExam(false); }
          else { toast('已经是最后一题了'); }
          return;
        }
        q.index += 1;
        q.spellPicked = [];
        render();
        break;
      case 'skip':
        if (!q) return;
        if (q.index < q.questions.length - 1) { q.index += 1; q.spellPicked = []; render(); }
        else submitExam(false);
        break;
      case 'exit': saveProgressAndExit(); break;
      case 'submit-exam': submitExam(false); break;
      case 'sheet': openSheet(); break;
      case 'sheet-close':
        var mask = document.querySelector('.mask'); if (mask) mask.remove();
        var sheet = document.querySelector('.card-sheet'); if (sheet) sheet.remove();
        break;
      case 'goto-question': {
        if (!q) return;
        q.index = Number(el.dataset.index);
        q.spellPicked = [];
        var m2 = document.querySelector('.mask'); if (m2) m2.remove();
        var s2 = document.querySelector('.card-sheet'); if (s2) s2.remove();
        render();
        break;
      }
      default: break;
    }
  });

  function openSheet() {
    if (!exam) return;
    var total = exam.questions.length;
    var answered = exam.answers.filter(function (a) { return a !== ''; }).length;
    var cells = exam.questions.map(function (qq, i) {
      var done = exam.answers[i] !== '';
      return '<div class="card-cell' + (done ? ' cell-done' : '') + (i === exam.index ? ' cell-active' : '') +
        '" data-act="goto-question" data-index="' + i + '">' + (i + 1) + '</div>';
    }).join('');
    var wrap = document.createElement('div');
    wrap.innerHTML = '<div class="mask" data-act="sheet-close"></div>' +
      '<div class="card-sheet"><div class="sheet-head"><b class="sheet-title">答题卡</b>' +
      '<span class="sheet-close" data-act="sheet-close">关闭</span></div>' +
      '<span class="sheet-note">已答 ' + answered + ' / ' + total + ' 题 · 灰色为未作答 · 点题号可跳转</span>' +
      '<div class="card-grid">' + cells + '</div>' +
      '<button class="btn btn-primary sheet-submit" data-act="submit-exam">交卷并查看成绩</button></div>';
    document.body.appendChild(wrap.firstElementChild);
    document.body.appendChild(wrap.lastElementChild);
  }

  document.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Enter') return;
    var t = ev.target;
    if (!t || !t.id) return;
    if (t.id === 'study-input') {
      ev.preventDefault();
      studyAnswer(t.value);
    } else if (t.id === 'exam-input' && exam && !exam.revealed[exam.index]) {
      ev.preventDefault();
      exam.answers[exam.index] = t.value;
      if (exam.mode === 'mock') {
        exam.revealed[exam.index] = true;
        var w = exam.questions[exam.index].word;
        learn(w);
        if (!sameAnswer(t.value, exam.questions[exam.index].answer)) addMistake(w);
      }
      render();
    }
  });

  window.addEventListener('hashchange', render);
  render();
})();
