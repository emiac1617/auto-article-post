function createRateLimiter(options) {
  const buckets = new Map();
  const windowMs = options.windowMs;
  const maxRequests = options.maxRequests;

  return function rateLimit(req, res, next) {
    const now = Date.now();
    const key = req.apiKey || req.ip || "anonymous";
    const history = buckets.get(key) || [];
    const fresh = history.filter((timestamp) => now - timestamp < windowMs);

    if (fresh.length >= maxRequests) {
      return res.status(429).json({
        success: false,
        code: "RATE_LIMITED",
        error: "Too many requests. Please retry shortly.",
        requestId: req.requestId,
      });
    }

    fresh.push(now);
    buckets.set(key, fresh);
    return next();
  };
}

module.exports = {
  createRateLimiter,
};
