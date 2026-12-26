const { cloud } = require('../../utils/cloud');
const { formatDateTime, formatMoneyLabel, formatYuan } = require('../../utils/format');

Page({
  data: {
    authState: 'checking',
    loading: true,
    errorMsg: '',
    activity: null,
    clubName: '',
    venueName: '',
    dateLabel: '',
    timeRange: '',
    feeText: '',
    remaining: 0,
    waitlistCount: 0,
    profile: null,
    note: '',
    agreed: true,
    submitting: false,
    result: null,
    payWechat: '',
  },

  onLoad(options) {
    this.activityId = Number(options.id || 0);
    this.restore();
  },

  async restore() {
    this.setData({ authState: 'checking', errorMsg: '' });
    const session = await getApp().ensureSession();
    if (!session) {
      this.setData({ authState: 'signed-out', loading: false });
      return;
    }
    this.setData({ authState: 'signed-in' });
    this.loadData();
  },

  onSignedIn() {
    getApp().resetSession();
    this.restore();
  },

  async loadData() {
    if (!this.activityId) {
      this.setData({ loading: false, errorMsg: '缺少活动参数' });
      return;
    }
    this.setData({ loading: true, errorMsg: '' });
    try {
      const [actRes, statRes, profile] = await Promise.all([
        cloud.database
          .from('activities')
          .select('id, title, start_time, end_time, capacity, fee_cents, level_requirement, status, pay_wechat, clubs(name, contact_wechat), venues(name)')
          .eq('id', this.activityId)
          .maybeSingle(),
        cloud.database.from('activity_seat_stats').select('activity_id, confirmed_count, waitlist_count').eq('activity_id', this.activityId),
        getApp().getMyProfile(true),
      ]);

      if (actRes.error || !actRes.data) throw new Error((actRes.error && actRes.error.message) || '活动不存在');

      const act = actRes.data;
      const club = Array.isArray(act.clubs) ? act.clubs[0] : act.clubs;
      const venue = Array.isArray(act.venues) ? act.venues[0] : act.venues;
      const st = (statRes.data && statRes.data[0]) || { confirmed_count: 0, waitlist_count: 0 };
      const dt = formatDateTime(act.start_time, act.end_time);
      const remaining = Math.max(0, act.capacity - st.confirmed_count);

      let defaultNote = '';
      if (profile && profile.level) defaultNote = `等级参考：${profile.level}`;

      const payWechat = act.pay_wechat || (club && club.contact_wechat) || '';

      this.setData({
        loading: false,
        activity: Object.assign({}, act, { levelRequirement: act.level_requirement }),
        payWechat,
        clubName: (club && club.name) || '俱乐部',
        venueName: (venue && venue.name) || '羽毛球馆',
        dateLabel: dt.dateLabel,
        timeRange: dt.timeRange,
        feeText: formatMoneyLabel(act.fee_cents),
        remaining,
        waitlistCount: st.waitlist_count || 0,
        profile,
        note: defaultNote,
      });
    } catch (err) {
      this.setData({ loading: false, errorMsg: (err && err.message) || '加载失败' });
    }
  },

  onNoteInput(e) {
    this.setData({ note: e.detail.value });
  },

  toggleAgree() {
    this.setData({ agreed: !this.data.agreed });
  },

  async onSubmit() {
    if (this.data.submitting) return;
    if (!this.data.agreed) {
      wx.showToast({ title: '请先阅读并同意报名与退款规则', icon: 'none' });
      return;
    }
    this.setData({ submitting: true, errorMsg: '' });
    try {
      const { data, error } = await cloud.database.rpc('enroll_activity', {
        p_activity_id: this.activityId,
        p_note: this.data.note,
      });
      this.setData({ submitting: false });
      if (error) {
        const msg = error.message || '报名未成功，请稍后重试';
        this.setData({ errorMsg: msg });
        return;
      }
      const raw = Array.isArray(data) ? data[0] : data;
      if (!raw || typeof raw !== 'object') {
        this.setData({ errorMsg: '报名接口返回异常，请在报名记录中确认状态' });
        return;
      }
      const isWait = raw.status === 'waitlist';
      const feeCents = Number(raw.amount_cents || 0);
      this.setData({
        result: {
          status: raw.status,
          message: raw.message || '报名已提交',
          isWaitlist: isWait,
          waitlistNo: raw.waitlist_no || 0,
          needOfflinePay: !isWait && raw.pay_status === 'unpaid' && feeCents > 0,
          feeText: '¥' + formatYuan(feeCents),
          regId: raw.id,
        },
      });
      wx.pageScrollTo({ scrollTop: 0, duration: 200 });
    } catch (err) {
      this.setData({ submitting: false, errorMsg: (err && err.message) || '提交异常，请重试' });
    }
  },

  goDetail() {
    wx.redirectTo({ url: `/pages/detail/detail?id=${this.activityId}` });
  },

  goRecords() {
    getApp().globalData.recordsTab = 'regs';
    wx.switchTab({ url: '/pages/records/records' });
  },

  goHome() {
    wx.switchTab({ url: '/pages/index/index' });
  },

  goEditProfile() {
    wx.navigateTo({ url: '/pages/edit-profile/edit-profile' });
  },
});
