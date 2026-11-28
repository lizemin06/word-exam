const { cloud, friendly, isNetworkError, helpText } = require('../../utils/cloud');
const session = require('../../utils/session');
const store = require('../../utils/store');
const adminConfig = require('../../utils/admin-config');

Page({
  data: {
    isTablet: false,
    tab: 'register',
    account: '',
    password: '',
    code: '',
    errorText: '',
    busy: false,
    sending: false,
    codeBtnText: '获取验证码',
    isAdminAccount: true,
    hint: '账号使用邮箱或 11 位手机号。已预填管理员账号；学生请把账号改成自己的手机号或邮箱。首次使用需先注册并设置密码。',
  },

  onLoad: function () {
    const saved = String(store.getLoginKey() || '').trim();
    const account = saved || adminConfig.SUPER_ADMIN_LOGIN_KEYS[0] || '';
    this.setData({
      isTablet: getApp().globalData.isTablet,
      account: account,
      isAdminAccount: adminConfig.isSuperAdmin(account),
      // 首次打开直接进注册页；记住过账号的老用户直接进登录页
      tab: saved ? 'login' : 'register',
    });
    wx.setNavigationBarTitle({ title: '登录 · 单词小考场' });
  },

  onShow: async function () {
    if (this.didCheck) return;
    this.didCheck = true;
    const res = await getApp().ensureReady();
    if (res && res.signedIn) {
      getApp().globalData.autoAdminDone = true;
      wx.reLaunch({ url: res.isAdmin ? '/pages/admin/admin' : '/pages/index/index' });
    }
  },

  onUnload: function () {
    if (this.timer) clearInterval(this.timer);
  },

  switchTab: function (event) {
    this.setData({ tab: event.currentTarget.dataset.tab, errorText: '' });
  },

  onAccount: function (event) {
    const value = event.detail.value;
    this.setData({ account: value, errorText: '', isAdminAccount: adminConfig.isSuperAdmin(value) });
  },
  onPassword: function (event) { this.setData({ password: event.detail.value, errorText: '' }); },
  onCode: function (event) { this.setData({ code: event.detail.value, errorText: '' }); },

  // 学生第一次打开时输入框里是预填的管理员账号，一键清空避免误用老师手机号注册
  clearAccount: function () {
    this.setData({
      account: '',
      isAdminAccount: false,
      errorText: '',
      hint: '请输入你自己的邮箱或 11 位手机号，设置至少 6 位密码，再获取验证码完成注册。',
    });
  },

  // 发布/换设备后若连不上云端，直接给出可照着做的排查说明
  showHelp: function () {
    wx.showModal({
      title: '登录与发音排查',
      content: helpText(),
      showCancel: false,
      confirmText: '知道了',
    });
  },

  validate: function () {
    const acc = String(this.data.account || '').trim();
    const id = session.identifier(acc);
    if (!id) return { error: '请输入正确的邮箱或 11 位手机号' };
    if (!this.data.password || this.data.password.length < 6) return { error: '密码至少 6 位' };
    return { id: id, account: acc };
  },

  sendCode: async function () {
    if (this.data.sending) return;
    const base = this.validate();
    if (base.error) { this.setData({ errorText: base.error }); return; }
    this.setData({ sending: true, errorText: '' });
    const sent = await cloud.auth.sendOtp(base.id);
    this.setData({ sending: false });
    if (sent.error) {
      this.setData({ errorText: friendly(sent.error, '验证码发送失败，请检查云服务里是否已开启手机/邮箱验证码登录') });
      return;
    }
    if (!sent.data || !sent.data.verificationId) {
      this.setData({ errorText: '验证码服务未返回有效凭据，请稍后再试' });
      return;
    }
    this.pending = {
      key: Object.keys(base.id)[0],
      value: base.id[Object.keys(base.id)[0]],
      verificationId: sent.data.verificationId,
      isExistingUser: !!sent.data.isExistingUser,
    };
    let left = 60;
    const that = this;
    this.setData({ codeBtnText: left + ' 秒后重发' });
    if (this.timer) clearInterval(this.timer);
    this.timer = setInterval(function () {
      left -= 1;
      if (left <= 0) {
        clearInterval(that.timer);
        that.timer = null;
        that.setData({ codeBtnText: '重新获取' });
      } else {
        that.setData({ codeBtnText: left + ' 秒后重发' });
      }
    }, 1000);
    wx.showToast({ title: '验证码已发送', icon: 'none' });
  },

  submit: async function () {
    if (this.data.busy) return;
    if (this.data.tab === 'login') return this.doLogin();
    return this.doRegister();
  },

  doLogin: async function () {
    const base = this.validate();
    if (base.error) { this.setData({ errorText: base.error }); return; }
    this.setData({ busy: true, errorText: '' });
    const payload = { password: this.data.password };
    payload[Object.keys(base.id)[0]] = base.id[Object.keys(base.id)[0]];
    const result = await cloud.auth.signInWithPassword(payload);
    this.setData({ busy: false });
    if (result.error) {
      this.setData({
        errorText: isNetworkError(result.error)
          ? friendly(result.error)
          : '账号或密码不正确；还没有账号请先切到「注册新账号」。',
      });
      return;
    }
    await this.afterLogin(base.account);
  },

  doRegister: async function () {
    const base = this.validate();
    if (base.error) { this.setData({ errorText: base.error }); return; }
    if (!this.pending || this.pending.value !== base.id[Object.keys(base.id)[0]]) {
      this.setData({ errorText: '请先为当前账号获取验证码' });
      return;
    }
    const code = String(this.data.code || '').trim();
    if (!code) { this.setData({ errorText: '请输入收到的验证码' }); return; }
    this.setData({ busy: true, errorText: '' });
    const payload = { token: code };
    payload[this.pending.key] = this.pending.value;
    payload.verificationId = this.pending.verificationId;
    payload.isExistingUser = this.pending.isExistingUser;
    // 仅新用户在注册路径设置密码；已存在用户忽略该字段，之后用密码登录
    if (!this.pending.isExistingUser) payload.password = this.data.password;
    const result = await cloud.auth.verifyOtp(payload);
    this.setData({ busy: false });
    if (result.error) {
      this.setData({ errorText: friendly(result.error, '验证码不正确或已过期，请重新获取') });
      return;
    }
    await this.afterLogin(base.account);
  },

  afterLogin: async function (account) {
    store.setLoginKey(account);
    const res = await getApp().refresh();
    if (!res.signedIn) {
      this.setData({ errorText: '登录状态未生效，请再试一次' });
      return;
    }
    if (res.isAdmin) {
      getApp().globalData.autoAdminDone = true;
      wx.showToast({ title: '管理员已登录，正在进入后台', icon: 'none', duration: 1200 });
      wx.reLaunch({ url: '/pages/admin/admin' });
      return;
    }
    wx.reLaunch({ url: '/pages/index/index' });
  },
});
