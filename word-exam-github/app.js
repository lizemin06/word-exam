const store = require('./utils/store.js');
const session = require('./utils/session.js');

App({
  globalData: {
    isTablet: false,
    isLandscape: false,
    screenWidth: 375,
    accent: 'us',
    appName: '单词小考场',
    signedIn: false,
    loginKey: '',
    isAdmin: false,
    account: null,
    grades: [],
    grade: null,
    catalogSource: 'builtin',
    catalogCount: 0,
    warning: '',
    autoAdminDone: false,
  },

  onLaunch: function () {
    const that = this;
    try {
      const info = wx.getSystemInfoSync ? wx.getSystemInfoSync() : {};
      const width = info.windowWidth || info.screenWidth || 375;
      const height = info.windowHeight || info.screenHeight || 667;
      this.globalData.screenWidth = width;
      this.globalData.isTablet = width >= 700;
      this.globalData.isLandscape = width > height;
    } catch (e) {
      this.globalData.isTablet = false;
      this.globalData.isLandscape = false;
    }
    // 横竖屏旋转时重新判断平板宽度，并通知当前页面刷新布局类
    if (wx.onWindowResize) {
      wx.onWindowResize(function (res) {
        const size = (res && res.size) || {};
        const width = size.windowWidth || 0;
        const height = size.windowHeight || 0;
        if (!width) return;
        that.globalData.screenWidth = width;
        that.globalData.isTablet = width >= 700;
        that.globalData.isLandscape = height > 0 && width > height;
        const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : [];
        pages.forEach(function (p) {
          if (p && typeof p.onWindowResize === 'function') p.onWindowResize(that.globalData);
        });
      });
    }
    const settings = store.getSettings();
    this.globalData.accent = settings.accent || 'us';
    this.refresh();
  },

  // 统一引导：会话 → 账号档案 → 年级 → 云端词库
  refresh: function () {
    const that = this;
    this.readyPromise = session.bootstrap().then(function (res) {
      that.globalData.signedIn = res.signedIn;
      that.globalData.loginKey = res.loginKey;
      that.globalData.isAdmin = res.isAdmin;
      that.globalData.account = res.account;
      that.globalData.grades = res.grades;
      that.globalData.grade = res.grade;
      that.globalData.catalogSource = res.catalogSource;
      that.globalData.catalogCount = res.catalogCount;
      that.globalData.warning = res.warning;
      return res;
    }).catch(function (e) {
      const failed = {
        signedIn: false, loginKey: '', isAdmin: false, account: null,
        grades: [], grade: null, catalogSource: 'builtin',
        catalogCount: 0, warning: '云端连接失败：' + ((e && e.message) || '请检查网络后重试'),
      };
      // 引导异常时把账号态整体清空，避免上一次登录的管理员/年级残留造成越权显示
      that.globalData.signedIn = failed.signedIn;
      that.globalData.loginKey = failed.loginKey;
      that.globalData.isAdmin = failed.isAdmin;
      that.globalData.account = failed.account;
      that.globalData.grades = failed.grades;
      that.globalData.grade = failed.grade;
      that.globalData.catalogSource = failed.catalogSource;
      that.globalData.catalogCount = failed.catalogCount;
      that.globalData.warning = failed.warning;
      return failed;
    });
    return this.readyPromise;
  },

  ensureReady: function () {
    return this.readyPromise || this.refresh();
  },

  setAccent: function (accent) {
    this.globalData.accent = accent;
    const settings = store.getSettings();
    settings.accent = accent;
    store.saveSettings(settings);
  },
});
