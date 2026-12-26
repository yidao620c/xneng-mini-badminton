const { cloud } = require('../../utils/cloud');
const {
  parseDate,
  localDateStr,
  formatDateTime,
  relativeDayLabel,
  formatMoneyLabel,
  haversineMeters,
  formatDistance,
} = require('../../utils/format');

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

Page({
  data: {
    keyword: '',
    dateFilter: '',
    dateFilterShort: '',
    quickFilter: 'all',
    quickFilters: QUICK_FILTERS,
    sortByDistance: false,
    location: null,
    locating: false,
    locationLabel: '开启定位找附近球馆',
    loading: true,
    errorMsg: '',
    rawList: [],
    activities: [],
    totalCount: 0,
    todayCount: 0,
  },

  onLoad() {
    this.loadActivities();
  },

  onShow() {
    if (this.hasLoadedOnce) {
      this.loadActivities(true);
    }
  },

  onPullDownRefresh() {
    this.loadActivities(true).finally(() => wx.stopPullDownRefresh());
  },

  async loadActivities(silent) {
    if (!silent) this.setData({ loading: true, errorMsg: '' });
    try {
      const [actRes, statRes] = await Promise.all([
        cloud.database
          .from('activities')
          .select('id, title, cover_path, start_time, end_time, capacity, fee_cents, level_requirement, status, is_demo, club_id, venue_id, clubs(id, name, city), venues(id, name, address, district, latitude, longitude)')
          .order('start_time', { ascending: true })
          .limit(120),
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
            venueId: item.venue_id,
            venueName: (venue && venue.name) || '羽毛球馆',
            venueAddress: (venue && venue.address) || '',
            district: (venue && venue.district) || '',
            latitude: venue ? venue.latitude : null,
            longitude: venue ? venue.longitude : null,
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
    const { rawList, keyword, dateFilter, quickFilter, sortByDistance, location } = this.data;
    const kw = keyword.trim().toLowerCase();
    const todayStr = localDateStr(new Date());
    const tomorrowDate = new Date();
    tomorrowDate.setDate(tomorrowDate.getDate() + 1);
    const tomorrowStr = localDateStr(tomorrowDate);
    const nowMs = Date.now();

    let list = rawList.filter((item) => {
      if (item.startMs < nowMs - 30 * 60 * 1000) return false;
      if (kw) {
        const hay = `${item.title} ${item.clubName} ${item.venueName} ${item.district}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      if (dateFilter && item.isoDate !== dateFilter) return false;
      if (quickFilter === 'today' && item.isoDate !== todayStr) return false;
      if (quickFilter === 'tomorrow' && item.isoDate !== tomorrowStr) return false;
      if (quickFilter === 'weekend' && !isWeekend(item.isoDate)) return false;
      if (quickFilter === 'available' && item.remaining <= 0) return false;
      return true;
    });

    if (location) {
      list = list.map((item) => {
        const dist = item.latitude !== null && item.longitude !== null
          ? haversineMeters(location.latitude, location.longitude, item.latitude, item.longitude)
          : null;
        return Object.assign({}, item, {
          distanceMeters: dist,
          distanceText: dist !== null ? formatDistance(dist) : '',
        });
      });
    } else {
      list = list.map((item) => Object.assign({}, item, { distanceText: '', distanceMeters: null }));
    }

    if (sortByDistance && location) {
      list.sort((a, b) => {
        if (a.distanceMeters === null) return 1;
        if (b.distanceMeters === null) return -1;
        return a.distanceMeters - b.distanceMeters;
      });
    }

    this.setData({ activities: list, totalCount: list.length });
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

  toggleSort() {
    if (!this.data.location) {
      this.requestLocation(true);
      return;
    }
    this.setData({ sortByDistance: !this.data.sortByDistance });
    this.applyFilters();
  },

  requestLocation() {
    if (this.data.locating) return;
    this.setData({ locating: true });
    wx.getLocation({
      type: 'gcj02',
      success: (res) => {
        this.setData({
          location: { latitude: res.latitude, longitude: res.longitude },
          locating: false,
          sortByDistance: true,
          locationLabel: '已定位 · 按距离从近到远',
        });
        this.applyFilters();
        wx.showToast({ title: '已按距离排序', icon: 'success' });
      },
      fail: (err) => {
        this.setData({ locating: false });
        const msg = (err && err.errMsg) || '';
        if (msg.indexOf('auth') >= 0 || msg.indexOf('deny') >= 0 || msg.indexOf('permission') >= 0) {
          wx.showModal({
            title: '需要位置权限',
            content: '开启位置权限后，可按距离查找离你最近的羽毛球馆活动。',
            confirmText: '去开启',
            cancelText: '暂不开启',
            success: (m) => {
              if (m.confirm) wx.openSetting();
            },
          });
        } else {
          wx.showToast({ title: '定位失败，可搜索球馆名称', icon: 'none' });
        }
      },
    });
  },

  resetFilters() {
    this.setData({ keyword: '', dateFilter: '', dateFilterShort: '', quickFilter: 'all', sortByDistance: false });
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
