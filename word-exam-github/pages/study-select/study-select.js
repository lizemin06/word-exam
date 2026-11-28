const app = getApp();
const words = require('../../utils/words.js');
const store = require('../../utils/store.js');
const guard = require('../../utils/guard.js');

Page({
  data: {
    isTablet: false,
    gradeLabel: '',
    volumes: [],
    volume: '',
    units: [],
    unitKey: '',
    unitTitle: '',
    unitCount: 0,
    mode: 'choice',
    learnedCount: 0,
    summary: '',
  },

  onLoad: async function (options) {
    if (!(await guard.ensureSignedIn(this))) return;
    const gradeLabel = words.gradeLabel || '';
    const volumes = words.VOLUMES.filter(function (v) { return v.key !== 'all'; }).map(function (v) {
      return {
        key: v.key,
        label: gradeLabel + v.key,
        count: words.WORDS.filter(function (w) { return w.v === v.key; }).length,
        unitCount: words.UNITS.filter(function (u) { return u.v === v.key; }).length,
      };
    });
    const firstVolume = volumes.length ? volumes[0].key : '';
    this.setData({
      isTablet: app.globalData.isTablet,
      gradeLabel: gradeLabel,
      volumes: volumes,
      mode: options.mode === 'write' ? 'write' : 'choice',
    });
    wx.setNavigationBarTitle({ title: '单词学习 · 选择册次' });
    this.selectVolumeByName(firstVolume || (words.UNITS.length ? words.UNITS[0].v : '上册'));
  },

  onShow: function () {
    this.setData({ learnedCount: store.getLearned().length });
  },

  selectVolumeByName: function (volume) {
    const units = words.UNITS.filter(function (u) { return u.v === volume; }).map(function (u) {
      return { key: u.key, label: u.label, title: u.title, count: u.count };
    });
    const first = units.length ? units[0].key : '';
    this.setData({ volume: volume, units: units });
    this.pickUnit(first || (volume + '-1'));
  },

  selectVolume: function (event) {
    this.selectVolumeByName(event.currentTarget.dataset.volume);
  },

  pickUnit: function (unitKey) {
    const unit = words.UNITS.filter(function (u) { return u.key === unitKey; })[0];
    const units = this.data.units.map(function (u) {
      return { key: u.key, label: u.label, title: u.title, count: u.count, active: u.key === unitKey };
    });
    this.setData({
      unitKey: unitKey,
      units: units,
      unitTitle: unit ? unit.title : '',
      unitCount: unit ? unit.count : 0,
      summary: this.data.volume + ' · ' + (unit ? unit.label : 'Unit 1') + ' · ' + (unit ? unit.count : 0) + ' 词 · ' + (this.data.mode === 'write' ? '键盘拼写' : '选出答案'),
    });
  },

  selectUnit: function (event) {
    this.pickUnit(event.currentTarget.dataset.key);
  },

  selectMode: function (event) {
    const mode = event.currentTarget.dataset.mode === 'write' ? 'write' : 'choice';
    const unitKey = this.data.unitKey;
    const unit = words.UNITS.filter(function (u) { return u.key === unitKey; })[0];
    this.setData({
      mode: mode,
      summary: this.data.volume + ' · ' + (unit ? unit.label : 'Unit 1') + ' · ' + (unit ? unit.count : 0) + ' 词 · ' + (mode === 'write' ? '键盘拼写' : '选出答案'),
    });
  },

  start: function () {
    const url = '/pages/study/study?unit=' + encodeURIComponent(this.data.unitKey) + '&mode=' + this.data.mode;
    wx.navigateTo({ url: url });
  },
});
