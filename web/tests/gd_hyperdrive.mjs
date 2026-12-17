// Hyperdrive port checks (scenes/world/hyperdrive.tscn): the 6 spots of tools/hd_spots.gd (1024x576, Vipers + Slither frozen on
// their marks, allies parked, Vixen on the navmesh point, camera snapped, 20 + 45 ticks at 1/60) and gameplay rules:
// zones, CLUTTER SMASH chain, Viper AI (melee, Cobra snipe), Slither phases / waves / mist / lock / last stand,
// the full Shatter-Slingshot KO -> VictoryController -> KNOCKOUT! -> RoundUpgradeOverlay -> loadout.
// usage: node tests/gd_hyperdrive.mjs <url> <outdir>   (ONLY=spots|play)
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const URL = process.argv[2] || 'http://127.0.0.1:4191/';
const OUT = process.argv[3] || '/workspace/web_parity_gm_1203/hd_spots/web'; fs.mkdirSync(OUT, { recursive: true });
const SPOTS = [['h1_spawn', [0, 0, -3]], ['h2_ring_hall', [0, 0, -20]], ['h3_corridor', [0, 0, -52]], ['h4_mid', [0, 0, -98]], ['h5_core', [0, 0, -150]], ['h6_apex', [0, 0, -178]]];
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', protocolTimeout: 900000,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--window-size=1024,576', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
await page.setViewport({ width: 1024, height: 576 });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text()); });
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
await page.evaluateOnNewDocument(() => { window.__gmNoAutoQuality = true; window.__gmHold = true; if (!sessionStorage.getItem('gm_hd_seeded')) { sessionStorage.setItem('gm_hd_seeded', '1'); localStorage.setItem('gm_save_cfg', JSON.stringify({ GM_P0: { round: 1, scrap: 0, exists: 1 }, flags: { how_to_seen: true } })); } });
await page.goto(URL + '?skip=1&level=hyperdrive', { waitUntil: 'load', timeout: 180000 });
await page.waitForFunction(() => window.__gmd && window.__gmd.ready, { timeout: 300000, polling: 1000 });
const S = () => page.evaluate(() => window.__gmd.state());
const step = (n) => page.evaluate((n) => window.__gmd.step(n, false), n);
const ev = (fn, ...a) => page.evaluate(fn, ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, info = '') => { results.push({ name, ok: !!ok, info }); console.log((ok ? 'PASS' : 'FAIL') + '  ' + name + (info ? '  — ' + info : '')); };
const only = process.env.ONLY || 'spots,play';
if (only.includes('spots')) {
  await ev(() => { window.__gmd.freezeHostiles(); window.__gmd.parkAllies(); });
  await step(20);
  for (const [name, p] of SPOTS) {
    await ev((p) => { const q = window.__gmd.navPoint(p[0], p[1], p[2]); window.__gmd.teleport(q[0], q[1], q[2], 0); }, p);
    await step(44); await ev(() => window.__gmd.step(1, true));
    await page.screenshot({ path: `${OUT}/web_${name}.png` });
    const st = await S(); console.log('spot', name, JSON.stringify(st.vixen.pos.map((x) => +x.toFixed(4))), JSON.stringify(st.cam.pos.map((x) => +x.toFixed(4))));
  }
}
if (only.includes('play')) {
  await ev(() => { window.__gmd.game.ready = false; void window.__gmd.reload(); }); await page.waitForFunction(() => window.__gmd.game.ready, { timeout: 120000, polling: 500 }); await step(3);
  let st = await S();
  check('start: FIGHTING at once, banner HYPERDRIVE, 6 Pink Vipers + Slither waiting (INTRO, invulnerable)', st.match === 'FIGHTING' && st.banner === 'HYPERDRIVE' && st.vipers.length === 6 && st.slither && st.slither.phase === 0 && await ev(() => window.__gmd.game.slither.health.invulnerable), JSON.stringify({ m: st.match, b: st.banner, v: st.vipers.length }));
  check('HUD: PINK VIPERS: 6, Hyperdrive help line, "Waiting at the Apex", TRICKS 0, gate GET CLOSER', await ev(() => { const t = document.body.innerText; return t.includes('PINK VIPERS: 6') && t.includes('only the Slingshot finishes Slither') && t.includes('Waiting at the Apex') && t.includes('LEVEL 2 · HYPERDRIVE · TRICKS 0'); }) && st.gate === 'GET CLOSER', st.gate);
  check('no med bots in Hyperdrive', await ev(() => window.__gmd.game.director.medBotDrops === false));
  await ev(() => { window.__gmd.freezeHostiles(); window.__gmd.parkAllies(); });
  await ev(() => window.__gmd.teleport(0, 0.4, -40.5, 0)); await page.keyboard.down('KeyW'); await step(40); await page.keyboard.up('KeyW');
  check('zone trigger: HYPERDRIVE · RING HALL title', await ev(() => [...document.querySelectorAll('[data-n="ZoneTitle"] .lbl')].some((e) => e.textContent === 'HYPERDRIVE · RING HALL' && getComputedStyle(e).visibility === 'visible')));
  const sm = await ev(() => { const w = window.__gmd.game.world; const b = w.breakables.filter((x) => x.smash); b[0].hit(); window.__gmd.step(2, false); const t1 = window.__gmd.state().tricks; b[1].hit(); window.__gmd.step(2, false); const t2 = window.__gmd.state().tricks; const pop = document.querySelector('[data-n="TrickPop"] .lbl').textContent; return { n: b.length, t1, t2, pop, s0: b[0].isSmashed() }; });
  check('CLUTTER SMASH 500, chained x2 within 3 s = +1000 (total 1500), 51 smashables', sm.n === 51 && sm.t1 === 500 && sm.t2 === 1500 && sm.pop === 'CLUTTER SMASH +1000 x2' && sm.s0, JSON.stringify(sm));
  await step(200);
  const sm2 = await ev(() => { const w = window.__gmd.game.world; const b = w.breakables.filter((x) => x.smash && !x.isSmashed()); b[0].hit(); window.__gmd.step(2, false); return window.__gmd.state().tricks; });
  check('chain resets after 3 s (+500 x1)', sm2 === 2000, String(sm2));
  const mel = await ev(() => { const g = window.__gmd.game; const v = g.vipers[0]; v.processing = true; v.teleport(v.pos.clone().set(0, 0.4, -60), 0); g.vixen.teleport(v.pos.clone().set(0, 0.4, -61.2), 0); const hp0 = g.vixen.health.current; window.__gmd.step(40, false); return { hp0, hp1: g.vixen.health.current }; });
  check('Scar Swarm melee: 7 dmg', Math.abs(mel.hp0 - mel.hp1 - 7) < 0.01 || Math.abs(mel.hp0 - mel.hp1 - 14) < 0.01, JSON.stringify(mel));
  const sn = await ev(() => { const g = window.__gmd.game; g.vipers[0].processing = false; g.vipers[0].pos.set(200, -50, 200); const c = g.vipers.find((x) => x.kind === 1); c.processing = true; c.teleport(c.pos.clone().set(0, 0.4, -62), 0); g.vixen.health.current = 300; g.vixen.teleport(c.pos.clone().set(0, 0.4, -50), Math.PI); const hp0 = g.vixen.health.current; window.__gmd.step(110, false); return { hp0, hp1: g.vixen.health.current, said: g.director.saidOnce('cobra') }; });
  check('Hood Strike snipe: 1.45 s red line then 30 dmg, Brianna callout once', sn.hp0 - sn.hp1 === 30 && sn.said, JSON.stringify(sn));
  const sl = await ev(() => {
    const g = window.__gmd.game; for (const x of g.vipers) { x.processing = false; x.pos.set(200, -50, 200); } const b = g.slither; b.processing = true; b.teleport(b.pos.clone().set(0, 0.4, -195), Math.PI);
    g.vixen.health.current = 300; g.vixen.teleport(b.pos.clone().set(0, 0.4, -176), 0); window.__gmd.step(2, false);
    const r = { wake: b.phase, inv: b.health.invulnerable, banner: window.__gmd.state().banner };
    const hit = (frac) => { const d = { amount: b.health.maxHp * frac, source: null, kind: 'test', origin: b.pos.clone(), knockDir: b.pos.clone().set(0, 0, 0), knockForce: 0, knockUp: 0, stun: 0, shove: false, aiFinisher: false, unblockable: true }; b.health.takeDamage(d); };
    const v0 = g.vipers.length; hit(0.16); r.wave1 = g.vipers.length - v0; hit(0.15); r.p2 = b.phase; r.b2 = window.__gmd.state().banner;
    hit(0.36); r.enrage = b.currentMove; r.einv = b.health.invulnerable; window.__gmd.step(160, false); r.p3 = b.phase; r.spd = b.speed;
    const v1 = g.vipers.length; hit(0.11); r.wave3 = g.vipers.length - v1; hit(0.5); r.ls = b.phase; r.hp = b.health.normalized(); r.win = b.windowLeft;
    window.__gmd.step(2, false); r.wl = document.querySelector('[data-n="Window"] .lbl')?.textContent;
    return r;
  });
  check('Slither wakes within 22 m: PHASE1, vulnerable, banner SLITHER', sl.wake === 1 && !sl.inv && sl.banner === 'SLITHER', JSON.stringify(sl));
  check('85% wave [Swarm, Fang]; ≤70% PHASE 2 banner; ≤35% ENRAGE (invulnerable 2.5 s) -> PHASE3 at x1.15 speed; ≤25% wave of 3', sl.wave1 === 2 && sl.p2 === 2 && sl.b2 === 'SLITHER — PHASE 2' && sl.enrage === 'ENRAGE' && sl.einv && sl.p3 === 3 && Math.abs(sl.spd - 8.625) < 1e-6 && sl.wave3 === 3);
  check('HP floor 10% -> LAST STAND, 12 s window, "LAST STAND — SLINGSHOT HIM!"', sl.ls === 4 && Math.abs(sl.hp - 0.1) < 1e-6 && sl.win > 11.9 && sl.wl === 'LAST STAND — SLINGSHOT HIM!', JSON.stringify({ hp: sl.hp, win: sl.win, wl: sl.wl }));
  const ko = await ev(() => {
    const g = window.__gmd.game; const k = g.allies[0]; k.processing = true; for (const x of g.vipers) x.health.removeFromMatch();
    k.teleport(g.vixen.pos.clone().add(g.vixen.pos.clone().set(1.5, 0, 0)), 0); g.vixen.health.current = 300; g.chaos.current = 1; window.__gmd.step(2, false);
    const r = { gate: g.finisher.gateReason }; window.__gmd.tap('shatter_slingshot'); window.__gmd.step(2, false); r.busy = g.finisher.busy;
    let n = 0; while (n < 600 && window.__gmd.state().match !== 'WON') { window.__gmd.step(5, false); n += 5; }
    const s = window.__gmd.state(); r.match = s.match; r.banner = s.banner; r.phase = g.slither.phase; r.vis = g.slither.visible; r.frames = n;
    return r;
  });
  check('Slingshot at ≤10% = KO flight -> boss_knocked_out -> VictoryController -> WON + banner KNOCKOUT!', ko.gate === '' && ko.busy && ko.match === 'WON' && ko.banner === 'KNOCKOUT!' && ko.phase === 5 && !ko.vis, JSON.stringify(ko));
  const sv = await ev(() => JSON.parse(localStorage.getItem('gm_save_cfg') || '{}').GM_P0);
  check('GameFlow: +250 scrap, round 2, no scene transition from Hyperdrive', sv.scrap === 250 && sv.round === 2, JSON.stringify(sv));
  await page.waitForFunction(() => window.__gmd.state().overlay, { timeout: 30000, polling: 100 }).catch(() => {});
  st = await S();
  const ov = await ev(() => ({ head: document.querySelector('[data-n="RoundUpgrade"] [data-n="Head"] .lbl')?.textContent, cards: document.querySelectorAll('[data-n="RoundUpgrade"] [data-n^="Card_"]').length, paused: window.__gmd.game.paused }));
  check('RoundUpgradeOverlay: "KNOCKOUT! UPGRADE BEFORE FIGHT 2", 3 offers, tree paused', st.overlay && ov.head === 'KNOCKOUT! UPGRADE BEFORE FIGHT 2' && ov.cards === 3 && ov.paused, JSON.stringify(ov));
  await ev(() => { const o = window.__gmd.game.overlay; o.offers = [4, 0, 6]; o.sel = 0; o.build(); });
  await ev(() => window.__gmd.render()); await page.screenshot({ path: `${OUT}/web_upgrade_overlay.png` });
  await page.keyboard.press('Enter'); await sleep(300);
  await ev(() => window.__gmd.render()); await page.screenshot({ path: `${OUT}/web_upgrade_confirm.png` });
  const conf = await ev(() => document.querySelector('[data-n="Confirm"] [data-n="Q"] .lbl')?.textContent);
  check('Enter -> confirm box "TAKE RESONANT HITS?"', conf === 'TAKE RESONANT HITS?', conf);
  await ev(() => { window.__gmd.game.ready = false; document.querySelector('[data-n="Btn_CONFIRM"]').click(); });
  await page.waitForFunction(() => window.__gmd.game.ready && window.__gmd.state().match === 'FIGHTING', { timeout: 120000, polling: 500 }).catch(() => {});
  await step(3);
  const lo = await ev(() => { const g = window.__gmd.game; return { picks: window.__gmd.state().picks, chip: document.querySelector('[data-n="LoadoutChip"] .lbl')?.textContent, hk: g.vixen.combat.heavy[1].damage }; });
  check('CONFIRM: +RESONANT HITS 1 -> retry; chip "UPGRADES: RESONANT HITS 1", Heavy Kick 45 -> 54', lo.picks === 1 && lo.chip === 'UPGRADES: RESONANT HITS 1' && Math.abs(lo.hk - 54) < 1e-6, JSON.stringify(lo));
  const ml = await ev(() => {
    const g = window.__gmd.game; window.__gmd.freezeHostiles(); window.__gmd.parkAllies(); const b = g.slither; b.processing = true; b.teleport(b.pos.clone().set(0, 0.4, -195), Math.PI);
    g.vixen.teleport(b.pos.clone().set(0, 0.4, -186), 0); window.__gmd.step(2, false);
    b.busy = false; b.stopAgent(); b.brainToken++; b.mist(g.vixen.health, b.brainToken); window.__gmd.step(80, false);
    const r = { slow: g.vixen.speedMultiplier };
    g.vixen.teleport(b.pos.clone().set(0, 0.4, -190), 0); window.__gmd.step(2, false); b.phase = 2; b.busy = false; b.stopAgent(); b.brainToken++; b.snapFace(g.vixen.pos); b.lock(g.vixen.health, b.brainToken); window.__gmd.step(70, false);
    r.pinned = g.vixen.pinned; r.pinBy = g.vixen.pinnedBy === b; const off = g.vixen.pos.clone().sub(b.pos); r.pinDist = Math.hypot(off.x, off.z);
    const D = { amount: 10, source: g.vixen, kind: 'check', origin: g.vixen.pos.clone(), knockDir: g.vixen.pos.clone().set(0, 0, 0), knockForce: 0, knockUp: 0, stun: 0, shove: true, aiFinisher: false, unblockable: false };
    b.health.takeDamage(D); r.released = !g.vixen.pinned; r.move = b.currentMove; r.win = b.windowLeft;
    return r;
  });
  check('Venom-Mist: cloud slows family to 0.7', Math.abs(ml.slow - 0.7) < 1e-6, JSON.stringify(ml));
  check('Viper-Lock pins Vixen 1.4 m in front; a shove breaks it -> "STAGGERED — LOCK BROKEN" 3 s window', ml.pinned && ml.pinBy && Math.abs(ml.pinDist - 1.4) < 0.05 && ml.released && ml.move === 'STAGGERED — LOCK BROKEN' && Math.abs(ml.win - 3) < 0.05, JSON.stringify(ml));
}
const bad = errs.filter((e) => !/AudioContext|autoplay|GPU stall|WebGL: |Program Info Log|favicon/.test(e));
check('no console errors / warnings', bad.length === 0, bad.slice(0, 5).join(' | '));
fs.writeFileSync(OUT + '/results.json', JSON.stringify(results, null, 1));
console.log(`${results.filter((r) => r.ok).length}/${results.length} passed`);
await browser.close();
