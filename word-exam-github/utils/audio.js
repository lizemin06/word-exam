// 单词发音：英式 / 美式真人读音（有道词典音频源）
// 上线前需在微信公众平台「开发管理 - 服务器域名」把 https://dict.youdao.com 加入 downloadFile 合法域名。
// 播放失败时页面会保留完整的音标 / 音节 / 拼读教学卡，不影响学习。
const HOST = 'https://dict.youdao.com/dictvoice';

let ctx = null;
let failHandler = null;

function ensureContext() {
  if (ctx) return ctx;
  if (!wx.createInnerAudioContext) return null;
  ctx = wx.createInnerAudioContext();
  try {
    ctx.obeyMuteSwitch = false;
  } catch (e) {
    // 部分基础库不支持该属性，忽略即可
  }
  ctx.onError(function () {
    if (failHandler) failHandler();
    failHandler = null;
  });
  ctx.onEnded(function () {
    failHandler = null;
  });
  return ctx;
}

function url(word, accent) {
  const type = accent === 'uk' ? 1 : 2; // 1 英式，2 美式
  return HOST + '?type=' + type + '&audio=' + encodeURIComponent(String(word || '').trim());
}

function play(word, accent, onFail) {
  const audio = ensureContext();
  failHandler = typeof onFail === 'function' ? onFail : null;
  if (!audio) {
    if (failHandler) failHandler();
    failHandler = null;
    return;
  }
  try {
    audio.stop();
    audio.src = url(word, accent);
    audio.play();
  } catch (e) {
    if (failHandler) failHandler();
    failHandler = null;
  }
}

function stop() {
  if (!ctx) return;
  try {
    ctx.stop();
  } catch (e) {
    // 忽略停止异常
  }
  failHandler = null;
}

module.exports = { play: play, stop: stop, url: url };
