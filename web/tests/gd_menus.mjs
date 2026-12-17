// Godot menus on the web: ColdOpen (v004_nocrawl movie, SKIP >>), StartMenu (PLAY / CONTINUE / HOW TO PLAY / SETTINGS / CREDITS / QUIT),
// HOW TO PLAY first-run, CREDITS, ControlsRemapOverlay (rebind, Esc cancel, RESET ALL, persistence), Dockyard pause CONTROLS.
// Shots at 1920x1080 match tools/godot_ui_shots.sh. usage: node tests/gd_menus.mjs <url> <shotdir>
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const URL = process.argv[2] || 'http://127.0.0.1:4191/';
const OUT = process.argv[3] || 'shots/menus'; fs.mkdirSync(OUT, { recursive: true });
const ONLY = (process.env.ONLY || '').split(',').filter(Boolean);
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', protocolTimeout: 900000,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
await page.setViewport({ width: 1920, height: 1080 });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
await page.evaluateOnNewDocument(() => { window.__gmNoAutoQuality = true; });
const results = [];
const check = (name, ok, info = '') => { results.push({ name, ok: !!ok, info }); console.log((ok ? 'PASS' : 'FAIL') + '  ' + name + (info ? '  — ' + info : '')); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = (fn, ...a) => page.evaluate(fn, ...a);
const shot = async (n) => { await sleep(150); await page.screenshot({ path: `${OUT}/${n}.png` }); };
const q = (n) => `[data-n="${n}"]`;
const vis = (sel) => ev((s) => { const e = document.querySelector(s); return !!e && e.offsetParent !== null; }, sel);
const click = async (sel) => { await page.click(sel); await sleep(250); };
const focused = () => ev(() => document.activeElement?.dataset?.n ?? '');
const fontsReady = () => ev(() => document.fonts.ready.then(() => true));
const want = (k) => !ONLY.length || ONLY.includes(k);

// ---- cold open + boot into the Dockyard (Godot main scene = cold_open.tscn -> dockyard.tscn)
await page.goto(URL, { waitUntil: 'load', timeout: 120000 }); await ev(() => localStorage.clear());
await page.goto(URL, { waitUntil: 'load', timeout: 120000 });
const co = await ev(() => { const w = document.getElementById('cold-open'); const v = w?.querySelector('video'); return { present: !!w, src: v?.getAttribute('src') ?? '', fit: v ? getComputedStyle(v).objectFit : '', skip: !!w?.querySelector('[data-n="Btn_SKIP__>>"]') }; });
check('cold open: v004_nocrawl Dad-runs-off movie, full screen, SKIP >>', co.present && co.src.endsWith('GM_ColdOpen_Full_v004_nocrawl.mp4') && co.fit === 'fill' && co.skip, JSON.stringify(co));
await page.waitForFunction(() => { const v = document.querySelector('#cold-open video'); return v && v.currentTime > 2; }, { timeout: 60000 }).catch(() => {});
const vt = await ev(() => { const v = document.querySelector('#cold-open video'); return v ? { t: v.currentTime, d: v.duration, w: v.videoWidth } : null; });
check('cold open movie plays (v004_nocrawl 38.5 s, 1920 wide)', vt && vt.t > 1 && Math.abs(vt.d - 38.5) < 0.3 && vt.w === 1920, JSON.stringify(vt));
await fontsReady(); await shot('web_cold_open');
await page.mouse.click(400, 400); await sleep(300);
check('a click does not skip the movie (Godot: menu_confirm / click only advance fallback stills)', await ev(() => !!document.getElementById('cold-open')));
await page.keyboard.press('Escape'); await sleep(300);
check('Esc (skip_intro) skips the cold open', await ev(() => !document.getElementById('cold-open')));
await page.waitForFunction(() => window.__gmd && window.__gmd.ready, { timeout: 300000, polling: 500 });
check('skip goes straight to the Dockyard (no title in between)', await ev(() => !window.__gmMenu && window.__gmd.state().match !== undefined));
await sleep(500);
check('the skip Esc did not leak into the Dockyard as pause', await ev(() => !window.__gmd.state().paused));

// ---- Dockyard pause: CONTROLS (remap overlay)
await ev(() => window.__gmd.pause()); await sleep(300);
const pb = await ev(() => [...document.querySelectorAll('[data-n="PauseOverlay"] button')].map((b) => b.textContent));
check('pause menu = RESUME / CONTROLS / LEVEL: DOCKYARD / LEVEL: HYPERDRIVE / QUIT TO MENU', JSON.stringify(pb) === JSON.stringify(['RESUME', 'CONTROLS', 'LEVEL: DOCKYARD', 'LEVEL: HYPERDRIVE', 'QUIT TO MENU']), JSON.stringify(pb));
check('RESUME has focus', (await focused()) === 'Btn_RESUME');
await page.keyboard.press('ArrowDown'); await sleep(100);
check('ArrowDown moves focus to CONTROLS', (await focused()) === 'Btn_CONTROLS');
await ev(() => window.__gmd.tune({ hud: false }));
await shot('web_pause');
await page.keyboard.press('Enter'); await sleep(400);
check('Enter opens CONTROLS — PLAYER 1', await vis(q('ControlsRemap')) && (await ev(() => document.querySelector('[data-n="ControlsRemap"] [data-n="H"]').innerText)) === 'CONTROLS — PLAYER 1');
const rows = await ev(() => [...document.querySelectorAll('[data-n="ControlsRemap"] .vbox > .hbox')].map((h) => h.innerText.replace(/\s+/g, ' ').trim()));
check('32 rows (16 actions incl. SONIC SCREAM x KB+M / PAD) with Godot names', rows.length === 32 && rows[0] === 'MOVE UP [KB+M] W' && rows[1] === 'MOVE UP [PAD] LEFT STICK UP' && rows[12] === 'JUMP / FAST GEAR [KB+M] SHIFT' && rows[15] === 'TRICK [PAD] LT / L2' && rows[31] === 'PAUSE [PAD] START' && rows.includes('SONIC SCREAM [KB+M] G'), JSON.stringify([rows[0], rows[1], rows[12], rows[15], rows[31], rows.filter(r => r.startsWith('SONIC'))]));
await shot('web_pause_controls');
await page.keyboard.press('Escape'); await sleep(300);
check('Esc closes the overlay but the pause menu stays (handled)', !(await vis(q('ControlsRemap'))) && await ev(() => window.__gmd.state().paused));
await ev(() => { [...document.querySelectorAll('[data-n="PauseOverlay"] button')].find((b) => b.textContent === 'QUIT TO MENU').click(); });
await sleep(800);

// ---- StartMenu first run (how_to_seen false -> HOW TO PLAY opens)
check('QUIT TO MENU opens the Godot start menu', await vis(q('StartMenu')) && await ev(() => !window.__gmd));
check('first run: HOW TO PLAY shows, GOT IT focused', await vis(q('HowToPlay')) && (await focused()) === 'Btn_GOT_IT');
await fontsReady(); await shot('web_start_first_run');
await page.keyboard.press('Enter'); await sleep(300);
check('GOT IT closes it and sets the how_to_seen flag', !(await vis(q('HowToPlay'))) && await ev(() => JSON.parse(localStorage.getItem('gm_save_cfg')).flags.how_to_seen === true));
const sb = await ev(() => [...document.querySelectorAll('[data-n="StartMenu"] [data-n="List"] button')].map((b) => b.textContent));
check('start menu = PLAY / HOW TO PLAY / SETTINGS / CREDITS / QUIT (no save -> no CONTINUE)', JSON.stringify(sb) === JSON.stringify(['PLAY', 'HOW TO PLAY', 'SETTINGS', 'CREDITS', 'QUIT']), JSON.stringify(sb));
check('PLAY focused', (await focused()) === 'Btn_PLAY');
await shot('web_start_menu');
await click(q('Btn_HOW_TO_PLAY')); await shot('web_start_howto'); await click(q('Btn_GOT_IT'));
await click(q('Btn_CREDITS'));
const DED = "Carl Mitchell, Jessica Greene & Glenda Smith without yalls love, support, and backing nothing I've done would have been possible. Love you guys!";
const cr = await ev(() => document.querySelector('[data-n="Credits"]').innerText);
check('CREDITS panel: title, creator, SPECIAL THANKS, dedication verbatim, Dark Logic Studios ™', ['CREDITS', 'GENERATION MAYHEM', 'DOCK CONTRACTS', 'A Dark Logic Studios game', 'Misty McDaniel Breeden  —  Creative Director', 'SPECIAL THANKS', DED, 'Dark Logic Studios ™'].every((k) => cr.includes(k)) && (await ev(() => document.getElementById('dedication').textContent)) === DED);
await shot('web_start_credits');
await page.keyboard.press('Escape'); await sleep(200);
check('Esc closes CREDITS, focus back on CREDITS', !(await vis(q('Credits'))) && (await focused()) === 'Btn_CREDITS');
await click(q('Btn_SETTINGS'));
check('SETTINGS opens the controls remap', await vis(q('ControlsRemap')));
check('first binding (MOVE UP [KB+M]) has focus', (await ev(() => document.activeElement === document.querySelector('[data-n="ControlsRemap"] .vbox > .hbox button'))));
await shot('web_start_settings');
// rebind MOVE UP [KB+M] W -> I, check gameplay map + persistence, Esc cancels, RESET ALL restores
await ev(() => document.querySelector('[data-n="ControlsRemap"] .vbox > .hbox button').click()); await sleep(150);
check('listening: PRESS A KEY…', (await ev(() => document.querySelector('[data-n="ControlsRemap"] .vbox > .hbox button').textContent)) === 'PRESS A KEY…');
await page.keyboard.press('KeyI'); await sleep(200);
const rb = await ev(() => ({ row: document.querySelector('[data-n="ControlsRemap"] .vbox > .hbox').innerText.replace(/\s+/g, ' '), saved: JSON.parse(localStorage.getItem('gm_bindings_p0')).move_forward }));
check('rebind MOVE UP to I (saved to gm_bindings_p0)', rb.row.trim() === 'MOVE UP [KB+M] I' && rb.saved[0].k === 'KeyI', JSON.stringify(rb));
await ev(() => document.querySelectorAll('[data-n="ControlsRemap"] .vbox > .hbox button')[1].click()); await sleep(150);
await page.keyboard.press('Escape'); await sleep(200);
check('Esc cancels a pad rebind (binding unchanged, overlay stays open)', await vis(q('ControlsRemap')) && (await ev(() => document.querySelectorAll('[data-n="ControlsRemap"] .vbox > .hbox')[1].innerText.replace(/\s+/g, ' ').trim())) === 'MOVE UP [PAD] LEFT STICK UP');
await ev(() => document.querySelectorAll('[data-n="ControlsRemap"] .vbox > .hbox button')[16].click()); await sleep(150); // LIGHT ATTACK [KB+M]
await page.mouse.click(300, 300, { button: 'right' }); await sleep(200);
check('mouse rebind: LIGHT ATTACK -> RIGHT CLICK', (await ev(() => document.querySelectorAll('[data-n="ControlsRemap"] .vbox > .hbox')[16].innerText.replace(/\s+/g, ' ').trim())) === 'LIGHT ATTACK [KB+M] RIGHT CLICK');
await click(q('Btn_RESET_ALL'));
check('RESET ALL restores defaults and clears the save', (await ev(() => document.querySelector('[data-n="ControlsRemap"] .vbox > .hbox').innerText.replace(/\s+/g, ' ').trim())) === 'MOVE UP [KB+M] W' && await ev(() => localStorage.getItem('gm_bindings_p0') === null));
await click(q('Btn_DONE'));
check('DONE closes, PLAY focused again', !(await vis(q('ControlsRemap'))) && (await focused()) === 'Btn_PLAY');
// QUIT
await click(q('Btn_QUIT'));
check('QUIT closes the game (web: closed screen, click returns to the menu)', await vis(q('Closed')) && !(await vis(q('StartMenu'))));
await click(q('Closed'));
check('click returns to the start menu', await vis(q('StartMenu')));
// CONTINUE (save with round 2 / scrap 100)
await ev(() => { const d = JSON.parse(localStorage.getItem('gm_save_cfg')); d.GM_P0 = { round: 2, scrap: 100, exists: 1 }; localStorage.setItem('gm_save_cfg', JSON.stringify(d)); });
await page.goto(URL + '?menu=1', { waitUntil: 'load' }); await sleep(800); await fontsReady();
const sb2 = await ev(() => [...document.querySelectorAll('[data-n="StartMenu"] [data-n="List"] button')].map((b) => b.textContent + '@' + b.offsetHeight));
check('save round 2 -> CONTINUE  R2, list tightens to 84 px', JSON.stringify(sb2) === JSON.stringify(['PLAY@84', 'CONTINUE  R2@84', 'HOW TO PLAY@84', 'SETTINGS@84', 'CREDITS@84', 'QUIT@84']), JSON.stringify(sb2));
await shot('web_start_continue');
await click(q('Btn_PLAY'));
await page.waitForFunction(() => window.__gmd && window.__gmd.ready, { timeout: 300000, polling: 500 });
check('PLAY = new_game (round 1, scrap 0) -> Dockyard', await ev(() => { const d = JSON.parse(localStorage.getItem('gm_save_cfg')).GM_P0; return d.round === 1 && d.scrap === 0 && !window.__gmMenu; }));
check('no console errors', errs.length === 0, errs.slice(0, 5).join(' | '));
const pass = results.filter((r) => r.ok).length; console.log(`\n${pass}/${results.length} passed`);
fs.writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 1));
await browser.close(); process.exit(pass === results.length ? 0 : 1);
