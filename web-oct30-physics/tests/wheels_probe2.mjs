import puppeteer from '/workspace/gm_wheelfix_1207/src/web/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const page = await browser.newPage();
await page.goto('http://localhost:4310/control/', { waitUntil: 'load' });
await page.waitForFunction(() => window.__gm && window.__gm.ready, { timeout: 180000 });
const r = await page.evaluate(() => {
  const g = window.__gm.game, out = {};
  const boxes = { 'KAILEE_Body_LOD1_1': [[0.213, 0.001, -0.11], [0.339, 0.258, 0.152]], 'VIXEN_Body_LOD1_1': [[0.265, -0.006, -0.276], [0.435, 0.546, 0.276]], 'VIXEN_Body_LOD1_4': [[0.265, -0.006, -0.276], [0.435, 0.546, 0.276]], 'VIXEN_Body_LOD1_5': [[0.265, -0.006, -0.276], [0.435, 0.546, 0.276]], 'VIXEN_Body_LOD1_6': [[0.265, -0.006, -0.276], [0.435, 0.546, 0.276]], 'VIXEN_Body_LOD1_3': [[0.265, -0.006, -0.276], [0.435, 0.546, 0.276]] };
  for (const who of ['vixen', 'kailee']) g[who].cm.model.traverse((o) => {
    if (!o.isSkinnedMesh || !boxes[o.name]) return;
    const [mn, mx] = boxes[o.name], pos = o.geometry.attributes.position, sk = o.geometry.attributes.skinIndex, sw = o.geometry.attributes.skinWeight;
    let inside = 0, nonWheel = 0; const nb = {};
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (x < mn[0] || x > mx[0] || y < mn[1] || y > mx[1] || z < mn[2] || z > mx[2]) continue;
      inside++; let bi = -1, bw = 0; for (let c = 0; c < 4; c++) { const w = sw.getComponent(i, c); if (w > bw) { bw = w; bi = sk.getComponent(i, c); } }
      const bn = o.skeleton.bones[bi].name; if (!/wheel/.test(bn)) { nonWheel++; nb[bn] = (nb[bn] || 0) + 1; }
    }
    out[o.name] = { inside, nonWheel, nb };
  });
  const tracks = new Set(); for (const [k, c] of Object.entries((window.__gm.assets && 0) || {})) {}
  for (const a of Object.values(g.vixen.cm.actions)) for (const t of a.getClip().tracks) if (/wheel|skate/i.test(t.name)) tracks.add(a.getClip().name + ':' + t.name);
  out.wheelTracks = [...tracks].slice(0, 20); out.nClips = Object.keys(g.vixen.cm.actions).length;
  const b = g.vixen.cm.bones; out.vixenBoneKeys = Object.keys(b).filter((k) => /wheel|skate/.test(k));
  return out;
});
console.log(JSON.stringify(r, null, 1));
await browser.close();
