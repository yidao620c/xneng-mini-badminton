Component({
  properties: {
    wechat: { type: String, value: '' },
    amountText: { type: String, value: '' },
  },

  methods: {
    copyWechat() {
      const wxid = (this.data.wechat || '').trim();
      if (!wxid) {
        wx.showToast({ title: '群主暂未填写微信号', icon: 'none' });
        return;
      }
      wx.setClipboardData({
        data: wxid,
        success: () => {
          wx.showToast({ title: '微信号已复制，去微信粘贴添加', icon: 'none', duration: 2200 });
        },
      });
    },
  },
});
