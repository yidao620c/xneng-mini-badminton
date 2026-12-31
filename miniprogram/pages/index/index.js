const { cloud } = require('../../utils/cloud');
const {
  parseDate,
  localDateStr,
  formatDateTime,
  relativeDayLabel,
  formatMoneyLabel,
} = require('../../utils/format');
const { CITY_OPTIONS, matchesCity } = require('../../utils/city');
const { resolveSignedUrls } = require('../../utils/storage');

const QUICK_FILTERS = [
  { key: 'all', label: '全部球局' },
  { key: 'today', label: '今天' },
  { key: 'tomorrow', label: '明天' },
  { key: 'weekend', label: '本周末' },
  { key: 'available', label: '有名额' },
];

function isWeekend(isoDate) {
  const parts = isoDate.split('-').map(Number);
  const day = new Date(parts[0], parts[1] - 1, parts[2]).getDay();
  return day === 0 || day === 6;
}

function getSavedCity() {
  try {
    return wx.getStorageSync('preferredCity') || '全部';
  } catch (_) {
    return '全部';
  }
}

function saveCity(city) {
  try {
    wx.setStorageSync('preferredCity', city);
  } catch (_) {}
  try {
    if (getApp() && getApp().globalData) getApp().globalData.selectedCity = city;
  } catch (_) {}
}

