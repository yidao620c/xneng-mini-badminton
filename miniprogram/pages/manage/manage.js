const { cloud } = require('../../utils/cloud');
const { resolveSignedUrls } = require('../../utils/storage');
const { formatDateTime, formatMoneyLabel } = require('../../utils/format');

Page({
  data: {
    authState: 'checking',
    loading: true,
    errorMsg: '',
    clubs: [],
    myActivities: [],
  },

  onLoad() {
    this.restore();
  },

  onShow() {
    if (this.hasShownOnce) this.restore(true);
    this.hasShownOnce = true;
  },

  async restore(silent) {
    if (!silent) this.setData({ authState: 'checking' });
    const session = await getApp().ensureSession();
    if (!session || !session.user) {
      this.setData({ authState: 'signed-out', loading: false, clubs: [], myActivities: [] });
      return;
    }
    this.setData({ authState: 'signed-in' });
    this.loadManage();
  },

  onSignedIn() {
    getApp().resetSession();
    this.restore();
  },

  async loadManage() {
    this.setData({ loading: true, errorMsg: '' });
    try {
      const session = await getApp().ensureSession();
      if (!session || !session.user) {
        this.setData({ authState: 'signed-out', loading: false });
        return;
      }
      const uid = session.user.id;
      const [clubRes, actRes, statRes] = await Promise.all([
        cloud.database.from('clubs').select('id, name, logo_path, intro, city, owner_id, created_at').eq('owner_id', uid).order('created_at', { ascending: false }),
        cloud.database.from('activities').select('id, club_id, title, start_time, end_time, capacity, fee_cents, status, venues(name), clubs(name)').eq('owner_id', uid).order('start_time', { ascending: false }).limit(80),
        cloud.database.from('activity_seat_stats').select('activity_id, confirmed_count, waitlist_count'),
      ]);

      if (clubRes.error) throw new Error(clubRes.error.message || '俱乐部数据加载失败');
      if (actRes.error) throw new Error(actRes.error.message || '活动数据加载失败');

      const clubs = clubRes.data || [];
      const clubMap = {};
      clubs.forEach((c) => { clubMap[c.id] = c; });

      const logoPaths = clubs.map((c) => c.logo_path).filter(Boolean);
      const logoMap = logoPaths.length ? await resolveSignedUrls(logoPaths) : {};

      const statsMap = {};
      (statRes.data || []).forEach((s) => { statsMap[s.activity_id] = s; });

      const myActivities = (actRes.data || []).map((a) => {
        const dt = formatDateTime(a.start_time, a.end_time);
        const st = statsMap[a.id] || { confirmed_count: 0, waitlist_count: 0 };
        const venue = Array.isArray(a.venues) ? a.venues[0] : a.venues;
        return {
          id: a.id,
          clubName: clubMap[a.club_id] ? clubMap[a.club_id].name : '俱乐部',
          title: a.title,
          dateLabel: dt.dateLabel,
          timeRange: dt.timeRange,
          venueName: (venue && venue.name) || '',
          feeText: formatMoneyLabel(a.fee_cents),
          capacity: a.capacity,
          confirmedCount: st.confirmed_count,
          waitlistCount: st.waitlist_count,
          status: a.status,
          statusLabel: a.status === 'cancelled' ? '已取消' : '报名中',
          tagClass: a.status === 'cancelled' ? 'tag-grey' : 'tag-green',
        };
      });

      this.setData({
        loading: false,
        clubs: clubs.map((c) => ({
          id: c.id,
          name: c.name,
          city: c.city || '',
          intro: c.intro || '这个俱乐部还没有填写简介',
          logoUrl: c.logo_path ? (logoMap[c.logo_path] || '') : '',
          initial: c.name.slice(0, 1),
        })),
        myActivities,
      });
    } catch (err) {
      this.setData({ loading: false, errorMsg: (err && err.message) || '加载失败' });
    }
  },

  createClub() {
    wx.navigateTo({ url: '/pages/club-edit/club-edit' });
  },

  editClub(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: `/pages/club-edit/club-edit?id=${id}` });
  },

  publishForClub(e) {
    const clubId = e.currentTarget.dataset.clubid || '';
    wx.navigateTo({ url: `/pages/activity-edit/activity-edit?clubId=${clubId}` });
  },

  onTopPublish() {
    if (this.data.clubs.length === 0) {
      wx.showModal({
        title: '先创建俱乐部再发帖',
        content: '平台规定发帖人必须先拥有一个俱乐部，以俱乐部群主身份发布活动报名帖。现在去创建你的俱乐部？',
        confirmText: '创建俱乐部',
        cancelText: '稍后再说',
        success: (m) => {
          if (m.confirm) {
            wx.navigateTo({ url: '/pages/club-edit/club-edit?next=publish' });
          }
        },
      });
      return;
    }
    wx.navigateTo({ url: '/pages/activity-edit/activity-edit' });
  },

  goAdmin(e) {
    wx.navigateTo({ url: `/pages/activity-admin/activity-admin?id=${e.currentTarget.dataset.id}` });
  },

  goDetail(e) {
    wx.navigateTo({ url: `/pages/detail/detail?id=${e.currentTarget.dataset.id}` });
  },
});
