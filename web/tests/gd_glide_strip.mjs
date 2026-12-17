// Before/after filmstrip of the stepping fix in the Dockyard port: Vixen skating at speed, side camera, 6 frames 0.1 s apart.
import puppeteer from 'puppeteer-core';
const OUT = '/workspace/web_parity_gm_1203/gait';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', protocolTimeout: 900000, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
for (const mode of ['before', 'after']) {
  const page = await browser.newPage(); await page.setViewport({ width: 640, height: 480 });
  await page.evaluateOnNewDocument((m) => { window.__gmHold = true; window.__gmNoAutoQuality = true; if (m === 'before') window.__gmNoGlide = true; }, mode);
  await page.goto('http://127.0.0.1:4191/?gd=1', { waitUntil: 'load' }); await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__gmd && window.__gmd.ready, { timeout: 600000, polling: 1000 });
  await page.evaluate(() => { window.__gmd.step(3, false); window.__gmd.park(); window.__gmd.tune({ hud: false, exposure: 6, env: 2.5 }); window.__gmd.teleport(-40, 0, -6, -Math.PI / 2); window.__gmd.sideCam(2.6, 0.85, 0.0); });
  await page.bringToFront(); await page.keyboard.down('KeyW'); await page.evaluate(() => window.__gmd.step(50, false));
  for (let i = 0; i < 6; i++) { await page.evaluate(() => window.__gmd.step(4, true)); await page.screenshot({ path: `${OUT}/web_${mode}_${i}.png` }); }
  console.log(mode, JSON.stringify((await page.evaluate(() => window.__gmd.state())).vixen));
  await page.keyboard.up('KeyW'); await page.close();
}
await browser.close();
