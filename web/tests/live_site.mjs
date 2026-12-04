// Live-site check: console errors/warnings, failed requests, PostHog events (+ game registered), before/after screenshots.
// Usage: node tests/live_site.mjs <url> <outdir> <label> [legacy|godot]
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const URL = process.argv[2]; const OUT = process.argv[3]; const LABEL = process.argv[4] || 'live'; const MODE = process.argv[5] || 'godot';
fs.mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', protocolTimeout: 900000,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 720 });
if (process.env.REAL_UA) await page.setUserAgent('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'); // posthog-js drops events from HeadlessChrome UAs
const errs = [], ph = [], phResp = [], logs = [];
page.on('console', (m) => { const t = m.text(); if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + t); if (t.includes('[PostHog.js]')) logs.push(t.slice(0, 400)); });
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
page.on('requestfailed', (r) => errs.push('reqfail: ' + r.url() + ' ' + (r.failure()?.errorText || '')));
page.on('request', (r) => { if (r.url().includes('posthog.com') && r.method() === 'POST') ph.push(r.url()); });
page.on('response', (r) => { if (r.status() >= 400) errs.push('http' + r.status() + ': ' + r.url()); if (r.url().includes('posthog.com') && r.request().method() === 'POST') phResp.push(r.status() + ' ' + r.url().replace(/\?.*/, '')); });
await page.evaluateOnNewDocument(() => { window.__gmNoAutoQuality = true; localStorage.setItem('gm_save_cfg', JSON.stringify({ flags: { how_to_seen: true } })); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sep = URL.includes('?') ? '&' : '?';
await page.goto(URL + sep + '__posthog_debug=true', { waitUntil: 'load', timeout: 180000 });
await sleep(2500); await page.screenshot({ path: `${OUT}/${LABEL}_1_first_screen.png` });
const info = { url: URL, mode: MODE };
if (MODE === 'legacy') {
  await page.waitForFunction(() => window.__gm && window.__gm.ready, { timeout: 240000 }).catch(() => {});
  await page.evaluate(() => document.getElementById('cold-open')?.click()); await sleep(1200);
  await page.screenshot({ path: `${OUT}/${LABEL}_2_title.png` });
  await page.evaluate(() => document.getElementById('btn-play')?.click()); await sleep(9000);
  await page.screenshot({ path: `${OUT}/${LABEL}_3_gameplay.png` });
  info.legacyState = await page.evaluate(() => window.__gm && window.__gm.state);
} else {
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__gmd && window.__gmd.ready, { timeout: 300000, polling: 500 });
  await sleep(6000); await page.screenshot({ path: `${OUT}/${LABEL}_2_dockyard.png` });
  info.dock = await page.evaluate(() => { const s = window.__gmd.state(); return { level: s.level, match: s.match, banner: s.banner }; });
  await page.evaluate(() => { window.__gmd.game.ready = false; void window.__gmd.reload('hyperdrive'); });
  await page.waitForFunction(() => window.__gmd.game.ready && window.__gmd.state().level === 'hyperdrive', { timeout: 300000, polling: 500 });
  await sleep(6000); await page.screenshot({ path: `${OUT}/${LABEL}_3_hyperdrive.png` });
  info.hd = await page.evaluate(() => { const s = window.__gmd.state(); return { level: s.level, match: s.match, banner: s.banner, vipers: s.vipers.length }; });
}
await sleep(3000);
info.posthog = await page.evaluate(() => { const p = window.posthog; return p ? { loaded: !!p.__loaded, game: p.get_property('game'), distinct: !!p.get_distinct_id() } : null; });
const ignore = /AudioContext|autoplay|GPU stall|GL Driver Message|WebGL: |Program Info Log|favicon/;
const aborted = errs.filter((e) => /reqfail:.*(mp4|webm).*ERR_ABORTED/.test(e)); const bad = errs.filter((e) => !ignore.test(e) && !aborted.includes(e)); info.abortedMediaRequests = aborted.length;
info.errors = bad; info.posthogPosts = ph.length; info.posthogResponses = [...new Set(phResp)]; info.posthogDebugLog = logs.filter((l) => /send|capture/i.test(l)).slice(0, 6);
fs.writeFileSync(`${OUT}/${LABEL}_report.json`, JSON.stringify(info, null, 1)); console.log(JSON.stringify(info, null, 1));
await browser.close();
