// Web side of the Godot skater-rules b6186aa (v002 war-rigs) + 21ed1ef (skid SFX) checks, plus Godot SkaterCalibration-style stills.
// Usage: node tests/v002_parity.mjs [url] [shotsDir]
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
// the Godot cold open ends in startDock(), which would reset the legacy game mid-test: detach it without finishing it
await page.evaluate(() => { document.getElementById('cold-open') && (document.querySelector('#cold-open video').pause(), document.getElementById('cold-open').parentElement.remove()); });
await new Promise((r) => setTimeout(r, 500));
await page.evaluate(() => { window.__gm.startLegacy(); });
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

// ---- R1 rigs hung: 4 x v002, 2 shipped wheels each, neon colours from the mesh
const rigs = await page.evaluate(() => window.__gm.rigs());
out.push('rigs: ' + JSON.stringify(rigs.map((r) => ({ key: r.key, wheels: r.wheels, radius: +r.radius.toFixed(4), neon: r.neon }))));
check(rigs.length === 4, `R1 four v002 rigs hung with a SkaterWheelDriver (${rigs.map((r) => r.key).join(',')})`);
check(rigs.every((r) => r.wheels === 2), 'R1 every rig adopted Wheel_L + Wheel_R');
const NEON = { vixen: '#ff2d92', brianna: '#ff2d92', payton: '#ff007f', kailee: '#3aedff' };
for (const r of rigs) check(r.neon.every((c) => c === NEON[r.key]), `R1 ${r.key} Mat_Wheel_Neon colour ${r.neon.join('/')} = shipped ${NEON[r.key]}`);
const logs = await page.evaluate(() => performance.now());
void logs;
// ---- R2 tire on the floor at rest (ground lock), 1.80 m rig
await reset(0, -100, 0); await sim(30);
let rv = (await page.evaluate(() => window.__gm.rigs())).find((r) => r.key === 'vixen');
check(rv && rv.lows.every((l) => Math.abs(l) < 0.01), `R2 Vixen tire contact on the floor at rest (lows ${rv?.lows.map((l) => l.toFixed(4)).join(', ')} m)`);
const GODOT = { vixen: { r: 0.3749, slots: { wheel_neon: 2, kept_original: 20, Mat_Armor_Matte: 6 } }, payton: { r: 0.3654, slots: { wheel_neon: 2, kept_original: 8, Mat_Armor_Matte: 17 } },
  brianna: { r: 0.3864, slots: { wheel_neon: 2, kept_original: 29, Mat_Armor_Matte: 14 } }, kailee: { r: 0.2373, slots: { wheel_neon: 2, kept_original: 41, Mat_Armor_Matte: 30 } } }; // Godot calibration_report_v002_*.txt
const rigs2 = await page.evaluate(() => window.__gm.rigs());
for (const r of rigs2) {
  const gd = GODOT[r.key];
  check(Math.abs(r.radius - gd.r) < 0.0006, `R2 ${r.key} measured tire radius ${r.radius.toFixed(4)} m = Godot ${gd.r} (1.80 m rig, scale ${r.scale.toFixed(4)})`);
  check(JSON.stringify(Object.entries(r.slots).sort()) === JSON.stringify(Object.entries(gd.slots).sort()), `R2 ${r.key} material slots ${JSON.stringify(r.slots)} = Godot ${JSON.stringify(gd.slots)}`);
}
// ---- R3 wheel spin follows forward speed / radius, top of the tire moves forward
await K('KeyW', true); await sim(60);
const spin = await page.evaluate(() => { const g = window.__gm.game, d = g.wheelDrivers.find((x) => x.key === "vixen").d, w = d.pivots[0]; // wheel fix 1207: the pivot spins, the wheel inside keeps its baked rotation
  const q0 = w.quaternion.clone(); g.update(1 / 60); const q1 = w.quaternion.clone(); const ang = 2 * Math.acos(Math.min(1, Math.abs(q0.dot(q1))));
  return { ang, fs: d.lastForwardSpeed, r: d.wheelRadius }; });
