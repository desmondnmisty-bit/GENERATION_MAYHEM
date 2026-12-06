// Character close-ups (skaters, IRS brute, Pink Vipers, Slither): full body + upper-body 3/4 per character.
// Usage: node tests/char_closeups.mjs <url> <outdir> <label>   (url = site root; ?gd=1 is appended)
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const URL = process.argv[2] || 'http://127.0.0.1:4193/'; const OUT = process.argv[3] || '/tmp/gm_closeups'; const LABEL = process.argv[4] || 'x';
const SIZE = +(process.env.GM_SIZE || 1024);
fs.mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', protocolTimeout: 900000,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', `--window-size=${SIZE},${SIZE}`, '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage(); await page.setViewport({ width: SIZE, height: SIZE });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
await page.evaluateOnNewDocument(() => { window.__gmNoAutoQuality = true; window.__gmHold = true; });
const sep = URL.includes('?') ? '&' : '?';
await page.goto(URL + sep + 'gd=1', { waitUntil: 'load', timeout: 180000 });
await page.keyboard.press('Escape');
await page.waitForFunction(() => window.__gmd && window.__gmd.ready, { timeout: 300000, polling: 1000 });
await page.addStyleTag({ content: '.gdui{display:none !important}' });
const step = (n, r = false) => page.evaluate((n, r) => window.__gmd.step(n, r), n, r);
await step(3);
async function cam(name, f_h, dist, upFrac) {
  await page.evaluate((dist, upFrac) => {
    const g = window.__gmd.game; const { f, fw, r, h } = window.__gc;
    g.camOverride = (c) => { const p = f.pos; const y = p.y + h * upFrac; const D = dist * h;
      c.position.set(p.x + fw.x * D * 0.82 + r.x * D * 0.55, y + h * 0.05, p.z + fw.z * D * 0.82 + r.z * D * 0.55); c.lookAt(p.x, y, p.z); c.fov = 35; c.updateProjectionMatrix(); };
  }, dist, upFrac);
  await page.evaluate(() => window.__gmd.step(3, true));
  await page.screenshot({ path: `${OUT}/${name}_${LABEL}.png` }); console.log('shot', name);
}
async function one(name, pickSrc, h) {
  const ok = await page.evaluate((src, h) => {
    const g = window.__gmd.game; const f = new Function('g', 'return (' + src + ')')(g); if (!f) return false;
    const all = [g.vixen, ...g.allies, ...g.brutes, ...g.vipers, ...(g.slither ? [g.slither] : [])];
    for (const o of all) if (o !== f) { o.processing = false; o.pos.set(200, -50, 200); }
    for (const v of g.visuals) v.root.visible = v.f === f;
    f.processing = false;
    const fw = f.forward ? f.forward() : { x: Math.sin(f.yaw), z: Math.cos(f.yaw) }; window.__gmd.tune({ hud: false });
    window.__gc = { f, fw: { x: fw.x, z: fw.z }, r: { x: -fw.z, z: fw.x }, h }; return true;
  }, pickSrc, h);
  if (!ok) { console.log('missing', name); return; }
  await step(3, true);
  await cam(name + '_full', h, 2.1, 0.5);
  await cam(name + '_close', h, 0.75, 0.78);
}
await page.evaluate(() => window.__gmd.park());
await one('vixen', 'g.vixen', 1.8);
await one('payton', 'g.allies.find(a=>/payton/i.test(a.name))', 1.8);
await one('brianna', 'g.allies.find(a=>/brianna/i.test(a.name))', 1.8);
await one('kailee', 'g.allies.find(a=>/kailee/i.test(a.name))', 1.8);
await one('irs_brute', 'g.brutes[0]', 1.8);
await page.evaluate(() => { window.__gmd.game.ready = false; void window.__gmd.reload('hyperdrive'); });
await page.waitForFunction(() => window.__gmd.game.ready && window.__gmd.state().level === 'hyperdrive', { timeout: 300000, polling: 500 });
await step(3);
for (const k of ['swarm', 'cobra', 'fang', 'hive']) await one('viper_' + k, `g.vipers.find(v=>String(v.kind).toLowerCase()==='${k}'||v.kind===${['swarm','cobra','fang','hive'].indexOf(k)})`, 2.0);
await one('slither', 'g.slither', 2.3);
fs.writeFileSync(`${OUT}/errors_${LABEL}.json`, JSON.stringify(errs, null, 1)); console.log('errors', errs.length, errs.slice(0, 8).join('\n'));
await browser.close();
