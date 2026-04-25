const { chromium } = require("playwright-extra");
const stealthPlugin = require("puppeteer-extra-plugin-stealth");
const { AppError } = require("./errors");
const logger = require("./logger");
const { buildPersona, randomDelay } = require("./human");
const { getSiteConfig } = require("./config");
const { ensureCookies } = require("./cookie_manager");
const { readCookieFile } = require("./session_store");

chromium.use(stealthPlugin());

async function publishArticleViaBrowser(domain, title, htmlContent, context = {}) {
  const site = getSiteConfig(domain);
  if (!site) {
    throw new AppError(`Unsupported domain for browser fallback: ${domain}`, {
      code: "UNSUPPORTED_DOMAIN",
      status: 400,
    });
  }

  await ensureCookies(domain, {
    requestId: context.requestId,
    reason: "browser-fallback",
  });

  const persona = buildPersona();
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

    const cookies = readCookieFile(domain);
    await browserContext.addCookies(cookies);

    const page = await browserContext.newPage();
    await page.goto(site.urls.newPost, { waitUntil: "domcontentloaded", timeout: context.requestTimeoutMs });
    await page.waitForLoadState("networkidle", { timeout: context.requestTimeoutMs }).catch(() => null);

    if (page.url().includes("/sign-in")) {
      throw new AppError(`Browser fallback still landed on sign-in page for ${domain}`, {
        code: "BROWSER_AUTH_FAILED",
        status: 502,
        retryable: true,
      });
    }

    await page.waitForSelector(site.selectors.editorReady, { timeout: context.requestTimeoutMs });
    await randomDelay(500, 1500);

    const titleLocator = page.locator(site.selectors.titleField).first();
    await titleLocator.fill(title);

    const contentLocator = page.locator(site.selectors.contentField).first();
    await contentLocator.evaluate((element, value) => {
      element.value = value;
      element.dispatchEvent(new Event("input", { bubbles: true }));
      element.dispatchEvent(new Event("change", { bubbles: true }));
    }, htmlContent);

    await randomDelay(1000, 2500);
    await page.locator(site.selectors.publishButton).first().click();
    await page.waitForLoadState("networkidle", { timeout: context.requestTimeoutMs }).catch(() => null);
    await randomDelay(1000, 2500);

    const currentUrl = page.url();
    const permalink = await page.evaluate((selectors) => {
      const published = document.querySelector(selectors.publishedUrl);
      if (published && published.href) {
        return published.href;
      }

      const sample = document.querySelector(selectors.samplePermalink);
      if (sample && sample.textContent) {
        return sample.textContent.trim();
      }

      const view = document.querySelector(selectors.viewPostLink);
      if (view && view.href) {
        return view.href;
      }

      return "";
    }, site.selectors);

    return {
      link: permalink || currentUrl,
      mode: "browser-fallback",
    };
  } catch (error) {
    logger.error("browser.publish.failed", {
      requestId: context.requestId,
      domain,
      error,
    });

    throw new AppError(`Browser fallback publish failed for ${domain}`, {
      code: "BROWSER_PUBLISH_FAILED",
      status: 502,
      retryable: false,
      cause: error,
    });
  } finally {
    await browser.close();
  }
}

module.exports = {
  publishArticleViaBrowser,
};
