// Full headless test: cold-open video, title screens, PLAY -> Godot Dockyard port (src/gd): skate, tricks, combat, block,
// lock-on, brutes, pause menu, lose -> RETRY, LEVEL: HYPERDRIVE (web Game), quit to title.
import puppeteer from 'puppeteer-core';
const URL = process.argv[2] || 'http://localhost:4181/';
const SHOTS = process.argv[3] !== 'noshots';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', protocolTimeout: 900000,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720 });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
await page.evaluateOnNewDocument(() => { window.__gmNoAutoQuality = true; });
const results = [];
const check = (name, ok, info = '') => { results.push({ name, ok: !!ok, info }); console.log((ok ? 'PASS' : 'FAIL') + '  ' + name + (info ? '  — ' + info : '')); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = (fn, ...a) => page.evaluate(fn, ...a);
const gt = () => ev(() => window.__gm.game.time);
const waitGame = async (sec) => { const t0 = await gt(); await page.waitForFunction((t) => window.__gm.game.time >= t, { timeout: 120000, polling: 100 }, t0 + sec).catch(() => {}); };
const shot = async (n) => { if (SHOTS) await page.screenshot({ path: 'shots/' + n }); };
const visible = (id) => ev((id) => { const e = document.getElementById(id); return !!e && !e.classList.contains('hidden') && getComputedStyle(e).display !== 'none'; }, id);

await page.goto(URL, { waitUntil: 'load', timeout: 120000 });
// --- cold open (Misty 1105: movie only, black while loading, click / any key skips)
const co = await ev(() => { const w = document.getElementById('cold-open'); const v = w && w.querySelector('video'); return { present: !!w, src: v ? v.getAttribute('src') : '', z: w ? getComputedStyle(w).zIndex : '' }; });
check('cold-open video overlay shows first', co.present && co.src.endsWith('GM_ColdOpen_Full_v004_nocrawl.mp4') && co.z === '9999', JSON.stringify(co));
await page.waitForFunction(() => window.__gm && window.__gm.ready, { timeout: 120000 });
await page.mouse.click(640, 360); await sleep(400);
check('click skips the cold open', await ev(() => !document.getElementById('cold-open')));
await sleep(1100);
const a = await ev(() => window.__gm.assets());
check('loads, all GLBs decoded', a.failed.length === 0, `models=${a.loaded.length} clips=${a.clips.length}`);
check('title screen visible with PLAY/HOW TO PLAY/CREDITS', await visible('screen-title') && await ev(() => ['btn-play', 'btn-howto', 'btn-credits'].every((i) => !!document.getElementById(i))));
check('title lockup text', await ev(() => document.querySelector('.studio-name').textContent.trim() === 'Dark Logic Studios ™' && document.querySelector('.gm-sub').textContent.includes('DOCK CONTRACTS')));
await shot('01_title.png');

// --- how to play
await page.click('#btn-howto'); await sleep(300);
check('HOW TO PLAY opens', await visible('screen-howto') && !(await visible('screen-title')));
const howto = await ev(() => document.getElementById('screen-howto').innerText);
check('HOW TO PLAY covers goal/chaos/slingshot/hazards/touch', ['EXTRACTION GATE', 'CHAOS', 'SHATTER-SLINGSHOT', 'CRANE HOOK', 'ELECTRIFIED', 'WATER', 'TOUCH'].every((k) => howto.toUpperCase().includes(k)));
await shot('02_howto.png');
await page.click('#btn-howto-back'); await sleep(300);
check('HOW TO PLAY BACK returns to title', await visible('screen-title') && !(await visible('screen-howto')));

// --- credits
await page.click('#btn-credits'); await sleep(300);
const DED = "Carl Mitchell, Jessica Greene & Glenda Smith without yalls love, support, and backing nothing I've done would have been possible. Love you guys!";
const cr = await ev(() => ({ ded: document.getElementById('dedication').textContent, h: document.querySelector('#screen-credits h3').textContent, end: document.querySelector('.cr-end').textContent, all: document.getElementById('screen-credits').innerText }));
check('CREDITS opens', await visible('screen-credits'));
check('CREDITS dedication verbatim', cr.ded === DED, JSON.stringify(cr.ded));
check('CREDITS has SPECIAL THANKS heading + ends with Dark Logic Studios ™', cr.h === 'SPECIAL THANKS' && cr.end === 'Dark Logic Studios ™' && cr.all.includes('Created by Misty McDaniel Breeden'));
await shot('03_credits.png');
await page.click('#btn-credits-back'); await sleep(300);
check('CREDITS BACK returns to title', await visible('screen-title') && !(await visible('screen-credits')));

// --- PLAY -> Godot Dockyard port
await page.click('#btn-play');
await page.waitForFunction(() => window.__gmd && window.__gmd.ready, { timeout: 300000, polling: 500 });
await ev(() => { window.__gmHold = true; });
const st = () => ev(() => window.__gmd.state());
const step = (n, r = false) => ev((n, r) => window.__gmd.step(n, r), n, r);
let s0 = await st();
check('PLAY loads the Godot Dockyard (FIGHTING, banner IRON ROSE SYNDICATE)', s0.match === 'FIGHTING' && s0.banner === 'IRON ROSE SYNDICATE', JSON.stringify({ m: s0.match, b: s0.banner }));
check('Godot match HUD shown, web HUD hidden', await ev(() => !!document.querySelector('.gdhud')) && !(await visible('hud')) && !(await visible('screen-title')));
await step(3);
s0 = await st();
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
const pb = await ev(() => [...document.querySelectorAll('.gdpause button')].map((b) => b.textContent));
check('Esc / Start opens the Godot pause menu', (await st()).paused && pb.join('|') === 'RESUME|LEVEL: DOCKYARD|LEVEL: HYPERDRIVE|QUIT TO MENU', pb.join('|'));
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
// LEVEL: HYPERDRIVE -> web Game level 2
await ev(() => window.__gmd.pause());
await page.evaluate(() => [...document.querySelectorAll('.gdpause button')].find((b) => b.textContent === 'LEVEL: HYPERDRIVE').click());
await ev(() => { window.__gmHold = false; });
await page.waitForFunction(() => window.__gm.state === 'playing' && window.__gm.game.level === 2, { timeout: 30000 }).catch(() => {});
check('pause LEVEL: HYPERDRIVE starts Hyperdrive (web Game)', (await ev(() => window.__gm.state === 'playing' && window.__gm.game.level === 2)) && !(await ev(() => !!window.__gmd)));
await sleep(1500); await shot('08_hyperdrive.png');
await page.keyboard.press('Escape'); await sleep(300);
check('Hyperdrive Esc pauses', (await ev(() => window.__gm.state)) === 'paused' && await visible('screen-pause'));
await page.click('#btn-menu-p'); await sleep(400);
check('pause MAIN MENU returns to title', (await ev(() => window.__gm.state)) === 'title' && await visible('screen-title'));
// QUIT TO MENU from the Dockyard
console.log('before replay', await ev(() => { const b = document.getElementById('btn-play'); const r = b.getBoundingClientRect(); const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return JSON.stringify({ st: window.__gm.state, dis: b.disabled, top: e && (e.id || e.className || e.tagName), gdl: document.getElementById('gd-loading')?.textContent ?? null }); }));
await ev(() => document.getElementById('btn-play').click());
await page.waitForFunction(() => window.__gmd && window.__gmd.ready, { timeout: 120000, polling: 500 }).catch(async () => console.log('replay load timeout', await ev(() => document.getElementById('gd-loading')?.textContent), errs.join(' | ')));
await ev(() => window.__gmd.pause());
await page.evaluate(() => [...document.querySelectorAll('.gdpause button')].find((b) => b.textContent === 'QUIT TO MENU').click()); await sleep(400);
check('Dockyard QUIT TO MENU returns to title', (await ev(() => window.__gm.state)) === 'title' && await visible('screen-title') && !(await ev(() => !!document.querySelector('.gdhud'))));
check('no console errors', errs.length === 0, errs.slice(0, 5).join(' | '));
console.log(JSON.stringify({ passed: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length }));
await browser.close();
process.exit(results.some((r) => !r.ok) ? 1 : 0);
