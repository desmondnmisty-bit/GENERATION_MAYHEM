// Web side of the Godot skater-rules b6186aa (v002 war-rigs) + 21ed1ef (skid SFX) checks, plus Godot SkaterCalibration-style stills.
// Usage: node tests/glide.mjs [url]   (SkaterGlide: wheels planted, no stepping; Godot twin = skater_glide.gd)
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const URL = process.argv[2] || 'http://127.0.0.1:4191/';
const SHOTS = process.argv[3] || '';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
await page.setViewport({ width: 1024, height: 576 });
const errs = [], warns = [], bad = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); if (m.type() === 'warning') warns.push(m.text()); });
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
page.on('response', (r) => { if (r.status() >= 400) bad.push(r.status() + ' ' + r.url()); });
await page.evaluateOnNewDocument(() => { window.__gmNoAutoQuality = true; window.__gmHold = true; });
await page.goto(URL, { waitUntil: 'load', timeout: 180000 });
await page.waitForFunction(() => window.__gm && window.__gm.ready, { timeout: 180000 });
await page.evaluate(() => document.getElementById('cold-open')?.click());
await new Promise((r) => setTimeout(r, 500));
await page.click('#btn-play');
await page.waitForFunction(() => window.__gm.state === 'playing', { timeout: 60000 });
await page.waitForFunction(() => window.__gm.rigs().length >= 4, { timeout: 120000 }).catch(() => {});
let pass = 0, fail = 0; const out = [];
const check = (ok, what) => { ok ? pass++ : fail++; out.push((ok ? 'PASS  ' : 'FAIL  ') + what); };
const sim = (n) => page.evaluate((n) => window.__gm.sim(n, 1 / 60), n);
const START = await page.evaluate(() => window.__gm.actorOf('vixen'));
await page.evaluate(() => {
  const g = window.__gm.game; window.__gm.sandbox();
  g.__realColliders = g.world.colliders; g.world.colliders = [];
  g.p.invuln = 1e9; g.vixen.hp = 1e9;
  window.__K = (c, on) => { const k = g.input.keys; on ? k.add(c) : k.delete(c); };
  window.__rel = () => { for (const c of ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'Space', 'KeyC', 'ShiftLeft']) g.input.keys.delete(c); };
  window.__reset = (x = 0, z = 0, hdgDeg = 0) => { window.__rel(); const v = g.vixen; v.pos.set(x, 0, z); v.vel.set(0, 0, 0); v.y = 0; v.vy = 0; v.grounded = true; v.heading = hdgDeg * Math.PI / 180; g.sk.reset(); g.dvfx.reset(); g.p.fwdSpeed = 0; g.slowT = 0; g.skRoll = 0; g.enemies.length = 0; g.dvfx.screechStartCount = 0; g.dvfx.chirpCount = 0; };
});
const K = (c, on) => page.evaluate((c, on) => window.__K(c, on), c, on);
const reset = (x, z, h) => page.evaluate((x, z, h) => window.__reset(x, z, h), x ?? 0, z ?? -100, h ?? 0);

for (const k of ['vixen', 'payton', 'brianna', 'kailee']) {
  const gt = await page.evaluate((k) => window.__gm.gait(k), k);
  if (!gt) { check(false, `${k} gait probe`); continue; }
  const idle = gt.Idle_Skate.glide; const iy = (idle.Ly[0] + idle.Ry[0]) / 2;
  out.push(`${k} shipped: ` + ['Locomotion_Fwd', 'Lean_L', 'Drift_R'].map((n) => { const o = gt[n].orig; return `${n} L y ${o.Ly.map((v) => v.toFixed(3)).join('..')} z ${o.Lz.map((v) => v.toFixed(3)).join('..')} R y ${o.Ry.map((v) => v.toFixed(3)).join('..')}`; }).join(' | '));
  for (const n of ['Locomotion_Fwd', 'Lean_L', 'Lean_R', 'Drift_L', 'Drift_R']) {
    const c = gt[n]; if (!c) { check(false, `${k} ${n} present`); continue; }
    const lift = Math.max(c.glide.Ly[1] - idle.Ly[0], c.glide.Ry[1] - idle.Ry[0]);
    const swing = Math.max(c.glide.Lz[1] - c.glide.Lz[0], c.glide.Rz[1] - c.glide.Rz[0]);
    const shippedLift = Math.max(c.orig.Ly[1] - idle.Ly[0], c.orig.Ry[1] - idle.Ry[0]);
    check(c.filtered && lift < 0.005 && swing < 0.005, `${k} ${n}: wheels planted (lift ${(lift * 100).toFixed(2)} cm, fore/aft ${(swing * 100).toFixed(2)} cm; shipped clip lifted ${(shippedLift * 100).toFixed(1)} cm)`);
    check(c.headDiff < 0.002, `${k} ${n}: upper body keeps the clip (head moved ${(c.headDiff * 1000).toFixed(2)} mm vs shipped)`);
  }
  void iy;
}
check(errs.length === 0, `no console errors (${errs.length}) ${errs.slice(0, 3).join(' | ')}`);
console.log(out.join('\n'));
console.log(`TOTAL pass=${pass} fail=${fail}`);
await browser.close();
process.exit(fail ? 1 : 0);
