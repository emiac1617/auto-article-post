# Auto Article Post

Automated article publisher for 3 WordPress-style blogs using:
- a fast HTTP publishing path for normal operation
- Playwright-based cookie generation and browser fallback when needed
- API key protection
- in-memory job queueing, retries, diagnostics, and cookie refresh scheduling

## What This Version Adds

- Protected `/publish` API via `x-api-key` or `Authorization: Bearer ...`
- Credentials moved out of source and into environment variables
- Cookie generation now fails loudly instead of hiding the real error
- Automatic cookie refresh for missing/stale cookies
- Background cookie refresh scheduler
- Publish queue to avoid race conditions and concurrent session corruption
- Structured JSON logs
- `/health`, `/ready`, `/admin/status`, `/admin/jobs`, `/admin/refresh-cookies`
- Rate limiting
- Browser fallback publish path if the fast publish path fails

## Required Environment

Create a `.env` file from `.env.example`.

Important variables:

```bash
PORT=3002
API_KEYS=replace-with-a-secret-api-key

ACTIVOBLOG_USERNAME=stud123
ACTIVOBLOG_PASSWORD=replace-me

BLOG_GOLD_USERNAME=stud123
BLOG_GOLD_PASSWORD=replace-me

ABOUTYOUBLOG_USERNAME=stud123
ABOUTYOUBLOG_PASSWORD=replace-me
```

Optional tuning:

```bash
REQUEST_TIMEOUT_MS=30000
PUBLISH_RETRY_ATTEMPTS=2
PUBLISH_RETRY_BACKOFF_MS=2000
QUEUE_CONCURRENCY=1
MAX_QUEUE_SIZE=50
JOB_TIMEOUT_MS=300000
RATE_LIMIT_WINDOW_MS=60000
RATE_LIMIT_MAX_REQUESTS=30
COOKIE_REFRESH_SCHEDULER_ENABLED=true
COOKIE_REFRESH_INTERVAL_MS=21600000
COOKIE_MAX_AGE_MS=864000000
BROWSER_FALLBACK_ENABLED=true
STARTUP_COOKIE_REFRESH_ENABLED=false
```

## Docker Deployment

```bash
git clone <your-repo-url> auto-article-post
cd auto-article-post
cp .env.example .env
mkdir -p sessions
docker compose up -d --build
```

Health check:

```bash
curl http://localhost:3002/health
curl http://localhost:3002/ready
```

## Publish API

Headers:

```bash
X-API-Key: your-secret-key
```

Request using plain text:

```bash
curl -X POST http://localhost:3002/publish \
  -H "Content-Type: application/json" \
  -H "X-API-Key: your-secret-key" \
  -d '{
    "domain": "activoblog.com",
    "title": "My Article Title",
    "content": "Paragraph 1\n\nParagraph 2"
  }'
```

Request using raw HTML:

```bash
curl -X POST http://localhost:3002/publish \
  -H "Content-Type: application/json" \
  -H "X-API-Key: your-secret-key" \
  -d '{
    "domain": "activoblog.com",
    "title": "My Article Title",
    "content_html": "<p>Paragraph 1</p><p>Paragraph 2</p>"
  }'
```

Success response:

```json
{
  "success": true,
  "requestId": "uuid",
  "jobId": "uuid",
  "link": "https://example.com/post-url",
  "mode": "network"
}
```

## Admin Endpoints

All admin endpoints require the same API key.

Status:

```bash
curl http://localhost:3002/admin/status \
  -H "X-API-Key: your-secret-key"
```

Recent queue/jobs:

```bash
curl http://localhost:3002/admin/jobs \
  -H "X-API-Key: your-secret-key"
```

Refresh all cookies:

```bash
curl -X POST http://localhost:3002/admin/refresh-cookies \
  -H "Content-Type: application/json" \
  -H "X-API-Key: your-secret-key" \
  -d '{}'
```

Refresh one domain:

```bash
curl -X POST http://localhost:3002/admin/refresh-cookies \
  -H "Content-Type: application/json" \
  -H "X-API-Key: your-secret-key" \
  -d '{"domain":"activoblog.com","force":true}'
```

## Operational Notes

- Cookies are stored in `sessions/` and survive container restarts.
- The container entrypoint fixes `sessions/` ownership before starting the app.
- Background cookie refresh reduces expiry-related failures.
- Queueing is enabled to reduce race conditions across concurrent publish requests.
- If the fast publish path breaks, the service can fall back to a browser-driven publish attempt.
