const { cloud } = require('../../utils/cloud');
const { formatDateTime, hoursUntil, formatMoneyLabel, formatYuan, formatTimeAgo } = require('../../utils/format');
const { payStatusLabel, refundStatusLabel, confirmCancelContent } = require('../../utils/offline-pay');

const STATUS_META = {
  confirmed: { label: '已报名', tag: 'tag-green' },
  waitlist: { label: '候补中', tag: 'tag-orange' },
  cancelled: { label: '已取消', tag: 'tag-grey' },
};

Page({
  data: {
    authState: 'checking',
    topTab: 'regs',
    filter: 'all',
    loading: true,
    errorMsg: '',
    list: [],
    filteredList: [],
    refunds: [],
    activeCount: 0,
    refundTotalText: '¥0',
    pendingRefundTotalText: '¥0',
    expandedPayRegId: 0,
  },

  onLoad() {
    this.restore();
  },

  onShow() {
    const pendingTab = getApp().globalData.recordsTab;
    if (pendingTab && pendingTab !== this.data.topTab) {
      this.setData({ topTab: pendingTab });
      getApp().globalData.recordsTab = 'regs';
    }
    if (this.hasShownOnce) {
      this.restore(true);
    }
    this.hasShownOnce = true;
  },

  onPullDownRefresh() {
    if (this.data.authState !== 'signed-in') {
      wx.stopPullDownRefresh();
      return;
    }
    this.loadRecords().finally(() => wx.stopPullDownRefresh());
  },

  async restore(silent) {
    if (!silent) this.setData({ authState: 'checking' });
    const session = await getApp().ensureSession();
    if (!session || !session.user) {
      this.setData({ authState: 'signed-out', loading: false, list: [], refunds: [] });
      return;
    }
    this.setData({ authState: 'signed-in' });
    this.loadRecords();
  },

  onSignedIn() {
    getApp().resetSession();
    this.restore();
  },

  async loadRecords() {
    this.setData({ loading: true, errorMsg: '' });
    try {
      const session = await getApp().ensureSession();
      if (!session || !session.user) {
        this.setData({ authState: 'signed-out', loading: false });
        return;
      }
      const uid = session.user.id;
      const [regRes, refundRes] = await Promise.all([
        cloud.database
          .from('registrations')
          .select('id, activity_id, user_id, status, waitlist_no, amount_cents, pay_status, note, cancel_reason, created_at, activities(id, title, start_time, end_time, fee_cents, status, club_id, pay_wechat, venues(name, address), clubs(name, contact_wechat))')
          .eq('user_id', uid)
          .order('created_at', { ascending: false })
          .limit(120),
        cloud.database
          .from('refunds')
          .select('id, registration_id, activity_id, amount_cents, reason, status, remark, created_at')
          .eq('user_id', uid)
          .order('created_at', { ascending: false })
          .limit(100),
      ]);

      if (regRes.error) throw new Error(regRes.error.message || '报名记录加载失败');

      const refundMap = {};
      (refundRes.data || []).forEach((r) => {
        refundMap[r.registration_id] = r;
      });

      const rawRegs = regRes.data || [];
      const list = rawRegs.map((r) => {
        const act = Array.isArray(r.activities) ? r.activities[0] : r.activities;
        const venue = act && (Array.isArray(act.venues) ? act.venues[0] : act.venues);
        const club = act && (Array.isArray(act.clubs) ? act.clubs[0] : act.clubs);
        const dt = act ? formatDateTime(act.start_time, act.end_time) : { dateLabel: '时间待定', timeRange: '' };
        const meta = STATUS_META[r.status] || { label: r.status, tag: 'tag-grey' };
        const isActive = r.status === 'confirmed' || r.status === 'waitlist';
        const actCancelled = act && act.status === 'cancelled';
        const hoursLeft = act ? hoursUntil(act.start_time) : 0;
        const canCancel = !!(isActive && !actCancelled && hoursLeft > 0 && (r.status === 'waitlist' || hoursLeft >= 24));
        const refund = refundMap[r.id];

        let statusLabel = meta.label;
        if (r.status === 'confirmed') {
          statusLabel = r.pay_status === 'paid' ? '已报名 · 群主已确认收款' : (r.pay_status === 'free' ? '已报名 · 免费局' : '已报名 · 待线下缴费');
        } else if (r.status === 'waitlist') {
          statusLabel = `候补中 · 第 ${r.waitlist_no} 位`;
        }

        let refundLabel = '';
        if (refund) refundLabel = '线下退款对账：' + refundStatusLabel(refund.status);
        else if (r.status === 'cancelled' && r.pay_status === 'refund_pending') refundLabel = '若已线下转账，请自行联系群主退回';
        const payWechat = (act && act.pay_wechat) || (club && club.contact_wechat) || '';

        return {
          id: r.id,
          activityId: r.activity_id,
          title: (act && act.title) || '活动已不存在',
          clubName: (club && club.name) || '',
          venueName: (venue && venue.name) || '',
          dateLabel: dt.dateLabel,
          timeRange: dt.timeRange,
          status: r.status,
          statusLabel,
          tagClass: actCancelled ? 'tag-red' : meta.tag,
          payLabel: payStatusLabel(r.pay_status),
          payStatus: r.pay_status,
          amountText: formatMoneyLabel(r.amount_cents),
          amountYuan: formatYuan(r.amount_cents),
          isActive,
          actCancelled,
          canCancel,
          nearStartLocked: isActive && r.status === 'confirmed' && !actCancelled && hoursLeft <= 24 && hoursLeft > 0,
          needOfflinePay: r.status === 'confirmed' && r.pay_status === 'unpaid' && !actCancelled,
          payWechat,
          cancelReason: r.cancel_reason || '',
          refundLabel,
          createdLabel: formatTimeAgo(r.created_at),
        };
      });

      const refundRows = (refundRes.data || []).map((r) => ({
        id: r.id,
        registrationId: r.registration_id,
        amountText: '¥' + formatYuan(r.amount_cents),
        statusLabel: refundStatusLabel(r.status),
        statusClass: r.status === 'offline_done' ? 'tag-green' : 'tag-orange',
        isDone: r.status === 'offline_done',
        activityId: r.activity_id,
        reason: r.reason,
        remark: r.remark || '',
        createdLabel: formatTimeAgo(r.created_at),
      }));

      const refundTotalCents = (refundRes.data || []).reduce((sum, r) => sum + Number(r.amount_cents || 0), 0);
      const pendingRefundCents = (refundRes.data || [])
        .filter((r) => r.status === 'pending_offline')
        .reduce((sum, r) => sum + Number(r.amount_cents || 0), 0);

      this.setData({
        loading: false,
        list,
        refunds: refundRows,
        activeCount: list.filter((i) => i.isActive).length,
        refundTotalText: '¥' + formatYuan(refundTotalCents),
        pendingRefundTotalText: '¥' + formatYuan(pendingRefundCents),
      });
      this.applyFilter();
    } catch (err) {
      this.setData({ loading: false, errorMsg: (err && err.message) || '加载失败，请重试' });
    }
  },

  applyFilter() {
    const { list, filter } = this.data;
    const filtered = filter === 'all' ? list : list.filter((i) => i.status === filter);
    this.setData({ filteredList: filtered });
  },

  switchTopTab(e) {
    this.setData({ topTab: e.currentTarget.dataset.tab });
  },

  setFilter(e) {
    this.setData({ filter: e.currentTarget.dataset.key });
    this.applyFilter();
  },

  goDetail(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: `/pages/detail/detail?id=${id}` });
  },

  goHome() {
    wx.switchTab({ url: '/pages/index/index' });
  },

  togglePayCard(e) {
    const regId = Number(e.currentTarget.dataset.regid);
    this.setData({ expandedPayRegId: this.data.expandedPayRegId === regId ? 0 : regId });
  },

  onCancel(e) {
    const item = this.data.list.find((i) => i.id === Number(e.currentTarget.dataset.regid));
    if (!item) return;
    const isWait = item.status === 'waitlist';
    wx.showModal({
      title: isWait ? '退出候补队列？' : '确认取消报名？',
      content: confirmCancelContent({ isWaitlist: isWait, amountYuan: item.amountYuan, canSelfCancel: item.canCancel }),
      confirmText: '确认取消',
      confirmColor: '#C43B2B',
      success: (m) => {
        if (m.confirm) this.execCancel(item.id);
      },
    });
  },

  async execCancel(regId) {
    wx.showLoading({ title: '处理中' });
    const { data, error } = await cloud.database.rpc('cancel_my_registration', { p_registration_id: regId });
    wx.hideLoading();
    if (error) {
      wx.showModal({ title: '无法取消', content: error.message || '操作未成功', showCancel: false });
      return;
    }
    const raw = Array.isArray(data) ? data[0] : data;
    wx.showModal({
      title: '处理结果',
      content: (raw && raw.message) || '已处理',
      showCancel: false,
    });
    this.loadRecords();
  },
});
