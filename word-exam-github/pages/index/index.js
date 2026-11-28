const store = require('../../utils/store.js');
const words = require('../../utils/words.js');
const session = require('../../utils/session.js');
const adminConfig = require('../../utils/admin-config.js');

Page({
  data: {
    isTablet: false,
    total: words.TOTAL,
    unitCount: words.UNITS.length,
    learnedCount: 0,
    mistakeCount: 0,
    recordCount: 0,
    progressText: '',
    progressMode: '',
    accentLabel: '美式发音',
    signedIn: false,
    loginLabel: '',
    roleLabel: '学生',
    isSuperAdmin: false,
    gradeLabel: '',
    gradeKey: '',
    isAdmin: false,
    grades: [],
    catalogSource: '',
    catalogCount: 0,
    warning: '',
  },

  onLoad: function () {
    this.setData({ isTablet: getApp().globalData.isTablet });
  },

  onShow: async function () {
    const app = getApp();
    const res = await app.ensureReady();
    if (!res.signedIn) {
      wx.redirectTo({ url: '/pages/login/login' });
      return;
    }
    this.refresh(res);
    // 管理员冷启动直接进后台；返回首页后不再重复跳转
    if (res.isAdmin && !app.globalData.autoAdminDone) {
      app.globalData.autoAdminDone = true;
      wx.navigateTo({ url: '/pages/admin/admin' });
    }
  },

  refresh: function (res) {
    const rs = res || {};
    const gd = getApp().globalData;
    const overview = store.overview();
    const progress = overview.progress;
    let progressText = '';
    let progressMode = '';
    if (progress && progress.questions && progress.questions.length) {
      const answers = progress.answers || [];
      let done = 0;
      for (let i = 0; i < answers.length; i += 1) {
        if (answers[i] !== '' && answers[i] !== null && answers[i] !== undefined) done += 1;
      }
      progressMode = progress.mode === 'formal' ? '正式考试' : '模拟考试';
      progressText = progressMode + ' · 已答 ' + done + ' / ' + progress.questions.length + ' 题 · ' + (progress.scopeLabel || '全部单词');
    }
    const grade = rs.grade || gd.grade || {};
    const source = rs.catalogSource || gd.catalogSource;
    const loginKey = rs.loginKey || gd.loginKey || '';
    const isAdmin = !!(rs.isAdmin === undefined ? gd.isAdmin : rs.isAdmin);
    const isSuperAdmin = adminConfig.isSuperAdmin(loginKey);
    this.setData({
      total: words.TOTAL,
      unitCount: words.UNITS.length,
      learnedCount: overview.learnedCount,
      mistakeCount: overview.mistakeCount,
      recordCount: overview.recordCount,
      progressText: progressText,
      progressMode: progressMode,
      accentLabel: gd.accent === 'uk' ? '英式发音' : '美式发音',
      signedIn: true,
      loginLabel: loginKey || '已登录账号',
      roleLabel: isSuperAdmin ? '超级管理员' : (isAdmin ? '管理员' : '学生'),
      isSuperAdmin: isSuperAdmin,
      gradeLabel: grade.label || '三年级',
      gradeKey: grade.key || '',
      isAdmin: isAdmin,
      grades: rs.grades || gd.grades || [],
      catalogSource: source,
      catalogCount: rs.catalogCount || gd.catalogCount || words.TOTAL,
      warning: rs.warning || gd.warning || '',
    });
  },

  goMock: function () { wx.navigateTo({ url: '/pages/setup/setup?mode=mock' }); },
  goFormal: function () { wx.navigateTo({ url: '/pages/setup/setup?mode=formal' }); },
  goStudy: function () { wx.navigateTo({ url: '/pages/study-select/study-select' }); },
  goMistakes: function () { wx.navigateTo({ url: '/pages/mistakes/mistakes' }); },
  goRecords: function () { wx.navigateTo({ url: '/pages/records/records' }); },
  goAdmin: function () { wx.navigateTo({ url: '/pages/admin/admin' }); },
  continueExam: function () { wx.navigateTo({ url: '/pages/exam/exam?continue=1' }); },

  switchGrade: function () {
    const grades = this.data.grades || [];
    if (!grades.length) {
      wx.showToast({ title: '还没有可切换的教材', icon: 'none' });
      return;
    }
    const labels = grades.map(function (g) { return g.label + '（' + g.key + '）'; });
    const that = this;
    wx.showActionSheet({
      itemList: labels,
      success: async function (pick) {
        const grade = grades[pick.tapIndex];
        if (!grade) return;
        wx.showLoading({ title: '切换教材中' });
        const result = await session.setGrade(grade.key, grade.label);
        wx.hideLoading();
        if (result.error) { wx.showToast({ title: result.error, icon: 'none' }); return; }
        const res = await getApp().refresh();
        that.refresh(res);
        wx.showToast({ title: '已切换到 ' + grade.label, icon: 'none' });
      },
      fail: function () {},
    });
  },

  logout: function () {
    wx.showModal({
      title: '退出登录',
      content: '本机记录会保留，下次用同一账号登录仍可继续。',
      confirmText: '退出',
      success: async function (res) {
        if (!res.confirm) return;
        await session.signOut();
        await getApp().refresh();
        getApp().globalData.autoAdminDone = false;
        wx.reLaunch({ url: '/pages/login/login' });
      },
    });
  },

  discardExam: function () {
    const that = this;
    wx.showModal({
      title: '放弃这场考试？',
      content: '当前作答进度会被清除，成绩不会记录。',
      confirmText: '放弃',
      confirmColor: '#c0392b',
      success: function (res) {
        if (res.confirm) {
          store.clearProgress();
          that.refresh();
          wx.showToast({ title: '已放弃', icon: 'none' });
        }
      },
    });
  },

  toggleAccent: function () {
    const next = getApp().globalData.accent === 'uk' ? 'us' : 'uk';
    getApp().setAccent(next);
    this.setData({ accentLabel: next === 'uk' ? '英式发音' : '美式发音' });
    wx.showToast({ title: next === 'uk' ? '已切换英式发音' : '已切换美式发音', icon: 'none' });
  },

  resetData: function () {
    const that = this;
    wx.showModal({
      title: '重置本机记录',
      content: '将清除当前账号的成绩记录、错词本、学习进度和未完成的考试。此操作不可撤销。',
      confirmText: '确认重置',
      confirmColor: '#c0392b',
      success: function (res) {
        if (res.confirm) {
          store.resetAll();
          that.refresh();
          wx.showToast({ title: '已重置', icon: 'success' });
        }
      },
    });
  },
});
