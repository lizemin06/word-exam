const app = getApp();
const words = require('../../utils/words.js');
const store = require('../../utils/store.js');
const audio = require('../../utils/audio.js');
const guard = require('../../utils/guard.js');

Page({
  data: {
    isTablet: false,
    items: [],
    count: 0,
    accentLabel: '美式',
  },

  onLoad: async function () {
    if (!(await guard.ensureSignedIn(this))) return;
    this.setData({
      accentLabel: app.globalData.accent === 'uk' ? '英式' : '美式',
    });
  },

  onShow: function () {
    // 云端教材可能已切换，每次显示都按当前词库重建索引
    this.byId = {};
    words.WORDS.forEach(function (w) { this.byId[w.id] = w; }, this);
    this.load();
  },

  load: function () {
    const byId = this.byId;
    const items = store.getMistakes().filter(function (m) { return !!byId[m.id]; }).map(function (m) {
      const w = byId[m.id];
      return {
        id: m.id,
        count: m.count,
        word: w.w,
        ipa: w.ipa,
        cn: w.cn,
        unit: w.v + ' · Unit ' + w.u,
        unitTitle: w.unit,
        speak: w.speak,
      };
    });
    this.setData({ items: items, count: items.length });
  },

  play: function (event) {
    const index = Number(event.currentTarget.dataset.index);
    const item = this.data.items[index];
    if (!item) return;
    audio.play(item.speak, app.globalData.accent, function () {
      wx.showToast({ title: '发音需要联网，可先看音标跟读', icon: 'none' });
    });
  },

  remove: function (event) {
    const id = Number(event.currentTarget.dataset.id);
    store.removeMistake(id);
    this.load();
    wx.showToast({ title: '已移出错词本', icon: 'none' });
  },

  reviewAll: function () {
    if (this.data.count < 4) {
      wx.showToast({ title: '至少 4 个错词才能组卷，先去练习吧', icon: 'none' });
      return;
    }
    wx.navigateTo({ url: '/pages/setup/setup?mode=mock&scope=mistakes' });
  },

  goStudy: function () {
    wx.navigateTo({ url: '/pages/study-select/study-select' });
  },
});
