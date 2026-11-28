// 统一登录门禁：所有功能页在渲染前都要等云端引导完成（会话 → 账号 → 年级 → 词库）
function ensureSignedIn(page) {
  const app = getApp();
  return app.ensureReady().then(function (res) {
    if (!res || !res.signedIn) {
      wx.reLaunch({ url: '/pages/login/login' });
      return false;
    }
    if (page && typeof page.setData === 'function') {
      page.setData({ isTablet: app.globalData.isTablet });
    }
    return true;
  }).catch(function () {
    wx.reLaunch({ url: '/pages/login/login' });
    return false;
  });
}

function ensureAdmin(page) {
  const app = getApp();
  return app.ensureReady().then(function (res) {
    if (!res || !res.signedIn) {
      wx.reLaunch({ url: '/pages/login/login' });
      return false;
    }
    if (!res.isAdmin) {
      wx.showModal({
        title: '需要管理员权限',
        content: '当前账号不是管理员，请联系老师分配权限。',
        showCancel: false,
        success: function () { wx.navigateBack(); },
      });
      return false;
    }
    if (page && typeof page.setData === 'function') {
      page.setData({ isTablet: app.globalData.isTablet });
    }
    return true;
  }).catch(function () {
    wx.reLaunch({ url: '/pages/login/login' });
    return false;
  });
}

module.exports = { ensureSignedIn: ensureSignedIn, ensureAdmin: ensureAdmin };
