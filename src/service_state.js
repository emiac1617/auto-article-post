class ServiceState {
  constructor() {
    this.startedAt = new Date().toISOString();
    this.lastPublish = null;
    this.lastPublishError = null;
    this.lastCookieRefresh = {};
    this.lastSchedulerRun = null;
  }

  recordPublishSuccess(payload) {
    this.lastPublish = {
      ...payload,
      at: new Date().toISOString(),
    };
    this.lastPublishError = null;
  }

  recordPublishFailure(payload) {
    this.lastPublishError = {
      ...payload,
      at: new Date().toISOString(),
    };
  }

  recordCookieRefresh(domain, payload) {
    this.lastCookieRefresh[domain] = {
      ...payload,
      at: new Date().toISOString(),
    };
  }

  recordSchedulerRun(payload) {
    this.lastSchedulerRun = {
      ...payload,
      at: new Date().toISOString(),
    };
  }

  snapshot() {
    return {
      startedAt: this.startedAt,
      lastPublish: this.lastPublish,
      lastPublishError: this.lastPublishError,
      lastCookieRefresh: this.lastCookieRefresh,
      lastSchedulerRun: this.lastSchedulerRun,
    };
  }
}

module.exports = new ServiceState();
