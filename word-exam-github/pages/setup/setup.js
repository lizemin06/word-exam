const app = getApp();
const exam = require('../../utils/exam.js');
const words = require('../../utils/words.js');
const store = require('../../utils/store.js');
const guard = require('../../utils/guard.js');

const COUNT_QUICK = [10, 15, 20, 30];
const DURATION_QUICK = [10, 15, 20, 30];
const COUNT_MAX = 60;
const DURATION_MAX = 180;

Page({
  data: {
    mode: 'mock',
    isFormal: false,
    isTablet: false,
    title: '模拟考试',
    subtitle: '',
    scopes: [],
    scope: 'all',
    scopeLabel: '全部单词',
    poolCount: 0,
    gradeLabel: '',
    volumes: [],
    volume: '',
    units: [],
    selectedUnit: '',
    countQuick: COUNT_QUICK,
    count: 10,
    countText: '10',
    countMax: COUNT_MAX,
    durationQuick: DURATION_QUICK,
    duration: 15,
    durationText: '15',
    durationMax: DURATION_MAX,
    types: [],
    candidateName: '',
    rules: [],
  },

  onLoad: async function (options) {
    if (!(await guard.ensureSignedIn(this))) return;
    const mode = options.mode === 'formal' ? 'formal' : 'mock';
    const isFormal = mode === 'formal';
    const mistakeIds = store.getMistakes().map(function (m) { return m.id; });
    const gradeLabel = words.gradeLabel || '';
    const volumes = words.VOLUMES.filter(function (v) { return v.key !== 'all'; }).map(function (v) { return v.key; });
    const firstVolume = volumes.length ? volumes[0] : '上册';
    const scopes = [{ key: 'all', label: '全部单词', count: words.TOTAL, active: true }];
    volumes.forEach(function (v) {
      scopes.push({
        key: v,
        label: gradeLabel + v,
        count: words.WORDS.filter(function (w) { return w.v === v; }).length,
        active: false,
      });
    });
    scopes.push({ key: 'mistakes', label: '错词本', count: mistakeIds.length, active: false });
    const types = exam.TYPES.map(function (t) {
      return { key: t.key, label: t.label, hint: t.hint, on: true };
    });
    this.mistakeIds = mistakeIds;
    this.setData({
      mode: mode,
      isFormal: isFormal,
      isTablet: app.globalData.isTablet,
      gradeLabel: gradeLabel,
      volumes: volumes,
      volume: firstVolume,
      title: isFormal ? '正式考试' : '模拟考试',
      subtitle: isFormal
        ? '闭卷计时 · 答题卡 · 交卷后统一判分，答题过程中不显示音标和答案'
        : '边答边学 · 每题即时讲解发音、音标、音节重音与拼读要点',
      scopes: scopes,
      types: types,
      rules: [
        '答题过程中不显示正确答案、音标和发音教学卡。',
        '「看中文写英文」请用键盘打出单词，大小写不限；不会可留空跳过。',
        '可以使用答题卡跳题，倒计时结束将自动交卷。',
        '交卷后一次性生成成绩单与逐题解析，错题自动进入错词本。',
      ],
    });
    wx.setNavigationBarTitle({ title: isFormal ? '正式考试 · 设置' : '模拟考试 · 设置' });
    this.refreshUnits(firstVolume);
    let scope = options.scope || 'all';
    if (scope === 'mistakes' && mistakeIds.length < 4) scope = 'all';
    this.applyScope(scope);
  },

  refreshUnits: function (volume, scope) {
    const selected = String(scope || this.data.scope || 'all').slice(5);
    const units = words.UNITS.filter(function (u) { return u.v === volume; }).map(function (u) {
      return { key: u.key, label: u.label, title: u.title, count: u.count, active: u.key === selected };
    });
    this.setData({ volume: volume, units: units });
  },

  applyScope: function (scope) {
    const scopes = this.data.scopes.map(function (s) {
      return { key: s.key, label: s.label, count: s.count, active: s.key === scope };
    });
    const pool = exam.wordsInScope(scope, this.mistakeIds);
    this.setData({
      scope: scope,
      scopes: scopes,
      scopeLabel: exam.scopeLabel(scope),
      poolCount: pool.length,
      selectedUnit: scope.indexOf('unit:') === 0 ? scope.slice(5) : '',
      units: this.data.units.map(function (u) {
        return { key: u.key, label: u.label, title: u.title, count: u.count, active: u.key === scope.slice(5) };
      }),
    });
  },

  selectScope: function (event) {
    const key = event.currentTarget.dataset.key;
    if (key === 'mistakes' && this.mistakeIds.length < 4) {
      wx.showToast({ title: '错词本不足 4 个词，先去练习吧', icon: 'none' });
      return;
    }
    this.applyScope(key);
  },

  selectVolume: function (event) {
    const volume = event.currentTarget.dataset.volume;
    const scope = this.data.scope;
    this.refreshUnits(volume, scope);
    if (scope.indexOf('unit:') === 0) {
      const unit = words.UNITS.filter(function (u) { return u.key === scope.slice(5); })[0];
      if (!unit || unit.v !== volume) {
        const next = words.UNITS.filter(function (u) { return u.v === volume; })[0];
        if (next) this.applyScope('unit:' + next.key);
      }
    }
  },

  selectUnit: function (event) {
    this.applyScope('unit:' + event.currentTarget.dataset.key);
  },

  // ---- 题量：自定义输入 + 快捷值 ----
  onCountInput: function (event) {
    const raw = String(event.detail.value || '').replace(/[^0-9]/g, '').slice(0, 3);
    const n = parseInt(raw, 10);
    this.setData({ countText: raw, count: isNaN(n) ? 0 : n });
  },

  stepCount: function (event) {
    const delta = Number(event.currentTarget.dataset.delta);
    const n = Math.max(1, Math.min(COUNT_MAX, (this.data.count || 0) + delta));
    this.setData({ count: n, countText: String(n) });
  },

  selectCount: function (event) {
    const n = Number(event.currentTarget.dataset.value);
    this.setData({ count: n, countText: String(n) });
  },

  // ---- 考试时长：自定义输入 + 快捷值 ----
  onDurationInput: function (event) {
    const raw = String(event.detail.value || '').replace(/[^0-9]/g, '').slice(0, 3);
    const n = parseInt(raw, 10);
    this.setData({ durationText: raw, duration: isNaN(n) ? 0 : n });
  },

  stepDuration: function (event) {
    const delta = Number(event.currentTarget.dataset.delta);
    const n = Math.max(1, Math.min(DURATION_MAX, (this.data.duration || 0) + delta));
    this.setData({ duration: n, durationText: String(n) });
  },

  selectDuration: function (event) {
    const n = Number(event.currentTarget.dataset.value);
    this.setData({ duration: n, durationText: String(n) });
  },

  toggleType: function (event) {
    const key = event.currentTarget.dataset.key;
    const types = this.data.types.map(function (t) {
      if (t.key === key) return { key: t.key, label: t.label, hint: t.hint, on: !t.on };
      return t;
    });
    const left = types.filter(function (t) { return t.on; }).length;
    if (!left) {
      wx.showToast({ title: '至少选一种题型', icon: 'none' });
      return;
    }
    this.setData({ types: types });
  },

  onNameInput: function (event) {
    this.setData({ candidateName: event.detail.value });
  },

  start: function () {
    const that = this;
    if (this.data.poolCount < 4) {
      wx.showToast({ title: '这个范围不足 4 个词，请换一个范围', icon: 'none' });
      return;
    }
    const count = Number(this.data.count);
    if (!count || count < 1 || count > COUNT_MAX) {
      wx.showToast({ title: '题量请填 1~' + COUNT_MAX + ' 之间的数字', icon: 'none' });
      return;
    }
    const duration = Number(this.data.duration);
    if (this.data.isFormal && (!duration || duration < 1 || duration > DURATION_MAX)) {
      wx.showToast({ title: '时长请填 1~' + DURATION_MAX + ' 分钟', icon: 'none' });
      return;
    }
    const selectedTypes = this.data.types.filter(function (t) { return t.on; }).map(function (t) { return t.key; });
    const config = {
      mode: this.data.mode,
      scope: this.data.scope,
      count: count,
      types: selectedTypes,
      mistakeIds: this.mistakeIds,
    };
    const generated = exam.generate(config);
    if (generated.error) {
      wx.showToast({ title: generated.error, icon: 'none' });
      return;
    }
    const progress = {
      mode: this.data.mode,
      scope: this.data.scope,
      scopeLabel: this.data.scopeLabel,
      questions: generated.questions,
      answers: [],
      current: 0,
      elapsed: 0,
      config: config,
      duration: this.data.isFormal ? duration * 60 : 0,
      candidateName: this.data.candidateName || '',
      startedAt: Date.now(),
    };
    store.saveProgress(progress);
    if (this.data.isFormal) {
      wx.showModal({
        title: '考试开始',
        content: '共 ' + count + ' 题，限时 ' + duration + ' 分钟。答题中不会显示答案、音标和发音教学，交卷后统一判分。',
        confirmText: '开始答题',
        success: function (res) {
          if (res.confirm) wx.navigateTo({ url: '/pages/exam/exam' });
        },
      });
    } else {
      wx.navigateTo({ url: '/pages/exam/exam' });
    }
  },
});
