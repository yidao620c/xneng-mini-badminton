const { signOut } = require('../../utils/auth');
const { cloud } = require('../../utils/cloud');
const { resolveSignedUrls } = require('../../utils/storage');
const { CITY_LIST, normalizeCity } = require('../../utils/city');

const PROFILE_CITIES = CITY_LIST.map((c) => c.name);

Page({
  data: {
    authState: 'checking',
    profile: null,
    nickname: '',
    level: '新手入门',
    city: '',
    cityOptions: PROFILE_CITIES,
    cityIndex: 0,
    bio: '',
    avatarUrl: '',
    initial: '羽',
    myClubCount: 0,
  },

  onShow() {
    this.restore();
  },

  async restore() {
    const session = await getApp().ensureSession();
    if (!session || !session.user) {
      this.setData({ authState: 'signed-out', profile: null, avatarUrl: '' });
      return;
    }
    this.setData({ authState: 'signed-in' });
    let profile = await getApp().getMyProfile(true);
    if (!profile || !profile.nickname) {
      try {
        const { data } = await cloud.database.rpc('ensure_my_profile', {});
        if (data && data.nickname) {
          getApp().resetProfile();
          profile = await getApp().getMyProfile(true);
        }
      } catch (_) {}
    }
    let avatarUrl = '';
    if (profile && profile.avatar_path) {
      const map = await resolveSignedUrls([profile.avatar_path]);
      avatarUrl = map[profile.avatar_path] || '';
    }
    const nickname = (profile && profile.nickname) || session.user.name || '球友';
    this.setData({
      profile,
      nickname,
      level: (profile && profile.level) || '新手入门',
      city: (profile && profile.city) || '',
      cityIndex: Math.max(0, PROFILE_CITIES.indexOf(normalizeCity(profile && profile.city))),
      bio: (profile && profile.bio) || '热爱羽毛球，球场见！',
      avatarUrl,
      initial: nickname.slice(0, 1),
    });
  },

  onSignedIn() {
    getApp().resetSession();
    this.restore();
  },

  async onCityPick(e) {
    const city = PROFILE_CITIES[Number(e.detail.value)];
    if (!city || city === this.data.city) return;
    const prev = this.data.profile || {};
    try {
      const { data, error } = await cloud.database.rpc('upsert_my_profile', {
        p_nickname: (prev.nickname || '').trim(),
        p_avatar_path: prev.avatar_path || null,
        p_level: this.data.level || '新手入门',
        p_city: city,
        p_bio: prev.bio || null,
      });
      if (error) throw new Error(error.message || '保存城市失败');
      getApp().resetProfile();
      const nextNick = (data && data.nickname) || this.data.nickname;
      this.setData({ city, cityIndex: Number(e.detail.value), nickname: nextNick, initial: (nextNick || '羽').slice(0, 1) });
      wx.showToast({ title: '已切换到' + city, icon: 'success' });
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '切换城市失败', icon: 'none' });
    }
  },

  goEditProfile() {
    wx.navigateTo({ url: '/pages/edit-profile/edit-profile' });
  },

  goRecords(e) {
    const tab = e.currentTarget.dataset.tab || 'regs';
    getApp().globalData.recordsTab = tab;
    wx.switchTab({ url: '/pages/records/records' });
  },

  goManage() {
    wx.switchTab({ url: '/pages/manage/manage' });
  },

  goCreateClub() {
    wx.navigateTo({ url: '/pages/club-edit/club-edit' });
  },

  showPayAndRefundInfo() {
    wx.showModal({
      title: '费用、取消与线下退款说明',
      content: '1. 飞熊羽毛球是约球信息平台，不经手费用、不代收，也不会自动扣款或自动退款。\n2. 页面只展示群主个人微信号。球友复制微信号去微信添加群主，核实身份并确认金额后直接微信转账给群主。\n3. 开场前 24 小时以上可在「报名记录」自助取消；不足 24 小时如需取消，请联系群主在后台帮你取消。\n4. 取消后若你已线下转账，请自行联系群主协商退还；「退款对账」页记录的是应退清单，不是自动到账流水。\n5. 线下转账请核实对方身份并保留凭证，平台不对私下资金纠纷承担担保责任。',
      showCancel: false,
      confirmText: '知道了',
    });
  },

  showAbout() {
    wx.showModal({
      title: '关于飞熊羽毛球',
      content: '飞熊羽毛球面向业余羽毛球爱好者：以俱乐部群主为组织核心发布活动，支持按球馆距离找局、关键词与日期精确搜索、在线报名与满员候补、球馆地图与多平台导航、费用线下直接付给群主（平台不经手资金）。',
      showCancel: false,
    });
  },

  handleSignOut() {
    wx.showModal({
      title: '退出微信登录？',
      content: '退出后再次报名或管理俱乐部需要重新进行微信授权登录，已保存的云端数据不会丢失。',
      confirmText: '退出登录',
      confirmColor: '#C43B2B',
      success: async (m) => {
        if (m.confirm) {
          await signOut();
          wx.showToast({ title: '已退出登录', icon: 'success' });
          this.restore();
        }
      },
    });
  },
});
