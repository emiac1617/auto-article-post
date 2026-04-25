const cheerio = require("cheerio");

const WRAPPER_STYLE =
  "max-width:760px;margin:0 auto;color:#4a4a4a;font-size:18px;line-height:1.9;";

const DEFAULT_STYLES = {
  p: "font-size:18px;line-height:1.9;margin:0 0 18px;color:#4a4a4a;",
  h1: "font-size:42px;line-height:1.2;margin:0 0 18px;font-weight:700;color:#5a5a5a;",
  h2: "font-size:30px;line-height:1.3;margin:34px 0 14px;font-weight:700;color:#5a5a5a;",
  h3: "font-size:24px;line-height:1.35;margin:28px 0 12px;font-weight:700;color:#5a5a5a;",
  h4: "font-size:20px;line-height:1.4;margin:24px 0 10px;font-weight:700;color:#5a5a5a;",
  h5: "font-size:18px;line-height:1.4;margin:22px 0 10px;font-weight:700;color:#5a5a5a;",
  h6: "font-size:16px;line-height:1.4;margin:20px 0 10px;font-weight:700;color:#5a5a5a;",
  ul: "margin:0 0 20px 24px;padding:0;",
  ol: "margin:0 0 20px 24px;padding:0;",
  li: "margin:0 0 10px;color:#4a4a4a;line-height:1.9;",
  a: "color:#4a6ee0;text-decoration:underline;",
  blockquote:
    "margin:0 0 20px;padding:12px 18px;border-left:4px solid #d8d8d8;color:#555;background:#fafafa;",
  img: "display:block;max-width:100%;height:auto;margin:20px auto;",
  table: "width:100%;border-collapse:collapse;margin:0 0 20px;",
  th: "border:1px solid #ddd;padding:10px;background:#f6f6f6;text-align:left;",
  td: "border:1px solid #ddd;padding:10px;text-align:left;",
};

function escapeHtml(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function stripHtml(value = "") {
  return String(value).replace(/<[^>]+>/g, " ");
}

function normalizeWhitespace(value = "") {
  return String(value)
    .replace(/\r/g, "")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeHeadingText(value = "") {
  return normalizeWhitespace(value).replace(/[_-]\d{2}-\d{2}-\d{4}$/, "").trim();
}

function hasHtmlTags(value = "") {
  return /<[^>]+>/.test(String(value));
}

function paragraphsToHtml(value = "") {
  return String(value)
    .split(/\n{2,}/)
    .map((paragraph) => normalizeWhitespace(paragraph))
    .filter(Boolean)
    .map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`)
    .join("\n");
}

function ensureRawHtml(body = {}) {
  if (body.content_html && typeof body.content_html === "string" && body.content_html.trim()) {
    return body.content_html;
  }

  if (Array.isArray(body.paragraphs)) {
    return body.paragraphs
      .map((line) => normalizeWhitespace(line))
      .filter(Boolean)
      .map((line) => `<p>${escapeHtml(line)}</p>`)
      .join("\n");
  }

  if (typeof body.content === "string" && body.content.trim()) {
    return hasHtmlTags(body.content) ? body.content : paragraphsToHtml(body.content);
  }

  return "";
}

function mergeStyle(existingStyle = "", nextStyle = "") {
  const current = String(existingStyle || "").trim();
  if (!current) {
    return nextStyle;
  }

  return `${current.replace(/;?\s*$/, ";")} ${nextStyle}`;
}

function removeEmptyNodes($) {
  $("p, h1, h2, h3, h4, h5, h6, li, blockquote").each((_, element) => {
    const text = normalizeWhitespace($(element).text());
    const imageCount = $(element).find("img").length;
    if (!text && imageCount === 0) {
      $(element).remove();
    }
  });
}

function demoteDuplicateLeadHeading($, title) {
  const firstHeading = $("h1, h2, h3, h4, h5, h6").first();
  if (!firstHeading.length) {
    return;
  }

  const headingText = normalizeHeadingText(firstHeading.text());
  const normalizedTitle = normalizeHeadingText(title);

  if (!headingText || !normalizedTitle || headingText !== normalizedTitle) {
    return;
  }

  if (firstHeading[0].tagName === "h1") {
    firstHeading.replaceWith(`<h2 data-codex-demoted="true">${firstHeading.html() || ""}</h2>`);
    return;
  }

  firstHeading.attr(
    "style",
    mergeStyle(firstHeading.attr("style"), "margin-top:0;")
  );
}

function applyElementStyles($) {
  Object.entries(DEFAULT_STYLES).forEach(([tagName, style]) => {
    $(tagName).each((_, element) => {
      const currentStyle = $(element).attr("style");
      $(element).attr("style", mergeStyle(currentStyle, style));
    });
  });

  $("[data-codex-demoted='true']").each((_, element) => {
    $(element).attr("style", mergeStyle($(element).attr("style"), "margin-top:0;"));
    $(element).removeAttr("data-codex-demoted");
  });

  $("a").each((_, element) => {
    const rel = new Set(
      String($(element).attr("rel") || "")
        .split(/\s+/)
        .map((token) => token.trim())
        .filter(Boolean)
    );
    rel.add("noopener");
    rel.add("noreferrer");
    $(element).attr("rel", Array.from(rel).join(" "));
    if (!$(element).attr("target")) {
      $(element).attr("target", "_blank");
    }
  });
}

function collapseBreaks($) {
  $("br + br").remove();
}

function formatArticleContent(rawHtml, title = "") {
  if (!rawHtml || !String(rawHtml).trim()) {
    return "";
  }

  const $ = cheerio.load(`<div data-codex-root="true">${rawHtml}</div>`, {
    decodeEntities: false,
  });

  removeEmptyNodes($);
  collapseBreaks($);
  demoteDuplicateLeadHeading($, title);
  applyElementStyles($);

  const content = $("[data-codex-root='true']").html() || "";
  const cleaned = content
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (!cleaned) {
    return "";
  }

  return `<div style="${WRAPPER_STYLE}">\n${cleaned}\n</div>`;
}

module.exports = {
  ensureRawHtml,
  formatArticleContent,
  normalizeWhitespace,
  stripHtml,
};
