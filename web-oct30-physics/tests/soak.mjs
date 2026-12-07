import puppeteer from '/workspace/gm_wheelfix_1207/src/web/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';
const name = process.argv[2] || 'next';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const page = await browser.newPage(); await page.setViewport({ width: 640, height: 360 });
const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.evaluateOnNewDocument(() => { window.__gmNoAutoQuality = true; });
await page.goto(`http://localhost:4310/${name}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__gm && window.__gm.ready, { timeout: 180000 });
await page.evaluate(() => { document.getElementById('cold-open')?.remove(); document.getElementById('btn-play').click(); });
await new Promise((r) => setTimeout(r, 800));
await page.evaluate(() => { window.__soak = { waves: [], maxEnemies: 0, i: 0 }; window.__gm.setInvuln(1e9); });
for (let chunk = 0; chunk < 180; chunk++) { await page.evaluate(() => {
  const g = window.__gm.game, api = window.__gm, K = g.input.keys, log = window.__soak;
  const keysets = [['KeyW'], ['KeyW', 'KeyD'], ['KeyW', 'KeyA', 'KeyC'], ['KeyW'], ['ShiftLeft'], ['KeyW', 'KeyD', 'KeyC']];
  for (let n = 0; n < 30; n++) { const i = log.i++;
    const ks = keysets[Math.floor(i / 50) % keysets.length]; K.clear(); ks.forEach((k) => K.add(k));
    if (i % 23 === 0) g.input.press('KeyJ'); if (i % 200 === 0) g.input.press('KeyK'); if (i % 300 === 0) { g.chaos = 100; g.input.press('KeyE'); }
    if (i % 400 === 0) api.forcePinkPounce(i % 800 === 0);
    if (g.state !== 'playing') { g.state = 'playing'; }
    g.update(1 / 60);
    log.maxEnemies = Math.max(log.maxEnemies, g.enemies.length);
    if (i % 600 === 0) log.waves.push([i / 60, g.wave, g.enemies.length, +g.vixen.pos.z.toFixed(1)]);
  }
}); await new Promise((r) => setTimeout(r, 30)); }
const res = await page.evaluate(() => { const g = window.__gm.game, api = window.__gm, log = window.__soak; g.input.keys.clear();
  let lights = 0; g.scene.traverseVisible((o) => { if (o.isLight) lights++; });
  return { ...log, state: g.state, wave: g.wave, kos: g.stats.kos, lights, skate: api.skate ? api.skate() : api.vixen() };
});
console.log(JSON.stringify(res));
console.log(errs.slice(0, 10).join('\n') || 'no errors');
await browser.close();
