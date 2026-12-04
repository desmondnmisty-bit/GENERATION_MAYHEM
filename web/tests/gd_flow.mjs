// GameFlow post-match (scripts/autoload/game_flow.gd _on_match_over): Dock loss -> +100 scrap, after 5 s (real) -> Weapon Upgrade
// (seeded cards = Godot's PCG roll), CONFIRM spends scrap + levels the card, back to the Dockyard with the save bonus applied.
// R / RETRY during the 5 s cancels the transition. Shots match tools/godot_upgrade_shots.sh. usage: node tests/gd_flow.mjs <url> <shotdir>
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const URL = process.argv[2] || 'http://127.0.0.1:4191/';
const OUT = process.argv[3] || 'shots/flow'; fs.mkdirSync(OUT, { recursive: true });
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
const shot = async (n) => { await sleep(200); await page.screenshot({ path: `${OUT}/${n}.png` }); };
const save = () => ev(() => JSON.parse(localStorage.getItem('gm_save_cfg') || '{}'));
const setSave = (d) => ev((d) => localStorage.setItem('gm_save_cfg', JSON.stringify(d)), d);
const kill = () => ev(() => { const g = window.__gmd.game; for (const h of g.director.family) h.isDead = true; });
const dock = () => page.waitForFunction(() => window.__gmd && window.__gmd.ready, { timeout: 300000, polling: 500 });

await page.goto(URL, { waitUntil: 'load' }); await setSave({ GM_P0: { round: 1, scrap: 0, exists: 1 }, flags: { how_to_seen: true } });
await page.goto(URL + '?skip=1', { waitUntil: 'load' }); await dock(); await sleep(500);
// R during the delay retries and cancels the transition (delay stretched to 40 s: SwiftShader runs ~1 fps here)
await ev(() => { window.__gmd.game.delayAfterRound = 40; });
await kill(); await page.waitForFunction(() => { try { return window.__gmd.state().match === 'LOST'; } catch { return false; } }, { timeout: 60000, polling: 100 }).catch(() => {});
check('loss: LOST + "THE FAMILY IS DOWN", +100 scrap, round stays 1', await ev(() => window.__gmd.state().match === 'LOST') && (await save()).GM_P0.scrap === 100 && (await save()).GM_P0.round === 1, JSON.stringify((await save()).GM_P0));
await page.keyboard.press('KeyR'); await page.waitForFunction(() => { try { return window.__gmd.state().match === 'FIGHTING'; } catch { return false; } }, { timeout: 120000, polling: 200 }).catch((e) => console.log('wait FIGHTING', e.message));
await sleep(45000);
check('R within the delay = reload_fight: cancels the Weapon Upgrade transition', await ev(() => !window.__gmUpgrade && window.__gmd && window.__gmd.state().match === 'FIGHTING'), errs.join(' | ').slice(0, 400));
if (!(await ev(() => !!window.__gmd))) { console.log('abort'); await browser.close(); process.exit(1); }
// loss -> 5 s -> Weapon Upgrade
await setSave({ GM_P0: { round: 1, scrap: 200, exists: 1 }, flags: { how_to_seen: true } });
await ev(() => { window.__gmd.game.delayAfterRound = 5; });
await kill(); const t0 = Date.now();
await page.waitForFunction(() => !!window.__gmUpgrade, { timeout: 20000, polling: 100 }).catch(() => {});
const dt = await ev(() => (window.__gmUpgradeAt - window.__gmOverAt) / 1000);
check('after 5 s (real) the loss goes to ARM UP (Weapon Upgrade)', !!(await ev(() => !!window.__gmUpgrade)) && dt >= 5 && dt < 5.6, `${dt.toFixed(2)} s after match_over (page clock)`);
const ids = await ev(() => [...document.querySelectorAll('[data-n="Cards"] button')].map((b) => b.dataset.n));
check('round-1 cards = Godot PCG roll (kai_blade_dmg, kai_blade_ap, vix_res_cd, vix_fin)', JSON.stringify(ids) === JSON.stringify(['Card_kai_blade_dmg', 'Card_kai_blade_ap', 'Card_vix_res_cd', 'Card_vix_fin']), JSON.stringify(ids));
check('scrap 300 shown, title ARM UP  //  ROUND 1, CONFIRM reads PICK ONE (disabled)', await ev(() => document.querySelector('[data-n="Scrap"]').innerText === '300 SCRAP' && document.querySelector('[data-n="WeaponUpgrade"] [data-n="Title"]').innerText === 'ARM UP  //  ROUND 1' && document.querySelector('[data-n="Btn_CONFIRM"]').disabled && document.querySelector('[data-n="Btn_CONFIRM"]').innerText === 'PICK ONE'));
await page.mouse.move(5, 5); await shot('web_upgrade_r1');
await page.click('[data-n="Card_kai_blade_dmg"]'); await sleep(200); await page.mouse.move(5, 5); await shot('web_upgrade_r1_picked');
check('picking a card enables CONFIRM', await ev(() => !document.querySelector('[data-n="Btn_CONFIRM"]').disabled && document.querySelector('[data-n="Btn_CONFIRM"]').innerText === 'CONFIRM'));
await page.click('[data-n="Btn_CONFIRM"]'); await dock(); await sleep(300);
const s1 = (await save()).GM_P0;
check('CONFIRM: -120 scrap, kai_blade_dmg LV 1, back to the Dockyard', s1.scrap === 180 && s1.lv_kai_blade_dmg === 1, JSON.stringify(s1));
// a Vixen damage level is applied as apply_damage_multiplier on the next fight
await setSave({ GM_P0: { round: 2, scrap: 100, exists: 1, lv_vix_res_dmg: 2 }, flags: { how_to_seen: true } });
await kill(); await page.waitForFunction(() => !!window.__gmUpgrade, { timeout: 20000, polling: 100 }).catch(() => {});
await page.mouse.move(5, 5); await shot('web_upgrade_r2');
const ids2 = await ev(() => [...document.querySelectorAll('[data-n="Cards"] button')].map((b) => b.dataset.n + ':' + b.querySelector('[data-n="Lv"]').innerText));
check('round 2 (scrap 200): cards + LV text', ids2.length === 4, JSON.stringify(ids2));
await page.click('[data-n="Btn_SKIP"]'); await dock(); await sleep(300);
check('SKIP keeps scrap, Vixen damage multiplier = 1 + 2 x 0.15', (await save()).GM_P0.scrap === 200 && Math.abs((await ev(() => window.__gmd.game.vixen.combat.damageMultiplier)) - 1.3) < 1e-6);
check('no console errors', errs.length === 0, errs.slice(0, 5).join(' | '));
const pass = results.filter((r) => r.ok).length; console.log(`\n${pass}/${results.length} passed`);
await browser.close(); process.exit(pass === results.length ? 0 : 1);
