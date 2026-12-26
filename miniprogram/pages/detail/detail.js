const { cloud } = require('../../utils/cloud');
const { resolveSignedUrls } = require('../../utils/storage');
const { payStatusLabel, confirmCancelContent } = require('../../utils/offline-pay');
const {
  formatDateTime,
  formatMoneyLabel,
  hoursUntil,
  parseDate,
  gcj02ToBd09,
} = require('../../utils/format');

Page({
  data: {
    loading: true,
    errorMsg: '',
    activity: null,
    club: null,
    venue: null,
    coverUrl: '',
    confirmedList: [],
    waitlistList: [],
    confirmedCount: 0,
    waitlistCount: 0,
    remaining: 0,
    progressPercent: 0,
    myReg: null,
    myRegStatusText: '',
    myPayText: '',
    isOwner: false,
    markers: [],
    isStarted: false,
    canSelfCancel: false,
    selfCancelHint: '',
    feeLabel: '',
    payWechat: '',
    showOfflinePay: false,
  },

  onLoad(options) {
    this.activityId = Number(options.id || 0);
    if (!this.activityId) {
      this.setData({ loading: false, errorMsg: '缺少活动参数' });
      return;
    }
    this.loadDetail();
  },

  onShow() {
    if (this.hasLoaded) this.loadDetail(true);
  },

  onShareAppMessage() {
    const t = this.data.activity ? this.data.activity.title : '羽毛球活动报名';
    return {
      title: `【飞熊羽毛球】${t}`,
      path: `/pages/detail/detail?id=${this.activityId}`,
    };
  },

  async loadDetail(silent) {
    if (!silent) this.setData({ loading: true, errorMsg: '' });
    try {
      const session = await getApp().ensureSession();
      const uid = session && session.user ? session.user.id : '';

      const { data: act, error } = await cloud.database
        .from('activities')
        .select('id, club_id, owner_id, venue_id, title, cover_path, description, start_time, end_time, capacity, fee_cents, level_requirement, status, is_demo, pay_wechat, clubs(id, name, logo_path, intro, owner_id, contact_wechat), venues(id, name, address, district, latitude, longitude)')
        .eq('id', this.activityId)
        .maybeSingle();

      if (error || !act) throw new Error((error && error.message) || '活动不存在或已被删除');

      const club = Array.isArray(act.clubs) ? act.clubs[0] : act.clubs;
      const venue = Array.isArray(act.venues) ? act.venues[0] : act.venues;

      const { data: regs, error: regError } = await cloud.database
        .from('registrations')
        .select('id, user_id, user_nickname, user_avatar, user_level, status, waitlist_no, amount_cents, pay_status, created_at')
        .eq('activity_id', this.activityId)
        .order('created_at', { ascending: true })
        .limit(600);

      if (regError) throw new Error(regError.message || '报名数据加载失败');

      const allRegs = regs || [];
      const confirmedRaw = allRegs.filter((r) => r.status === 'confirmed');
      const waitlistRaw = allRegs
        .filter((r) => r.status === 'waitlist')
        .sort((a, b) => (a.waitlist_no || 0) - (b.waitlist_no || 0));

      const myActive = uid ? allRegs.find((r) => r.user_id === uid && (r.status === 'confirmed' || r.status === 'waitlist')) : null;
      const myLastCancelled = uid && !myActive ? allRegs.filter((r) => r.user_id === uid && r.status === 'cancelled').slice(-1)[0] : null;
      const myReg = myActive || myLastCancelled || null;

      const signedMap = await resolveSignedUrls(allRegs.map((r) => r.user_avatar));

      const confirmedList = confirmedRaw.map((r, idx) => ({
        id: r.id,
        seq: idx + 1,
        nickname: r.user_nickname || '球友',
        level: r.user_level || '新手入门',
        avatarUrl: r.user_avatar ? (signedMap[r.user_avatar] || '') : '',
        initial: (r.user_nickname || '球').slice(0, 1),
      }));

      const waitlistList = waitlistRaw.map((r, idx) => ({
        id: r.id,
        seq: r.waitlist_no || idx + 1,
        nickname: r.user_nickname || '球友',
        level: r.user_level || '',
      }));

      let myRegStatusText = '';
      if (myReg) {
        if (myReg.status === 'confirmed') myRegStatusText = '你已报名成功';
        else if (myReg.status === 'waitlist') myRegStatusText = `你正在候补第 ${myReg.waitlist_no} 位`;
        else myRegStatusText = '你已取消该活动报名';
      }

      const isOwner = !!(uid && club && club.owner_id === uid);
      const dt = formatDateTime(act.start_time, act.end_time);
      const isStarted = parseDate(act.start_time).getTime() <= Date.now();
      const hoursLeft = hoursUntil(act.start_time);
      const canSelfCancel = !!(myActive && act.status === 'published' && !isStarted &&
        (myActive.status === 'waitlist' || hoursLeft >= 24));
      const selfCancelHint = myActive
        ? (hoursLeft >= 24
          ? '距开场超过 24 小时，可自助取消；若已线下转账给群主，请自行联系群主退回'
          : '距开场不足 24 小时，自助取消已关闭；如需取消请联系群主在后台处理')
        : '';

      const payWechat = act.pay_wechat || (club && club.contact_wechat) || '';
      const imgMap = act.cover_path ? await resolveSignedUrls([act.cover_path]) : {};
      const coverUrl = act.cover_path ? (imgMap[act.cover_path] || '') : '';

      const markers = venue ? [{
        id: venue.id,
        latitude: Number(venue.latitude),
        longitude: Number(venue.longitude),
        title: venue.name,
        callout: {
          content: venue.name,
          color: '#0B6B4F',
          bgColor: '#FFFFFF',
          borderRadius: 10,
          padding: 8,
          display: 'ALWAYS',
        },
      }] : [];

      this.setData({
        loading: false,
        activity: Object.assign({}, act, {
          isDemo: !!act.is_demo,
          levelRequirement: act.level_requirement,
          feeCents: act.fee_cents,
          dateLabel: dt.dateLabel,
          timeRange: dt.timeRange,
          fullStart: `${dt.dateLabel} ${dt.timeRange.split(' - ')[0]}`,
        }),
        club,
        venue: venue ? Object.assign({}, venue, { latitudeNum: Number(venue.latitude), longitudeNum: Number(venue.longitude) }) : null,
        coverUrl,
        confirmedList,
        waitlistList,
        confirmedCount: confirmedRaw.length,
        waitlistCount: waitlistRaw.length,
        remaining: Math.max(0, act.capacity - confirmedRaw.length),
        progressPercent: Math.min(100, Math.round((confirmedRaw.length / act.capacity) * 100)),
        myReg: myReg ? Object.assign({}, myReg, { payLabel: payStatusLabel(myReg.pay_status) }) : null,
        myRegStatusText,
        myPayText: myReg ? payStatusLabel(myReg.pay_status) : '',
        isOwner,
        markers,
        isStarted,
        canSelfCancel,
        selfCancelHint,
        feeLabel: formatMoneyLabel(act.fee_cents),
        payWechat,
        payFeeText: act.fee_cents > 0 ? formatMoneyLabel(act.fee_cents) : '',
        showOfflinePay: !!(payWechat || act.fee_cents > 0),
      });
      this.hasLoaded = true;
    } catch (err) {
      this.setData({ loading: false, errorMsg: (err && err.message) || '加载失败，请重试' });
    }
  },

  openWechatNav() {
    const v = this.data.venue;
    if (!v) return;
    wx.openLocation({
      latitude: Number(v.latitude),
      longitude: Number(v.longitude),
      name: v.name,
      address: v.address,
      scale: 18,
    });
  },

  openAmap() {
    const v = this.data.venue;
    if (!v) return;
    const url = `https://uri.amap.com/navigation?to=${v.longitude},${v.latitude},${encodeURIComponent(v.name)}&mode=car&src=feixiongbadminton&coordinate=gcj02&callnative=1`;
    wx.setClipboardData({
      data: url,
      success: () => {
        wx.showModal({
          title: '高德导航链接已复制',
          content: `小程序受平台限制不能直接拉起第三方 App。链接已复制到剪贴板，可在 Safari/浏览器中打开自动唤起高德地图（未安装则进入高德网页版）。\n\n目的地：${v.name}`,
          showCancel: false,
          confirmText: '知道了',
        });
      },
    });
  },

  openBaidu() {
    const v = this.data.venue;
    if (!v) return;
    const bd = gcj02ToBd09(Number(v.longitude), Number(v.latitude));
    const url = `https://api.map.baidu.com/direction?destination=latlng:${bd.latitude.toFixed(6)},${bd.longitude.toFixed(6)}|name:${encodeURIComponent(v.name)}&mode=driving&output=html&src=webapp.feixiongbadminton`;
    wx.setClipboardData({
      data: url,
      success: () => {
        wx.showModal({
          title: '百度导航链接已复制',
          content: `坐标已换算为百度坐标。链接已复制到剪贴板，粘贴到手机浏览器打开即可使用百度地图驾车导航。\n\n目的地：${v.name}`,
          showCancel: false,
          confirmText: '知道了',
        });
      },
    });
  },

  previewCover() {
    if (this.data.coverUrl) {
      wx.previewImage({ urls: [this.data.coverUrl] });
    }
  },

  goEnroll() {
    wx.navigateTo({ url: `/pages/enroll/enroll?id=${this.activityId}` });
  },

  goAdmin() {
    wx.navigateTo({ url: `/pages/activity-admin/activity-admin?id=${this.activityId}` });
  },

  onCancelMyReg() {
    if (!this.data.myReg) return;
    const isWait = this.data.myReg.status === 'waitlist';
    const amountYuan = (this.data.myReg.amount_cents / 100).toFixed(2).replace(/\.00$/, '');
    wx.showModal({
      title: isWait ? '退出候补队列？' : '确认取消报名？',
      content: confirmCancelContent({ isWaitlist: isWait, amountYuan, canSelfCancel: this.data.canSelfCancel }),
      confirmText: '确认取消',
      confirmColor: '#C43B2B',
      success: (m) => {
        if (m.confirm) this.doCancelMyReg();
      },
    });
  },

  async doCancelMyReg() {
    wx.showLoading({ title: '正在处理' });
    const { data, error } = await cloud.database.rpc('cancel_my_registration', {
      p_registration_id: this.data.myReg.id,
    });
    wx.hideLoading();
    if (error) {
      wx.showModal({ title: '暂时无法自助取消', content: error.message || '操作被拒绝', showCancel: false });
      return;
    }
    const raw = Array.isArray(data) ? data[0] : data;
    wx.showModal({
      title: '已处理',
      content: (raw && raw.message) || '已取消报名',
      showCancel: false,
    });
    this.loadDetail(true);
  },

  goBackHome() {
    wx.switchTab({ url: '/pages/index/index' });
  },
});
