try {
  require('@tencent-ai/workbuddy-analytics').init({ applicationId: '__WORKBUDDY_APPLICATION_ID__' });
} catch (_) {}

const { cloud } = require('./utils/cloud');
const { fetchMyProfile } = require('./utils/auth');

App({
  globalData: {
    appName: '飞熊羽毛球',
    recordsTab: 'regs',
  },

  sessionPromise: null,
  profilePromise: null,

  ensureSession(force) {
    if (force || !this.sessionPromise) {
      this.sessionPromise = cloud.auth.getSession().then(({ data, error }) => {
        if (error || !data) {
          return null;
        }
        return data;
      }).catch(() => null);
    }
    return this.sessionPromise;
  },

  resetSession() {
    this.sessionPromise = null;
    this.profilePromise = null;
  },

  getMyProfile(force) {
    if (force || !this.profilePromise) {
      this.profilePromise = this.ensureSession().then((session) => {
        if (!session) return null;
        return fetchMyProfile();
      }).catch(() => null);
    }
    return this.profilePromise;
  },

  resetProfile() {
    this.profilePromise = null;
  },
});
