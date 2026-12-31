const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const Module = require('module');

const root = path.resolve(__dirname, '..');
const srcRoot = path.join(root, 'miniprogram');
const errors = [];
const pass = [];

function readJson(rel, base = srcRoot) {
  try {
    return JSON.parse(fs.readFileSync(path.join(base, rel), 'utf8'));
  } catch (e) {
    errors.push(`JSON 解析失败 ${rel}: ${e.message}`);
    return null;
  }
}

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.workbuddy', '.git'].includes(entry.name)) continue;
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const appJson = readJson('app.json');
const projJson = readJson('project.config.json', root);
readJson('sitemap.json');

if (projJson && projJson.libVersion) errors.push('project.config.json 不应写死 libVersion');
if (!appJson || !Array.isArray(appJson.pages) || !appJson.pages.length) errors.push('app.json.pages 不能为空');
if (appJson && appJson.lazyCodeLoading !== 'requiredComponents') errors.push('缺少 lazyCodeLoading: requiredComponents');

// 页面与配置完整性
(appJson.pages || []).forEach((p) => {
  ['js', 'wxml', 'wxss', 'json'].forEach((ext) => {
    const rel = `${p}.${ext}`;
    if (!fs.existsSync(path.join(srcRoot, rel))) errors.push(`缺少页面文件 ${rel}`);
  });
  const pj = readJson(`${p}.json`);
  if (pj && pj.usingComponents) {
    Object.entries(pj.usingComponents).forEach(([name, compPath]) => {
      if (compPath.startsWith('/')) compPath = compPath.slice(1);
      const base = path.resolve(path.dirname(path.join(srcRoot, `${p}.json`)), compPath);
      ['js', 'wxml', 'wxss', 'json'].forEach((ext) => {
        if (!fs.existsSync(`${base}.${ext}`)) errors.push(`组件引用缺失 ${p}.json -> ${name}: ${base}.${ext}`);
      });
    });
  }
});

if (appJson && appJson.tabBar) {
  appJson.tabBar.list.forEach((item) => {
    if (!appJson.pages.includes(item.pagePath)) errors.push(`tabBar 页面未声明: ${item.pagePath}`);
    [item.iconPath, item.selectedIconPath].forEach((icon) => {
      if (icon && !fs.existsSync(path.join(srcRoot, icon))) errors.push(`tabBar 图标不存在: ${icon}`);
    });
  });
}
pass.push(`页面与 tabBar 配置检查完成（共 ${appJson ? appJson.pages.length : 0} 页）`);

