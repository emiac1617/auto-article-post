function extractApiKey(req) {
  const headerKey = req.header("x-api-key");
  if (headerKey) {
    return headerKey.trim();
  }

  const authorization = req.header("authorization");
  if (authorization && authorization.toLowerCase().startsWith("bearer ")) {
    return authorization.slice(7).trim();
  }

  return "";
}

function createAuthMiddleware(validKeys) {
  return function requireApiKey(req, res, next) {
    const apiKey = extractApiKey(req);
    if (!apiKey || !validKeys.includes(apiKey)) {
      return res.status(401).json({
        success: false,
        code: "UNAUTHORIZED",
        error: "A valid API key is required",
        requestId: req.requestId,
      });
    }

    req.apiKey = apiKey;
    return next();
  };
}

module.exports = {
  createAuthMiddleware,
};
