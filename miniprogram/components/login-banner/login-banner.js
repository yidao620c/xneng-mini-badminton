const { signInWithWechat, fetchMyProfile } = require('../../utils/auth');
const { cloud } = require('../../utils/cloud');
const { uploadImage } = require('../../utils/storage');

Component({
  properties: {
    title: { type: String, value: '登录后享受完整球局服务' },
    desc: { type: String, value: '使用微信授权登录，可报名约球、查看报名记录、创建俱乐部并发帖' },
    // 首次登录是否弹出微信头像昵称快速设置；老用户已有昵称自动跳过
    autoSetupProfile: { type: Boolean, value: true },
  },

  data: {
    loading: false,
    errorMsg: '',
    showSetup: false,
    setupNickname: '',
    setupAvatarPath: '',
    setupAvatarPreview: '',
    setupUploading: false,
    setupSaving: false,
    setupError: '',
  },

  methods: {
    async handleWechatLogin() {
      if (this.data.loading || this.data.showSetup) return;
      this.setData({ loading: true, errorMsg: '' });
      try {
        const session = await signInWithWechat();
        this._session = session;
        this._existingProfile = null;

        let existing = null;
        try {
          existing = await fetchMyProfile();
        } catch (_) {
          existing = null;
        }
        this._existingProfile = existing;

        // 已有昵称的老用户直接完成登录；新用户弹出微信头像昵称一键填入
        if (this.data.autoSetupProfile === false || (existing && existing.nickname && existing.nickname.trim())) {
          this.setData({ loading: false });
          this.completeLogin();
        } else {
          this.setData({ loading: false, showSetup: true });
        }
      } catch (err) {
        const msg = (err && err.message) || '微信登录失败，请重试';
        this.setData({ loading: false, errorMsg: msg });
        wx.showModal({
          title: '登录未完成',
          content: msg,
          showCancel: false,
          confirmText: '知道了',
        });
      }
    },

    completeLogin() {
      wx.showToast({ title: '微信登录成功', icon: 'success' });
      this.triggerEvent('signedin', { session: this._session });
    },

    async onSetupChooseAvatar(e) {
      const tempPath = e.detail && e.detail.avatarUrl;
      if (!tempPath || this.data.setupUploading) return;
      this.setData({ setupAvatarPreview: tempPath, setupUploading: true, setupError: '' });
      try {
        const path = await uploadImage(tempPath, 'user', 'avatars');
        this.setData({ setupAvatarPath: path, setupUploading: false });
      } catch (err) {
        this.setData({
          setupUploading: false,
          setupAvatarPreview: this.data.setupAvatarPath ? this.data.setupAvatarPreview : '',
          setupError: (err && err.message) || '头像上传到云端失败，请重试',
        });
      }
    },

    onSetupNicknameInput(e) {
      this.setData({ setupNickname: e.detail.value });
    },

    async onSaveSetup(e) {
      if (this.data.setupSaving || this.data.setupUploading) return;
      const formNickname = e && e.detail && e.detail.value && e.detail.value.nickname;
      const nickname = String(formNickname !== undefined ? formNickname : this.data.setupNickname).trim();
      if (!nickname) {
        this.setData({ setupError: '请点击昵称输入框，再点键盘上方出现的「微信昵称」填入' });
        return;
      }
      this.setData({ setupSaving: true, setupError: '' });
      try {
        const prev = this._existingProfile || {};
        const { data, error } = await cloud.database.rpc('upsert_my_profile', {
          p_nickname: nickname.slice(0, 40),
          p_avatar_path: this.data.setupAvatarPath || prev.avatar_path || null,
          p_level: prev.level || '新手入门',
          p_city: prev.city || null,
          p_bio: prev.bio || null,
        });
        if (error) throw new Error(error.message || '保存个人资料失败');
        getApp().resetProfile();
        this.setData({ showSetup: false, setupSaving: false });
        this.completeLogin();
      } catch (err) {
        this.setData({ setupSaving: false, setupError: (err && err.message) || '保存失败，请重试' });
      }
    },

    onSkipSetup() {
      if (this.data.setupSaving) return;
      this.setData({ showSetup: false });
      this.completeLogin();
    },

    noop() {},
  },
});
