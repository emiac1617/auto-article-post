const fs = require("fs");
const fsp = require("fs/promises");
const path = require("path");
const { config } = require("./config");
const { AppError } = require("./errors");

function cookieFilePath(domain) {
  return path.join(config.sessionsDir, `${domain}_cookies.json`);
}

async function ensureSessionsDirectoryWritable() {
  await fsp.mkdir(config.sessionsDir, { recursive: true });
  const probePath = path.join(config.sessionsDir, ".write_probe");

  try {
    await fsp.writeFile(probePath, "ok", "utf8");
    await fsp.rm(probePath, { force: true });
  } catch (error) {
    throw new AppError("Sessions directory is not writable", {
      code: "SESSIONS_DIR_NOT_WRITABLE",
      status: 500,
      details: {
        sessionsDir: config.sessionsDir,
      },
      cause: error,
    });
  }
}

function readCookieFile(domain) {
  const filePath = cookieFilePath(domain);
  const raw = fs.readFileSync(filePath, "utf-8");
  return JSON.parse(raw);
}

async function writeCookieFile(domain, cookies) {
  await fsp.mkdir(config.sessionsDir, { recursive: true });
  const finalPath = cookieFilePath(domain);
  const tempPath = `${finalPath}.tmp`;
  await fsp.writeFile(tempPath, JSON.stringify(cookies, null, 2), { mode: 0o600 });
  await fsp.rename(tempPath, finalPath);
}

function getCookieFileInfo(domain) {
  const filePath = cookieFilePath(domain);
  if (!fs.existsSync(filePath)) {
    return {
      domain,
      path: filePath,
      exists: false,
      stale: true,
      ageMs: null,
      updatedAt: null,
    };
  }

  const stats = fs.statSync(filePath);
  const ageMs = Date.now() - stats.mtimeMs;

  return {
    domain,
    path: filePath,
    exists: true,
    stale: ageMs > config.cookieMaxAgeMs,
    ageMs,
    updatedAt: new Date(stats.mtimeMs).toISOString(),
  };
}

function getCookieStatuses(domains) {
  return domains.map((domain) => getCookieFileInfo(domain));
}

module.exports = {
  cookieFilePath,
  ensureSessionsDirectoryWritable,
  getCookieFileInfo,
  getCookieStatuses,
  readCookieFile,
  writeCookieFile,
};
