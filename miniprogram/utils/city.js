// 可选城市列表（纯文字枚举，不含任何坐标）
const CITY_LIST = [
  '广州', '深圳', '佛山', '东莞', '中山', '珠海', '惠州',
  '北京', '上海', '杭州', '成都', '武汉', '南京', '苏州',
  '重庆', '天津', '西安', '长沙', '郑州', '青岛', '济南',
  '厦门', '福州', '合肥', '南昌', '宁波', '无锡', '常州',
  '南宁', '昆明', '贵阳', '海口', '沈阳', '大连', '哈尔滨',
  '长春', '石家庄', '太原',
];

const CITY_OPTIONS = ['全部'].concat(CITY_LIST);

function normalizeCity(value) {
  return String(value || '').trim().replace(/(市|地区|自治州)$/, '');
}

function matchesCity(item, city) {
  if (!city || city === '全部') return true;
  const target = normalizeCity(city);
  if (!target) return true;
  const fields = [item.clubCity, item.district, item.venueAddress, item.venueName];
  return fields.some((f) => f && normalizeCity(f).indexOf(target) >= 0);
}

module.exports = { CITY_LIST, CITY_OPTIONS, normalizeCity, matchesCity };
