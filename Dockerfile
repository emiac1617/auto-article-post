# ============================================================
# Stage 1: Builder — install dependencies
# ============================================================
FROM node:22-bookworm-slim AS builder

WORKDIR /app

# Copy package files first (layer caching)
COPY package.json package-lock.json ./

# Install ALL dependencies (including devDeps if any)
RUN npm ci --omit=dev

# ============================================================
# Stage 2: Runtime — lean final image with Chromium deps
# ============================================================
FROM node:22-bookworm-slim

# ── System-level Chromium dependencies required by Playwright ──
RUN apt-get update && apt-get install -y --no-install-recommends \
    # Core libraries
    libnss3 \
    libnspr4 \
    libatk1.0-0 \
    libatk-bridge2.0-0 \
    libcups2 \
    libdrm2 \
    libdbus-1-3 \
    libdbus-glib-1-2 \
    libexpat1 \
    libxcb1 \
    libxkbcommon0 \
    libatspi2.0-0 \
    libx11-6 \
    libxcomposite1 \
    libxdamage1 \
    libxext6 \
    libxfixes3 \
    libxrandr2 \
    libgbm1 \
    libpango-1.0-0 \
    libcairo2 \
    libasound2 \
    libxshmfence1 \
    libglu1-mesa \
    fonts-liberation \
    libfontconfig1 \
    gosu \
    # Cleanup
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copy node_modules from builder
COPY --from=builder /app/node_modules ./node_modules

# Copy application source
COPY server.js .
COPY src/ ./src/
COPY docker-entrypoint.sh ./docker-entrypoint.sh

# ── Install Playwright's bundled Chromium browser ──
# PLAYWRIGHT_BROWSERS_PATH tells Playwright where to store/find browsers
ENV PLAYWRIGHT_BROWSERS_PATH=/app/ms-playwright
RUN npx playwright install chromium

# ── Create writable runtime directories ──
RUN mkdir -p /app/sessions /app/logs

# ── Runtime environment ──
ENV NODE_ENV=production
ENV PORT=3002

# Expose API port
EXPOSE 3002

# Health check — hits the server root to confirm it's alive
HEALTHCHECK --interval=30s --timeout=10s --start-period=15s --retries=3 \
    CMD node -e "const port = process.env.PORT || 3002; require('http').get('http://localhost:' + port + '/health', (r) => process.exit(r.statusCode < 500 ? 0 : 1)).on('error', () => process.exit(1))"

# Non-root user for security
RUN groupadd -r appuser && useradd -r -g appuser appuser \
    && chown -R appuser:appuser /app \
    && chmod +x /app/docker-entrypoint.sh

ENTRYPOINT ["./docker-entrypoint.sh"]
