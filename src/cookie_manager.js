const fs = require("fs");
const { chromium } = require("playwright-extra");
const stealthPlugin = require("puppeteer-extra-plugin-stealth");
const { AppError } = require("./errors");
const logger = require("./logger");
const { config, getConfiguredDomains, getSiteConfig } = require("./config");
const { buildPersona, humanType, randomDelay, randomMouseMove } = require("./human");
const {
  ensureSessionsDirectoryWritable,
  getCookieFileInfo,
  getCookieStatuses,
  writeCookieFile,
} = require("./session_store");
const serviceState = require("./service_state");

chromium.use(stealthPlugin());

const refreshLocks = new Map();
let schedulerHandle = null;

function cookiesToHeader(cookies) {
  return cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join("; ");
}

async function withRefreshLock(domain, task) {
  if (refreshLocks.has(domain)) {
    return refreshLocks.get(domain);
  }

  const promise = (async () => {
    try {
      return await task();
    } finally {
      refreshLocks.delete(domain);
    }
  })();

  refreshLocks.set(domain, promise);
  return promise;
}

function getDomainCredentials(domain) {
  const site = getSiteConfig(domain);
  if (!site) {
    throw new AppError(`Unsupported domain: ${domain}`, {
      code: "UNSUPPORTED_DOMAIN",
      status: 400,
    });
  }

  if (!site.credentials.u || !site.credentials.p) {
    throw new AppError(`Credentials are not configured for ${domain}`, {
      code: "MISSING_CREDENTIALS",
      status: 500,
      details: {
        domain,
      },
    });
  }

  return site.credentials;
}

async function generateCookies(domain, options = {}) {
  return withRefreshLock(domain, async () => {
    const site = getSiteConfig(domain);
    if (!site) {
      throw new AppError(`Unsupported domain: ${domain}`, {
        code: "UNSUPPORTED_DOMAIN",
        status: 400,
      });
    }

    await ensureSessionsDirectoryWritable();
    const creds = getDomainCredentials(domain);
    const persona = buildPersona();

    logger.info("cookies.generate.start", {
      requestId: options.requestId,
      domain,
      reason: options.reason || "manual",
    });

    const browser = await chromium.launch({
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-blink-features=AutomationControlled"],
    });

    try {
      const browserContext = await browser.newContext({
        viewport: persona.viewport,
        locale: persona.locale,
        timezoneId: persona.timezoneId,
        userAgent: persona.userAgent,
      });

      const page = await browserContext.newPage();

      await page.goto(site.urls.signIn, {
        waitUntil: "networkidle",
        timeout: config.requestTimeoutMs,
      });
      await page.waitForSelector(site.selectors.loginUser, {
        state: "visible",
        timeout: config.requestTimeoutMs,
      });

      await randomDelay(800, 2200);
      await randomMouseMove(page);

      await humanType(page, site.selectors.loginUser, creds.u);
      await randomDelay(400, 1500);
      await randomMouseMove(page);
      await humanType(page, site.selectors.loginPassword, creds.p);
      await randomDelay(700, 2000);
      await randomMouseMove(page);

      await page.getByRole("button", { name: site.selectors.loginButtonText }).click();
      await page.waitForNavigation({
        waitUntil: "networkidle",
        timeout: config.requestTimeoutMs,
      }).catch(() => null);

      if (page.url().includes("/sign-in")) {
        throw new AppError(`Login failed for ${domain}`, {
          code: "LOGIN_FAILED",
          status: 502,
          retryable: true,
          details: {
            url: page.url(),
          },
        });
      }

      await randomDelay(1000, 2500);
      await page.goto(site.urls.newPost, {
        waitUntil: "domcontentloaded",
        timeout: config.requestTimeoutMs,
      });
      await page.waitForSelector(site.selectors.editorReady, {
        state: "attached",
        timeout: config.requestTimeoutMs,
      });

      const cookies = await browserContext.cookies();
      await writeCookieFile(domain, cookies);
      serviceState.recordCookieRefresh(domain, {
        success: true,
        reason: options.reason || "manual",
      });

      logger.info("cookies.generate.success", {
        requestId: options.requestId,
        domain,
      });

      return cookies;
    } catch (error) {
      serviceState.recordCookieRefresh(domain, {
        success: false,
        reason: options.reason || "manual",
        error: error.message,
      });

      logger.error("cookies.generate.failed", {
        requestId: options.requestId,
        domain,
        error,
      });

      throw new AppError(`Cookie generation failed for ${domain}`, {
        code: "COOKIE_GENERATION_FAILED",
        status: 502,
        retryable: true,
        cause: error,
      });
    } finally {
      await browser.close();
    }
  });
}

async function ensureCookies(domain, options = {}) {
  const info = getCookieFileInfo(domain);
  if (options.force || !info.exists || info.stale) {
    await generateCookies(domain, {
      requestId: options.requestId,
      reason: options.reason || (!info.exists ? "missing" : "stale"),
    });
  }

  const filePath = info.path;
  const raw = fs.readFileSync(filePath, "utf-8");
  const cookies = JSON.parse(raw);
  return {
    cookies,
    cookieHeader: cookiesToHeader(cookies),
    cookieInfo: getCookieFileInfo(domain),
  };
}

async function refreshConfiguredDomains(options = {}) {
  const domains = options.domain ? [options.domain] : getConfiguredDomains();
  const results = [];

  for (const domain of domains) {
    try {
      const info = getCookieFileInfo(domain);
      if (!options.force && info.exists && !info.stale) {
        results.push({ domain, refreshed: false, reason: "fresh" });
        continue;
      }

      await generateCookies(domain, {
        requestId: options.requestId,
        reason: options.reason || "scheduler",
      });
      results.push({ domain, refreshed: true });
    } catch (error) {
      results.push({ domain, refreshed: false, error: error.message });
    }
  }

  serviceState.recordSchedulerRun({
    reason: options.reason || "scheduler",
    results,
  });

  return results;
}

function startCookieRefreshScheduler() {
  if (!config.schedulerEnabled || schedulerHandle) {
    return schedulerHandle;
  }

  schedulerHandle = setInterval(() => {
    refreshConfiguredDomains({ reason: "scheduler" }).catch((error) => {
      logger.error("cookies.scheduler.failed", { error });
    });
  }, config.schedulerIntervalMs);

  return schedulerHandle;
}

function stopCookieRefreshScheduler() {
  if (schedulerHandle) {
    clearInterval(schedulerHandle);
    schedulerHandle = null;
  }
}

function schedulerStatus() {
  return {
    enabled: config.schedulerEnabled,
    intervalMs: config.schedulerIntervalMs,
    running: Boolean(schedulerHandle),
  };
}

module.exports = {
  ensureCookies,
  generateCookies,
  getCookieStatuses,
  refreshConfiguredDomains,
  schedulerStatus,
  startCookieRefreshScheduler,
  stopCookieRefreshScheduler,
};