// JS 语法、裸引用、禁用浏览器 API 与模块加载检查
const srcFiles = walk(srcRoot).filter((f) => f.endsWith('.js') && !f.includes('/miniprogram_npm/'));
srcFiles.forEach((file) => {
  const code = fs.readFileSync(file, 'utf8');
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } catch (e) {
    errors.push(`JS 语法错误 ${path.relative(srcRoot, file)}: ${e.stderr ? e.stderr.toString().slice(0, 300) : e.message}`);
  }
  if (/\bwindow\s*\.|\bdocument\s*\.|\blocalStorage\b|(?<![\w.])fetch\s*\(/.test(code)) {
    errors.push(`存在小程序不支持的浏览器 API: ${path.relative(root, file)}`);
  }
  const isScript = path.relative(root, file).startsWith('__none__/');
  if (!isScript && (/workbuddy-cloud-sdk\/lib\//.test(code) || /transpile_sdk|__wbHeaders/.test(code))) {
    errors.push(`禁止改写或引用 lib/ 构建 SDK: ${path.relative(root, file)}`);
  }

  const relRe = /require\(\s*['"](\.[^'"]*)['"]\s*\)/g;
  let m;
  while ((m = relRe.exec(code))) {
    const target = path.resolve(path.dirname(file), m[1]);
    const candidates = [target, `${target}.js`, path.join(target, 'index.js')];
    if (!candidates.some((c) => fs.existsSync(c))) {
      errors.push(`本地 require 目标不存在: ${path.relative(root, file)} -> ${m[1]}`);
    }
  }
});
pass.push(`JS 语法与本地 require 路径检查完成（共 ${srcFiles.length} 个文件）`);

// WXML 表达式与标签配对检查
const wxmlFiles = walk(srcRoot).filter((f) => f.endsWith('.wxml'));
wxmlFiles.forEach((file) => {
  const content = fs.readFileSync(file, 'utf8');
  const exprs = content.match(/\{\{[\s\S]*?\}\}/g) || [];
  exprs.forEach((expr) => {
    if (/(\?\.|\?\?|=>)/.test(expr)) errors.push(`WXML 不支持表达式 ${path.relative(root, file)}: ${expr}`);
    if (/[a-zA-Z_$][\w$]*\s*\(/.test(expr)) errors.push(`WXML 不支持函数调用 ${path.relative(root, file)}: ${expr}`);
    if (/\bString\s*\(|\bNumber\s*\(|\.slice\s*\(|\.map\s*\(|\.includes\s*\(/.test(expr)) {
      errors.push(`WXML 包含需预计算的方法调用 ${path.relative(root, file)}: ${expr}`);
    }
  });

  const cleaned = content.replace(/<!--[\s\S]*?-->/g, '').replace(/\{\{[\s\S]*?\}\}/g, '""');
  const tagRe = /<\/?([a-zA-Z][a-zA-Z0-9-]*)([^>]*)>/g;
  const stack = [];
  let tm;
  while ((tm = tagRe.exec(cleaned))) {
    const tag = tm[1];
    const closing = tm[0][1] === '/';
    const selfClose = tm[2].trim().endsWith('/');
    if (selfClose) continue;
    if (closing) {
      const top = stack.pop();
      if (top !== tag) {
        errors.push(`WXML 标签不配对 ${path.relative(root, file)}: 期望 </${top}>，遇到 </${tag}>`);
        break;
      }
    } else {
      stack.push(tag);
    }
  }
  if (stack.length) errors.push(`WXML 存在未闭合标签 ${path.relative(root, file)}: ${stack.join(',')}`);
});
pass.push(`WXML 表达式与标签配对检查完成（共 ${wxmlFiles.length} 个文件）`);

// 用小程序模块解析规则加载最终 miniprogram_npm 产物并挂载所有 Page/App/Component 定义
const npmDir = path.join(srcRoot, 'miniprogram_npm');
const npmArtifacts = ['@tencent-ai/workbuddy-cloud-sdk/miniprogram.js', '@tencent-ai/workbuddy-analytics/index.js'];
npmArtifacts.forEach((rel) => {
  if (!fs.existsSync(path.join(npmDir, rel))) errors.push(`npm 构建产物缺失: miniprogram_npm/${rel}`);
});

const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, options) {
  if (request.startsWith('@tencent-ai/')) {
    // 与小程序运行时一致：npm 包只从 miniprogram_npm 解析（@tencent-ai/<包名>[/子路径]），不回落到 node_modules
    const [, pkgName, ...subParts] = request.split('/');
    const base = path.join(npmDir, '@tencent-ai', pkgName);
    const sub = subParts.join('/');
    const candidates = sub
      ? [path.join(base, `${sub}.js`), path.join(base, sub, 'index.js')]
      : [path.join(base, 'index.js'), path.join(base, 'miniprogram.js')];
    const resolved = candidates.find((c) => fs.existsSync(c));
    if (resolved) return resolved;
    const err = new Error(`miniprogram_npm 中找不到模块 '${request}'，请在 miniprogram/ 下执行 npm ci && npm run build:npm`);
    err.code = 'MODULE_NOT_FOUND';
    throw err;
  }
  return originalResolve.call(this, request, parent, isMain, options);
};

const pagesRegistered = [];
global.wx = {
  getAccountInfoSync: () => ({ miniProgram: { appId: 'wx_test_probe', envVersion: 'develop' } }),
  getStorageSync: () => '',
  setStorageSync: () => {},
  removeStorageSync: () => {},
  getSystemInfoSync: () => ({ platform: 'ios', version: '8.0.0', SDKVersion: '3.0.0' }),
  getDeviceInfo: () => ({ platform: 'ios' }),
  getAppBaseInfo: () => ({ SDKVersion: '3.0.0' }),
  getWindowInfo: () => ({ windowWidth: 375, windowHeight: 667 }),
  onNetworkStatusChange: () => {},
  onAppShow: () => {},
  onAppHide: () => {},
  request: () => ({ abort() {} }),
};
global.App = (def) => { global.__appDef = def; };
global.Page = (def) => { pagesRegistered.push(def); };
global.Component = (def) => { global.__compDef = def; };
global.getApp = () => ({ globalData: {}, ensureSession: () => Promise.resolve(null), resetSession() {}, resetProfile() {} });

try {
  const cloudBuilt = require(path.join(npmDir, '@tencent-ai/workbuddy-cloud-sdk/miniprogram.js'));
  const client = cloudBuilt.createMiniProgramWorkBuddyCloud({
    endpoint: require(path.join(srcRoot, 'utils/cloud-config.js')).endpoint,
    publishableKey: require(path.join(srcRoot, 'utils/cloud-config.js')).publishableKey,
    wx: global.wx,
  });
  if (!client.database || typeof client.auth.signInWithWechat !== 'function' || !client.wechatVirtualPayment) {
    errors.push('构建后的云 SDK 缺少核心模块方法');
  }

  require(path.join(srcRoot, 'app.js'));
  if (!global.__appDef || typeof global.__appDef.ensureSession !== 'function') errors.push('app.js 未正确注册 App');

  (appJson.pages || []).forEach((p) => {
    const before = pagesRegistered.length;
    require(path.join(srcRoot, `${p}.js`));
    if (pagesRegistered.length === before) errors.push(`页面未注册 Page: ${p}`);
  });
  require(path.join(srcRoot, 'components/login-banner/login-banner.js'));
  require(path.join(srcRoot, 'components/offline-pay-card/offline-pay-card.js'));
  // 确认两个 npm 产物都被探针真正加载（app.js 引入埋点包时带 try/catch，加载失败不会抛出，这里兜底检查）
  npmArtifacts.forEach((rel) => {
    if (!require.cache[path.join(npmDir, rel)]) errors.push(`探针未从 miniprogram_npm 加载产物: ${rel}`);
  });
  pass.push(`加载最终 miniprogram_npm 产物并注册 ${pagesRegistered.length} 个页面 + 2 个自定义组件成功`);
} catch (e) {
  errors.push(`加载运行探针异常: ${e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e.message}`);
} finally {
  Module._resolveFilename = originalResolve;
}

// 隐私清单检查
const wbAppId = 'wbapp_kOyAuxy7R5Pcefx35oTiRx';
const privFile = `.${wbAppId}.privacy.json`;
const priv = readJson(privFile, root);
if (!Array.isArray(priv)) {
  errors.push(`${privFile} 必须为 JSON 数组`);
} else {
  const keys = priv.map((o) => Object.keys(o)[0]);
  if (new Set(keys).size !== keys.length) errors.push('隐私清单 privacy_key 存在重复');
  const allSrc = srcFiles.map((f) => fs.readFileSync(f, 'utf8')).join('\n') + wxmlFiles.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  if (/wx\.getLocation\(/.test(allSrc) && !keys.includes('Location')) errors.push('缺少 Location 隐私声明');
  if (/wx\.chooseLocation\(/.test(allSrc) && !keys.includes('ChooseLocation')) errors.push('缺少 ChooseLocation 隐私声明');
  if (/chooseAvatar|type="nickname"/.test(allSrc) && !keys.includes('UserInfo')) errors.push('缺少 UserInfo 隐私声明');
  if (/wx\.chooseMedia\(/.test(allSrc) && !keys.includes('Album')) errors.push('缺少 Album 隐私声明');
  pass.push(`隐私清单检查完成（${keys.length} 项）`);
}

// 主包体积估算（排除 packOptions.ignore 与 node_modules）
const pkgSizeBytes = walk(srcRoot)
  .filter((f) => {
    const rel = path.relative(srcRoot, f);
    return !rel.startsWith('node_modules/') && !rel.startsWith('miniprogram_npm/node_modules/') && !rel.endsWith('package-lock.json');
  })
  .reduce((sum, f) => sum + fs.statSync(f).size, 0);
pass.push(`预计主包体积约 ${(pkgSizeBytes / 1024 / 1024).toFixed(2)} MB（含 miniprogram_npm，上限 2MB）`);
if (pkgSizeBytes > 2 * 1024 * 1024) errors.push('主包体积超过 2MB 限制');

pass.forEach((p) => console.log('PASS', p));
if (errors.length) {
  console.error('\nERRORS:');
  errors.forEach((e) => console.error(' -', e));
  process.exit(1);
}
console.log('\nALL CHECKS PASSED');
