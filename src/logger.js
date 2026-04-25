const { serializeError } = require("./errors");

function emit(level, message, meta = {}) {
  const payload = {
    ts: new Date().toISOString(),
    level,
    message,
    ...meta,
  };

  if (payload.error) {
    payload.error = serializeError(payload.error);
  }

  const line = JSON.stringify(payload);
  if (level === "error" || level === "fatal") {
    console.error(line);
    return;
  }

  console.log(line);
}

module.exports = {
  debug: (message, meta) => emit("debug", message, meta),
  info: (message, meta) => emit("info", message, meta),
  warn: (message, meta) => emit("warn", message, meta),
  error: (message, meta) => emit("error", message, meta),
  fatal: (message, meta) => emit("fatal", message, meta),
};
