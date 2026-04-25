const fs = require("fs");
const path = require("path");
const siteDefinitions = require("./site_definitions");

function loadEnvFile() {
  const envPath = path.join(__dirname, "..", ".env");
  if (!fs.existsSync(envPath)) {
    return;
  }

  const raw = fs.readFileSync(envPath, "utf-8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }

    const eqIndex = trimmed.indexOf("=");
    if (eqIndex === -1) {
      continue;
    }

    const key = trimmed.slice(0, eqIndex).trim();
    if (!key || process.env[key] !== undefined) {
      continue;
    }

    let value = trimmed.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    process.env[key] = value;
  }
}

loadEnvFile();

function readInt(name, fallback) {
  const value = process.env[name];
  if (value === undefined || value === "") {
    return fallback;
  }

  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function readBool(name, fallback) {
  const value = process.env[name];
  if (value === undefined || value === "") {
    return fallback;
  }

  return ["1", "true", "yes", "on"].includes(String(value).toLowerCase());
}

function readList(name, fallback = []) {
  const value = process.env[name];
  if (!value) {
    return fallback;
  }

  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function credentialsFor(domain, prefix) {
  return {
    u: process.env[`${prefix}_USERNAME`] || "",
    p: process.env[`${prefix}_PASSWORD`] || "",
  };
}

const credentialMap = {
  "activoblog.com": credentialsFor("activoblog.com", "ACTIVOBLOG"),
  "blog-gold.com": credentialsFor("blog-gold.com", "BLOG_GOLD"),
  "aboutyoublog.com": credentialsFor("aboutyoublog.com", "ABOUTYOUBLOG"),
};

function configuredDomains() {
  return Object.keys(siteDefinitions).filter((domain) => {
    const creds = credentialMap[domain];
    return creds && creds.u && creds.p;
  });
}

const config = {
  serviceName: process.env.SERVICE_NAME || "auto-article-post",
  port: readInt("PORT", 3002),
  apiKeys: readList("API_KEYS", process.env.API_KEY ? [process.env.API_KEY] : []),
  requestTimeoutMs: readInt("REQUEST_TIMEOUT_MS", 30000),
  publishRetryAttempts: readInt("PUBLISH_RETRY_ATTEMPTS", 2),
  publishRetryBackoffMs: readInt("PUBLISH_RETRY_BACKOFF_MS", 2000),
  queueConcurrency: readInt("QUEUE_CONCURRENCY", 1),
  maxQueueSize: readInt("MAX_QUEUE_SIZE", 50),
  jobTimeoutMs: readInt("JOB_TIMEOUT_MS", 300000),
  rateLimitWindowMs: readInt("RATE_LIMIT_WINDOW_MS", 60000),
  rateLimitMaxRequests: readInt("RATE_LIMIT_MAX_REQUESTS", 30),
  schedulerEnabled: readBool("COOKIE_REFRESH_SCHEDULER_ENABLED", true),
  schedulerIntervalMs: readInt("COOKIE_REFRESH_INTERVAL_MS", 6 * 60 * 60 * 1000),
  cookieMaxAgeMs: readInt("COOKIE_MAX_AGE_MS", 10 * 24 * 60 * 60 * 1000),
  browserFallbackEnabled: readBool("BROWSER_FALLBACK_ENABLED", true),
  startupRefreshEnabled: readBool("STARTUP_COOKIE_REFRESH_ENABLED", false),
  sessionsDir: path.join(__dirname, "..", "sessions"),
  sites: Object.keys(siteDefinitions).reduce((acc, domain) => {
    acc[domain] = {
      domain,
      urls: {
        signIn: `https://${domain}${siteDefinitions[domain].signInPath}`,
        newPost: `https://${domain}${siteDefinitions[domain].newPostPath}`,
      },
      selectors: siteDefinitions[domain].selectors,
      credentials: credentialMap[domain],
    };
    return acc;
  }, {}),
};

function getSiteConfig(domain) {
  return config.sites[domain];
}

function getConfiguredDomains() {
  return configuredDomains();
}

function validateConfig() {
  const problems = [];

  if (!config.apiKeys.length) {
    problems.push("Missing API_KEYS or API_KEY environment configuration");
  }

  if (!getConfiguredDomains().length) {
    problems.push("At least one domain credential pair must be configured");
  }

  return problems;
}

module.exports = {
  config,
  getConfiguredDomains,
  getSiteConfig,
  validateConfig,
};
