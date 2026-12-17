// Web side of the Godot skater-rules b6186aa (v002 war-rigs) + 21ed1ef (skid SFX) checks, plus Godot SkaterCalibration-style stills.
// Usage: node tests/v002_stills.mjs [url] [shotsDir] [headingDeg]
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

const HDG = +(process.argv[4] ?? 180) * Math.PI / 180;
fs.mkdirSync(SHOTS, { recursive: true });
// stills only: hide the DOM HUD so the frame matches the Godot calibration stills (render only)
await page.evaluate(() => { for (const el of document.body.children) if (el.tagName !== 'CANVAS' && !el.querySelector('canvas')) el.style.visibility = 'hidden'; });
const keys = ['vixen', 'payton', 'brianna', 'kailee'];
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : keys;
for (const k of ONLY) {
  await page.evaluate((k, keys, S, h) => { keys.forEach((o, i) => window.__gm.placeActor(o, o === k ? S.x : S.x - 6 + i * 4, o === k ? S.z : S.z - 45, o === k ? h : 0)); const g = window.__gm.game; g.vixen.vel.set(0, 0, 0); g.sk.reset(); }, k, keys, START, HDG);
  for (const [preset, clip, name] of [['front', null, 'front'], ['side', null, 'side'], ['wheel', null, 'wheel_closeup'], ['front', 'Lean_L', 'lean_l'], ['front', 'Drift_R', 'drift_r'], ['default', null, 'overview']]) {
    await page.evaluate((k, p, c) => window.__gm.frameRig(k, p, c || undefined), k, preset, clip);
    await new Promise((r) => setTimeout(r, 700));
    await page.screenshot({ path: `${SHOTS}/web_${k}_${name}.png` });
  }
}
console.log('errors', errs.length, errs.slice(0, 3).join(' | '), 'bad', bad.length);
await browser.close();
