// Misty 12-13 follow-ups on the web build: (1) pause menu matches Godot, (2) Kailee chaos gain back to 1/220,
// (3) SONIC SCREAM swats every enemy shot inside 7.5 m. node tests/gd_followups.mjs <url> <outdir> <dockyard|hyperdrive>
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const URL = process.argv[2] || 'http://127.0.0.1:4191/';
const OUT = process.argv[3] || '/tmp/gm_fu_web';
const LEVEL = process.argv[4] || 'dockyard';
fs.mkdirSync(OUT, { recursive: true });
const W = 1280, H = 720;
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', protocolTimeout: 900000,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--window-size=' + W + ',' + H, '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage(); await page.setViewport({ width: W, height: H });
const errs = []; page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); }); page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
await page.evaluateOnNewDocument(() => { window.__gmNoAutoQuality = true; window.__gmHold = true; });
await page.goto(URL + '?gd=1' + (LEVEL === 'hyperdrive' ? '&level=hyperdrive' : ''), { waitUntil: 'load', timeout: 180000 });
await page.keyboard.press('Escape');
await page.waitForFunction(() => window.__gmd && window.__gmd.ready, { timeout: 300000, polling: 1000 });
let pass = 0, fail = 0; const res = [];
const check = (what, ok, detail = '') => { (ok ? pass++ : fail++); res.push({ what, ok, detail }); console.log((ok ? 'PASS  ' : 'FAIL  ') + what + (detail ? '  - ' + detail : '')); };
const step = (n, r = false) => page.evaluate((n, r) => window.__gmd.step(n, r), n, r);
const shot = async (n) => { await step(1, true); await page.screenshot({ path: OUT + '/web_' + LEVEL + '_' + n + '.jpg', type: 'jpeg', quality: 85 }); };
await step(120);
// ---- (2) Kailee gain
const g = await page.evaluate(() => {
  const G = window.__gmd.game, c = G.chaos, by = (n) => G.allies.find((a) => a.name === n);
  const k = by('Kailee'), b = by('Brianna'), out = {};
  c.current = 0; c.reportDamage(k.health, 22); out.kailee22 = c.current;
  c.current = 0; c.reportDamage(b.health, 10); out.brianna10 = c.current;
  c.current = 0; c.surge(0, b.body); out.cfg = { kailee: c.kaileeGain, hit: c.daughterHitGain, down: c.daughterDownGain };
  c.current = 0; return out;
});
check('Kailee takes 22 -> 0.1 (1/220 per HP)', Math.abs(g.kailee22 - 0.1) < 1e-9, String(g.kailee22));
check('Brianna takes 10 -> 0.16 (1.6/100 per HP)', Math.abs(g.brianna10 - 0.16) < 1e-9, String(g.brianna10));
const dn = await page.evaluate(() => { const G = window.__gmd.game, c = G.chaos; const k = G.allies.find((a) => a.name === 'Kailee'), b = G.allies.find((a) => a.name === 'Brianna'); const o = {}; c.current = 0; window.__gmd.emit('fighter_downed', k.health); o.k = c.current; c.current = 0; window.__gmd.emit('fighter_downed', b.health); o.b = c.current; c.current = 0; return o; });
check('Kailee going down adds no chaos', dn.k === 0, String(dn.k));
check('Brianna going down adds 20/100', Math.abs(dn.b - 0.2) < 1e-9, String(dn.b));
// ---- (3) scream swat
await page.evaluate(() => { window.__gmd.game.dcKit.screamCd = 0; });
const sp = await page.evaluate(() => [window.__gmd.spawnEnemyShot(4, 0), window.__gmd.spawnEnemyShot(0, 6.5), window.__gmd.spawnEnemyShot(-3, -4), window.__gmd.spawnEnemyShot(0, -14)]);
check('enemy shots are flagged hostile', sp.every(Boolean), JSON.stringify(sp));
await shot('1_before_scream');
const b4 = await page.evaluate(() => window.__gmd.game.dcKit.shotsSwatted);
await page.evaluate(() => window.__gmd.tap('sonic_scream')); await step(4);
await shot('2_after_scream');
const af = await page.evaluate(() => ({ n: window.__gmd.game.dcKit.shotsSwatted, r: window.__gmd.game.dcKit.screamSwatRadius, screams: window.__gmd.game.dcKit.screams }));
check('SONIC SCREAM fired, swat radius 7.5 m', af.screams >= 1 && af.r === 7.5, JSON.stringify(af));
check('shots inside the radius destroyed (any direction), 14 m shot left alone', af.n - b4 === 3, 'swatted ' + (af.n - b4) + ' of 3');
// ---- (1) pause menu
await page.keyboard.press('Escape'); await step(2, true); await new Promise((r) => setTimeout(r, 300));
const pm = await page.evaluate(() => { const o = document.querySelector('[data-n="PauseOverlay"]'); return o ? [...o.querySelectorAll('[data-n^="Btn_"]')].map((b) => b.textContent.trim()) : null; });
check('pause menu buttons RESUME / CONTROLS / LEVEL: DOCKYARD / LEVEL: HYPERDRIVE / QUIT TO MENU', JSON.stringify(pm) === JSON.stringify(['RESUME', 'CONTROLS', 'LEVEL: DOCKYARD', 'LEVEL: HYPERDRIVE', 'QUIT TO MENU']), JSON.stringify(pm));
check('game is paused', await page.evaluate(() => window.__gmd.game.paused));
await shot('3_pause_menu');
await page.evaluate(() => [...document.querySelectorAll('[data-n="PauseOverlay"] [data-n^="Btn_"]')].find((b) => b.textContent.trim() === 'CONTROLS').click());
await new Promise((r) => setTimeout(r, 400));
const rm = await page.evaluate(() => { const o = document.querySelector('[data-n="ControlsRemap"]'); if (!o) return null; const bs = [...o.querySelectorAll('[data-n^="Btn_"]')].map((b) => b.textContent.trim()); return { rows: bs.filter((t) => t !== 'RESET ALL' && t !== 'DONE').length, footer: bs.filter((t) => t === 'RESET ALL' || t === 'DONE') }; });
check('CONTROLS opens the remap overlay: 32 rows + RESET ALL / DONE', !!rm && rm.rows === 32 && rm.footer.join() === 'RESET ALL,DONE', JSON.stringify(rm));
await shot('4_controls_remap');
await page.evaluate(() => [...document.querySelectorAll('[data-n="ControlsRemap"] [data-n^="Btn_"]')].find((b) => b.textContent.trim() === 'DONE').click());
await new Promise((r) => setTimeout(r, 300));
check('DONE closes the remap overlay back to the pause menu', await page.evaluate(() => !document.querySelector('[data-n="ControlsRemap"]') && !!document.querySelector('[data-n="PauseOverlay"]')));
await page.keyboard.press('Escape'); await step(2, true); await new Promise((r) => setTimeout(r, 300));
check('Esc resumes', await page.evaluate(() => !window.__gmd.game.paused && !document.querySelector('[data-n="PauseOverlay"]')));
check('no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
fs.writeFileSync(OUT + '/followups_' + LEVEL + '.json', JSON.stringify({ level: LEVEL, pass, fail, res }, null, 1));
console.log(pass + '/' + (pass + fail) + ' passed');
await browser.close(); process.exit(fail ? 1 : 0);
