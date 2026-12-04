// Dockyard port smoke: boot ?gd=1, step the fixed-tick sim headless, print state + console errors, save a frame.
import puppeteer from 'puppeteer-core';
const URL = process.argv[2] || 'http://127.0.0.1:4191/';
const OUT = process.argv[3] || '/workspace/web_parity_gm_1203/web_gd';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', protocolTimeout: 600000,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--window-size=1024,576', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
await page.setViewport({ width: 1024, height: 576 });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text()); });
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message + '\n' + e.stack));
await page.evaluateOnNewDocument(() => { window.__gmNoAutoQuality = true; window.__gmHold = true; });
const t0 = Date.now();
await page.goto(URL + '?gd=1', { waitUntil: 'load', timeout: 180000 });
await page.keyboard.press('Escape'); // skip cold open
await page.waitForFunction(() => window.__gmd && window.__gmd.ready, { timeout: 300000, polling: 1000 });
console.log('loaded in', ((Date.now() - t0) / 1000).toFixed(1), 's');
await page.evaluate(() => window.__gmd.step(5));
await page.screenshot({ path: OUT + '/smoke_t0.png' });
console.log('t0', JSON.stringify(await page.evaluate(() => window.__gmd.state())));
await page.evaluate(() => window.__gmd.step(150));
await page.screenshot({ path: OUT + '/smoke_t150.png' });
console.log('t150', JSON.stringify(await page.evaluate(() => window.__gmd.state())));
console.log(errs.slice(0, 40).join('\n'));
await browser.close();
