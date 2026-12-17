// Dock Contracts parity run (Misty 12-13): mirrors tools/dock_contracts_shots.gd + verify_port _check_dock_contracts.
// node tests/gd_dockcontracts.mjs <url> <outdir> <level> <seconds>
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const URL = process.argv[2] || 'http://127.0.0.1:4191/';
const OUT = process.argv[3] || '/tmp/gm_dc_web_shots';
const LEVEL = process.argv[4] || 'dockyard';
const SECS = +(process.argv[5] || 22);
fs.mkdirSync(OUT, { recursive: true });
const W = +(process.env.GM_W || 1280), H = +(process.env.GM_H || 720);
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', protocolTimeout: 900000,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--window-size=' + W + ',' + H, '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
await page.setViewport({ width: W, height: H });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
await page.evaluateOnNewDocument(() => { window.__gmNoAutoQuality = true; window.__gmHold = true; });
await page.goto(URL + '?gd=1' + (LEVEL === 'hyperdrive' ? '&level=hyperdrive' : ''), { waitUntil: 'load', timeout: 180000 });
const coSrc = await page.evaluate(() => { const v = document.querySelector('video'); return v ? v.currentSrc || v.src : ''; });
await page.keyboard.press('Escape');
await page.waitForFunction(() => window.__gmd && window.__gmd.ready, { timeout: 300000, polling: 1000 });
const S = () => page.evaluate(() => window.__gmd.state());
const step = (n, r = false) => page.evaluate((n, r) => window.__gmd.step(n, r), n, r);
const res = { level: LEVEL, coldOpenSrc: coSrc, checks: {}, shots: [] };
const wired = await page.evaluate(() => { const g = window.__gmd.game; return { kit: !!g.dcKit, hud: !!g.dcHud, hdLink: !!(g.dcHud && g.dcHud.hyperdriveHud), offsets: g.allies.map((a) => a.followOffset.toArray()), sigArmed: g.allies.filter((a) => a.allyRole !== 0 && a.signatureEnabled).length,
  bind: (window.__gmd.game && true), helpHasScream: document.body.innerHTML.includes('SONIC SCREAM') }; });
res.checks.wired = wired;
const marks = [1, 2, 5, 7, 10, 13, 18, SECS];
let t = 0;
for (const m of marks) {
  const n = Math.round((m - t) * 60); if (n > 0) { await step(Math.max(0, n - 1)); await step(1, true); } t = m;
  if (m === 7 || m === 13) { await page.evaluate(() => window.__gmd.tap('sonic_scream')); await step(3); await step(1, true); }
  const name = 'web_' + (LEVEL === 'hyperdrive' ? 'hyper' : 'dock') + '_' + String(m).padStart(2, '0') + '.jpg';
  await page.screenshot({ path: OUT + '/' + name, type: 'jpeg', quality: 85 }); res.shots.push(name);
}
// force-fill the chaos meter to show the slingshot-ready aura + ring glow
await page.evaluate(() => { const g = window.__gmd.game; g.chaos.add(1); }); await step(40); await step(1, true);
const auraName = 'web_' + (LEVEL === 'hyperdrive' ? 'hyper' : 'dock') + '_aura.jpg'; await page.screenshot({ path: OUT + '/' + auraName, type: 'jpeg', quality: 85 }); res.shots.push(auraName);
const st = await S();
res.dc = st.dc; res.sfx = st.sfx; res.match = st.match; res.chaos = st.chaos;
res.checks.chestBuster = st.dc.log.find((l) => l[0].includes('CHEST BUSTER')) || null;
res.checks.areaClear = st.dc.log.find((l) => l[0].includes('AREA CLEAR')) || null;
res.checks.screams = st.dc.screams;
res.errors = errs.slice(0, 20);
fs.writeFileSync(OUT + '/result_' + LEVEL + '.json', JSON.stringify(res, null, 1));
console.log(JSON.stringify({ wired, cold: coSrc.split('/').pop(), chest: res.checks.chestBuster, area: res.checks.areaClear, screams: st.dc.screams, score: st.dc.score, maxCombo: st.dc.maxCombo, errs: errs.length, firstErr: errs[0] }));
await browser.close();
