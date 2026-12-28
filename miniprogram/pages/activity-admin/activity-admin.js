const { cloud } = require('../../utils/cloud');
const { formatDateTime, formatYuan, formatMoneyLabel } = require('../../utils/format');
const { payStatusLabel } = require('../../utils/offline-pay');
const { genderDisplay } = require('../../utils/format');
const { resolveSignedUrls } = require('../../utils/storage');

Page({
  data: {
    loading: true,
    errorMsg: '',
    forbidden: false,
    activity: null,
    clubName: '',
    dateLabel: '',
    timeRange: '',
    tab: 'confirmed',
    confirmedList: [],
    waitlistList: [],
    cancelledList: [],
    shownList: [],
    confirmedCount: 0,
    waitlistCount: 0,
    cancelledCount: 0,
    paidTotalText: '¥0',
    feeLabel: '',
    pendingRefunds: [],
    pendingRefundTotalText: '¥0',
    busy: false,
  },

  onLoad(options) {
    this.activityId = Number(options.id || 0);
    this.loadAdmin();
  },

  onShow() {
    if (this.hasLoaded) this.loadAdmin(true);
  },

  async loadAdmin(silent) {
    if (!silent) this.setData({ loading: true, errorMsg: '' });
    try {
      const session = await getApp().ensureSession();
      if (!session || !session.user) {
        this.setData({ loading: false, errorMsg: '请先使用微信授权登录后再管理活动' });
        return;
      }
      const uid = session.user.id;

      const { data: act, error } = await cloud.database
        .from('activities')
        .select('id, club_id, title, start_time, end_time, capacity, fee_cents, status, clubs(name, owner_id), venues(name)')
        .eq('id', this.activityId)
        .maybeSingle();

      if (error || !act) throw new Error((error && error.message) || '活动不存在');
      const club = Array.isArray(act.clubs) ? act.clubs[0] : act.clubs;
      if (!club || club.owner_id !== uid) {
        this.setData({ loading: false, forbidden: true, clubName: club ? club.name : '' });
        return;
      }

      const { data: regs, error: regErr } = await cloud.database
        .from('registrations')
        .select('id, user_id, user_nickname, user_avatar, user_level, user_gender, status, waitlist_no, amount_cents, pay_status, note, cancel_reason, created_at')
        .eq('activity_id', this.activityId)
        .order('created_at', { ascending: true })
        .limit(1000);

      if (regErr) throw new Error(regErr.message || '名单加载失败');

      const { data: refundRows } = await cloud.database
        .from('refunds')
        .select('id, registration_id, amount_cents, status, reason, created_at')
        .eq('activity_id', this.activityId)
        .order('created_at', { ascending: false })
        .limit(300);

      const nicknameMap = {};
      (regs || []).forEach((r) => { nicknameMap[r.id] = r.user_nickname || '球友'; });
      const pendingRefunds = (refundRows || [])
        .filter((rf) => rf.status === 'pending_offline')
        .map((rf) => ({
          id: rf.id,
          nickname: nicknameMap[rf.registration_id] || '已取消球友',
          amountText: '¥' + formatYuan(rf.amount_cents),
          reason: rf.reason || '',
        }));
      const pendingRefundCents = pendingRefunds.reduce((s, r) => s + Number(String(r.amountText).replace('¥', '')) * 100, 0);

      const signedMap = await resolveSignedUrls((regs || []).map((r) => r.user_avatar));
      const mapRow = (r, idx) => {
        const g = genderDisplay(r.user_gender);
        return {
        id: r.id,
        seq: idx + 1,
        nickname: r.user_nickname || '球友',
        initial: (r.user_nickname || '球').slice(0, 1),
        avatarUrl: r.user_avatar ? (signedMap[r.user_avatar] || '') : '',
        genderSymbol: g.genderSymbol,
        genderClass: g.genderClass,
        level: r.user_level || '未填等级',
        status: r.status,
        waitlistNo: r.waitlist_no || 0,
        amountText: '¥' + formatYuan(r.amount_cents),
        payLabel: payStatusLabel(r.pay_status),
        payStatus: r.pay_status,
        note: r.note || '',
        cancelReason: r.cancel_reason || '',
        };
      };

      const all = (regs || []).map(mapRow);
      const confirmedList = all.filter((r) => r.status === 'confirmed').map((r, i) => Object.assign({}, r, { seq: i + 1 }));
      const waitlistList = all.filter((r) => r.status === 'waitlist').sort((a, b) => a.waitlistNo - b.waitlistNo).map((r, i) => Object.assign({}, r, { seq: i + 1 }));
      const cancelledList = all.filter((r) => r.status === 'cancelled').reverse().map((r, i) => Object.assign({}, r, { seq: i + 1 }));
      const paidCents = (regs || [])
        .filter((r) => r.status === 'confirmed' && r.pay_status === 'paid')
        .reduce((s, r) => s + Number(r.amount_cents || 0), 0);

      const dt = formatDateTime(act.start_time, act.end_time);
      const venue = Array.isArray(act.venues) ? act.venues[0] : act.venues;

      this.setData({
        loading: false,
        forbidden: false,
        activity: {
          id: act.id,
          title: act.title,
          status: act.status,
          capacity: act.capacity,
          venueName: (venue && venue.name) || '',
        },
        clubName: club.name || '俱乐部',
        dateLabel: dt.dateLabel,
        timeRange: dt.timeRange,
        confirmedList,
        waitlistList,
        cancelledList,
        confirmedCount: confirmedList.length,
        waitlistCount: waitlistList.length,
        cancelledCount: cancelledList.length,
        paidTotalText: formatMoneyLabel(paidCents),
        feeLabel: formatMoneyLabel(act.fee_cents),
        pendingRefunds,
        pendingRefundTotalText: formatMoneyLabel(pendingRefundCents),
      });
      this.applyTab();
      this.hasLoaded = true;
    } catch (err) {
      this.setData({ loading: false, errorMsg: (err && err.message) || '加载失败' });
    }
  },

  applyTab() {
    const { tab, confirmedList, waitlistList, cancelledList } = this.data;
    const shown = tab === 'confirmed' ? confirmedList : (tab === 'waitlist' ? waitlistList : cancelledList);
    this.setData({ shownList: shown });
  },

  switchTab(e) {
    this.setData({ tab: e.currentTarget.dataset.tab });
    this.applyTab();
  },

  async onTogglePay(e) {
    if (this.data.busy) return;
    const regId = Number(e.currentTarget.dataset.regid);
    const paid = e.currentTarget.dataset.paid === '1';
    this.setData({ busy: true });
    wx.showLoading({ title: '正在更新' });
    const { data, error } = await cloud.database.rpc('owner_set_offline_pay', {
      p_registration_id: regId,
      p_paid: paid,
    });
    wx.hideLoading();
    this.setData({ busy: false });
    if (error) {
      wx.showToast({ title: (error.message || '操作失败').slice(0, 18), icon: 'none' });
      return;
    }
    const raw = Array.isArray(data) ? data[0] : data;
    wx.showToast({ title: (raw && raw.message) || '已更新', icon: 'success' });
    this.loadAdmin(true);
  },

  onMarkRefundDone(e) {
    if (this.data.busy) return;
    const refundId = Number(e.currentTarget.dataset.rfid);
    const row = this.data.pendingRefunds.find((r) => r.id === refundId);
    wx.showModal({
      title: '确认已线下退还？',
      content: `请确认你已经通过微信转账等方式把 ${row ? row.amountText : '对应费用'} 退还给 ${row ? row.nickname : '该球友'}。本操作只是把对账标记改为「已线下退还」，不会从任何地方自动扣款或打款。`,
      confirmText: '确认已退还',
      success: (m) => {
        if (m.confirm) this.execMarkRefundDone(refundId);
      },
    });
  },

  async execMarkRefundDone(refundId) {
    this.setData({ busy: true });
    wx.showLoading({ title: '正在标记' });
    const { error } = await cloud.database.rpc('owner_mark_refund_offline_done', { p_refund_id: refundId });
    wx.hideLoading();
    this.setData({ busy: false });
    if (error) {
      wx.showModal({ title: '标记失败', content: error.message || '操作未成功', showCancel: false });
      return;
    }
    wx.showToast({ title: '已标记线下退还', icon: 'success' });
    this.loadAdmin(true);
  },

  onCancelOne(e) {
    const regId = Number(e.currentTarget.dataset.regid);
    const row = this.data.shownList.find((r) => r.id === regId);
    if (!row || this.data.busy) return;
    const paidHint = row.payStatus === 'paid'
      ? `该球友已被你标记为「已线下收款 ${row.amountText}」，取消后会进入你的线下退款待办，请记得线下退还。`
      : '若你已私下收过该球友的钱但未标记，请自行线下协商退还。';
    wx.showModal({
      title: `取消 ${row.nickname} 的报名？`,
      content: `群主取消不受 24 小时限制。${paidHint}空出的正式名额会按候补顺序自动递补。`,
      confirmText: '确认取消',
      confirmColor: '#C43B2B',
      success: (m) => {
        if (m.confirm) this.execCancelOne(regId);
      },
    });
  },

  async execCancelOne(regId) {
    this.setData({ busy: true });
    wx.showLoading({ title: '正在处理' });
    const { data, error } = await cloud.database.rpc('owner_cancel_registration', { p_registration_id: regId });
    wx.hideLoading();
    this.setData({ busy: false });
    if (error) {
      wx.showModal({ title: '操作失败', content: error.message || '未能取消该报名', showCancel: false });
      return;
    }
    const raw = Array.isArray(data) ? data[0] : data;
    wx.showModal({
      title: '已处理',
      content: (raw && raw.message) || '已取消该球友报名',
      showCancel: false,
    });
    this.loadAdmin(true);
  },

  onCancelWhole() {
    if (this.data.busy || !this.data.activity || this.data.activity.status === 'cancelled') return;
    wx.showModal({
      title: '确定取消整个活动？',
      content: `此操作会将「${this.data.activity.title}」设为已取消，所有正式报名与候补共 ${this.data.confirmedCount + this.data.waitlistCount} 人全部取消。已确认线下收款的费用不会自动退回，需要你在「线下退款待办」中自行微信退还并逐个标记。操作不可撤销。`,
      confirmText: '确认取消整场',
      confirmColor: '#C43B2B',
      success: (m) => {
        if (m.confirm) this.execCancelWhole();
      },
    });
  },

  async execCancelWhole() {
    this.setData({ busy: true });
    wx.showLoading({ title: '正在取消活动' });
    const { data, error } = await cloud.database.rpc('cancel_activity', { p_activity_id: this.activityId });
    wx.hideLoading();
    this.setData({ busy: false });
    if (error) {
      wx.showModal({ title: '取消活动失败', content: error.message || '操作未成功', showCancel: false });
      return;
    }
    const raw = Array.isArray(data) ? data[0] : data;
    this.setData({ tab: 'cancelled' });
    wx.showModal({
      title: '整场活动已取消',
      content: (raw && raw.message) || '所有报名已取消并处理退款',
      showCancel: false,
      success: () => this.loadAdmin(true),
    });
  },

  goDetail() {
    wx.navigateTo({ url: `/pages/detail/detail?id=${this.activityId}` });
  },
});
