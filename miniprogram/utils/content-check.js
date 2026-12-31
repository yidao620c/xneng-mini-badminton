// UGC 文本提交前的本地内容安全过滤（敏感词 / 违规引流）。
//
// 为什么不是 security.msgSecCheck：
//   msgSecCheck 必须由服务端持 access_token 调用，小程序端不能安全地直连微信接口；
//   本项目没有自建服务端，因此这里做本地词库拦截，作为提审与线上运营的第一道防线。
//   后续若接入服务端，可在服务端补充 msgSecCheck 机器审核，本模块接口保持不变。

const MAX_SCAN_LENGTH = 500;

// 中文及全角字符统一为半角、小写，并去掉零宽字符，避免用空格/符号/全角绕过
function normalize(text) {
  return String(text == null ? '' : text)
    .slice(0, MAX_SCAN_LENGTH)
    .toLowerCase()
    .replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[\u200B-\u200F\u2028-\u202F\uFEFF]/g, '');
}

// 去掉所有空白与标点后再匹配，防止“赌 博”“赌*博”这类拆字绕过
function compact(text) {
  return normalize(text).replace(/[^\u4e00-\u9fa5a-z0-9]/g, '');
}

const CN_RULES = [
  {
    category: '涉赌',
    words: ['赌博', '博彩', '六合彩', '时时彩', '百家乐', '赌球', '下注平台', '网投', '棋牌代理'],
  },
  {
    category: '涉黄低俗',
    words: ['约炮', '裸聊', '招嫖', '卖淫', '嫖娼', '援交', '一夜情', '黄片', '成人视频', '裸照', '色情', '迷奸'],
  },
  {
    category: '涉毒涉枪',
    words: ['冰毒', '海洛因', '大麻', '摇头丸', 'k粉', '枪支', '卖枪', '仿真枪', '迷药', '听话水'],
  },
  {
    category: '诈骗与非法交易',
    words: ['刷单', '洗钱', '套现', '办证', '假证', '代开发票', '高利贷', '裸贷', '套路贷', '传销', '资金盘', '跑分', '黑户贷款'],
  },
  {
    category: '政治敏感',
    words: ['法轮功', '六四事件', '台独', '港独', '疆独', '藏独', '翻墙软件', '反共'],
  },
  {
    category: '辱骂攻击',
    words: ['傻逼', '傻b', '煞笔', '操你妈', '草泥马', '草你妈', '尼玛', '婊子', '贱人', '去死吧', '滚蛋', '王八蛋', '畜生', '杂种'],
  },
  {
    category: '广告垃圾信息',
    words: ['低价代充', '刷粉', '刷量', '引流加粉', '日结兼职', '兼职刷单', '免费领取红包'],
  },
];

const EN_RULES = [
  { category: '低俗用语', words: ['fuck', 'shit', 'bitch', 'porn', 'casino', 'asshole', 'nigger'] },
];

function checkText(text, label) {
  const name = label || '内容';
  const raw = String(text == null ? '' : text).trim();
  if (!raw) return { ok: true };

  const compacted = compact(raw);
  for (let i = 0; i < CN_RULES.length; i += 1) {
    const rule = CN_RULES[i];
    for (let j = 0; j < rule.words.length; j += 1) {
      const word = compact(rule.words[j]);
      if (word && compacted.indexOf(word) >= 0) {
        return {
          ok: false,
          category: rule.category,
          message: `「${name}」包含${rule.category}相关内容，请修改后再提交`,
        };
      }
    }
  }

  const lower = normalize(raw);
  for (let i = 0; i < EN_RULES.length; i += 1) {
    const rule = EN_RULES[i];
    for (let j = 0; j < rule.words.length; j += 1) {
      const word = rule.words[j];
      const re = new RegExp(`(^|[^a-z])${word}([^a-z]|$)`);
      if (re.test(lower)) {
        return {
          ok: false,
          category: rule.category,
          message: `「${name}」包含${rule.category}，请修改后再提交`,
        };
      }
    }
  }

  return { ok: true };
}

// fields: [{ value, label }]，返回第一个未通过的结果
function checkFields(fields) {
  const list = Array.isArray(fields) ? fields : [];
  for (let i = 0; i < list.length; i += 1) {
    const item = list[i] || {};
    const res = checkText(item.value, item.label);
    if (!res.ok) return res;
  }
  return { ok: true };
}

function showReject(res) {
  wx.showModal({
    title: '内容需要修改',
    content: (res && res.message) || '提交内容包含不合规信息，请修改后再试',
    showCancel: false,
    confirmText: '去修改',
  });
}

module.exports = {
  checkText,
  checkFields,
  showReject,
};
