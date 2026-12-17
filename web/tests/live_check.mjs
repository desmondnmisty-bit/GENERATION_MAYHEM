import puppeteer from 'puppeteer-core';
const URL = process.argv[2] || 'http://localhost:4181/';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720 });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text()); });
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
page.on('requestfailed', (r) => errs.push('reqfail: ' + r.url()));
page.on('response', (r) => { if (r.status() >= 400) errs.push('http' + r.status() + ': ' + r.url()); });
await page.evaluateOnNewDocument(() => { window.__gmNoAutoQuality = true; });
await page.goto(URL, { waitUntil: 'load', timeout: 120000 });
await page.waitForFunction(() => window.__gm && window.__gm.ready, { timeout: 120000 });
await new Promise(r => setTimeout(r, 1000));
await page.evaluate(() => document.getElementById('cold-open')?.click());
await new Promise(r => setTimeout(r, 800));
await page.click('#btn-play');
await page.waitForFunction(() => window.__gm.state === 'playing', { timeout: 60000 }).catch(() => console.log('never playing; state', 0));
console.log('state', await page.evaluate(() => window.__gm.state));
await new Promise(r => setTimeout(r, 3000));
await page.keyboard.down('KeyW');
for (let i = 0; i < 6; i++) { await new Promise(r => setTimeout(r, 1000)); console.log(JSON.stringify(await page.evaluate(() => ({ v: window.__gm.vixen(), fs: window.__gm.game.p.fwdSpeed, t: window.__gm.game.time, st: window.__gm.state, fps: window.__gmFps })))); }
await page.screenshot({ path: 'shots/live_play.png' });
await page.keyboard.up('KeyW');
console.log('ERRORS', errs.length); console.log(errs.slice(0, 30).join('\n'));
await browser.close();
