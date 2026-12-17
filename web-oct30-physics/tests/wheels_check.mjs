import puppeteer from '/workspace/gm_wheelfix_1207/src/web/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';
const name = process.argv[2] || 'next';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const page = await browser.newPage(); await page.setViewport({ width: 960, height: 540 });
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.evaluateOnNewDocument(() => { window.__gmNoAutoQuality = true; });
await page.goto(`http://localhost:4310/${name}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__gm && window.__gm.ready, { timeout: 180000 });
await page.evaluate(() => { document.getElementById('cold-open')?.remove(); document.getElementById('btn-play').click(); });
await new Promise((r) => setTimeout(r, 600));
const shots = [];
for (const [i, steps] of [[0, 0], [1, 7], [2, 7]]) {
  await page.evaluate((steps) => {
    const g = window.__gm.game; window.__gm.sandbox(); g.state = 'playing';
    if (window.__gm.skate) {} 
    for (let k = 0; k < steps; k++) { g.input.keys.add('KeyW'); g.update(1 / 60); }
    g.input.keys.delete('KeyW');
    // freeze: park camera at a close side view of Vixen's right skate
    g.state = 'paused';
    const v = g.vixen; v.vel.set(0, 0, 0);
    g.camera.position.set(v.pos.x - 2.2, 0.6, v.pos.z + 0.2); g.camera.lookAt(v.pos.x, 0.3, v.pos.z); g.camera.fov = 40; g.camera.updateProjectionMatrix();
    document.getElementById('gmh') && (document.getElementById('gmh').style.display = 'none'); document.getElementById('hud').classList.add('hidden');
  }, steps);
  await new Promise((r) => setTimeout(r, 900));
  await page.screenshot({ path: `/workspace/generation-mayhem/oct30_physics_1207/shots/wheel_${name}_${i}.png`, clip: { x: 280, y: 120, width: 400, height: 380 } });
}
console.log(JSON.stringify(await page.evaluate(() => window.__gm.skate ? window.__gm.skate() : null)));
console.log(errs.join('\n') || 'no errors');
await browser.close();
