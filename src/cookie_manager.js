const { chromium } = require('playwright-extra');
const stealthPlugin = require('puppeteer-extra-plugin-stealth');
chromium.use(stealthPlugin());
const fs   = require('fs');
const path = require('path');

// ─────────────────────────────────────────────
//  CREDENTIALS
// ─────────────────────────────────────────────
const credentials = {
    'activoblog.com'  : { u: 'stud123', p: 'emiac@1617' },
    'blog-gold.com'   : { u: 'stud123', p: 'emiac@1617' },
    'aboutyoublog.com': { u: 'stud123', p: 'emiac@1617' },
};

// ─────────────────────────────────────────────
//  HUMAN SIMULATION UTILITIES
// ─────────────────────────────────────────────

/** Random delay between min–max ms */
function randomDelay(minMs, maxMs) {
    const ms = Math.floor(Math.random() * (maxMs - minMs + 1)) + minMs;
    return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Type text in a human-like way:
 * - Uses page.fill() to properly trigger JS framework (React/Vue) state
 * - Adds a realistic typing delay based on text length
 * - Simulates a human pausing after finishing
 */
async function humanType(page, selector, text) {
    await page.click(selector);          // focus the field
    await randomDelay(300, 800);         // pause after clicking

    // Clear field first then fill — triggers React/Vue onChange correctly
    await page.fill(selector, '');
    await randomDelay(200, 500);
    await page.fill(selector, text);

    // Simulate "typing time" (avg 80ms per char)
    const typingTime = text.length * (Math.floor(Math.random() * 60) + 60);
    await new Promise(resolve => setTimeout(resolve, typingTime));

    // Short pause after finishing (like they're double-checking)
    await randomDelay(400, 1200);
}

/**
 * Move mouse to a random position on page (simulates random cursor movement)
 */
async function randomMouseMove(page) {
    const x = Math.floor(Math.random() * 800) + 100;
    const y = Math.floor(Math.random() * 400) + 100;
    await page.mouse.move(x, y, { steps: Math.floor(Math.random() * 10) + 5 });
}

// ─────────────────────────────────────────────
//  MAIN COOKIE GENERATOR
// ─────────────────────────────────────────────

async function generateCookies(domain) {
    console.log(`\n⏳ Generating cookies for ${domain}...`);

    const browser = await chromium.launch({
        headless: true,
        args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-blink-features=AutomationControlled',
        ]
    });

    // Randomize viewport slightly so fingerprint changes each run
    const width  = 1280 + Math.floor(Math.random() * 200);
    const height = 768  + Math.floor(Math.random() * 150);

    const context = await browser.newContext({
        viewport: { width, height },
        locale: 'en-US',
        timezoneId: 'America/New_York',
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    });

    const page = await context.newPage();

    const creds = credentials[domain];
    if (!creds) throw new Error(`Unknown credentials for ${domain}`);

    try {
        // ── Step 1: Open sign-in page ──
        console.log(`[${domain}] Opening sign-in page...`);
        await page.goto(`https://${domain}/sign-in`, { waitUntil: 'networkidle' });

        // Wait for the login form fields to be visible
        await page.waitForSelector('#field-user', { state: 'visible', timeout: 15000 });

        // Human pause — like reading the login form (1–3 sec)
        await randomDelay(1000, 3000);
        await randomMouseMove(page);

        // ── Step 2: Type username/email like a human ──
        console.log(`[${domain}] Typing email...`);
        await humanType(page, '#field-user', creds.u);

        // Pause between username and password (0.5–2 sec)
        await randomDelay(500, 2000);
        await randomMouseMove(page);

        // ── Step 3: Type password like a human ──
        console.log(`[${domain}] Typing password...`);
        await humanType(page, '#field-password', creds.p);

        // Pause before clicking login — like a human double-checking (1–3 sec)
        await randomDelay(1000, 3000);
        await randomMouseMove(page);

        // ── Step 4: Click Login ──
        console.log(`[${domain}] Clicking Log in button...`);
        await page.click('button:has-text("Log in")');

        // Wait for navigation after login
        await page.waitForNavigation({ waitUntil: 'networkidle', timeout: 15000 }).catch(() => {});

        // ── Verify login was successful ──
        const currentUrl = page.url();
        if (currentUrl.includes('sign-in')) {
            throw new Error(`Login FAILED for ${domain} — still on sign-in page. Check credentials! URL: ${currentUrl}`);
        }
        console.log(`[${domain}] ✅ Login successful! Redirected to: ${currentUrl}`);

        // Human pause after login — like reading the dashboard (2–5 sec)
        await randomDelay(2000, 5000);
        await randomMouseMove(page);

        // ── Step 5: Navigate to new-post page ──
        console.log(`[${domain}] Navigating to editor...`);
        await page.goto(`https://${domain}/new-post`, { waitUntil: 'domcontentloaded' });

        // Wait for editor to be ready
        await page.waitForSelector('#title', { state: 'attached', timeout: 10000 });

        // Short pause after editor loads (1–2 sec)
        await randomDelay(1000, 2000);

        // ── Step 6: Save cookies ──
        const cookies    = await context.cookies();
        const cookiePath = path.join(__dirname, `../sessions/${domain}_cookies.json`);
        fs.writeFileSync(cookiePath, JSON.stringify(cookies, null, 2));
        console.log(`✅ Cookies generated for ${domain}: ${cookiePath}`);

    } catch (e) {
        console.error(`❌ Error generating cookies for ${domain}:`, e.message);
    } finally {
        await browser.close();
    }
}

// ─────────────────────────────────────────────
//  CLI ENTRY POINT
// ─────────────────────────────────────────────

async function main() {
    const args   = process.argv.slice(2);
    const domain = args[0];
    if (domain) {
        await generateCookies(domain);
    } else {
        // Add delay between each site login to look natural
        await generateCookies('activoblog.com');
        await randomDelay(3000, 8000); // wait 3–8s before next site login
        await generateCookies('blog-gold.com');
        await randomDelay(3000, 8000);
        await generateCookies('aboutyoublog.com');
    }
}

if (require.main === module) {
    main();
}

module.exports = { generateCookies };
