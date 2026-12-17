// Dockyard port checks: same 6 spots as tools/dock_spots.gd (1024x576, allies/brutes parked, camera snapped, 45 ticks settle)
// + gameplay probes (skate, ollie/trick, light chain, heavy, block, lock-on, pause menu). Writes JSON + PNGs.
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const URL = process.argv[2] || 'http://127.0.0.1:4191/';
const OUT = process.argv[3] || '/workspace/web_parity_gm_1203/dock_spots/web';
fs.mkdirSync(OUT, { recursive: true });
const SPOTS = [['s1_spawn', [34, 0, -9.1], 0], ['s2_crane_yard', [36, 0, -22], 0], ['s3_container_street', [-20, 0, -13], 90], ['s4_kicker_gantry', [6, 0, -7], 90], ['s5_harbor_quay', [20, 0, -3], -90], ['s6_entrance_west', [-60, 0, -15], 90]];
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', protocolTimeout: 900000,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', `--window-size=${process.env.GM_W||1024},${process.env.GM_H||576}`, '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
await page.setViewport({ width: +(process.env.GM_W||1024), height: +(process.env.GM_H||576) });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text()); });
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
await page.evaluateOnNewDocument(() => { window.__gmNoAutoQuality = true; window.__gmHold = true; });
await page.goto(URL + '?gd=1', { waitUntil: 'load', timeout: 180000 });
await page.keyboard.press('Escape');
await page.waitForFunction(() => window.__gmd && window.__gmd.ready, { timeout: 300000, polling: 1000 });
const S = () => page.evaluate(() => window.__gmd.state());
const step = (n) => page.evaluate((n) => window.__gmd.step(n, false), n);
const res = { spots: [], checks: {} };
await step(3);
const only = process.env.ONLY || 'spots,play';
if (only.includes('spots')) {
  await page.evaluate(() => window.__gmd.park());
  for (const [name, p, yaw] of SPOTS) {
    await page.evaluate((p, yaw) => window.__gmd.teleport(p[0], p[1], p[2], yaw * Math.PI / 180), p, yaw);
    await step(44); await page.evaluate(() => window.__gmd.step(1, true));
    await page.screenshot({ path: `${OUT}/web_${name}.png` });
    const st = await S(); res.spots.push({ name, vixen: st.vixen.pos, cam: st.cam.pos }); console.log('spot', name, JSON.stringify(st.vixen.pos), JSON.stringify(st.cam.pos));
  }
}
if (only.includes('play')) {
  await page.evaluate(() => window.__gmd.reload()); await step(3);
  await page.evaluate(() => window.__gmd.park());
  await page.evaluate(() => window.__gmd.teleport(34, 0, -9.1, 0));
  const c = res.checks;
  await page.keyboard.down('KeyW'); await step(90); let st = await S(); c.skate_speed = st.vixen.speed; await page.keyboard.up('KeyW');
  await page.evaluate(() => window.__gmd.tap('jump')); await step(4); st = await S(); c.ollie_air = st.vixen.tstate === 1;
  await page.evaluate(() => window.__gmd.tap('trick')); await step(40); st = await S(); c.landed = st.vixen.grounded; c.sfx_after_trick = st.sfx;
  await step(30);
  for (let i = 0; i < 3; i++) { await page.evaluate(() => window.__gmd.tap('light_attack')); await step(14); st = await S(); (c.light_chain ??= []).push(st.vixen.attack); }
  await step(40); await page.evaluate(() => window.__gmd.tap('heavy_attack')); await step(20); st = await S(); c.heavy = st.vixen.attack;
  await step(40); await page.keyboard.down('KeyQ'); await step(5); st = await S(); c.block = st.vixen.blocking; await page.keyboard.up('KeyQ'); await step(2);
  // lock-on needs a hostile within 18 m: bring brute 0 next to Vixen
  await page.evaluate(() => { const g = window.__gmd.game; const b = g.brutes[0]; b.processing = true; b.pos.set(g.vixen.pos.x, g.vixen.pos.y, g.vixen.pos.z - 1.3); b.processing = false; });
  await page.evaluate(() => window.__gmd.tap('lock_on')); await step(3); st = await S(); c.lock_on = st.vixen.lock;
  await page.evaluate(() => window.__gmd.tap('light_attack')); await step(20); st = await S(); c.brute_hp_after_hit = st.brutes[0].hp;
  await page.evaluate(() => window.__gmd.tap('pause')); await page.evaluate(() => window.__gmd.step(1, true)); st = await S(); c.paused = st.paused;
  await page.screenshot({ path: `${OUT}/web_pause_menu.png` });
  c.pause_buttons = await page.evaluate(() => [...document.querySelectorAll('[data-n="PauseOverlay"] button')].map((b) => b.textContent));
  await page.evaluate(() => window.__gmd.resume());
  c.music_state = st.music; c.sfx = st.sfx;
  console.log('checks', JSON.stringify(c));
}
res.errors = errs;
fs.writeFileSync(`${OUT}/web_dock_results.json`, JSON.stringify(res, null, 1));
console.log('errors', errs.length, errs.slice(0, 20).join('\n'));
await browser.close();
