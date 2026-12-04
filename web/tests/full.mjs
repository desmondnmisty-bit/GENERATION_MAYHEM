// Full headless flow test for the Godot-parity web build (src/gd): cold open (v003 movie, SKIP) -> Dockyard (no title screen),
// skate / tricks / combat / block / lock-on / brutes, pause menu, lose -> RETRY, pause LEVEL: HYPERDRIVE (GdGame level 'hyperdrive'),
// LEVEL: DOCKYARD, QUIT TO MENU -> Godot StartMenu -> PLAY. Usage: node tests/full.mjs [url] [shotsDir|noshots]
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const URL = process.argv[2] || 'http://127.0.0.1:4191/';
const SHOTDIR = process.argv[3] === 'noshots' ? null : (process.argv[3] || '/workspace/web_parity_gm_1203/full_shots');
if (SHOTDIR) fs.mkdirSync(SHOTDIR, { recursive: true });
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', protocolTimeout: 900000,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720 });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text()); });
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
await page.evaluateOnNewDocument(() => { window.__gmNoAutoQuality = true; localStorage.setItem('gm_save_cfg', JSON.stringify({ flags: { how_to_seen: true } })); });
const results = [];
const check = (name, ok, info = '') => { results.push({ name, ok: !!ok, info }); console.log((ok ? 'PASS' : 'FAIL') + '  ' + name + (info ? '  — ' + info : '')); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = (fn, ...a) => page.evaluate(fn, ...a);
const shot = async (n) => { if (SHOTDIR) await page.screenshot({ path: `${SHOTDIR}/${n}` }); };
const vis = (sel) => ev((sel) => { const e = document.querySelector(sel); return !!e && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden' && e.getClientRects().length > 0; }, sel);

await page.goto(URL, { waitUntil: 'load', timeout: 120000 });
// --- cold open (scripts/ui/cold_open.gd): v003 movie, SKIP >> bottom-right, Esc/Backspace/Tab/Start skip, a click does not
const co = await ev(() => { const w = document.getElementById('cold-open'); const v = w && w.querySelector('video'); const sk = w && w.querySelector('[data-n="Btn_SKIP__>>"]'); return { present: !!w, src: v ? v.getAttribute('src') : '', z: w ? getComputedStyle(w.parentElement).zIndex : '', skip: !!sk }; });
check('cold-open overlay shows first (v003 movie, z 9999, SKIP >>)', co.present && co.src.endsWith('GM_ColdOpen_Full_v003_nocrawl_cutjails_crate_survive.mp4') && co.z === '9999' && co.skip, JSON.stringify(co));
await shot('01_cold_open.png');
await page.mouse.click(640, 360); await sleep(400);
check('a click does not skip the cold open (as in Godot)', await ev(() => !!document.getElementById('cold-open')));
check('no title screen exists any more (boot = cold open -> Dockyard)', await ev(() => !document.getElementById('screen-title') || getComputedStyle(document.getElementById('screen-title')).display === 'none' || document.getElementById('screen-title').classList.contains('hidden')));
await page.keyboard.press('Escape');
await page.waitForFunction(() => window.__gmd && window.__gmd.ready, { timeout: 300000, polling: 500 });
check('Esc skips the cold open straight to the Dockyard', await ev(() => !document.getElementById('cold-open') && !window.__gmMenu));
await ev(() => { window.__gmHold = true; });
const st = () => ev(() => window.__gmd.state());
const step = (n, r = false) => ev((n, r) => window.__gmd.step(n, r), n, r);
let s0 = await st();
check('Dockyard loaded (FIGHTING, banner IRON ROSE SYNDICATE, level dockyard)', s0.match === 'FIGHTING' && s0.banner === 'IRON ROSE SYNDICATE' && s0.level === 'dockyard', JSON.stringify({ m: s0.match, b: s0.banner, l: s0.level }));
await step(3);
s0 = await st(); await step(1, true);
check('Godot match HUD shown (Banner, count, help text)', await ev(() => { const t = document.body.innerText; return !!document.querySelector('[data-n="Banner"]') && t.includes('IRON ROSE SYNDICATE: 4') && t.includes('CONTROLS'); }));
check('4 Iron Rose brutes spawn at the fodder spawns', s0.brutes.length === 4 && s0.brutes.every((b) => b.alive), JSON.stringify(s0.brutes.map((b) => b.pos.map((x) => +x.toFixed(1)))));
check('Dock music bed playing (Godot dock_calm/threat/combat)', s0.music >= 0, 'state=' + s0.music);
await ev(() => window.__gmd.park()); await ev(() => window.__gmd.teleport(34, 0, -9.1, 0));
await page.keyboard.down('KeyW'); await step(60); await page.keyboard.up('KeyW');
let s1 = await st();
check('W skates forward (Godot -Z)', s0.vixen.pos[2] - s1.vixen.pos[2] > 3 && s1.vixen.speed > 8, `dz=${(s0.vixen.pos[2] - s1.vixen.pos[2]).toFixed(2)} speed=${s1.vixen.speed.toFixed(2)}`);
await step(20); const s2 = await st();
check('glides after releasing W', s1.vixen.pos[2] - s2.vixen.pos[2] > 0.5, `glide=${(s1.vixen.pos[2] - s2.vixen.pos[2]).toFixed(2)}`);
await ev(() => window.__gmd.tap('jump')); await step(4); const s3 = await st();
check('Shift ollies (AIR)', s3.vixen.tstate === 1);
await ev(() => window.__gmd.tap('trick')); await step(50); const s4 = await st();
check('J / LT trick then land', s4.vixen.grounded && s4.sfx.includes('land'), s4.sfx.join(','));
await shot('04_gd_skate.png');
await step(30);
const chain = []; for (let i = 0; i < 3; i++) { await ev(() => window.__gmd.tap('light_attack')); await step(14); chain.push((await st()).vixen.attack); }
check('light chain Jab > Cross > Kick', chain.join('>') === 'Jab>Cross>Kick', chain.join('>'));
await step(40); await ev(() => window.__gmd.tap('heavy_attack')); await step(20);
check('heavy attack', (await st()).vixen.attack.startsWith('Heavy'), (await st()).vixen.attack);
await step(40); await page.keyboard.down('KeyQ'); await step(5); const sb = await st(); await page.keyboard.up('KeyQ'); await step(2);
check('Q / LB block', sb.vixen.blocking);
await ev(() => { const g = window.__gmd.game; const b = g.brutes[0]; b.pos.set(g.vixen.pos.x, g.vixen.pos.y, g.vixen.pos.z - 1.3); });
await ev(() => window.__gmd.tap('lock_on')); await step(3);
check('Tab / RB lock-on picks the brute', (await st()).vixen.lock === 'Iron Rose Syndicate Brute');
const hp0 = (await st()).brutes[0].hp; await ev(() => window.__gmd.tap('light_attack')); await step(20); const hp1 = (await st()).brutes[0].hp;
check('punch damages the brute (+ hit SFX)', hp1 < hp0 && (await st()).sfx.includes('hit'), `${hp0} -> ${hp1}`);
await step(1, true); await shot('05_gd_combat.png');
// pause menu
await ev(() => window.__gmd.tap('pause')); await step(1, true);
const PB = '[data-n="PauseOverlay"] button';
const pb = await ev((q) => [...document.querySelectorAll(q)].map((b) => b.textContent), PB);
check('Esc / Start opens the Godot pause menu', (await st()).paused && pb.join('|') === 'RESUME|CONTROLS|LEVEL: DOCKYARD|LEVEL: HYPERDRIVE|QUIT TO MENU', pb.join('|'));
await shot('06_gd_pause.png');
await ev(() => window.__gmd.resume());
check('RESUME unpauses', !(await st()).paused);
// lose -> RETRY
await ev(() => { const g = window.__gmd.game; for (const f of [g.vixen, ...g.allies]) { f.health.downedRecoverSeconds = 999; f.health.onHazard(9999, 'test'); } });
await step(3, true);
const sl = await st();
check('family down -> LOST + "THE FAMILY IS DOWN"', sl.match === 'LOST' && sl.banner === 'THE FAMILY IS DOWN', JSON.stringify({ m: sl.match, b: sl.banner }));
await shot('07_gd_lost.png');
await ev(() => window.__gmd.tap('reset_match'));
await step(1); await page.waitForFunction(() => window.__gmd.state().match === 'FIGHTING' && window.__gmd.state().vixen.hp === 300, { timeout: 120000, polling: 500 }).catch(() => {});
check('R / RETRY reloads the fight', (await st()).match === 'FIGHTING' && (await st()).vixen.hp === 300);
// pause LEVEL: HYPERDRIVE -> GdGame level 'hyperdrive' (port of hyperdrive.tscn, no legacy web Game)
const pressPause = (label) => ev((q, label) => { [...document.querySelectorAll(q)].find((b) => b.textContent === label).click(); }, PB, label);
await ev(() => window.__gmd.pause()); await pressPause('LEVEL: HYPERDRIVE');
await sleep(500); await page.waitForFunction(() => window.__gmd && window.__gmd.game.ready && window.__gmd.state().level === 'hyperdrive', { timeout: 180000, polling: 500 }).catch(() => {});
await ev(() => { window.__gmHold = true; }); await step(3, true);
const hd = await st();
check('LEVEL: HYPERDRIVE loads the Godot Hyperdrive (FIGHTING, banner HYPERDRIVE, 6 Pink Vipers + Slither)', hd.level === 'hyperdrive' && hd.match === 'FIGHTING' && hd.banner === 'HYPERDRIVE' && hd.vipers.length === 6 && !!hd.slither, JSON.stringify({ l: hd.level, m: hd.match, b: hd.banner, v: hd.vipers.length }));
check('Hyperdrive HUD: PINK VIPERS: 6, Slither boss bar', await ev(() => { const t = document.body.innerText; return t.includes('PINK VIPERS: 6') && t.includes('Waiting at the Apex'); }));
await shot('08_hyperdrive.png');
await ev(() => window.__gmd.pause()); await pressPause('LEVEL: DOCKYARD');
await sleep(500); await page.waitForFunction(() => window.__gmd && window.__gmd.game.ready && window.__gmd.state().level === 'dockyard', { timeout: 180000, polling: 500 }).catch(() => {});
await ev(() => { window.__gmHold = true; }); await step(3, true);
check('LEVEL: DOCKYARD returns to the Dockyard', (await st()).level === 'dockyard' && (await st()).match === 'FIGHTING');
// QUIT TO MENU -> Godot StartMenu -> PLAY
await ev(() => window.__gmd.pause()); await pressPause('QUIT TO MENU'); await sleep(600);
check('QUIT TO MENU opens the Godot start menu (game disposed)', await vis('[data-n="StartMenu"]') && await ev(() => !window.__gmd && !document.querySelector('[data-n="PauseOverlay"]')));
const sm = await ev(() => [...document.querySelectorAll('[data-n="StartMenu"] [data-n="List"] button')].map((b) => b.textContent));
check('start menu = PLAY / CONTINUE R1 (a save exists now) / HOW TO PLAY / SETTINGS / CREDITS / QUIT', sm.join('|') === 'PLAY|CONTINUE  R1|HOW TO PLAY|SETTINGS|CREDITS|QUIT', sm.join('|'));
await shot('09_start_menu.png');
await page.click('[data-n="Btn_PLAY"]');
await page.waitForFunction(() => window.__gmd && window.__gmd.ready, { timeout: 300000, polling: 500 });
await ev(() => { window.__gmHold = true; }); await step(3, true);
check('PLAY opens the Dockyard again', (await st()).level === 'dockyard' && (await st()).match === 'FIGHTING');
const bad = errs.filter((e) => !/AudioContext|autoplay|GPU stall|WebGL: |Program Info Log|favicon/.test(e));
check('no console errors / warnings', bad.length === 0, bad.slice(0, 5).join(' | '));
console.log(JSON.stringify({ passed: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length }));
await browser.close();
process.exit(results.some((r) => !r.ok) ? 1 : 0);
