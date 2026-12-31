const { cloud } = require('../../utils/cloud');
const { uploadImage, resolveSignedUrls } = require('../../utils/storage');
const { checkFields, showReject } = require('../../utils/content-check');

Page({
  data: {
    authState: 'checking',
    isEdit: false,
    next: '',
    name: '',
    city: '',
    intro: '',
    logoPath: '',
    logoPreview: '',
    contactWechat: '',
    uploading: false,
    submitting: false,
    loading: false,
    errorMsg: '',
  },

  onLoad(options) {
    this.clubId = options.id ? Number(options.id) : null;
    this.setData({ isEdit: !!this.clubId, next: options.next || '' });
    wx.setNavigationBarTitle({ title: this.clubId ? '编辑俱乐部' : '创建俱乐部' });
    this.restore();
  },

  async restore() {
    const session = await getApp().ensureSession();
    if (!session || !session.user) {
      this.setData({ authState: 'signed-out' });
      return;
    }
    this.setData({ authState: 'signed-in' });
    if (this.clubId) this.loadClub(session.user.id);
  },

  onSignedIn() {
    getApp().resetSession();
    this.restore();
  },

  async loadClub(uid) {
    this.setData({ loading: true });
    const { data, error } = await cloud.database
      .from('clubs')
      .select('id, name, intro, city, logo_path, owner_id, contact_wechat')
      .eq('id', this.clubId)
      .maybeSingle();

    if (error || !data || data.owner_id !== uid) {
      this.setData({ loading: false, errorMsg: '只能编辑本人创建的俱乐部' });
      return;
    }
    const map = data.logo_path ? await resolveSignedUrls([data.logo_path]) : {};
    this.setData({
      loading: false,
      name: data.name || '',
      city: data.city || '',
      intro: data.intro || '',
      logoPath: data.logo_path || '',
      logoPreview: data.logo_path ? (map[data.logo_path] || '') : '',
      contactWechat: data.contact_wechat || '',
    });
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ [field]: e.detail.value });
  },

  chooseLogo() {
    if (this.data.uploading) return;
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album'],
      sizeType: ['compressed'],
      success: async (res) => {
        const file = res.tempFiles && res.tempFiles[0];
        if (!file || !file.tempFilePath) return;
        this.setData({ uploading: true, logoPreview: file.tempFilePath, errorMsg: '' });
        try {
          const path = await uploadImage(file.tempFilePath, 'shared', 'club-logos');
          this.setData({ logoPath: path, uploading: false });
        } catch (err) {
          this.setData({ uploading: false, logoPreview: this.data.logoPath ? this.data.logoPreview : '', errorMsg: (err && err.message) || 'Logo 上传失败' });
        }
      },
    });
  },

  async onSubmit() {
    if (this.data.submitting || this.data.uploading) return;
    const name = this.data.name.trim();
    if (name.length < 2 || name.length > 40) {
      wx.showToast({ title: '俱乐部名称需 2-40 个字', icon: 'none' });
      return;
    }
    const contentRes = checkFields([
      { value: name, label: '俱乐部名称' },
      { value: this.data.city, label: '所在城市' },
      { value: this.data.intro, label: '俱乐部简介' },
    ]);
    if (!contentRes.ok) {
      showReject(contentRes);
      return;
    }
    this.setData({ submitting: true, errorMsg: '' });
    const payload = {
      name,
      city: this.data.city.trim() || null,
      intro: this.data.intro.trim() || null,
      logo_path: this.data.logoPath || null,
      contact_wechat: this.data.contactWechat.trim() || null,
      updated_at: new Date().toISOString(),
    };

    try {
      if (this.data.isEdit) {
        const { data, error } = await cloud.database
          .from('clubs')
          .update(payload)
          .eq('id', this.clubId)
          .select('id');
        if (error || !data || !data.length) throw new Error((error && error.message) || '保存失败，请确认你是该俱乐部群主');
        this.finish(null);
      } else {
        const { data, error } = await cloud.database
          .from('clubs')
          .insert(payload)
          .select('id');
        if (error || !data || !data.length) throw new Error((error && error.message) || '创建俱乐部失败');
        this.finish(data[0].id);
      }
    } catch (err) {
      this.setData({ submitting: false, errorMsg: (err && err.message) || '提交失败，请重试' });
    }
  },

  finish(newId) {
    this.setData({ submitting: false });
    wx.showToast({ title: this.data.isEdit ? '已保存' : '俱乐部创建成功', icon: 'success' });
    setTimeout(() => {
      if (this.data.next === 'publish') {
        const idParam = newId || '';
        wx.redirectTo({ url: `/pages/activity-edit/activity-edit?clubId=${idParam}` });
      } else {
        const pages = getCurrentPages();
        if (pages.length > 1) wx.navigateBack();
        else wx.switchTab({ url: '/pages/manage/manage' });
      }
    }, 500);
  },
});
