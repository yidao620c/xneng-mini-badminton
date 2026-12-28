const { cloud } = require('../../utils/cloud');
const { uploadImage, resolveSignedUrls } = require('../../utils/storage');
const { localDateStr, localTimeStr } = require('../../utils/format');

const LEVEL_PRESETS = ['不限等级', '新手友好', 'L2 初级及以上', 'L3 中级及以上', 'L4 中高级对抗'];
const FEE_PRESETS = [
  { value: 0, label: '免费', yuanText: '0' },
  { value: 25, label: '¥25', yuanText: '25' },
  { value: 35, label: '¥35', yuanText: '35' },
  { value: 45, label: '¥45', yuanText: '45' },
  { value: 60, label: '¥60', yuanText: '60' },
];
const CAP_PRESETS = [8, 12, 16, 20, 24];

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('__PUBLISH_TIMEOUT__')), ms);
    promise.then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e) => { clearTimeout(timer); reject(e); }
    );
  });
}

Page({
  data: {
    authState: 'checking',
    loading: true,
    noClub: false,
    clubs: [],
    clubIndex: 0,
    clubNames: [],
    venues: [],
    venueNames: [],
    venueMode: 'preset',
    venueIndex: 0,
    customVenueName: '',
    customVenueAddress: '',
    customLat: null,
    customLng: null,
    customCoordText: '',
    title: '',
    coverPath: '',
    coverPreview: '',
    uploading: false,
    date: '',
    minDate: '',
    startTime: '19:00',
    endTime: '21:00',
    capacity: 12,
    capPresets: CAP_PRESETS,
    feeYuan: '35',
    feePresets: FEE_PRESETS,
    payWechat: '',
    levelRequirement: '不限等级',
    levelPresets: LEVEL_PRESETS,
    description: '',
    submitting: false,
    errorMsg: '',
  },

  onLoad(options) {
    this._publishing = false;
    this.presetClubId = options.clubId ? Number(options.clubId) : null;
    const now = new Date();
    const defaultDate = new Date(now.getTime() + 2 * 24 * 3600 * 1000);
    this.setData({
      date: localDateStr(defaultDate),
      minDate: localDateStr(now),
    });
    this.restore();
  },

  async restore() {
    const session = await getApp().ensureSession();
    if (!session || !session.user) {
      this.setData({ authState: 'signed-out', loading: false });
      return;
    }
    this.setData({ authState: 'signed-in' });
    this.loadOptions(session.user.id);
  },

  onSignedIn() {
    getApp().resetSession();
    this.restore();
  },

  async loadOptions(uid) {
    this.setData({ loading: true, errorMsg: '' });
    try {
      const [clubRes, venueRes] = await Promise.all([
        cloud.database.from('clubs').select('id, name, contact_wechat').eq('owner_id', uid).order('created_at', { ascending: false }),
        cloud.database.from('venues').select('id, name, address, district, latitude, longitude').order('name', { ascending: true }).limit(200),
      ]);
      if (clubRes.error) throw new Error(clubRes.error.message || '俱乐部加载失败');
      const clubs = clubRes.data || [];
      let clubIndex = 0;
      if (this.presetClubId) {
        const idx = clubs.findIndex((c) => Number(c.id) === this.presetClubId);
        if (idx >= 0) clubIndex = idx;
      }
      const venues = venueRes.data || [];
      this.setData({
        loading: false,
        clubs,
        clubNames: clubs.map((c) => c.name),
        clubIndex,
        noClub: clubs.length === 0,
        venues,
        venueNames: venues.map((v) => `${v.name}（${v.district || v.address}）`),
      });
      this.applyClubDefaults(clubIndex);
    } catch (err) {
      this.setData({ loading: false, errorMsg: (err && err.message) || '加载失败' });
    }
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ [field]: e.detail.value });
  },

  onClubChange(e) {
    const nextIdx = Number(e.detail.value);
    this.setData({ clubIndex: nextIdx });
    this.applyClubDefaults(nextIdx);
  },

  applyClubDefaults(idx) {
    const club = this.data.clubs[idx];
    if (!club || this.data.clubIndex !== idx) return;
    this.setData({ payWechat: club.contact_wechat || '' });
  },

  onVenueMode(e) {
    this.setData({ venueMode: e.currentTarget.dataset.mode });
  },

  onVenueChange(e) {
    this.setData({ venueIndex: Number(e.detail.value) });
  },

  chooseVenueOnMap() {
    wx.chooseLocation({
      success: (res) => {
        this.setData({
          customVenueName: this.data.customVenueName || res.name || '',
          customVenueAddress: res.address || res.name || '',
          customLat: res.latitude,
          customLng: res.longitude,
          customCoordText: `${Number(res.longitude).toFixed(5)}, ${Number(res.latitude).toFixed(5)}`,
        });
      },
      fail: (err) => {
        const msg = (err && err.errMsg) || '';
        if (msg.indexOf('cancel') < 0) {
          wx.showModal({
            title: '地图选点未完成',
            content: '若提示无权限，请在小程序设置中允许位置权限后再使用地图选点。',
            showCancel: false,
          });
        }
      },
    });
  },

  adjustCap(e) {
    const delta = Number(e.currentTarget.dataset.delta);
    const next = Math.min(500, Math.max(1, this.data.capacity + delta));
    this.setData({ capacity: next });
  },

  setCap(e) {
    this.setData({ capacity: Number(e.currentTarget.dataset.v) });
  },

  setFee(e) {
    this.setData({ feeYuan: String(e.currentTarget.dataset.v) });
  },

  setFeePreset(e) {
    this.setData({ feeYuan: String(e.currentTarget.dataset.v) });
  },

  setLevel(e) {
    this.setData({ levelRequirement: e.currentTarget.dataset.v });
  },

  onDateChange(e) { this.setData({ date: e.detail.value }); },
  onStartChange(e) { this.setData({ startTime: e.detail.value }); },
  onEndChange(e) { this.setData({ endTime: e.detail.value }); },

  chooseCover() {
    if (this.data.uploading) return;
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album'],
      sizeType: ['compressed'],
      success: async (res) => {
        const file = res.tempFiles && res.tempFiles[0];
        if (!file || !file.tempFilePath) return;
        this.setData({ uploading: true, coverPreview: file.tempFilePath, errorMsg: '' });
        try {
          const path = await uploadImage(file.tempFilePath, 'shared', 'activity-covers');
          this.setData({ coverPath: path, uploading: false });
        } catch (err) {
          this.setData({ uploading: false, errorMsg: (err && err.message) || '活动封面上传失败' });
        }
      },
    });
  },

  async resolveVenueId() {
    if (this.data.venueMode === 'preset') {
      const v = this.data.venues[this.data.venueIndex];
      if (!v) throw new Error('请选择活动所在的羽毛球馆');
      return v.id;
    }
    const name = this.data.customVenueName.trim();
    const address = this.data.customVenueAddress.trim();
    if (name.length < 2) throw new Error('请填写羽毛球馆名称');
    if (!address) throw new Error('请填写或选择球馆详细地址');
    if (this.data.customLat === null || this.data.customLng === null) {
      throw new Error('请点击「地图选点」获取球馆精确经纬度，便于附近搜索与导航');
    }
    const exist = await cloud.database
      .from('venues')
      .select('id')
      .eq('name', name)
      .eq('address', address)
      .limit(1);
    if (exist.data && exist.data.length) return exist.data[0].id;

    const { data, error } = await cloud.database
      .from('venues')
      .insert({
        name,
        address,
        latitude: Number(this.data.customLat),
        longitude: Number(this.data.customLng),
      })
      .select('id');
    if (error || !data || !data.length) throw new Error((error && error.message) || '新增羽毛球馆失败');
    return data[0].id;
  },

  async onSubmit() {
    if (this._publishing || this.data.submitting || this.data.uploading) return;
    this.setData({ errorMsg: '' });
    const club = this.data.clubs[this.data.clubIndex];
    if (!club) {
      wx.showToast({ title: '请先选择所属俱乐部', icon: 'none' });
      return;
    }
    const title = this.data.title.trim();
    if (title.length < 2 || title.length > 60) {
      wx.showToast({ title: '活动名称需 2-60 个字', icon: 'none' });
      return;
    }

    const dateParts = this.data.date.split('-').map(Number);
    const startParts = this.data.startTime.split(':').map(Number);
    const endParts = this.data.endTime.split(':').map(Number);
    const startMs = new Date(dateParts[0], dateParts[1] - 1, dateParts[2], startParts[0], startParts[1], 0).getTime();
    let endMs = new Date(dateParts[0], dateParts[1] - 1, dateParts[2], endParts[0], endParts[1], 0).getTime();
    if (endMs <= startMs) endMs += 24 * 3600 * 1000;

    if (startMs < Date.now() + 15 * 60 * 1000) {
      wx.showToast({ title: '开始时间需晚于当前至少 15 分钟', icon: 'none', duration: 2500 });
      return;
    }

    const capacity = parseInt(this.data.capacity, 10);
    if (!capacity || capacity < 1 || capacity > 500) {
      wx.showToast({ title: '报名人数需在 1-500 之间', icon: 'none' });
      return;
    }

    const feeNum = Number(this.data.feeYuan === '' ? 0 : this.data.feeYuan);
    if (isNaN(feeNum) || feeNum < 0 || feeNum > 99999) {
      wx.showToast({ title: '活动费用格式不正确（0 表示免费）', icon: 'none' });
      return;
    }
    const feeCents = Math.round(feeNum * 100);

    if (feeCents > 0 && !this.data.payWechat.trim()) {
      wx.showModal({
        title: '还没填收款微信号',
        content: '本场有费用，但你还没填写收款微信号。球友报名后只能复制微信号联系你缴费，确定仍要直接发布吗？',
        confirmText: '直接发布',
        cancelText: '去补上',
        success: (m) => {
          if (m.confirm && !this._publishing) this.submitForm(feeCents);
        },
      });
      return;
    }

    this.submitForm(feeCents);
  },

  async findRecentDuplicate(clubId, title, startIso) {
    const recentIso = new Date(Date.now() - 2 * 60 * 1000).toISOString();
    const { data } = await cloud.database
      .from('activities')
      .select('id')
      .eq('club_id', clubId)
      .eq('title', title)
      .eq('start_time', startIso)
      .gte('created_at', recentIso)
      .limit(1);
    return data && data.length ? data[0].id : null;
  },

  async submitForm(feeCents) {
    if (this._publishing || this.data.submitting || this.data.uploading) return;
    this._publishing = true;
    const club = this.data.clubs[this.data.clubIndex];
    const title = this.data.title.trim();
    const dateParts = this.data.date.split('-').map(Number);
    const startParts = this.data.startTime.split(':').map(Number);
    const endParts = this.data.endTime.split(':').map(Number);
    const startMs = new Date(dateParts[0], dateParts[1] - 1, dateParts[2], startParts[0], startParts[1], 0).getTime();
    let endMs = new Date(dateParts[0], dateParts[1] - 1, dateParts[2], endParts[0], endParts[1], 0).getTime();
    if (endMs <= startMs) endMs += 24 * 3600 * 1000;
    const capacity = parseInt(this.data.capacity, 10);
    const startIso = new Date(startMs).toISOString();

    this.setData({ submitting: true, errorMsg: '' });
    wx.showLoading({ title: '正在发布...', mask: true });

    try {
      const venueId = await this.resolveVenueId();
      const payload = {
        club_id: club.id,
        venue_id: venueId,
        title,
        cover_path: this.data.coverPath || null,
        description: this.data.description.trim() || null,
        start_time: startIso,
        end_time: new Date(endMs).toISOString(),
        capacity,
        fee_cents: feeCents,
        pay_wechat: this.data.payWechat.trim() || null,
        level_requirement: this.data.levelRequirement.trim() || '不限等级',
        status: 'published',
      };

      let newId = null;
      try {
        // 2 分钟内相同活动已存在则直接复用，杜绝连点/重试产生重复活动
        const existedId = await this.findRecentDuplicate(club.id, title, startIso);
        if (existedId) {
          newId = existedId;
        } else {
          const { data, error } = await withTimeout(
            cloud.database.from('activities').insert(payload).select('id'),
            30000
          );
          if (error) {
            throw new Error(error.message || '发布失败：请确认你是所选俱乐部的群主');
          }
          if (Array.isArray(data) && data[0] && data[0].id) {
            newId = data[0].id;
          } else if (data && data.id) {
            newId = data.id;
          } else {
            newId = await this.findRecentDuplicate(club.id, title, startIso);
          }
        }
      } catch (innerErr) {
        // 超时或网络抖动时回查一次，避免服务端已写入但客户端未收到而重复创建
        const recoveredId = await this.findRecentDuplicate(club.id, title, startIso).catch(() => null);
        if (recoveredId) {
          newId = recoveredId;
        } else if (innerErr && innerErr.message === '__PUBLISH_TIMEOUT__') {
          throw new Error('发布请求超时，请检查网络后重试（系统会自动去重，不会重复创建）');
        } else {
          throw innerErr;
        }
      }

      if (!newId) {
        throw new Error('未获取到新活动编号，请回首页确认是否已发布成功');
      }

      wx.hideLoading();
      // 保持锁定直到跳转离开，销毁当前表单页，防止返回重复提交
      this.setData({ submitting: false });
      wx.showToast({ title: '发布成功', icon: 'success', duration: 1000, mask: true });
      const targetUrl = `/pages/detail/detail?id=${newId}`;
      setTimeout(() => {
        wx.redirectTo({
          url: targetUrl,
          fail: () => {
            wx.reLaunch({ url: targetUrl });
          },
        });
      }, 900);
    } catch (err) {
      wx.hideLoading();
      this._publishing = false;
      const msg = (err && err.message && err.message !== '__PUBLISH_TIMEOUT__') ? err.message : '网络超时或异常，请重试';
      this.setData({ submitting: false, errorMsg: msg });
      wx.showModal({
        title: '发布未完成',
        content: msg,
        showCancel: false,
        confirmText: '知道了',
      });
    }
  },

  goCreateClub() {
    wx.navigateTo({ url: '/pages/club-edit/club-edit?next=publish' });
  },
});
