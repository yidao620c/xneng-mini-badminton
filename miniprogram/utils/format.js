const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function pad(n) {
  return n < 10 ? '0' + n : String(n);
}

// 兼容 iOS JSCore 对带时区 ISO 字符串解析不一致的问题
function parseDate(input) {
  if (input instanceof Date) return input;
  if (typeof input === 'number') return new Date(input);
  if (typeof input !== 'string') return new Date(input);
  const m = input.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]) - 1;
    const d = Number(m[3]);
    const h = Number(m[4]);
    const mi = Number(m[5]);
    const s = Number(m[6] || 0);
    const tz = m[7];
    if (tz) {
      const offsetMin = tz === 'Z' ? 0 : (Number(tz.slice(1, 3)) * 60 + Number(tz.slice(-2))) * (tz[0] === '-' ? -1 : 1);
      return new Date(Date.UTC(y, mo, d, h, mi, s) - offsetMin * 60000);
    }
    return new Date(y, mo, d, h, mi, s);
  }
  return new Date(input);
}

function localDateStr(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function localTimeStr(date) {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatDateTime(startInput, endInput) {
  const s = parseDate(startInput);
  const e = endInput ? parseDate(endInput) : null;
  const dateLabel = `${pad(s.getMonth() + 1)}月${pad(s.getDate())}日 ${WEEKDAYS[s.getDay()]}`;
  const timeRange = e
    ? `${pad(s.getHours())}:${pad(s.getMinutes())} - ${pad(e.getHours())}:${pad(e.getMinutes())}`
    : `${pad(s.getHours())}:${pad(s.getMinutes())}`;
  return {
    dateLabel,
    timeRange,
    isoDate: localDateStr(s),
    fullText: `${localDateStr(s)} ${localTimeStr(s)}`,
  };
}

function relativeDayLabel(isoDate) {
  const today = localDateStr(new Date());
  const tomorrowDate = new Date();
  tomorrowDate.setDate(tomorrowDate.getDate() + 1);
  const tomorrow = localDateStr(tomorrowDate);
  if (isoDate === today) return '今天';
  if (isoDate === tomorrow) return '明天';
  return '';
}

function formatYuan(cents) {
  const n = Number(cents || 0);
  if (n % 100 === 0) return String(n / 100);
  return (n / 100).toFixed(2);
}

function formatMoneyLabel(cents) {
  return Number(cents || 0) === 0 ? '免费' : '¥' + formatYuan(cents);
}

function hoursUntil(ts) {
  return (parseDate(ts).getTime() - Date.now()) / 3600000;
}

function formatTimeAgo(ts) {
  const d = parseDate(ts);
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function genderDisplay(gender) {
  if (gender === 'male' || gender === '男') return { genderSymbol: '♂', genderClass: 'gender-male' };
  if (gender === 'female' || gender === '女') return { genderSymbol: '♀', genderClass: 'gender-female' };
  return { genderSymbol: '—', genderClass: 'gender-unknown' };
}

module.exports = {
  genderDisplay,
  parseDate,
  localDateStr,
  localTimeStr,
  formatDateTime,
  relativeDayLabel,
  formatYuan,
  formatMoneyLabel,
  hoursUntil,
  formatTimeAgo,
};
