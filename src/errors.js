class AppError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = "AppError";
    this.code = options.code || "INTERNAL_ERROR";
    this.status = options.status || 500;
    this.retryable = Boolean(options.retryable);
    this.details = options.details || null;
    this.cause = options.cause || null;
  }
}

function toAppError(error, fallback = {}) {
  if (error instanceof AppError) {
    return error;
  }

  return new AppError(error?.message || fallback.message || "Unexpected error", {
    code: fallback.code || "INTERNAL_ERROR",
    status: fallback.status || 500,
    retryable: fallback.retryable || false,
    details: fallback.details || null,
    cause: error || null,
  });
}

function serializeError(error) {
  if (!error) {
    return null;
  }

  return {
    name: error.name,
    message: error.message,
    code: error.code,
    status: error.status,
    retryable: error.retryable,
    details: error.details || null,
    stack: error.stack,
    cause: error.cause
      ? {
          name: error.cause.name,
          message: error.cause.message,
          code: error.cause.code,
        }
      : null,
  };
}

module.exports = {
  AppError,
  toAppError,
  serializeError,
};
