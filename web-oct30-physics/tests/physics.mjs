import puppeteer from '/workspace/gm_wheelfix_1207/src/web/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';
const name = process.argv[2] || 'next';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--window-size=960,540'] });
const page = await browser.newPage();
await page.setViewport({ width: 960, height: 540 });
const errs = [];
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
await page.evaluateOnNewDocument(() => { window.__gmNoAutoQuality = true; });
await page.goto(`http://localhost:4310/${name}/`, { waitUntil: 'load', timeout: 120000 });
await page.waitForFunction(() => window.__gm && window.__gm.ready, { timeout: 180000 });
await page.evaluate(() => { const c = document.getElementById('cold-open'); c && c.remove(); document.getElementById('btn-play').click(); });
await new Promise((r) => setTimeout(r, 800));
const res = await page.evaluate(() => {
  const g = window.__gm.game, api = window.__gm, out = {}, K = g.input.keys;
  api.sandbox(); api.setInvuln(1e9); g.state = 'playing';
  const step = (n, keys = []) => { for (let i = 0; i < n; i++) { keys.forEach((k) => K.add(k)); g.update(1 / 60); } keys.forEach((k) => K.delete(k)); };
  const s = () => ({ x: +g.vixen.pos.x.toFixed(2), z: +g.vixen.pos.z.toFixed(2), speed: +g.vixen.speed.toFixed(2), heading: +g.vixen.heading.toFixed(3), fs: g.sk ? +g.sk.forwardSpeed.toFixed(2) : null, drifting: g.sk ? g.sk.isDrifting : null, whips: g.sk ? g.sk.whipCount : null, bounces: g.sk ? g.sk.bounceCount : null, drifts: g.sk ? g.sk.driftCount : null, charged: g.sk ? g.sk.driftCharged : null });
  api.teleport(0, -4); g.vixen.vel.set(0, 0, 0); g.vixen.heading = 0; g.sk && g.sk.reset();
  step(60, ['KeyW']); out.accel1s = s();
  api.teleport(0, -4); g.vixen.vel.set(0, 0, 0); g.vixen.heading = 0; g.sk && g.sk.reset();
  step(30, ['KeyW']); out.accelHalf = s();
  step(26, ['KeyW', 'KeyD', 'KeyC']); out.drifting = s();
  step(2, ['KeyW']); out.afterRelease = s();
  step(60, ['ShiftLeft']); out.braked1s = s();
  step(30, ['KeyD']); out.steerOnlyStopped = s();
  // tunnelling test: thinnest active wall, approach head-on at 18 m/s with dt 1/30
  const walls = g.world.colliders.filter((b) => b.active && b.h > 1.5 && (b.maxX - b.minX) > 2 && (b.maxZ - b.minZ) < 0.8 && b.minX < 0 && b.maxX > 0);
  out.wallCount = walls.length;
  if (walls.length) {
    const w = walls[0]; const cx = Math.max(w.minX + 0.6, Math.min(0, w.maxX - 0.6));
    out.wall = { minZ: w.minZ, maxZ: w.maxZ, minX: w.minX, maxX: w.maxX, h: w.h, cx };
    g.vixen.pos.set(cx, 0, w.minZ - 3); g.vixen.heading = 0; g.vixen.y = 0; g.vixen.vy = 0; g.vixen.grounded = true;
    let passed = false;
    for (let i = 0; i < 20; i++) { g.vixen.vel.set(0, 0, 18); g.vixen.heading = 0; if (g.sk) { g.sk.forwardSpeed = 18; } g.vixen.integrate(1 / 30, g.world.colliders); if (g.vixen.pos.z > w.maxZ) passed = true; }
    out.tunnel = { passedThrough: passed, endZ: +g.vixen.pos.z.toFixed(2) };
    // bounce: head-on into the wall at speed via the controller
    if (g.sk) { g.vixen.pos.set(cx, 0, w.minZ - 5); g.vixen.vel.set(0, 0, 14); g.vixen.heading = 0; g.sk.reset(); const b0 = g.sk.bounceCount; step(30, ['KeyW']); out.bounce = { bounces: g.sk.bounceCount - b0, z: +g.vixen.pos.z.toFixed(2), wallMinZ: w.minZ }; }
  }
  { const box = { minX: -3, maxX: 3, minZ: 20, maxZ: 20.15, h: 3, active: true }; let passed = false;
    g.vixen.pos.set(0, 0, 17); g.vixen.y = 0; g.vixen.vy = 0; g.vixen.grounded = true;
    for (let i = 0; i < 12; i++) { g.vixen.vel.set(0, 0, 18); g.vixen.integrate(1 / 30, [box]); if (g.vixen.pos.z > box.maxZ) passed = true; }
    out.thinWall15cm_at18ms = { passedThrough: passed, endZ: +g.vixen.pos.z.toFixed(2) }; }
  // fall / respawn safety
  if (g.gmSafety) { g.vixen.pos.set(NaN, 0, NaN); step(2); out.nanRespawn = s(); g.vixen.pos.set(0, 0, 400); step(2); out.oobRespawn = s(); }
  // light pool: scene light count stays constant across spawns and deaths
  const lights = () => { let n = 0; g.scene.traverseVisible((o) => { if (o.isLight) n++; }); return n; };
  out.lights0 = lights(); api.spawn('v', 2, 6); api.spawn('e', -2, 6); api.spawn('v', 0, 8); step(10); out.lights3 = lights(); api.killAll(); step(120); out.lightsAfterDeaths = lights();
  return out;
});
console.log(JSON.stringify(res, null, 1));
console.log(errs.join('\n') || 'no errors');
await browser.close();
