const app = getApp();
const words = require('../../utils/words.js');
const store = require('../../utils/store.js');
const audio = require('../../utils/audio.js');
const exam = require('../../utils/exam.js');
const guard = require('../../utils/guard.js');
const records = require('../../utils/records.js');

Page({
  data: {
    isTablet: false,
    volume: '上册',
    unitKey: '上册-1',
    unitTitle: '',
    unitNo: 1,
    total: 0,
    current: null,
    sylView: [],
    index: 0,
    progressText: '',
    mode: 'choice',
    revealed: false,
    ok: false,
    picked: '',
    writeText: '',
    options: [],
    marked: false,
    learnedCount: 0,
    accentLabel: '美式',
  },

  onLoad: async function (options) {
    if (!(await guard.ensureSignedIn(this))) return;
    const fallback = words.UNITS.length ? words.UNITS[0].key : '上册-1';
    let unitKey = options.unit ? decodeURIComponent(options.unit) : fallback;
    const valid = words.UNITS.some(function (u) { return u.key === unitKey; });
    if (!valid) unitKey = fallback;
    const mode = options.mode === 'write' ? 'write' : 'choice';
    this.mistakeIds = store.getMistakes().map(function (m) { return m.id; });
    this.setData({
      isTablet: app.globalData.isTablet,
      accentLabel: app.globalData.accent === 'uk' ? '英式' : '美式',
      mode: mode,
      unitKey: unitKey,
    });
    this.loadUnit(unitKey);
  },

  onShow: function () {
    this.mistakeIds = store.getMistakes().map(function (m) { return m.id; });
    this.setData({ learnedCount: store.getLearned().length });
  },

  onHide: function () { records.flush().catch(function () {}); },

  onUnload: function () { records.flush().catch(function () {}); },

  loadUnit: function (unitKey) {
    const list = words.WORDS.filter(function (w) { return (w.v + '-' + w.u) === unitKey; });
    const unit = words.UNITS.filter(function (u) { return u.key === unitKey; })[0];
    this.list = list;
    const volume = unit ? unit.v : unitKey.split('-')[0];
    const unitNo = unit ? unit.u : 1;
    this.setData({
      unitKey: unitKey,
      volume: volume,
      unitNo: unitNo,
      unitTitle: unit ? unit.title : '',
      total: list.length,
    });
    wx.setNavigationBarTitle({ title: '单词学习 · ' + volume + ' Unit ' + unitNo });
    if (list.length) this.showAt(0);
    else this.setData({ current: null, progressText: '本单元暂无单词' });
  },

  // 选择题的 4 个选项：优先取同一单元的其他单词，不够再从全册补充
  buildOptions: function (word) {
    const seen = {};
    seen[word.w] = true;
    const local = [];
    this.list.forEach(function (w) {
      if (!seen[w.w]) { seen[w.w] = true; local.push(w.w); }
    });
    let picks = exam.shuffle(local).slice(0, 3);
    if (picks.length < 3) {
      const extra = [];
      words.WORDS.forEach(function (w) {
        if (!seen[w.w]) { seen[w.w] = true; extra.push(w.w); }
      });
      picks = picks.concat(exam.shuffle(extra).slice(0, 3 - picks.length));
    }
    return exam.shuffle(picks.concat([word.w])).map(function (text, i) {
      return { key: 'o' + i, letter: ['A', 'B', 'C', 'D'][i], text: text, state: '' };
    });
  },

  showAt: function (index) {
    const word = this.list[index];
    if (!word) return;
    const sylView = (word.syls || []).map(function (s, i) {
      return { key: 's' + i, t: s.t, s: s.s };
    });
    this.setData({
      index: index,
      current: word,
      sylView: sylView,
      revealed: false,
      ok: false,
      picked: '',
      writeText: '',
      options: this.buildOptions(word),
      marked: this.mistakeIds.indexOf(word.id) >= 0,
      progressText: (index + 1) + ' / ' + this.list.length,
      learnedCount: store.getLearned().length,
    });
  },

  chooseOption: function (event) {
    if (this.data.revealed) return;
    this.reveal(event.currentTarget.dataset.text);
  },

  onWriteInput: function (event) {
    this.setData({ writeText: event.detail.value });
  },

  submitWrite: function () {
    if (this.data.revealed) return;
    const text = String(this.data.writeText || '').trim();
    if (!text) {
      wx.showToast({ title: '先用键盘写出英文单词', icon: 'none' });
      return;
    }
    this.reveal(text);
  },

  showAnswer: function () {
    if (this.data.revealed) return;
    this.reveal('未作答');
  },

  // 作答（或直接看答案）之后才揭晓正确答案与发音教学
  reveal: function (given) {
    const word = this.data.current;
    if (!word) return;
    const ok = given !== '未作答' && exam.sameAnswer(given, word.w);
    const options = this.data.options.map(function (o) {
      return {
        key: o.key, letter: o.letter, text: o.text,
        state: o.text === word.w ? 'right' : (o.text === given ? 'wrong' : ''),
      };
    });
    store.markLearned(word.id);
    if (!ok) {
      store.addMistakes([word.id]);
      if (this.mistakeIds.indexOf(word.id) < 0) this.mistakeIds.push(word.id);
    }
    // 每次作答都同步到云端，后台可看到每个学生练了哪些词、答对没有
    records.reportStudy({
      word: word.w,
      cn: word.cn || '',
      given: given,
      ok: ok,
      mode: this.data.mode,
      unitLabel: this.data.volume + ' Unit ' + this.data.unitNo + (this.data.unitTitle ? ' · ' + this.data.unitTitle : ''),
    });
    this.setData({
      revealed: true,
      ok: ok,
      picked: given,
      options: options,
      marked: this.mistakeIds.indexOf(word.id) >= 0,
      learnedCount: store.getLearned().length,
    });
  },

  switchMode: function (event) {
    const mode = event.currentTarget.dataset.mode === 'write' ? 'write' : 'choice';
    if (mode === this.data.mode) return;
    this.setData({ mode: mode });
    this.showAt(this.data.index);
  },

  changeUnit: function () {
    const pages = getCurrentPages();
    const prev = pages.length >= 2 ? pages[pages.length - 2].route : '';
    if (prev === 'pages/study-select/study-select') {
      wx.navigateBack();
    } else {
      wx.redirectTo({ url: '/pages/study-select/study-select?mode=' + this.data.mode });
    }
  },

  prev: function () {
    if (!this.list || !this.list.length) return;
    const next = this.data.index === 0 ? this.list.length - 1 : this.data.index - 1;
    this.showAt(next);
  },

  next: function () {
    if (!this.list || !this.list.length) return;
    const next = this.data.index === this.list.length - 1 ? 0 : this.data.index + 1;
    this.showAt(next);
  },

  play: function () {
    const word = this.data.current;
    if (!word) return;
    audio.play(word.speak, app.globalData.accent, function () {
      wx.showToast({ title: '发音需要联网，可先看音标和拼读要点跟读', icon: 'none' });
    });
  },

  playOther: function () {
    const word = this.data.current;
    if (!word) return;
    const other = app.globalData.accent === 'uk' ? 'us' : 'uk';
    audio.play(word.speak, other, function () {
      wx.showToast({ title: '发音需要联网，可先看音标和拼读要点跟读', icon: 'none' });
    });
  },

  markHard: function () {
    const word = this.data.current;
    if (!word) return;
    if (this.data.marked) {
      store.removeMistake(word.id);
      this.mistakeIds = this.mistakeIds.filter(function (id) { return id !== word.id; });
      wx.showToast({ title: '已移出错词本', icon: 'none' });
    } else {
      store.addMistakes([word.id]);
      this.mistakeIds.push(word.id);
      wx.showToast({ title: '已加入错词本', icon: 'none' });
    }
    this.setData({ marked: !this.data.marked });
  },
});
