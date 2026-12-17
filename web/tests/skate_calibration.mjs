// Headless web equivalent of Godot tools/skater_calibration_runner.gd (tests T1-T10 analogues). Deterministic: __gmHold + __gm.sim(n, 1/60).
// Usage: node tests/skate_calibration.mjs [url]
import puppeteer from 'puppeteer-core';
const URL = process.argv[2] || 'http://127.0.0.1:4181/';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
await page.setViewport({ width: 960, height: 540 });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
await page.evaluateOnNewDocument(() => { window.__gmNoAutoQuality = true; window.__gmHold = true; });
await page.goto(URL, { waitUntil: 'load', timeout: 120000 });
await page.waitForFunction(() => window.__gm && window.__gm.ready, { timeout: 120000 });
// the Godot cold open ends in startDock(), which would reset the legacy game mid-test: detach it without finishing it
await page.evaluate(() => { document.getElementById('cold-open') && (document.querySelector('#cold-open video').pause(), document.getElementById('cold-open').parentElement.remove()); });
await new Promise((r) => setTimeout(r, 500));
await page.evaluate(() => { window.__gm.startLegacy(); });
await page.waitForFunction(() => window.__gm.state === 'playing', { timeout: 60000 });
// open flat stage: no enemies, no colliders, huge intro timer
await page.evaluate(() => {
  const g = window.__gm.game; window.__gm.sandbox();
  g.__realColliders = g.world.colliders; g.world.colliders = [];
  g.p.invuln = 1e9; g.vixen.hp = 1e9;
  g.__pause = () => {};
  window.__K = (c, on) => { const k = g.input.keys; on ? k.add(c) : k.delete(c); };
  window.__rel = () => { for (const c of ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'Space', 'KeyC', 'ShiftLeft']) g.input.keys.delete(c); };
  window.__reset = (x = 0, z = 0, hdgDeg = 0) => { window.__rel(); const v = g.vixen; v.pos.set(x, 0, z); v.vel.set(0, 0, 0); v.y = 0; v.vy = 0; v.grounded = true; v.heading = hdgDeg * Math.PI / 180; g.sk.reset(); g.p.fwdSpeed = 0; g.slowT = 0; g.sk.bounceCount = 0; g.sk.slamCount = 0; g.dvfx.screechStartCount = 0; g.dvfx.whipFxCount = 0; g.skRoll = 0; g.enemies.length = 0; };
});
let pass = 0, fail = 0;
const out = [];
const check = (ok, what) => { ok ? pass++ : fail++; out.push((ok ? 'PASS  ' : 'FAIL  ') + what); };
const sim = (n) => page.evaluate((n) => window.__gm.sim(n, 1 / 60), n);
const S = () => page.evaluate(() => window.__gm.skate());
const K = (c, on) => page.evaluate((c, on) => window.__K(c, on), c, on);
const reset = (x, z, h) => page.evaluate((x, z, h) => window.__reset(x, z, h), x ?? 0, z ?? 0, h ?? 0);

