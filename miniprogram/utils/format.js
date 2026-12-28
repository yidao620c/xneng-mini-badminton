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

function haversineMeters(lat1, lng1, lat2, lng2) {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLng = (lng2 - lng1) * rad;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return 6371000 * c;
}

function formatDistance(meters) {
  if (meters === null || meters === undefined || isNaN(meters)) return '';
  if (meters < 1000) return Math.round(meters) + 'm';
  return (meters < 10000 ? (meters / 1000).toFixed(1) : String(Math.round(meters / 1000))) + 'km';
}

function hoursUntil(ts) {
  return (parseDate(ts).getTime() - Date.now()) / 3600000;
}

function formatTimeAgo(ts) {
  const d = parseDate(ts);
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// GCJ-02 转 BD-09，供百度地图导航 URL 使用，避免火星坐标直接传给百度产生偏移
function gcj02ToBd09(lng, lat) {
  const xPi = (Math.PI * 3000.0) / 180.0;
  const z = Math.sqrt(lng * lng + lat * lat) + 0.00002 * Math.sin(lat * xPi);
  const theta = Math.atan2(lat, lng) + 0.000003 * Math.cos(lng * xPi);
  return {
    longitude: z * Math.cos(theta) + 0.0065,
    latitude: z * Math.sin(theta) + 0.006,
  };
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
  haversineMeters,
  formatDistance,
  hoursUntil,
  formatTimeAgo,
  gcj02ToBd09,
};
