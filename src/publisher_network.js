const axios = require('axios');
const cheerio = require('cheerio');
const fs = require('fs');
const path = require('path');
const { generateCookies } = require('./cookie_manager');

// ─────────────────────────────────────────────
//  HUMAN SIMULATION UTILITIES
// ─────────────────────────────────────────────

/**
 * Random delay between min and max milliseconds
 * Simulates human "thinking/reading" time
 */
function randomDelay(minMs, maxMs) {
    const ms = Math.floor(Math.random() * (maxMs - minMs + 1)) + minMs;
    console.log(`   ⏱️  Waiting ${(ms / 1000).toFixed(1)}s (human pause)...`);
    return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Short micro-delay (100ms–600ms) — simulates fast mouse movements / page scan
 */
function microDelay() {
    const ms = Math.floor(Math.random() * 500) + 100;
    return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Randomly pick one from an array
 */
function pickRandom(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
}

// Rotate between real browser User-Agents so every request looks different
const USER_AGENTS = [
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:125.0) Gecko/20100101 Firefox/125.0',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_4_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4.1 Safari/605.1.15',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36 Edg/121.0.0.0',
];

// Rotate Accept-Language to look like different regional users
const ACCEPT_LANGUAGES = [
    'en-US,en;q=0.9',
    'en-GB,en;q=0.9,en-US;q=0.8',
    'en-US,en;q=0.8,hi;q=0.6',
    'en-CA,en;q=0.9,fr-CA;q=0.8',
    'en-AU,en;q=0.9',
];

// ─────────────────────────────────────────────
//  COOKIE MANAGEMENT
// ─────────────────────────────────────────────

async function getCookies(domain) {
    const cookiePath = path.join(__dirname, `../sessions/${domain}_cookies.json`);
    
    if (!fs.existsSync(cookiePath)) {
        console.log(`[${domain}] No cookies found. Attempting initial login via Browser...`);
        await generateCookies(domain);
    }
    
    const cookiesJson = JSON.parse(fs.readFileSync(cookiePath, 'utf-8'));
    return cookiesJson.map(c => `${c.name}=${c.value}`).join('; ');
}

// ─────────────────────────────────────────────
//  MAIN PUBLISH FUNCTION
// ─────────────────────────────────────────────

async function publishArticle(domain, title, htmlContent) {
    console.log(`\n🌐 Publishing to ${domain}...`);

    // Pick a random User-Agent and language for this session
    const userAgent   = pickRandom(USER_AGENTS);
    const acceptLang  = pickRandom(ACCEPT_LANGUAGES);

    let cookieString = await getCookies(domain);
    
    const headers = {
        'User-Agent'      : userAgent,
        'Cookie'          : cookieString,
        'Accept'          : 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7',
        'Accept-Language' : acceptLang,
        'Accept-Encoding' : 'gzip, deflate, br',
        'Cache-Control'   : 'max-age=0',
        'Sec-Fetch-Dest'  : 'document',
        'Sec-Fetch-Mode'  : 'navigate',
        'Sec-Fetch-Site'  : 'same-origin',
        'Sec-Fetch-User'  : '?1',
        'Upgrade-Insecure-Requests': '1',
        'Connection'      : 'keep-alive',
    };

    // ── Step 1: Human pause before doing anything (1–5 sec) ──
    console.log(`[${domain}] Opening editor page...`);
    await randomDelay(1000, 5000);

    const newPostUrl = `https://${domain}/new-post`;

    let response;
    try {
        response = await axios.get(newPostUrl, { 
            headers,
            maxRedirects: 5 
        });
    } catch (err) {
        if (err.response && [401, 403].includes(err.response.status) || err.response?.request?.res?.responseUrl?.includes('sign-in')) {
            console.log(`[${domain}] Session expired! Re-authenticating...`);
            await generateCookies(domain);
            cookieString = await getCookies(domain);
            headers['Cookie'] = cookieString;

            // Human pause after re-auth before retrying
            await randomDelay(2000, 6000);
            response = await axios.get(newPostUrl, { headers });
        } else {
            throw err;
        }
    }
    
    if (response.request.res.responseUrl.includes('sign-in')) {
        console.log(`[${domain}] Session still expired after re-auth. Re-authenticating...`);
        await generateCookies(domain);
        cookieString = await getCookies(domain);
        headers['Cookie'] = cookieString;
        await randomDelay(2000, 5000);
        response = await axios.get(newPostUrl, { headers });
    }

    // ── Step 2: Simulate "reading/looking at" the editor page (2–7 sec) ──
    console.log(`[${domain}] Editor loaded. Scanning form fields...`);
    await randomDelay(2000, 7000);

    const $ = cheerio.load(response.data);
    const formInputs = {};

    $('#post input, #post textarea, #post select').each((i, el) => {
        const name  = $(el).attr('name');
        const value = $(el).val() || '';
        if ($(el).attr('type') === 'checkbox' && !$(el).is(':checked')) return;
        if (name) formInputs[name] = value;
    });

    if (!formInputs['_wpnonce']) {
        throw new Error(`[${domain}] Failed to retrieve CSRF tokens. Is the layout different?`);
    }

    // ── Step 3: Simulate typing title (micro delay) ──
    console.log(`[${domain}] Typing title...`);
    await microDelay(); // small pause before starting to type

    formInputs['post_title'] = title;

    // Pause between title and content (like tabbing to next field) — 1–4 sec
    await randomDelay(1000, 4000);

    // ── Step 4: Simulate pasting/typing content ──
    console.log(`[${domain}] Entering article content...`);
    formInputs['content'] = htmlContent;
    formInputs['publish']  = 'Publish';
    delete formInputs['save'];

    // ── Step 5: Human pause before clicking Publish (3–8 sec) ──
    // This mimics a human reviewing the post before hitting publish
    console.log(`[${domain}] Reviewing post before publishing...`);
    await randomDelay(3000, 8000);

    console.log(`[${domain}] Clicking Publish...`);

    // ── Step 6: Submit the post ──
    const postHeaders = {
        ...headers,
        'Content-Type' : 'application/x-www-form-urlencoded',
        'Origin'       : `https://${domain}`,
        'Referer'      : newPostUrl,
    };

    const formData = new URLSearchParams(formInputs).toString();

    const postResponse = await axios.post(newPostUrl, formData, {
        headers       : postHeaders,
        maxRedirects  : 0,
        validateStatus: (status) => status >= 200 && status < 400
    });
    
    // ── Step 7: Short pause after hitting publish (like waiting for redirect) ──
    await microDelay();

    let finalUrl = 'Published successfully (unknown URL)';

    if (postResponse.status === 302 && postResponse.headers.location) {
        console.log(`[${domain}] Redirected to: ${postResponse.headers.location}`);
        const editUrl = new URL(postResponse.headers.location, `https://${domain}`).toString();

        // Human pause before loading the edit/view page (1–3 sec)
        await randomDelay(1000, 3000);

        const editPage = await axios.get(editUrl, { headers });
        const $$       = cheerio.load(editPage.data);
        const viewLink = $$('#sample-permalink').text()
            || $$('a:contains("View post")').attr('href')
            || $$('a.view-post-link').attr('href');
        
        finalUrl = viewLink ? viewLink.replace(/\s+/g, '') : editUrl;

    } else {
        const $$ = cheerio.load(postResponse.data);
        const viewLink = $$('#published-url a').attr('href')
            || $$('a').filter((i, el) => $$(el).text().includes('View your post')).attr('href')
            || $$('#sample-permalink').text();
        
        if (viewLink) finalUrl = viewLink;
    }

    console.log(`✅ [${domain}] Article Published! Link: ${finalUrl}`);
    return finalUrl;
}

module.exports = { publishArticle };
