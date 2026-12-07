import puppeteer from '/workspace/gm_wheelfix_1207/src/web/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';
const name = process.argv[2];
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const page = await browser.newPage(); await page.setViewport({ width: 640, height: 360 });
await page.goto(`http://localhost:4310/${name}/`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__gm && window.__gm.ready, { timeout: 180000 });
await page.evaluate(() => { document.getElementById('cold-open')?.remove(); document.getElementById('btn-play').click(); });
await new Promise((r) => setTimeout(r, 800));
const r = await page.evaluate(() => {
  const g = window.__gm.game, out = [];
  g.scene.traverse((o) => { if (!o.visible) return; const p = new o.position.constructor(); o.getWorldPosition(p); if (Math.abs(p.x - 2.5) < 3 && Math.abs(p.z - 22) < 4 && (o.isMesh || o.isLight)) { const m = o.material; out.push({ n: o.name, t: o.type, p: [p.x.toFixed(1), p.y.toFixed(2), p.z.toFixed(1)], col: m?.color?.getHexString(), em: m?.emissive?.getHexString(), ei: m?.emissiveIntensity, op: m?.opacity, li: o.intensity, parent: o.parent?.name || o.parent?.type }); } });
  return { out, pickups: g.pickups.map((p) => [p.kind || p.type, p.mesh.position.toArray().map((v) => +v.toFixed(1))]) };
});
console.log(JSON.stringify(r, null, 0));
await browser.close();
