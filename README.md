# Auto Article Post — Server Deployment Guide

## 📦 Project Overview
Automated article publisher that posts content to 3 WordPress-style blogs using headless Chromium (Playwright) for login cookie generation and Axios for fast HTTP-based publishing.

**Target Sites:** `activoblog.com`, `blog-gold.com`, `aboutyoublog.com`

---

## 🚀 Deploying with Docker (Recommended)

### Step 1: Clone on Server
```bash
git clone <your-repo-url> auto-article-post
cd auto-article-post
```

### Step 2: Create sessions directory
```bash
mkdir -p sessions
```

### Step 3: Build & Start
```bash
docker-compose up -d --build
```

### Step 4: Verify it's running
```bash
curl http://localhost:3002/
# → {"status":"ok","service":"auto-article-post","uptime":...}
```

---

## 🍪 Generating Cookies (First-time / Cookie Refresh)

Cookies expire. Run this inside the container to regenerate them for all 3 sites:

```bash
# Refresh all 3 sites
docker exec -it auto-article-post node src/cookie_manager.js

# Or refresh a single site
docker exec -it auto-article-post node src/cookie_manager.js activoblog.com
```

> **Note:** The `sessions/` folder is mounted as a volume, so cookies persist across container restarts.

---

## 📡 API Usage

### POST `/publish`
Publishes an article to a target site.

**Request:**
```bash
curl -X POST http://localhost:3002/publish \
  -H "Content-Type: application/json" \
  -d '{
    "domain": "activoblog.com",
    "title": "My Article Title",
    "content_html": "<p>Article body goes here.</p>"
  }'
```

**Success Response:**
```json
{ "success": true, "link": "https://activoblog.com/my-article-title" }
```

**Error Response:**
```json
{ "success": false, "error": "Error message here" }
```

### GET `/`
Health check endpoint.

```bash
curl http://localhost:3002/
```

---

## 🐳 Docker Commands Reference

| Command | Description |
|---------|-------------|
| `docker-compose up -d --build` | Build image and start container |
| `docker-compose down` | Stop and remove container |
| `docker-compose logs -f` | Follow live logs |
| `docker-compose restart` | Restart the container |
| `docker exec -it auto-article-post node src/cookie_manager.js` | Refresh all cookies |

---

## ⚠️ Important Notes

1. **Cookie Expiry**: Cookies expire every ~12 days. Run the cookie refresh command when publishing fails with auth errors.
2. **Chromium on Server**: The Docker image installs all Chromium system dependencies — no extra setup needed on the server.
3. **Port**: Server runs on port `3002`. Use a reverse proxy (Nginx, Caddy) to expose it publicly with SSL.
