// Soak: 90 s of simulated play with real colliders, enemies and waves; random steer / drift / brake. Reports errors, bounces, slams, position range.
import puppeteer from 'puppeteer-core';
const URL = process.argv[2] || 'http://127.0.0.1:4181/';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const page = await browser.newPage(); await page.setViewport({ width: 800, height: 450 });
const errs = []; page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); }); page.on('pageerror', (e) => errs.push(e.message));
await page.evaluateOnNewDocument(() => { window.__gmNoAutoQuality = true; window.__gmHold = true; });
await page.goto(URL, { waitUntil: 'load', timeout: 120000 });
await page.waitForFunction(() => window.__gm && window.__gm.ready, { timeout: 120000 });
await page.evaluate(() => document.getElementById('cold-open')?.click()); await new Promise((r) => setTimeout(r, 400));
await page.click('#btn-play'); await page.waitForFunction(() => window.__gm.state === 'playing');
const res = await page.evaluate(() => {
  const g = window.__gm.game, k = g.input.keys; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const stats = { minX: 1e9, maxX: -1e9, maxZ: -1e9, maxSpeed: 0, bounces: 0, slams: 0, hpMin: 1e9, states: new Set(), waves: 0, splash: 0, nan: false };
  const hp0 = g.vixen.hp; let key = '';
  for (let t = 0; t < 90 * 60; t++) {
    if (t % 45 === 0) { for (const c of ['KeyA', 'KeyD', 'KeyC', 'Space', 'KeyS', 'ShiftLeft']) k.delete(c); k.add('KeyW'); const r = rnd(); if (r < 0.3) k.add('KeyA'); else if (r < 0.6) k.add('KeyD'); if (rnd() < 0.35) k.add('KeyC'); if (rnd() < 0.1) k.add('Space'); if (rnd() < 0.2) k.add('ShiftLeft'); }
    if (g.state !== 'playing') { stats.states.add(g.state); break; }
    if (t % 200 === 0 && g.enemies.length === 0) g.input.press('KeyJ');
    g.update(1 / 60);
    const v = g.vixen; if (!isFinite(v.pos.x + v.pos.z + v.vel.x + v.vel.z)) { stats.nan = true; break; }
    stats.minX = Math.min(stats.minX, v.pos.x); stats.maxX = Math.max(stats.maxX, v.pos.x); stats.maxZ = Math.max(stats.maxZ, v.pos.z); stats.maxSpeed = Math.max(stats.maxSpeed, v.speed); stats.hpMin = Math.min(stats.hpMin, v.hp);
  }
  stats.bounces = g.sk.bounceCount; stats.slams = g.sk.slamCount; stats.wave = g.wave; stats.enemies = g.enemies.length; stats.state = g.state; stats.hp = g.vixen.hp; stats.time = g.time; stats.states = [...stats.states];
  return stats;
});
console.log(JSON.stringify(res)); console.log('errors', errs.length, errs.slice(0, 5)); await browser.close();
