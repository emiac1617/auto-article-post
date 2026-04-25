const USER_AGENTS = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:125.0) Gecko/20100101 Firefox/125.0",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_4_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4.1 Safari/605.1.15",
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36 Edg/121.0.0.0",
];

const ACCEPT_LANGUAGES = [
  "en-US,en;q=0.9",
  "en-GB,en;q=0.9,en-US;q=0.8",
  "en-US,en;q=0.8,hi;q=0.6",
  "en-CA,en;q=0.9,fr-CA;q=0.8",
  "en-AU,en;q=0.9",
];

function randomBetween(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pickRandom(items) {
  return items[Math.floor(Math.random() * items.length)];
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomDelay(minMs, maxMs) {
  return delay(randomBetween(minMs, maxMs));
}

function microDelay() {
  return randomDelay(100, 600);
}

async function randomMouseMove(page) {
  const x = randomBetween(100, 900);
  const y = randomBetween(100, 500);
  await page.mouse.move(x, y, { steps: randomBetween(5, 15) });
}

async function humanType(page, selector, text) {
  const locator = page.locator(selector).first();
  await locator.click();
  await randomDelay(300, 800);
  await locator.fill("");
  await randomDelay(200, 500);
  await locator.fill(text);
  await delay(text.length * randomBetween(60, 120));
  await randomDelay(400, 1200);
}

function buildPersona() {
  return {
    userAgent: pickRandom(USER_AGENTS),
    acceptLanguage: pickRandom(ACCEPT_LANGUAGES),
    viewport: {
      width: randomBetween(1280, 1480),
      height: randomBetween(768, 918),
    },
    locale: "en-US",
    timezoneId: "America/New_York",
  };
}

module.exports = {
  ACCEPT_LANGUAGES,
  USER_AGENTS,
  buildPersona,
  delay,
  humanType,
  microDelay,
  pickRandom,
  randomDelay,
  randomMouseMove,
};
