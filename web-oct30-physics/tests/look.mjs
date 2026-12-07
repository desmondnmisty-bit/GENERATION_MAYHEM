import puppeteer from '/workspace/gm_wheelfix_1207/src/web/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';
const name = process.argv[2];
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 720 });
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.evaluateOnNewDocument(() => { window.__gmNoAutoQuality = true; Math.random = (() => { let s = 12345; return () => (s = (s * 16807) % 2147483647) / 2147483647; })(); });
await page.goto(`http://localhost:4310/${name}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__gm && window.__gm.ready, { timeout: 180000 });
await page.evaluate(() => { document.getElementById('cold-open')?.remove(); document.getElementById('btn-play').click(); });
await new Promise((r) => setTimeout(r, 800));
const spots = [ { v: [0, -4], cam: [0, 3.6, -12.2], look: [0, 1, 0.5] }, { v: [4, 20], cam: [-6, 5, 8], look: [4, 1, 24] }, { v: [-3, 60], cam: [6, 9, 40], look: [-2, 0, 70] } ];
for (let i = 0; i < spots.length; i++) {
  await page.evaluate((sp) => {
    const g = window.__gm.game; window.__gm.sandbox(); g.state = 'paused';
    document.querySelectorAll('.screen, [id^=screen-]').forEach((e) => e.classList.add('hidden'));
    document.getElementById('hud').classList.add('hidden'); const h = document.getElementById('gmh'); h && (h.style.display = 'none');
    g.vixen.pos.set(sp.v[0], 0, sp.v[1]); g.vixen.heading = 0; g.kailee.pos.set(sp.v[0] + 2, 0, sp.v[1] - 2.5);
    g.vixen.syncVisual(0.001, 0); g.kailee.syncVisual(0.001, 0); g.world.update(0.001, 5.0, g.vixen.pos);
    g.camera.position.set(...sp.cam); g.camera.fov = 62; g.camera.updateProjectionMatrix(); g.camera.lookAt(...sp.look);
  }, spots[i]);
  await new Promise((r) => setTimeout(r, 1500));
  await page.screenshot({ path: `/workspace/generation-mayhem/oct30_physics_1207/shots/look_${name}_${i}.png` });
}
console.log(errs.join('\n') || 'no errors');
await browser.close();