Page({
  data: {
    keyword: '',
    dateFilter: '',
    dateFilterShort: '',
    quickFilter: 'all',
    quickFilters: QUICK_FILTERS,
    sortByDistance: false,
    sortLabel: '按活动时间排序',
    selectedCity: getSavedCity(),
    cityOptions: CITY_OPTIONS,
    cityIndex: 0,
    userAvatar: '',
    loading: true,
    errorMsg: '',
    rawList: [],
    activities: [],
    totalCount: 0,
    todayCount: 0,
  },

  onLoad() {
    this.cityManuallyChosen = false;
    this.setData({ cityIndex: Math.max(0, this.data.cityOptions.indexOf(this.data.selectedCity)) });
    this.loadActivities();
    this.loadUserAvatar();
  },

  onShow() {
    if (this.hasLoadedOnce) {
      this.loadActivities(true);
      this.loadUserAvatar();
    }
  },

  onPullDownRefresh() {
    this.loadActivities(true).finally(() => wx.stopPullDownRefresh());
  },

  async loadUserAvatar() {
    try {
      const session = await getApp().ensureSession();
      if (!session || !session.user) {
        if (this.data.userAvatar) this.setData({ userAvatar: '' });
        return;
      }
      const profile = await getApp().getMyProfile(false);
      if (profile && profile.avatar_path) {
        const map = await resolveSignedUrls([profile.avatar_path]);
        this.setData({ userAvatar: map[profile.avatar_path] || '' });
      }
    } catch (_) {}
  },

  onCityChange(e) {
    const idx = Number(e.detail.value);
    const city = this.data.cityOptions[idx] || '全部';
    this.cityManuallyChosen = true;
    saveCity(city);
    this.setData({ selectedCity: city, cityIndex: idx });
    this.applyFilters();
  },

  goProfile() {
    wx.switchTab({ url: '/pages/profile/profile' });
  },

  async loadActivities(silent) {
    if (!silent) this.setData({ loading: true, errorMsg: '' });
    try {
      const [actRes, statRes] = await Promise.all([
        cloud.database
          .from('activities')
          .select('id, title, cover_path, start_time, end_time, capacity, fee_cents, level_requirement, status, is_demo, club_id, venue_id, clubs(id, name, city), venues(id, name, address, district)')
          .order('start_time', { ascending: true })
          .limit(200),
        cloud.database.from('activity_seat_stats').select('activity_id, confirmed_count, waitlist_count'),
      ]);

      if (actRes.error) throw new Error(actRes.error.message || '活动列表加载失败');

      const statsMap = {};
      (statRes.data || []).forEach((s) => {
        statsMap[s.activity_id] = s;
      });

      const list = (actRes.data || [])
        .filter((item) => item.status === 'published')
        .map((item) => {
          const club = Array.isArray(item.clubs) ? item.clubs[0] : item.clubs;
          const venue = Array.isArray(item.venues) ? item.venues[0] : item.venues;
          const st = statsMap[item.id] || {};
          const dt = formatDateTime(item.start_time, item.end_time);
          return {
            id: item.id,
            title: item.title,
            clubId: item.club_id,
            clubName: (club && club.name) || '独立俱乐部',
            clubCity: (club && club.city) || '',
            venueId: item.venue_id,
            venueName: (venue && venue.name) || '羽毛球馆',
            venueAddress: (venue && venue.address) || '',
            district: (venue && venue.district) || '',
            startTime: item.start_time,
            endTime: item.end_time,
            startMs: parseDate(item.start_time).getTime(),
            isoDate: dt.isoDate,
            dateLabel: dt.dateLabel,
            timeRange: dt.timeRange,
            dayTag: relativeDayLabel(dt.isoDate),
            capacity: item.capacity,
            confirmedCount: st.confirmed_count || 0,
            waitlistCount: st.waitlist_count || 0,
            remaining: Math.max(0, item.capacity - (st.confirmed_count || 0)),
            progressPercent: Math.min(100, Math.round(((st.confirmed_count || 0) / item.capacity) * 100)),
            feeCents: item.fee_cents,
            feeLabel: formatMoneyLabel(item.fee_cents),
            levelRequirement: item.level_requirement,
            isDemo: item.is_demo,
          };
        });

      const todayStr = localDateStr(new Date());
      const todayCount = list.filter((i) => i.isoDate === todayStr).length;

      this.setData({
        rawList: list,
        loading: false,
        todayCount,
      });
      this.hasLoadedOnce = true;
      this.applyFilters();
    } catch (err) {
      this.setData({
        loading: false,
        errorMsg: (err && err.message) || '网络异常，活动加载失败',
      });
    }
  },

  applyFilters() {
    const { rawList, keyword, dateFilter, quickFilter, selectedCity } = this.data;
    const kw = keyword.trim().toLowerCase();
    const todayStr = localDateStr(new Date());
    const tomorrowDate = new Date();
    tomorrowDate.setDate(tomorrowDate.getDate() + 1);
    const tomorrowStr = localDateStr(tomorrowDate);
    const nowMs = Date.now();

    let list = rawList.filter((item) => {
      if (item.startMs < nowMs - 30 * 60 * 1000) return false;
      if (!matchesCity(item, selectedCity)) return false;
      if (kw) {
        const hay = `${item.title} ${item.clubName} ${item.clubCity} ${item.venueName} ${item.district}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      if (dateFilter && item.isoDate !== dateFilter) return false;
      if (quickFilter === 'today' && item.isoDate !== todayStr) return false;
      if (quickFilter === 'tomorrow' && item.isoDate !== tomorrowStr) return false;
      if (quickFilter === 'weekend' && !isWeekend(item.isoDate)) return false;
      if (quickFilter === 'available' && item.remaining <= 0) return false;
      return true;
    });

    // 统一按开场时间排序
    list.sort((a, b) => a.startMs - b.startMs);

    const sortLabel = selectedCity !== '全部' ? `${selectedCity} · 按时间排序` : '按活动时间排序';

    this.setData({ activities: list, totalCount: list.length, sortLabel });
  },

  onKeywordInput(e) {
    this.setData({ keyword: e.detail.value });
    this.applyFilters();
  },

  clearKeyword() {
    this.setData({ keyword: '' });
    this.applyFilters();
  },

  onDateChange(e) {
    const v = e.detail.value || '';
    this.setData({ dateFilter: v, dateFilterShort: v ? v.slice(5).replace('-', '/') : '' });
    this.applyFilters();
  },

  clearDate() {
    this.setData({ dateFilter: '', dateFilterShort: '' });
    this.applyFilters();
  },

  setQuickFilter(e) {
    const key = e.currentTarget.dataset.key;
    this.setData({ quickFilter: key });
    this.applyFilters();
  },

  resetFilters() {
    this.cityManuallyChosen = true;
    saveCity('全部');
    this.setData({ keyword: '', dateFilter: '', dateFilterShort: '', quickFilter: 'all', selectedCity: '全部', cityIndex: 0 });
    this.applyFilters();
  },

  goDetail(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: `/pages/detail/detail?id=${id}` });
  },

  goManage() {
    wx.switchTab({ url: '/pages/manage/manage' });
  },

  goCreate() {
    wx.navigateTo({ url: '/pages/club-edit/club-edit' });
  },
});
