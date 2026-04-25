const axios = require("axios");
const cheerio = require("cheerio");
const { config, getSiteConfig } = require("./config");
const { AppError, toAppError } = require("./errors");
const logger = require("./logger");
const { ensureCookies } = require("./cookie_manager");
const { buildPersona, microDelay, randomDelay } = require("./human");
const { publishArticleViaBrowser } = require("./publisher_browser");

function isSignInRedirect(response) {
  const url = response?.request?.res?.responseUrl || "";
  return url.includes("/sign-in");
}

function buildHeaders(cookieHeader, persona) {
  return {
    "User-Agent": persona.userAgent,
    Cookie: cookieHeader,
    Accept:
      "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7",
    "Accept-Language": persona.acceptLanguage,
    "Accept-Encoding": "gzip, deflate, br",
    "Cache-Control": "max-age=0",
    "Sec-Fetch-Dest": "document",
    "Sec-Fetch-Mode": "navigate",
    "Sec-Fetch-Site": "same-origin",
    "Sec-Fetch-User": "?1",
    "Upgrade-Insecure-Requests": "1",
    Connection: "keep-alive",
  };
}

function buildErrorFromAxios(error, domain) {
  return new AppError(`Network publish failed for ${domain}`, {
    code: "NETWORK_PUBLISH_FAILED",
    status: 502,
    retryable: true,
    details: {
      axiosStatus: error?.response?.status || null,
    },
    cause: error,
  });
}

function buildFormInputs(site, html) {
  const $ = cheerio.load(html);
  const formInputs = {};

  $(`${site.selectors.formRoot} input, ${site.selectors.formRoot} textarea, ${site.selectors.formRoot} select`).each(
    (index, element) => {
      const name = $(element).attr("name");
      const value = $(element).val() || "";
      if ($(element).attr("type") === "checkbox" && !$(element).is(":checked")) {
        return;
      }

      if (name) {
        formInputs[name] = value;
      }
    }
  );

  return formInputs;
}

function extractFinalUrl(site, body, responseHeaders, domain, fallbackUrl) {
  if (responseHeaders.location) {
    return new URL(responseHeaders.location, `https://${domain}`).toString();
  }

  const $ = cheerio.load(body);
  return (
    $(site.selectors.publishedUrl).attr("href") ||
    $(site.selectors.viewPostLink).attr("href") ||
    $(site.selectors.samplePermalink).text().trim() ||
    fallbackUrl ||
    "Published successfully"
  );
}

async function networkPublishOnce(domain, title, htmlContent, context) {
  const site = getSiteConfig(domain);
  if (!site) {
    throw new AppError(`Unsupported domain: ${domain}`, {
      code: "UNSUPPORTED_DOMAIN",
      status: 400,
    });
  }

  const persona = buildPersona();
  let cookieState = await ensureCookies(domain, {
    requestId: context.requestId,
    reason: "publish",
  });
  const headers = buildHeaders(cookieState.cookieHeader, persona);

  logger.info("publish.network.open_editor", {
    requestId: context.requestId,
    domain,
    attempt: context.attempt,
  });
  await randomDelay(800, 2000);

  let response;
  try {
    response = await axios.get(site.urls.newPost, {
      headers,
      timeout: config.requestTimeoutMs,
      maxRedirects: 5,
    });
  } catch (error) {
    if (
      (error.response && [401, 403].includes(error.response.status)) ||
      error.response?.request?.res?.responseUrl?.includes("/sign-in")
    ) {
      cookieState = await ensureCookies(domain, {
        requestId: context.requestId,
        force: true,
        reason: "auth-refresh",
      });
      headers.Cookie = cookieState.cookieHeader;
      response = await axios.get(site.urls.newPost, {
        headers,
        timeout: config.requestTimeoutMs,
        maxRedirects: 5,
      });
    } else {
      throw buildErrorFromAxios(error, domain);
    }
  }

  if (isSignInRedirect(response)) {
    cookieState = await ensureCookies(domain, {
      requestId: context.requestId,
      force: true,
      reason: "redirect-refresh",
    });
    headers.Cookie = cookieState.cookieHeader;
    response = await axios.get(site.urls.newPost, {
      headers,
      timeout: config.requestTimeoutMs,
      maxRedirects: 5,
    });
  }

  await randomDelay(1000, 2500);
  const formInputs = buildFormInputs(site, response.data);
  if (!formInputs._wpnonce) {
    throw new AppError(`Failed to retrieve editor tokens for ${domain}`, {
      code: "EDITOR_LAYOUT_CHANGED",
      status: 502,
      retryable: true,
    });
  }

  formInputs.post_title = title;
  formInputs.content = htmlContent;
  formInputs.publish = "Publish";
  delete formInputs.save;

  await randomDelay(700, 1800);
  const postHeaders = {
    ...headers,
    "Content-Type": "application/x-www-form-urlencoded",
    Origin: `https://${domain}`,
    Referer: site.urls.newPost,
  };

  const postResponse = await axios.post(site.urls.newPost, new URLSearchParams(formInputs).toString(), {
    headers: postHeaders,
    timeout: config.requestTimeoutMs,
    maxRedirects: 0,
    validateStatus: (status) => status >= 200 && status < 400,
  });

  await microDelay();
  if ((postResponse.headers.location || "").includes("/sign-in")) {
    throw new AppError(`Session expired while publishing to ${domain}`, {
      code: "AUTH_EXPIRED_DURING_PUBLISH",
      status: 502,
      retryable: true,
    });
  }

  const finalUrl = extractFinalUrl(
    site,
    postResponse.data || "",
    postResponse.headers || {},
    domain,
    postResponse.request?.res?.responseUrl || null
  );

  return {
    link: finalUrl,
    mode: "network",
  };
}

async function publishArticle(domain, title, htmlContent, context = {}) {
  let lastError = null;

  for (let attempt = 1; attempt <= config.publishRetryAttempts; attempt += 1) {
    try {
      const result = await networkPublishOnce(domain, title, htmlContent, {
        ...context,
        attempt,
      });
      logger.info("publish.success", {
        requestId: context.requestId,
        domain,
        attempt,
        mode: result.mode,
        link: result.link,
      });
      return result;
    } catch (error) {
      lastError = toAppError(error, {
        code: "PUBLISH_FAILED",
        status: 502,
        retryable: true,
      });

      logger.warn("publish.attempt.failed", {
        requestId: context.requestId,
        domain,
        attempt,
        error: lastError,
      });

      if (!lastError.retryable || attempt >= config.publishRetryAttempts) {
        break;
      }

      await randomDelay(
        config.publishRetryBackoffMs,
        config.publishRetryBackoffMs + 1500
      );
    }
  }

  if (config.browserFallbackEnabled) {
    logger.warn("publish.browser_fallback.start", {
      requestId: context.requestId,
      domain,
      error: lastError,
    });

    return publishArticleViaBrowser(domain, title, htmlContent, {
      requestId: context.requestId,
      requestTimeoutMs: config.requestTimeoutMs,
    });
  }

  throw lastError;
}

module.exports = {
  publishArticle,
};
