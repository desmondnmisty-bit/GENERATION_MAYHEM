import puppeteer from '/workspace/gm_wheelfix_1207/src/web/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const page = await browser.newPage();
await page.goto('http://localhost:4310/control/', { waitUntil: 'load' });
await page.waitForFunction(() => window.__gm && window.__gm.ready, { timeout: 180000 });
const r = await page.evaluate(() => {
  const g = window.__gm.game, out = {};
  for (const who of ['vixen', 'kailee']) {
    const a = g[who], list = [];
    a.cm.model.traverse((o) => {
      if (!o.isMesh) return;
      const geo = o.geometry, pos = geo.attributes.position, sk = geo.attributes.skinIndex, sw = geo.attributes.skinWeight;
      const e = { name: o.name, skinned: !!o.isSkinnedMesh, mat: o.material.name, count: pos.count, posType: pos.array.constructor.name, normalized: pos.normalized, nType: geo.attributes.normal?.array.constructor.name, index: !!geo.index, groups: geo.groups.length, shared: o.geometry.uuid, wheels: {} };
      if (o.isSkinnedMesh && sk) {
        const bones = o.skeleton.bones;
        for (let i = 0; i < pos.count; i++) {
          let bi = -1, bw = 0; for (let c = 0; c < 4; c++) { const w = sw.getComponent(i, c); if (w > bw) { bw = w; bi = sk.getComponent(i, c); } }
          const bn = bones[bi]?.name || '?'; if (!/wheel|skate/.test(bn)) continue;
          const W = e.wheels[bn] || (e.wheels[bn] = { n: 0, minW: 1, min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] });
          W.n++; W.minW = Math.min(W.minW, bw); const p = [pos.getX(i), pos.getY(i), pos.getZ(i)];
          for (let c = 0; c < 3; c++) { W.min[c] = Math.min(W.min[c], p[c]); W.max[c] = Math.max(W.max[c], p[c]); }
        }
        for (const W of Object.values(e.wheels)) { W.min = W.min.map((v) => +v.toFixed(3)); W.max = W.max.map((v) => +v.toFixed(3)); W.minW = +W.minW.toFixed(2); }
        e.bindMatrixIdentity = o.bindMatrix.equals(new o.bindMatrix.constructor());
        e.scale = o.scale.toArray().map((v) => +v.toFixed(4));
      }
      list.push(e);
    });
    out[who] = list;
  }
  return out;
});
console.log(JSON.stringify(r, null, 0));
await browser.close();
