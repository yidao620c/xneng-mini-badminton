const { cloud } = require('./cloud');

function withTimeout(promise, ms, timeoutMessage) {
  let timer = null;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(timeoutMessage);
      err.isTimeout = true;
      reject(err);
    }, ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

function normalizeLoginError(err) {
  const raw = (err && err.message) || String(err || '');
  if (err && err.isTimeout) return raw;
  if (/url not in domain list|domain list|不合法域名|not in.*domain/i.test(raw)) {
    return '云服务域名未加入小程序「request 合法域名」，请在微信公众平台服务器域名中添加 https://mp-api.app.workbuddy.host，或先在体验版右上角打开调试后验证';
  }
  if (/timeout|timed out/i.test(raw)) {
    return '连接云服务超时，请检查网络，并确认小程序合法域名已配置 https://mp-api.app.workbuddy.host';
  }
  if (/wx\.login/i.test(raw)) {
    return '微信登录调用失败，请切换网络后重试';
  }
  return raw || '微信授权登录失败，请重试';
}

function wxLoginCode() {
  return withTimeout(
    new Promise((resolve, reject) => {
      wx.login({
        success(res) {
          if (res && res.code) {
            resolve(res.code);
          } else {
            reject(new Error('微信登录未返回凭证，请重试'));
          }
        },
        fail(err) {
          console.error('[WechatLogin] wx.login failed', JSON.stringify({ stage: 'wx.login', message: (err && err.errMsg) || 'wx.login failed' }));
          reject(new Error('微信登录调用失败，请在微信客户端内重试'));
        },
      });
    }),
    15000,
    '获取微信登录凭证超时，请检查网络后重试'
  );
}

async function signInWithWechat() {
  try {
    const code = await wxLoginCode();
    const accountInfo = wx.getAccountInfoSync();
    const appid = accountInfo && accountInfo.miniProgram && accountInfo.miniProgram.appId;
    if (!appid || appid === 'touristappid') {
      throw new Error('当前为游客 AppID，无法完成微信授权登录；请在预览页绑定或试用小程序后再验证登录');
    }
    const { data: session, error } = await withTimeout(
      cloud.auth.signInWithWechat(code, appid),
      20000,
      '连接云登录服务超时，请检查网络；若在体验版遇到此问题，请先确认已配置 request 合法域名 https://mp-api.app.workbuddy.host（或在右上角打开调试重试）'
    );
    if (error || !session) {
      throw new Error((error && error.message) || '微信授权登录失败，请重试');
    }
    getApp().resetSession();
    getApp().resetProfile();
    return session;
  } catch (err) {
    const friendly = new Error(normalizeLoginError(err));
    console.error('[WechatLogin] failed', JSON.stringify({ stage: 'signInWithWechat', message: friendly.message || '微信登录失败' }));
    throw friendly;
  }
}

async function getSession() {
  const { data, error } = await cloud.auth.getSession();
  if (error || !data) return null;
  return data;
}

async function signOut() {
  await cloud.auth.signOut();
  getApp().resetSession();
  getApp().resetProfile();
}

async function fetchMyProfile() {
  const session = await getSession();
  if (!session || !session.user) return null;
  const { data, error } = await cloud.database
    .from('profiles')
    .select('owner_id, nickname, avatar_path, level, city, bio, gender, updated_at')
    .eq('owner_id', session.user.id)
    .maybeSingle();
  if (error || !data) return null;
  return data;
}

module.exports = {
  signInWithWechat,
  getSession,
  signOut,
  fetchMyProfile,
};
