import puppeteer from 'puppeteer-core';
const URL = 'http://127.0.0.1:4191/'; const OUT = '/workspace/web_parity_gm_1203/tune';
import fs from 'fs'; fs.mkdirSync(OUT, { recursive: true });
const variants = JSON.parse(process.argv[2]);
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', protocolTimeout: 900000, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--window-size=1024,576'] });
const page = await browser.newPage(); await page.setViewport({ width: 1024, height: 576 });
await page.evaluateOnNewDocument(() => { window.__gmNoAutoQuality = true; window.__gmHold = true; });
await page.goto(URL + '?gd=1', { waitUntil: 'load' }); await page.keyboard.press('Escape');
await page.waitForFunction(() => window.__gmd && window.__gmd.ready, { timeout: 300000, polling: 1000 });
await page.evaluate(() => { window.__gmd.step(3, false); window.__gmd.park(); });
const spots = { s4: [6, 0, -7, 90], s1: [34, 0, -9.1, 0] };
for (const [sn, p] of Object.entries(spots)) {
  await page.evaluate((p) => { window.__gmd.teleport(p[0], p[1], p[2], p[3] * Math.PI / 180); window.__gmd.step(45, false); }, p);
  for (const [i, v] of variants.entries()) { console.log(sn, i, JSON.stringify(await page.evaluate((v) => window.__gmd.tune({ ...v, hud: false }), v))); await page.evaluate(() => window.__gmd.render()); await page.screenshot({ path: `${OUT}/${sn}_v${i}.png` }); }
}
await browser.close();
