const app = getApp();
const store = require('../../utils/store.js');
const guard = require('../../utils/guard.js');

Page({
  data: {
    isTablet: false,
    records: [],
    count: 0,
    bestScore: 0,
  },

  onLoad: async function () {
    if (!(await guard.ensureSignedIn(this))) return;
  },

  onShow: function () {
    this.load();
  },

  load: function () {
    const raw = store.getRecords();
    let best = 0;
    const records = raw.map(function (r) {
      if (r.score > best) best = r.score;
      return {
        id: r.id,
        mode: r.mode,
        modeLabel: r.mode === 'formal' ? '正式考试' : '模拟考试',
        scopeLabel: r.scopeLabel,
        dateText: r.dateText,
        score: r.score,
        total: r.total,
        correct: r.correct,
        wrong: r.total - r.correct,
        durationText: r.durationText,
        level: r.level,
        code: r.code,
        auto: !!r.auto,
      };
    });
    this.setData({ records: records, count: records.length, bestScore: best });
  },

  clearAll: function () {
    const that = this;
    wx.showModal({
      title: '清空成绩记录',
      content: '只会删除成绩列表，错词本和学习进度会保留。此操作不可撤销。',
      confirmText: '确认清空',
      confirmColor: '#c0392b',
      success: function (res) {
        if (res.confirm) {
          store.clearRecords();
          that.load();
          wx.showToast({ title: '已清空', icon: 'none' });
        }
      },
    });
  },

  goHome: function () {
    wx.reLaunch({ url: '/pages/index/index' });
  },
});
