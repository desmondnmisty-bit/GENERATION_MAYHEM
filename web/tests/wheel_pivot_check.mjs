// Wheel pivot fix (1207): every war-rig wheel sits in a clean pivot; only the pivot spins about the true axle. Usage: node tests/wheel_pivot_check.mjs <url>
import puppeteer from 'puppeteer-core';
const URL = process.argv[2] || 'http://127.0.0.1:4291/';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage(); await page.setViewport({ width: 1024, height: 576 });
const errs = [], bad = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
page.on('response', (r) => { if (r.status() >= 400) bad.push(r.status() + ' ' + r.url()); });
await page.evaluateOnNewDocument(() => { window.__gmNoAutoQuality = true; window.__gmHold = true; });
await page.goto(URL, { waitUntil: 'load', timeout: 180000 });
await page.waitForFunction(() => window.__gm && window.__gm.ready, { timeout: 180000 });
const hasPivotApi = await page.evaluate(() => { document.getElementById('cold-open') && (document.querySelector('#cold-open video').pause(), document.getElementById('cold-open').parentElement.remove()); return true; });
await new Promise((r) => setTimeout(r, 500));
await page.evaluate(() => window.__gm.startLegacy());
await page.waitForFunction(() => window.__gm.state === 'playing', { timeout: 60000 });
await page.waitForFunction(() => window.__gm.rigs().length >= 4, { timeout: 120000 }).catch(() => {});
await page.keyboard.down('KeyW'); await page.evaluate(() => window.__gm.sim(90, 1 / 60));
const r = await page.evaluate(() => {
  const g = window.__gm.game, out = [];
  for (const { key, d } of g.wheelDrivers) for (let i = 0; i < d.wheels.length; i++) {
    const n = d.wheels[i].node, p = d.pivots ? d.pivots[i] : null;
    out.push({ key, i, hasPivot: !!p && n.parent === p, nodePos: n.position.length(), pivotName: p?.name,
      pivotQ: p ? p.quaternion.toArray().map((x) => +x.toFixed(4)) : null, nodeQ: n.quaternion.toArray().map((x) => +x.toFixed(4)) });
  }
  const standins = []; g.scene.traverse((o) => { if (o.name === 'warrig-standin-tire') standins.push({ rotY: o.rotation.y, rotZ: o.rotation.z, rotX: +o.rotation.x.toFixed(3), kids: o.children.length, wheelPos: o.children[0]?.position.length() }); });
  return { out, standins };
});
console.log(JSON.stringify(r, null, 1));
const ok = r.out.length >= 8 && r.out.every((w) => w.hasPivot && w.nodePos === 0);
console.log('errors', errs.length, errs.slice(0, 3), 'bad', bad.length, bad.slice(0, 3));
console.log(ok && !errs.length && !bad.length ? 'WHEELFIX CHECK PASS' : 'WHEELFIX CHECK FAIL');
await browser.close(); process.exit(0);
