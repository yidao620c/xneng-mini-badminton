const { signInWithWechat, fetchMyProfile } = require('../../utils/auth');
const { cloud } = require('../../utils/cloud');

Component({
  properties: {
    title: { type: String, value: '登录后享受完整球局服务' },
    desc: { type: String, value: '使用微信授权登录，可报名约球、查看报名记录、创建俱乐部并发帖' },
  },

  data: {
    loading: false,
    errorMsg: '',
  },

  methods: {
    async handleWechatLogin() {
      if (this.data.loading) return;
      this.setData({ loading: true, errorMsg: '' });
      try {
        const session = await signInWithWechat();
        this._session = session;

        let existing = null;
        try {
          existing = await fetchMyProfile();
        } catch (_) {
          existing = null;
        }

        // 新用户（无昵称）：自动注册并分配全局唯一的随机中文昵称
        let assignedNickname = existing && existing.nickname ? existing.nickname.trim() : '';
        let isNewAssigned = false;
        if (!assignedNickname) {
          const { data, error } = await cloud.database.rpc('ensure_my_profile', {});
          if (error) throw new Error(error.message || '初始化用户昵称失败，请重试');
          assignedNickname = data && data.nickname ? data.nickname : '';
          isNewAssigned = Boolean(data && data.created);
          getApp().resetProfile();
        }

        this.setData({ loading: false });
        this.completeLogin(assignedNickname, isNewAssigned);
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

    completeLogin(nickname, isNewAssigned) {
      wx.showToast({
        title: isNewAssigned && nickname ? '昵称：' + nickname : '微信登录成功',
        icon: 'none',
        duration: 2200,
      });
      this.triggerEvent('signedin', { session: this._session, nickname: nickname || '' });
    },
  },
});