// T1: accelerate to 15 m/s, brake: 15 m/s stops in 0.34 s / 2.56 m, no lateral drift, no creep
await reset(0, -100, 0); await K('KeyW', true);
await sim(120); let s = await S();
check(Math.abs(s.fs - 15) < 0.05, `T1 top speed 15.0 m/s (${s.fs.toFixed(3)})`);
await K('KeyW', false); await K('Space', true);
const p0 = { x: s.x, z: s.z }; let t = 0;
for (let i = 0; i < 120; i++) { await sim(1); t += 1 / 60; s = await S(); if (s.speed < 0.01) break; }
const dist = Math.hypot(s.x - p0.x, s.z - p0.z);
out.push(`T1: stop distance ${dist.toFixed(3)} m in ${t.toFixed(3)} s (theory 2.56 m / 0.34 s); lateral ${(Math.abs(s.x - p0.x)).toFixed(4)} m`);
check(dist >= 2.4 && dist <= 3.0, `T1 stop distance 2.4-3.0 m (${dist.toFixed(3)})`);
check(t >= 0.30 && t <= 0.42, `T1 stop time ~0.35 s (${t.toFixed(3)})`);
check(Math.abs(s.x - p0.x) < 0.01, `T1 zero lateral drift (${Math.abs(s.x - p0.x).toFixed(4)})`);
await sim(60); const s1b = await S(); check(Math.hypot(s1b.x - s.x, s1b.z - s.z) < 0.001, 'T1 no creep 1 s after stopping');
// T1b: acceleration 0 -> 15 at 16 m/s^2 takes 0.94 s
await reset(0, -100, 0); await K('KeyW', true); await sim(30); s = await S();
check(Math.abs(s.fs - 8) < 0.2, `T1b acceleration 16 m/s^2: 0.5 s -> 8 m/s (${s.fs.toFixed(2)})`);
// T1c: sprint
await K('ShiftLeft', true); await sim(120); s = await S(); check(Math.abs(s.fs - 18) < 0.1, `T1c fast gear 15 x 1.2 = 18 m/s (${s.fs.toFixed(2)})`);
await K('ShiftLeft', false);
// T1d: reverse
await reset(0, -100, 0); await K('KeyS', true); await sim(90); s = await S(); check(Math.abs(s.fs + 6.5) < 0.05, `T1d reverse speed -6.5 m/s (${s.fs.toFixed(2)})`);
// T2: coast drag 4 m/s^2 + stop snap
await reset(0, -100, 0); await page.evaluate(() => { const v = window.__gm.game.vixen; v.vel.set(0, 0, 15); }); await sim(2); const c0 = (await S()).speed; await sim(60); const c1 = (await S()).speed;
check(Math.abs((c0 - c1) - 4.0) < 0.35, `T2 coast drag ~4.0 m/s^2 (lost ${(c0 - c1).toFixed(2)} in 1 s)`);
await reset(0, -100, 0); await page.evaluate(() => window.__gm.game.vixen.vel.set(0, 0, 1.5)); let minNZ = 99, snapped = false;
for (let i = 0; i < 120; i++) { await sim(1); const q = await S(); if (q.speed > 1e-4) minNZ = Math.min(minNZ, q.speed); else snapped = true; }
check(snapped && minNZ > 0.3, `T2 stop snap: no creeping tail (lowest non-zero speed ${minNZ.toFixed(3)} m/s)`);
// T3: lateral grip kills sideways velocity
await reset(0, -100, 0); await page.evaluate(() => window.__gm.game.vixen.vel.set(-6, 0, 0)); await sim(30); s = await S();
check(Math.abs(s.ls) < 0.01 && s.speed < 0.01, `T3 sideways 6 m/s killed by wheel grip in 0.5 s (${s.speed.toFixed(4)})`);
// T4: steering is relative to heading: A turns left at 3.2 rad/s
await reset(0, -100, 0); await K('KeyW', true); await K('KeyA', true); await sim(30); s = await S();
check(Math.abs(s.heading - 3.2 * 0.5) < 0.02, `T4 steer rate 3.2 rad/s (heading ${s.heading.toFixed(3)} after 0.5 s, expect 1.600)`);
// T5: drift: needs fs >= 6.5, steer, C held; whip release after >= 0.35 s with throttle
await reset(0, -100, 0); await K('KeyW', true); await sim(60); await K('KeyC', true); await K('KeyD', true); await sim(5); s = await S();
check(s.drifting, `T5 drift starts at ${s.fs.toFixed(1)} m/s with C + steer`); check(s.screechStarts >= 1, `T5 DriftVFX screech start fired (${s.screechStarts})`);
await sim(18); s = await S(); check(s.charged, `T5 charged after 0.35 s (t=${s.driftTime.toFixed(2)})`);
check(s.screeching, 'T5 screech loop playing (WebAudio source live)');
const fsBefore = s.fs; await K('KeyC', false); await sim(1); s = await S();
check(s.whipFx === 1 && s.fs > fsBefore + 2.5, `T5 derby whip release: fs ${fsBefore.toFixed(2)} -> ${s.fs.toFixed(2)} (+3.5 minus drag), whip fx ${s.whipFx}`);
check(s.fovKick > 5 && s.fovKick <= 6.5, `T5 whip FOV kick 6.5 (${s.fovKick.toFixed(2)})`);
await sim(60); s = await S(); check(s.fovKick === 0, 'T5 FOV kick recovered'); 
// T5b: short tap = no whip
await reset(0, -100, 0); await K('KeyW', true); await sim(60); await K('KeyC', true); await K('KeyD', true); await sim(8); await K('KeyC', false); await sim(2); s = await S();
check(s.whipFx === 0, 'T5b release before 0.35 s pays no whip');
// T5c: brake cancels drift with instant grip
await reset(0, -100, 0); await K('KeyW', true); await sim(60); await K('KeyC', true); await K('KeyD', true); await sim(10); await K('Space', true); await sim(1); s = await S();
check(!s.drifting && Math.abs(s.grip - 20) < 0.001, `T5c brake cancels drift, grip back to 20 (${s.grip})`);
// T5d: no drift under 6.5 m/s
await reset(0, -100, 0); await K('KeyW', true); await sim(15); await K('KeyC', true); await K('KeyD', true); await sim(3); s = await S();
check(!s.drifting, `T5d no drift below 6.5 m/s (fs ${s.fs.toFixed(2)})`);
// T6: hairpin: drift through ~176 deg, whip out, keep momentum
await reset(0, -100, 0); await K('KeyW', true); await sim(60); await K('KeyC', true); await K('KeyD', true);
let hd = 0; for (let i = 0; i < 300; i++) { await sim(1); s = await S(); hd = Math.abs(s.heading) * 180 / Math.PI; if (hd >= 176) break; }
await K('KeyC', false); await sim(2); s = await S();
out.push(`T6: hairpin released at ${hd.toFixed(1)} deg, exit speed ${s.speed.toFixed(2)} m/s (Godot: 15.8 m/s @177 deg)`);
check(s.speed > 12, `T6 hairpin keeps momentum (exit ${s.speed.toFixed(2)} m/s)`);
// T7: wall bounce + glancing slide. Wall (box) across the lane at z = -60..-59, skater drives +Z into it
const wall = () => page.evaluate(() => { const g = window.__gm.game; g.world.colliders = [{ minX: -40, maxX: 40, minZ: -60, maxZ: -59, h: 5, active: true }]; });
await wall(); await reset(0, -90, 0); await K('KeyW', true);
let before = null;
for (let i = 0; i < 400; i++) { s = await S(); if (s.bounces > 0) break; before = s; await sim(1); }
s = await S();
check(s.bounces === 1, `T7 head-on 15 m/s hit bounces once (bounces ${s.bounces}; pre-hit fs ${before ? before.fs.toFixed(2) : '?'})`);
await K('KeyW', false); await sim(1); s = await S(); out.push(`T7: fs right after bounce ${s.fs.toFixed(2)} m/s (impact 15 -> rebound ${(-0.35 * 15).toFixed(2)} along the normal, minus 1 tick of coast)`);
check(s.fs < -4.5 && s.fs > -5.6, `T7 rebound = -restitution 0.35 x 15 = -5.25 m/s (${s.fs.toFixed(2)})`);
await reset(-30, -62.5, 0); await page.evaluate(() => { const v = window.__gm.game.vixen; v.heading = 1.3; v.vel.set(Math.sin(1.3) * 12, 0, Math.cos(1.3) * 12); });
await K('KeyW', true); await sim(60); s = await S(); check(s.bounces === 0, `T7b glancing hit (normal speed ~4 < 6 and cos 0.27 < 0.4) slides, no bounce (bounces ${s.bounces})`);
await K('KeyW', false);
// T8: whip slam: charged whip then wall hit >= 10 m/s within 2.5 s -> hit-stop slow-mo + shake 0.6/0.25
await wall(); await reset(0, -80, 0); await K('KeyW', true); await sim(60); await K('KeyC', true); await K('KeyD', true); await sim(24); await K('KeyD', false); await K('KeyC', false); await sim(1);
s = await S(); out.push(`T8: whip fired (fx ${s.whipFx}), heading ${s.heading.toFixed(2)} rad, fs ${s.fs.toFixed(1)}`);
check(s.whipFx === 1, 'T8 charged whip paid out');
await page.evaluate(() => { const g = window.__gm.game; const v = g.vixen; v.heading = 0; v.pos.set(0, 0, -70); v.vel.set(0, 0, 18); g.sk.lateralSpeed = 0; });
let slam = false; for (let i = 0; i < 120; i++) { await sim(1); s = await S(); if (s.slams > 0) { slam = true; break; } }
check(slam, `T8 whip slam registered (slams ${s.slams})`); check(s.slowT > 0 && s.slowT <= 0.12, `T8 hit-stop ${s.slowT.toFixed(3)} s requested (0.085 s, time scale 0.05)`); check(Math.abs(s.shake - 0.6) < 1e-6, `T8 camera shake strength 0.6 (${s.shake})`);
// T9: lean cap
await reset(0, -100, 0); await page.evaluate(() => { window.__gm.game.world.colliders = []; }); await K('KeyW', true); await sim(60); await K('KeyD', true); await sim(60); s = await S();
check(Math.abs(s.roll) <= 0.062 + 1e-6 && Math.abs(s.roll) > 0.01, `T9 carve lean capped at 0.062 rad (${s.roll.toFixed(4)})`);
await K('KeyC', true); let mx = 0, dr = false; for (let i = 0; i < 60; i++) { await sim(1); s = await S(); mx = Math.max(mx, Math.abs(s.roll)); dr = dr || s.drifting; } check(dr && mx <= 0.0806 + 1e-4, `T9 drift lean peak ${mx.toFixed(4)} <= 0.0806 rad (0.062 x 1.3) (drifted: ${dr})`);
check(errs.length === 0, `no console errors (${errs.length}) ${errs.slice(0, 3).join(' | ')}`);
console.log(out.join('\n')); console.log(`SKATE_CALIB_RESULT ${fail === 0 ? 'PASS' : 'FAIL'}  ${pass} pass / ${fail} fail`);
await browser.close(); process.exit(fail === 0 ? 0 : 1);
