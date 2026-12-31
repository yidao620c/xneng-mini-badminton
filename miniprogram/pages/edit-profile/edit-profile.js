const { cloud } = require('../../utils/cloud');
const { uploadImage, resolveSignedUrls } = require('../../utils/storage');
const { checkFields, showReject } = require('../../utils/content-check');

const LEVELS = ['新手入门', 'L1 初级', 'L2 进阶', 'L3 中级', 'L4 中高级', 'L5 高级', '教练/专业级'];

Page({
  data: {
    authState: 'checking',
    loading: true,
    levels: LEVELS,
    levelIndex: 0,
    nickname: '',
    avatarPath: '',
    avatarPreview: '',
    city: '',
    bio: '',
    gender: '',
    uploading: false,
    submitting: false,
    errorMsg: '',
  },

  onLoad() {
    this.restore();
  },

  async restore() {
    const session = await getApp().ensureSession();
    if (!session || !session.user) {
      this.setData({ authState: 'signed-out', loading: false });
      return;
    }
    this.setData({ authState: 'signed-in' });
    const profile = await getApp().getMyProfile(true);
    let avatarPreview = '';
    if (profile && profile.avatar_path) {
      const map = await resolveSignedUrls([profile.avatar_path]);
      avatarPreview = map[profile.avatar_path] || '';
    }
    const lvIdx = Math.max(0, LEVELS.indexOf(profile && profile.level ? profile.level : '新手入门'));
    this.setData({
      loading: false,
      nickname: (profile && profile.nickname) || '',
      avatarPath: (profile && profile.avatar_path) || '',
      avatarPreview,
      levelIndex: lvIdx,
      city: (profile && profile.city) || '',
      bio: (profile && profile.bio) || '',
      gender: (profile && profile.gender) || '',
    });
  },

  onSignedIn() {
    getApp().resetSession();
    this.restore();
  },

  async onChooseAvatar(e) {
    const tempPath = e.detail && e.detail.avatarUrl;
    if (!tempPath) return;
    this.setData({ avatarPreview: tempPath, uploading: true, errorMsg: '' });
    try {
      const path = await uploadImage(tempPath, 'user', 'avatars');
      this.setData({ avatarPath: path, uploading: false });
    } catch (err) {
      this.setData({ uploading: false, errorMsg: (err && err.message) || '头像上传到云端失败' });
    }
  },

  onNicknameInput(e) {
    this.setData({ nickname: e.detail.value });
  },

  onLevelChange(e) {
    this.setData({ levelIndex: Number(e.detail.value) });
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ [field]: e.detail.value });
  },

  onGenderTap(e) {
    const g = e.currentTarget.dataset.gender;
    if (g === 'male' || g === 'female') this.setData({ gender: g });
  },

  async onSubmit(e) {
    if (this.data.submitting || this.data.uploading) return;
    const formNickname = e && e.detail && e.detail.value && e.detail.value.nickname;
    const nickname = String(formNickname !== undefined ? formNickname : this.data.nickname).trim();
    if (!nickname) {
      wx.showToast({ title: '请输入昵称', icon: 'none' });
      return;
    }
    if (nickname.length > 32) {
      wx.showToast({ title: '昵称最长 32 个字', icon: 'none' });
      return;
    }
    const contentRes = checkFields([
      { value: nickname, label: '昵称' },
      { value: this.data.city, label: '所在城市' },
      { value: this.data.bio, label: '个人简介' },
    ]);
    if (!contentRes.ok) {
      showReject(contentRes);
      return;
    }
    this.setData({ submitting: true, errorMsg: '' });
    try {
      const { data, error } = await cloud.database.rpc('upsert_my_profile', {
        p_nickname: nickname,
        p_avatar_path: this.data.avatarPath || null,
        p_level: this.data.levels[this.data.levelIndex],
        p_city: this.data.city.trim() || null,
        p_bio: this.data.bio.trim() || null,
        p_gender: this.data.gender || null,
      });
      if (error) {
        const raw = error.message || '保存失败';
        if (/已被其他球友使用|duplicate key|profiles_nickname_unique/i.test(raw)) {
          throw new Error('该昵称已被其他球友使用，请换一个昵称再保存');
        }
        if (/昵称最长/.test(raw)) {
          throw new Error('昵称最长 32 个字，请精简后再保存');
        }
        throw new Error(raw);
      }
      getApp().resetProfile();
      this.setData({ submitting: false, nickname: (data && data.nickname) || nickname });
      wx.showToast({ title: '资料已保存', icon: 'success' });
      setTimeout(() => {
        const pages = getCurrentPages();
        if (pages.length > 1) wx.navigateBack();
      }, 500);
    } catch (err) {
      const msg = (err && err.message) || '保存资料失败，请重试';
      this.setData({ submitting: false, errorMsg: msg });
      wx.showModal({ title: '保存未成功', content: msg, showCancel: false, confirmText: '知道了' });
    }
  },
});