check(Math.abs(spin.ang - spin.fs / spin.r / 60) < 0.02, `R3 wheel spin per tick ${spin.ang.toFixed(4)} rad = fs/r*dt ${(spin.fs / spin.r / 60).toFixed(4)} (fs ${spin.fs.toFixed(2)}, r ${spin.r.toFixed(3)})`);
await K('KeyW', false);
// ---- R4 lean poses: hard carve -> Lean_R / Lean_L, drift -> Drift_*
await reset(0, -100, 0); await K('KeyW', true); await sim(60); await K('KeyD', true); await sim(12);
rv = (await page.evaluate(() => window.__gm.rigs())).find((r) => r.key === 'vixen');
check(rv.state === 'Lean_R', `R4 steer right at speed holds Lean_R (${rv.state})`);
await K('KeyC', true); await sim(6);
rv = (await page.evaluate(() => window.__gm.rigs())).find((r) => r.key === 'vixen');
check(rv.state === 'Drift_R', `R4 power-slide right holds Drift_R (${rv.state})`);
check(Math.abs(rv.roll) <= 0.062 * 1.3 + 1e-4, `R4 drift lean cap 0.062 x 1.3 = 0.0806 rad (roll ${rv.roll.toFixed(4)})`);
check(rv.wheelCorr <= 0.04 + 1e-6 && rv.rigCorr <= 0.1 + 1e-6, `R4 ground-lock corrections within caps (rig ${rv.rigCorr.toFixed(3)} <= 0.1, wheel ${rv.wheelCorr.toFixed(3)} <= 0.04)`);
await K('KeyC', false); await K('KeyD', false); await sim(30);
rv = (await page.evaluate(() => window.__gm.rigs())).find((r) => r.key === 'vixen');
check(rv.state === 'Locomotion_Fwd', `R4 straight roll back to Locomotion_Fwd (${rv.state})`);
// ---- T11 skid SFX (Godot _test_skid_sfx analogue)
const pure = await page.evaluate(() => { const g = window.__gm.game; void g; return null; });
void pure;
await reset(0, -100, 0); await K('KeyW', true); await sim(55);
let sk = await page.evaluate(() => window.__gm.skid());
const sp = await page.evaluate(() => window.__gm.skate());
check(sk.ready, 'T11 drop-in loop stream decoded (audio/gm_skid_loop.ogg)');
check(sk.starts === 0 && !sk.playing, `T11 straight roll at ${sp.fs.toFixed(2)} m/s does not start the skid loop (count ${sk.starts})`);
await K('KeyW', false); await K('Space', true); await sim(3);
sk = await page.evaluate(() => window.__gm.skid());
check(sk.starts === 1 && sk.playing, `T11 hard brake starts the skid loop once (count ${sk.starts})`);
check(sk.chirps === 1, `T11 hard brake fires one chirp (count ${sk.chirps})`);
await sim(60); await K('Space', false); await sim(20);
sk = await page.evaluate(() => window.__gm.skid());
check(!sk.playing && sk.starts === 1, `T11 skid loop fades out after the stop (playing ${sk.playing}, count ${sk.starts})`);
check(errs.length === 0, `no console errors (${errs.length}) ${errs.slice(0, 3).join(' | ')}`);
check(bad.length === 0, `no HTTP >= 400 (${bad.length}) ${bad.slice(0, 3).join(' | ')}`);
// ---- stills
if (SHOTS) {
  fs.mkdirSync(SHOTS, { recursive: true });
  await K('KeyW', false); await page.evaluate(() => window.__rel());
  const keys = ['vixen', 'payton', 'brianna', 'kailee'];
  for (const k of keys) {
    await page.evaluate((k, keys, S) => { keys.forEach((o, i) => window.__gm.placeActor(o, o === k ? S.x : S.x - 6 + i * 4, o === k ? S.z : S.z - 45, o === k ? Math.PI : 0)); const g = window.__gm.game; g.vixen.vel.set(0, 0, 0); g.sk.reset(); }, k, keys, START);
    for (const [preset, clip, name] of [['front', null, 'front'], ['side', null, 'side'], ['wheel', null, 'wheel_closeup'], ['front', 'Lean_L', 'lean_l'], ['front', 'Drift_R', 'drift_r'], ['default', null, 'overview']]) {
      await page.evaluate((k, p, c) => window.__gm.frameRig(k, p, c || undefined), k, preset, clip);
      await new Promise((r) => setTimeout(r, 700));
      await page.screenshot({ path: `${SHOTS}/web_${k}_${name}.png` });
    }
  }
}
console.log(out.join('\n'));
console.log(`TOTAL pass=${pass} fail=${fail}`);
if (warns.length) console.log('console warnings:', warns.length, warns.slice(0, 5).join(' | '));
await browser.close();
process.exit(fail ? 1 : 0);
