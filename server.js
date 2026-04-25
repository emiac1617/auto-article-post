const { randomUUID } = require("crypto");
const express = require("express");
const cors = require("cors");
const { config, getConfiguredDomains, validateConfig } = require("./src/config");
const { createAuthMiddleware } = require("./src/auth");
const { AppError, toAppError } = require("./src/errors");
const {
  ensureRawHtml,
  formatArticleContent,
} = require("./src/content_formatter");
const { JobQueue } = require("./src/job_queue");
const logger = require("./src/logger");
const { publishArticle } = require("./src/publisher_network");
const { createRateLimiter } = require("./src/rate_limiter");
const {
  ensureSessionsDirectoryWritable,
  getCookieStatuses,
} = require("./src/session_store");
const serviceState = require("./src/service_state");
const {
  refreshConfiguredDomains,
  schedulerStatus,
  startCookieRefreshScheduler,
} = require("./src/cookie_manager");

const app = express();
const authMiddleware = createAuthMiddleware(config.apiKeys);
const rateLimitMiddleware = createRateLimiter({
  windowMs: config.rateLimitWindowMs,
  maxRequests: config.rateLimitMaxRequests,
});
const queue = new JobQueue({
  concurrency: config.queueConcurrency,
  maxQueueSize: config.maxQueueSize,
  jobTimeoutMs: config.jobTimeoutMs,
});

function normalizeContent(body) {
  const rawHtml = ensureRawHtml(body);
  return formatArticleContent(rawHtml, body.title || "");
}

function healthPayload() {
  return {
    status: "ok",
    service: config.serviceName,
    uptime: process.uptime(),
    startedAt: serviceState.snapshot().startedAt,
  };
}

function readinessPayload() {
  const configuredDomains = getConfiguredDomains();
  return {
    status: "ready",
    service: config.serviceName,
    port: config.port,
    queue: queue.snapshot(),
    configuredDomains,
    cookies: getCookieStatuses(configuredDomains),
    scheduler: schedulerStatus(),
  };
}

app.use(cors());
app.use(express.json({ limit: "1mb" }));

app.use((req, res, next) => {
  req.requestId = req.header("x-request-id") || randomUUID();
  res.setHeader("x-request-id", req.requestId);
  next();
});

app.use((req, res, next) => {
  const startedAt = Date.now();
  logger.info("http.request.started", {
    requestId: req.requestId,
    method: req.method,
    path: req.path,
    ip: req.ip,
  });

  res.on("finish", () => {
    logger.info("http.request.finished", {
      requestId: req.requestId,
      method: req.method,
      path: req.path,
      statusCode: res.statusCode,
      durationMs: Date.now() - startedAt,
    });
  });

  next();
});

app.get("/", (req, res) => {
  res.json(healthPayload());
});

app.get("/health", (req, res) => {
  res.json(healthPayload());
});

app.get("/ready", (req, res) => {
  res.json(readinessPayload());
});

app.post("/publish", authMiddleware, rateLimitMiddleware, async (req, res, next) => {
  const { domain, title } = req.body;
  const htmlContent = normalizeContent(req.body);

  if (!domain || !title || !htmlContent) {
    return res.status(400).json({
      success: false,
      code: "INVALID_REQUEST",
      error: "domain, title, and content or content_html are required",
      requestId: req.requestId,
    });
  }

  try {
    const { jobId, promise } = queue.enqueue(
      {
        domain,
        title,
        requestId: req.requestId,
      },
      async () => {
        const result = await publishArticle(domain, title, htmlContent, {
          requestId: req.requestId,
        });

        serviceState.recordPublishSuccess({
          domain,
          title,
          link: result.link,
          mode: result.mode,
          requestId: req.requestId,
        });

        return result;
      }
    );

    const result = await promise;
    return res.json({
      success: true,
      requestId: req.requestId,
      jobId,
      link: result.link,
      mode: result.mode,
    });
  } catch (error) {
    serviceState.recordPublishFailure({
      domain,
      title,
      requestId: req.requestId,
      error: error.message,
      code: error.code,
    });
    return next(error);
  }
});

app.get("/admin/status", authMiddleware, (req, res) => {
  res.json({
    success: true,
    requestId: req.requestId,
    service: config.serviceName,
    port: config.port,
    queue: queue.snapshot(),
    scheduler: schedulerStatus(),
    configuredDomains: getConfiguredDomains(),
    cookies: getCookieStatuses(getConfiguredDomains()),
    state: serviceState.snapshot(),
  });
});

app.get("/admin/jobs", authMiddleware, (req, res) => {
  res.json({
    success: true,
    requestId: req.requestId,
    queue: queue.snapshot(),
  });
});

app.post("/admin/refresh-cookies", authMiddleware, rateLimitMiddleware, async (req, res, next) => {
  try {
    const { domain, force } = req.body || {};
    const results = await refreshConfiguredDomains({
      requestId: req.requestId,
      reason: force ? "manual-force" : "manual",
      force: Boolean(force),
      domain,
    });

    res.json({
      success: true,
      requestId: req.requestId,
      results: domain ? results.filter((item) => item.domain === domain) : results,
    });
  } catch (error) {
    next(error);
  }
});

app.use((error, req, res, next) => {
  const appError = toAppError(error, {
    code: "INTERNAL_ERROR",
    status: 500,
  });

  logger.error("http.request.failed", {
    requestId: req.requestId,
    path: req.path,
    method: req.method,
    error: appError,
  });

  res.status(appError.status).json({
    success: false,
    requestId: req.requestId,
    code: appError.code,
    error: appError.message,
    retryable: appError.retryable,
  });
});

async function bootstrap() {
  const configProblems = validateConfig();
  if (configProblems.length) {
    throw new AppError("Configuration validation failed", {
      code: "CONFIG_INVALID",
      status: 500,
      details: {
        problems: configProblems,
      },
    });
  }

  await ensureSessionsDirectoryWritable();

  if (config.schedulerEnabled) {
    startCookieRefreshScheduler();
  }

  if (config.startupRefreshEnabled) {
    refreshConfiguredDomains({ reason: "startup" }).catch((error) => {
      logger.error("startup.cookie_refresh.failed", { error });
    });
  }

  app.listen(config.port, () => {
    logger.info("service.started", {
      service: config.serviceName,
      port: config.port,
      configuredDomains: getConfiguredDomains(),
      scheduler: schedulerStatus(),
    });
  });
}

bootstrap().catch((error) => {
  logger.fatal("service.bootstrap.failed", { error });
  process.exit(1);
});
