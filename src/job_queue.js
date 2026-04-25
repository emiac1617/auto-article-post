const { randomUUID } = require("crypto");
const { AppError } = require("./errors");

class JobQueue {
  constructor(options) {
    this.concurrency = options.concurrency;
    this.maxQueueSize = options.maxQueueSize;
    this.jobTimeoutMs = options.jobTimeoutMs;
    this.running = 0;
    this.pending = [];
    this.recentJobs = [];
    this.maxRecentJobs = 100;
  }

  enqueue(meta, handler) {
    if (this.pending.length + this.running >= this.maxQueueSize) {
      throw new AppError("The publish queue is full", {
        code: "QUEUE_FULL",
        status: 503,
        retryable: true,
      });
    }

    const job = {
      id: randomUUID(),
      domain: meta.domain,
      title: meta.title,
      requestId: meta.requestId,
      status: "queued",
      queuedAt: new Date().toISOString(),
      startedAt: null,
      finishedAt: null,
      result: null,
      error: null,
    };

    this.pushRecent(job);

    const promise = new Promise((resolve, reject) => {
      this.pending.push({ job, handler, resolve, reject });
      this.process();
    });

    return {
      jobId: job.id,
      promise,
    };
  }

  pushRecent(job) {
    this.recentJobs.unshift(job);
    this.recentJobs = this.recentJobs.slice(0, this.maxRecentJobs);
  }

  async process() {
    while (this.running < this.concurrency && this.pending.length) {
      const item = this.pending.shift();
      this.running += 1;

      item.job.status = "running";
      item.job.startedAt = new Date().toISOString();

      this.execute(item)
        .catch(() => null)
        .finally(() => {
          this.running -= 1;
          this.process();
        });
    }
  }

  async execute(item) {
    let timeoutId = null;
    const timer = new Promise((_, reject) => {
      timeoutId = setTimeout(() => {
        reject(
          new AppError("The publish job timed out", {
            code: "JOB_TIMEOUT",
            status: 504,
            retryable: true,
          })
        );
      }, this.jobTimeoutMs);
    });

    try {
      const result = await Promise.race([item.handler(item.job), timer]);
      item.job.status = "succeeded";
      item.job.finishedAt = new Date().toISOString();
      item.job.result = result;
      item.resolve({ jobId: item.job.id, ...result });
    } catch (error) {
      item.job.status = "failed";
      item.job.finishedAt = new Date().toISOString();
      item.job.error = {
        message: error.message,
        code: error.code,
      };
      item.reject(error);
    } finally {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
    }
  }

  snapshot() {
    return {
      concurrency: this.concurrency,
      maxQueueSize: this.maxQueueSize,
      running: this.running,
      queued: this.pending.length,
      recentJobs: this.recentJobs,
    };
  }
}

module.exports = {
  JobQueue,
};
