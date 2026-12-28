const { haversineMeters } = require('./format');

// 常见羽毛球城市 GCJ-02 中心坐标（用于根据定位就近判断城市，无需逆向地理编码接口）
const CITY_LIST = [
  { name: '广州', latitude: 23.1291, longitude: 113.2644 },
  { name: '深圳', latitude: 22.5431, longitude: 114.0579 },
  { name: '佛山', latitude: 23.0215, longitude: 113.1214 },
  { name: '东莞', latitude: 23.0207, longitude: 113.7518 },
  { name: '中山', latitude: 22.5176, longitude: 113.3927 },
  { name: '珠海', latitude: 22.2711, longitude: 113.5767 },
  { name: '惠州', latitude: 23.1115, longitude: 114.4162 },
  { name: '北京', latitude: 39.9042, longitude: 116.4074 },
  { name: '上海', latitude: 31.2304, longitude: 121.4737 },
  { name: '杭州', latitude: 30.2741, longitude: 120.1551 },
  { name: '成都', latitude: 30.5728, longitude: 104.0668 },
  { name: '武汉', latitude: 30.5928, longitude: 114.3055 },
  { name: '南京', latitude: 32.0603, longitude: 118.7969 },
  { name: '苏州', latitude: 31.2989, longitude: 120.5853 },
  { name: '重庆', latitude: 29.5630, longitude: 106.5516 },
  { name: '天津', latitude: 39.0842, longitude: 117.2000 },
  { name: '西安', latitude: 34.3416, longitude: 108.9398 },
  { name: '长沙', latitude: 28.2282, longitude: 112.9388 },
  { name: '郑州', latitude: 34.7466, longitude: 113.6254 },
  { name: '青岛', latitude: 36.0671, longitude: 120.3826 },
  { name: '济南', latitude: 36.6512, longitude: 117.1201 },
  { name: '厦门', latitude: 24.4798, longitude: 118.0894 },
  { name: '福州', latitude: 26.0745, longitude: 119.2965 },
  { name: '合肥', latitude: 31.8206, longitude: 117.2272 },
  { name: '南昌', latitude: 28.6829, longitude: 115.8582 },
  { name: '宁波', latitude: 29.8683, longitude: 121.5440 },
  { name: '无锡', latitude: 31.4912, longitude: 120.3119 },
  { name: '常州', latitude: 31.8112, longitude: 119.9740 },
  { name: '南宁', latitude: 22.8170, longitude: 108.3669 },
  { name: '昆明', latitude: 25.0389, longitude: 102.7183 },
  { name: '贵阳', latitude: 26.6470, longitude: 106.6302 },
  { name: '海口', latitude: 20.0440, longitude: 110.1999 },
  { name: '沈阳', latitude: 41.8057, longitude: 123.4315 },
  { name: '大连', latitude: 38.9140, longitude: 121.6147 },
  { name: '哈尔滨', latitude: 45.8038, longitude: 126.5350 },
  { name: '长春', latitude: 43.8171, longitude: 125.3235 },
  { name: '石家庄', latitude: 38.0428, longitude: 114.5149 },
  { name: '太原', latitude: 37.8706, longitude: 112.5489 },
];

const CITY_OPTIONS = ['全部'].concat(CITY_LIST.map((c) => c.name));

function normalizeCity(value) {
  return String(value || '').trim().replace(/(市|地区|自治州)$/, '');
}

function lookupCityByCoords(latitude, longitude) {
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!isFinite(lat) || !isFinite(lng)) return '';
  let best = CITY_LIST[0];
  let bestDist = Infinity;
  CITY_LIST.forEach((c) => {
    const d = haversineMeters(lat, lng, c.latitude, c.longitude);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  });
  return best.name;
}

function matchesCity(item, city) {
  if (!city || city === '全部') return true;
  const target = normalizeCity(city);
  if (!target) return true;
  const fields = [item.clubCity, item.district, item.venueAddress, item.venueName];
  return fields.some((f) => f && normalizeCity(f).indexOf(target) >= 0);
}

module.exports = { CITY_LIST, CITY_OPTIONS, normalizeCity, lookupCityByCoords, matchesCity };
