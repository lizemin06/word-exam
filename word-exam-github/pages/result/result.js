const app = getApp();
const store = require('../../utils/store.js');
const exam = require('../../utils/exam.js');
const audio = require('../../utils/audio.js');
const guard = require('../../utils/guard.js');
const records = require('../../utils/records.js');

Page({
  data: {
    isTablet: false,
    isFormal: false,
    hasResult: false,
    record: null,
    details: [],
    accentLabel: '美式',
    encourage: '',
    scopeLabel: '',
  },

  onLoad: async function () {
    if (!(await guard.ensureSignedIn(this))) return;
    // 交卷页卸载可能打断上传，进入成绩单时再兜一次
    records.flush().catch(function () {});
    const last = store.getLastResult();
    if (!last || !last.record || !last.grade) {
      wx.showToast({ title: '暂无成绩单，先去考一场吧', icon: 'none' });
      setTimeout(function () { wx.reLaunch({ url: '/pages/index/index' }); }, 900);
      return;
    }
    this.last = last;
    const isFormal = last.mode === 'formal';
    const details = last.grade.details.map(function (d) {
      return {
        id: d.id,
        typeLabel: d.typeLabel,
        prompt: d.prompt,
        answer: d.answer,
        given: d.given || '未作答',
        ok: d.ok,
        word: d.word,
        sylView: (d.word.syls || []).map(function (s, i) {
          return { key: 's' + i, t: s.t, s: s.s };
        }),
      };
    });
    const score = last.record.score;
    let encourage = '再练几遍就熟啦，错词已经帮你收进错词本。';
    if (score >= 95) encourage = '太棒了，这一组单词基本全掌握，可以挑战更难的单元。';
    else if (score >= 80) encourage = '掌握得不错，把错的那几个再听读两遍就更好了。';
    else if (score >= 60) encourage = '继续加油，建议先用「单词学习」过一遍再回来考。';
    this.setData({
      isTablet: app.globalData.isTablet,
      isFormal: isFormal,
      hasResult: true,
      record: last.record,
      details: details,
      scopeLabel: last.record.scopeLabel,
      encourage: encourage,
      accentLabel: app.globalData.accent === 'uk' ? '英式' : '美式',
      auto: !!last.auto,
      candidateLabel: last.candidateName || '________',
      wrongCount: last.record.total - last.record.correct,
    });
    wx.setNavigationBarTitle({ title: isFormal ? '成绩单' : '练习报告' });
  },

  playWord: function (event) {
    const index = Number(event.currentTarget.dataset.index);
    const detail = this.data.details[index];
    if (!detail) return;
    audio.play(detail.word.speak, app.globalData.accent, function () {
      wx.showToast({ title: '发音需要联网，可先看音标跟读', icon: 'none' });
    });
  },

  again: function () {
    const last = this.last;
    if (!last.config) {
      wx.redirectTo({ url: '/pages/setup/setup?mode=' + last.mode });
      return;
    }
    const generated = exam.generate(last.config);
    if (generated.error) {
      wx.showToast({ title: generated.error, icon: 'none' });
      return;
    }
    const progress = {
      mode: last.mode,
      scope: last.config.scope,
      scopeLabel: last.record.scopeLabel,
      questions: generated.questions,
      answers: [],
      current: 0,
      elapsed: 0,
      config: last.config,
      duration: last.duration || 0,
      candidateName: last.candidateName || '',
      startedAt: Date.now(),
    };
    store.saveProgress(progress);
    wx.redirectTo({ url: '/pages/exam/exam' });
  },

  goMistakes: function () {
    wx.navigateTo({ url: '/pages/mistakes/mistakes' });
  },

  goHome: function () {
    wx.reLaunch({ url: '/pages/index/index' });
  },
});
