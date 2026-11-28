const { createMiniProgramWorkBuddyCloud } = require('@tencent-ai/workbuddy-cloud-sdk/miniprogram');
const { createDiagnosticWx } = require('./workbuddy-cloud-diagnostics');
const publicConfig = require('./public-config');

// 全局唯一客户端，所有页面共用；endpoint / publishableKey 必须来自下发配置
const cloud = createMiniProgramWorkBuddyCloud({
  endpoint: publicConfig.endpoint,
  publishableKey: publicConfig.publishableKey,
  workBuddyOAuthClientId: publicConfig.workBuddyOAuthClientId,
  wx: createDiagnosticWx(wx),
});

// 发布到真机后，微信会强制校验服务器域名；这里把项目实际用到的两个域名集中管理，
// 一旦没配置好，页面直接显示可操作的提示，而不是让用户面对一个空白或英文报错。
const DOMAINS = {
  request: publicConfig.endpoint,
  downloadFile: 'https://dict.youdao.com',
};

function isNetworkError(error) {
  if (!error) return false;
  const raw = String(error.message || '') + ' ' + String(error.code || '') + ' ' + String(error.kind || '');
  return /(request:fail|timeout|timed out|network|fetch failed|域名|domain|url not in domain|ERR_)/i.test(raw) ||
    error.status === 0 || error.statusCode === 0;
}

function message(error, fallback) {
  if (!error) return fallback || '';
  return error.message || fallback || '云端请求失败，请检查网络后重试';
}

function friendly(error, fallback) {
  if (isNetworkError(error)) {
    return '连不上服务器，通常是服务器域名还没配置好。请确认已把 ' + DOMAINS.request +
      ' 加入 request 合法域名、' + DOMAINS.downloadFile +
      ' 加入 downloadFile 合法域名；刚发布完请等几分钟再试。';
  }
  return message(error, fallback);
}

function helpText() {
  return '【无法登录 / 听不到发音】\n请确认小程序后台已配置这两个服务器域名：\n\n' +
    'request 合法域名：' + DOMAINS.request + '\n' +
    'downloadFile 合法域名：' + DOMAINS.downloadFile + '\n\n' +
    '【学生收不到短信验证码】\n可改用邮箱注册（登录页已支持）；手机号验证码会消耗云服务资源点。\n\n' +
    '【账号 / 教材不对】\n请老师在「教材与账号管理 → 账号与年级」里为你分配年级。';
}

module.exports = {
  cloud: cloud,
  publicConfig: publicConfig,
  DOMAINS: DOMAINS,
  message: message,
  friendly: friendly,
  isNetworkError: isNetworkError,
  helpText: helpText,
};
