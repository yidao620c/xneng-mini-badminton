const { cloud } = require('./cloud');
const config = require('./cloud-config');

const urlCache = {};

function parseBody(data) {
  if (typeof data === 'string') {
    try {
      return JSON.parse(data);
    } catch (_) {
      return {};
    }
  }
  return data && typeof data === 'object' ? data : {};
}

function extractServerMessage(body) {
  if (!body) return '';
  if (typeof body.message === 'string') return body.message;
  if (typeof body.error_description === 'string') return body.error_description;
  if (typeof body.msg === 'string') return body.msg;
  if (typeof body.error === 'string') return body.error;
  if (body.error && typeof body.error.message === 'string') return body.error.message;
  return '';
}

// 当前 SDK 的 createMiniProgramFetch 仅支持字符串 body，上传 ArrayBuffer 会抛错。
// 这里用 wx.request 直接发送二进制到存储对象接口（与登录/数据库同一域名，走 request 合法域名）。
function uploadBinaryObject(objectPath, buffer, contentType, accessToken) {
  const url = `${config.endpoint}/.cloud/storage/object/runtime/${objectPath}`;
  return new Promise((resolve, reject) => {
    wx.request({
      url,
      method: 'POST',
      data: buffer,
      timeout: 60000,
      header: {
        'x-wb-webapp-access-key': config.publishableKey,
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': contentType,
        'cache-control': 'max-age=3600',
        'x-upsert': 'false',
      },
      success(res) {
        const body = parseBody(res.data);
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(objectPath);
          return;
        }
        const detail = extractServerMessage(body);
        if (res.statusCode === 401) {
          reject(new Error('登录状态已过期，请重新进行微信授权登录后再上传'));
        } else if (res.statusCode === 403 || /row-level security|permission denied/i.test(detail)) {
          reject(new Error('云存储写入权限被拒绝，请确认已登录且上传到本人目录'));
        } else if (res.statusCode === 413 || res.statusCode === 400 && /size|large/i.test(detail)) {
          reject(new Error('图片超过云存储大小限制，请换一张更小的图片'));
        } else {
          reject(new Error(`图片上传失败（HTTP ${res.statusCode}）${detail ? '：' + detail.slice(0, 80) : ''}`));
        }
      },
      fail(err) {
        const errMsg = (err && err.errMsg) || '';
        if (/url not in domain list|domain/i.test(errMsg)) {
          reject(new Error('上传域名未加入小程序 request 合法域名白名单，请在微信公众平台添加 mp-api.app.workbuddy.host'));
        } else if (/timeout/i.test(errMsg)) {
          reject(new Error('图片上传超时，请检查网络后重试'));
        } else {
          reject(new Error(`图片上传网络异常：${errMsg.slice(0, 60) || '请稍后重试'}`));
        }
      },
    });
  });
}

function randomToken() {
  return Math.random().toString(36).slice(2, 8);
}

async function uploadImage(filePath, scope, dirName) {
  const { data: session } = await cloud.auth.getSession();
  if (!session || !session.user) {
    throw new Error('请先完成微信授权登录后再上传图片');
  }
  if (!filePath) throw new Error('未选择图片文件');

  const extMatch = filePath.match(/\.(jpg|jpeg|png|webp)$/i);
  const ext = (extMatch ? extMatch[1] : 'jpg').toLowerCase();
  const mimeMap = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

  const fs = wx.getFileSystemManager();
  let fileSize = 0;
  try {
    const info = fs.statSync(filePath);
    fileSize = (info && info.size) || 0;
  } catch (_) {}
  if (fileSize > 8 * 1024 * 1024) {
    throw new Error('图片大小不能超过 8MB，请选择更小的图片');
  }

  const buffer = fs.readFileSync(filePath);
  const accessToken = await cloud.auth.getAccessToken();
  if (!accessToken) {
    throw new Error('登录凭证已失效，请重新进行微信授权登录');
  }
  const relative = `${dirName}/${Date.now()}_${randomToken()}.${ext}`;
  const objectPath = scope === 'shared'
    ? cloud.storage.sharedPath(session.user.id, relative)
    : cloud.storage.userPath(session.user.id, relative);

  return uploadBinaryObject(objectPath, buffer, mimeMap[ext] || 'image/jpeg', accessToken);
}

async function resolveSignedUrls(paths) {
  const unique = Array.from(new Set((paths || []).filter(Boolean)));
  const now = Date.now();
  const result = {};
  const missing = [];

  unique.forEach((p) => {
    const hit = urlCache[p];
    if (hit && hit.expireAt > now) {
      result[p] = hit.url;
    } else {
      missing.push(p);
    }
  });

  for (let i = 0; i < missing.length; i += 50) {
    const chunk = missing.slice(i, i + 50);
    try {
      const { data, error } = await cloud.storage.createSignedUrls(chunk, 1800);
      if (!error && Array.isArray(data)) {
        data.forEach((item, idx) => {
          const signed = item.signedUrl || item.signedURL;
          const key = item.path || chunk[idx];
          if (signed && key) {
            urlCache[key] = { url: signed, expireAt: now + 25 * 60 * 1000 };
            result[key] = signed;
          }
        });
      }
    } catch (_) {}

    // 对批量返回缺失的路径逐个兜底
    for (const p of chunk) {
      if (!result[p]) {
        try {
          const { data } = await cloud.storage.createSignedUrl(p, 1800);
          if (data && data.signedUrl) {
            urlCache[p] = { url: data.signedUrl, expireAt: now + 25 * 60 * 1000 };
            result[p] = data.signedUrl;
          }
        } catch (_) {}
      }
    }
  }

  return result;
}

module.exports = { uploadImage, resolveSignedUrls };
