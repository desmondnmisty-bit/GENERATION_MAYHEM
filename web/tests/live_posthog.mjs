// Loads the live page like a normal browser (no webdriver flag / HeadlessChrome UA, which posthog-js drops as bot traffic)
// and checks that PostHog events are POSTed to us.i.posthog.com with HTTP 200 and that `game` is registered.
import puppeteer from 'puppeteer-core';
const URL = process.argv[2];
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-blink-features=AutomationControlled'] });
const page = await browser.newPage();
await page.setUserAgent('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36');
await page.evaluateOnNewDocument(() => { Object.defineProperty(navigator, 'webdriver', { get: () => false }); });
const posts = [], logs = [], errs = [];
page.on('console', (m) => { const t = m.text(); if (t.includes('[PostHog.js]')) logs.push(t.slice(0, 300)); if (m.type() === 'error' || m.type() === 'warning') errs.push(t); });
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
page.on('response', async (r) => { if (r.url().includes('posthog.com') && r.request().method() === 'POST') { let body = ''; try { body = r.request().postData() || ''; } catch {} posts.push({ status: r.status(), url: r.url().replace(/\?.*/, ''), bodyLen: body.length, hasGameJson: body.includes('generation-mayhem') }); } });
await page.goto(URL + '?__posthog_debug=true', { waitUntil: 'load', timeout: 180000 });
await new Promise((r) => setTimeout(r, 9000));
const ph = await page.evaluate(() => ({ loaded: !!window.posthog?.__loaded, game: window.posthog?.get_property('game'), bot: window.posthog?.config?.opt_out_useragent_filter }));
console.log(JSON.stringify({ ph, posts, sent: logs.filter((l) => /send|capture/i.test(l) && !/not captured/.test(l)).slice(0, 8), dropped: logs.filter((l) => /not captured|dropped/.test(l)).length, errs }, null, 1));
await browser.close();
