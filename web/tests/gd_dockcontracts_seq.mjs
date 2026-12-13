// Dock Contracts callout-sequence parity probe: replays tools/dock_contracts_shots.gd (scream 1.6 s, surge 3.0 s, scream 6.5 s, 14 s) on the web build.
// node tests/gd_dockcontracts_seq.mjs <hyperdrive|dockyard>
import puppeteer from 'puppeteer-core';
const LEVEL = process.argv[2] || 'hyperdrive';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', protocolTimeout: 900000,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--window-size=640,360'] });
const page = await browser.newPage(); await page.setViewport({ width: 640, height: 360 });
await page.evaluateOnNewDocument(() => { window.__gmNoAutoQuality = true; window.__gmHold = true; });
await page.goto('http://localhost:4191/?gd=1' + (LEVEL === 'hyperdrive' ? '&level=hyperdrive' : ''), { waitUntil: 'load', timeout: 180000 });
await page.keyboard.press('Escape');
await page.waitForFunction(() => window.__gmd && window.__gmd.ready, { timeout: 300000, polling: 1000 });
const step = (n) => page.evaluate((n) => window.__gmd.step(n, false), n);
// same sequence as tools/dock_contracts_shots.gd: scream 1.6 s, surge(1.0) 3.0 s, scream 6.5 s (cooldown reset), run 14 s
await step(96); console.log('scream1', await page.evaluate(() => window.__gmd.game.dcKit.tryScream()));
await step(84); await page.evaluate(() => { const g = window.__gmd.game; g.chaos.surge(1.0, g.dcKit.vixen); });
await step(210); console.log('scream2', await page.evaluate(() => { const k = window.__gmd.game.dcKit; k.screamCd = 0; return k.tryScream(); }));
await step(450);
const s = await page.evaluate(() => { const k = window.__gmd.game.dcKit; return { log: k.log, score: k.score, combo: k.combo, maxCombo: k.maxCombo }; });
console.log(JSON.stringify(s));
await browser.close();
