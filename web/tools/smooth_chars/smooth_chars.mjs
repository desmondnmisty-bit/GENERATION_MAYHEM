// Character smoothing pass for GM GLBs (Godot assets + web copies).
//  1. Smooth normals: vertices that share a position (UV seams, material splits) have their normals merged when they are
//     within --angle degrees of each other; anything beyond it stays a hard edge.
//  2. Optional --subdiv 1: 1-to-4 subdivision with PN-triangle edge-midpoint curvature (Pi, Pj, Ni, Nj), so silhouettes round off
//     without shrinking. Edges touching a hard-edge vertex get a plain midpoint (hard edges stay hard, no cracks).
//     Skin joints/weights are merged at the midpoint (top 4 influences, renormalised). Original vertices are never moved.
// Usage: node smooth_chars.mjs <in.glb> <out.glb> [--angle 40] [--subdiv 0|1] [--max-tris-per-prim N]
import { NodeIO } from '@gltf-transform/core';
import { mkIO } from './inspect.mjs';
import fs from 'fs';
const [inp, outp] = process.argv.slice(2, 4);
const opt = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? +process.argv[i + 1] : d; };
const ANGLE = opt('angle', 40), SUB = opt('subdiv', 0), MAXT = opt('max-tris-per-prim', 1e9), ALPHA = opt('alpha', 0.5), PNN = opt('pn-normal', 0);
const cosT = Math.cos(ANGLE * Math.PI / 180);
const io = await mkIO();
const doc = await io.read(inp);
const stats = { prims: 0, vertsBefore: 0, vertsAfter: 0, trisBefore: 0, trisAfter: 0, mergedNormals: 0, hardGroups: 0, subdividedPrims: 0 };
const nrm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
for (const mesh of doc.getRoot().listMeshes()) {
  const prims = mesh.listPrimitives().filter((p) => p.getAttribute('POSITION') && p.getAttribute('NORMAL'));
  if (!prims.length) continue;
  // ---- 1. smooth normals across coincident positions (whole mesh, all prims)
  let diag = 0; { const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; const v = [0, 0, 0];
    for (const p of prims) { const pa = p.getAttribute('POSITION'); for (let i = 0; i < pa.getCount(); i++) { pa.getElement(i, v); for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], v[k]); mx[k] = Math.max(mx[k], v[k]); } } }
    diag = Math.hypot(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]); }
  const q = 1 / Math.max(1e-9, diag * 2e-6);
  const key = (v) => Math.round(v[0] * q) + ',' + Math.round(v[1] * q) + ',' + Math.round(v[2] * q);
  const groups = new Map(); const v3 = [0, 0, 0];
  prims.forEach((p, pi) => { const pa = p.getAttribute('POSITION'); for (let i = 0; i < pa.getCount(); i++) { pa.getElement(i, v3); const k = key(v3); let g = groups.get(k); if (!g) groups.set(k, g = []); g.push([pi, i]); } });
  const normals = prims.map((p) => { const na = p.getAttribute('NORMAL'); const arr = []; for (let i = 0; i < na.getCount(); i++) { const a = [0, 0, 0]; na.getElement(i, a); arr.push(nrm(a)); } return arr; });
  const smoothGroup = new Map(); // position key -> true when the group ended with a single normal
  for (const [k, g] of groups) {
    if (g.length < 2) { smoothGroup.set(k, true); continue; }
    const clusters = [];
    for (const [pi, i] of g) { const n = normals[pi][i]; let c = clusters.find((c) => c.rep[0] * n[0] + c.rep[1] * n[1] + c.rep[2] * n[2] >= cosT); if (!c) clusters.push(c = { rep: n, sum: [0, 0, 0], m: [] }); c.sum[0] += n[0]; c.sum[1] += n[1]; c.sum[2] += n[2]; c.m.push([pi, i]); }
    for (const c of clusters) { const avg = nrm(c.sum); for (const [pi, i] of c.m) { const o = normals[pi][i]; if (o[0] * avg[0] + o[1] * avg[1] + o[2] * avg[2] < 0.99999) stats.mergedNormals++; normals[pi][i] = avg; } }
    smoothGroup.set(k, clusters.length === 1); if (clusters.length > 1) stats.hardGroups++;
  }
  prims.forEach((p, pi) => { const na = p.getAttribute('NORMAL'); for (let i = 0; i < na.getCount(); i++) na.setElement(i, normals[pi][i]); });
  // ---- 2. subdivision
  if (!SUB) { for (const p of prims) { stats.prims++; stats.vertsBefore += p.getAttribute('POSITION').getCount(); stats.vertsAfter += p.getAttribute('POSITION').getCount(); const ix = p.getIndices(); const t = (ix ? ix.getCount() : p.getAttribute('POSITION').getCount()) / 3; stats.trisBefore += t; stats.trisAfter += t; } continue; }
  prims.forEach((p, pi) => {
    stats.prims++;
    const pos = p.getAttribute('POSITION'); const n0 = pos.getCount(); const ix = p.getIndices(); const I0 = ix ? Array.from(ix.getArray()) : [...Array(n0).keys()]; const tris0 = I0.length / 3;
    stats.vertsBefore += n0; stats.trisBefore += tris0;
    if (p.getMode() !== 4 || tris0 * 4 > MAXT || tris0 < 1) { stats.vertsAfter += n0; stats.trisAfter += tris0; return; }
    stats.subdividedPrims++;
    const sems = p.listSemantics(); const ac = {}; for (const s of sems) ac[s] = p.getAttribute(s);
    const P = []; const N = normals[pi]; { const a = [0, 0, 0]; for (let i = 0; i < n0; i++) { pos.getElement(i, a); P.push([a[0], a[1], a[2]]); } }
    const smooth = P.map((v) => smoothGroup.get(key(v)) === true);
    const data = {}; for (const s of sems) { const a = ac[s]; const ec = a.getElementSize(); data[s] = { ec, type: a.getType(), ctype: a.getComponentType(), norm: a.getNormalized(), arr: [] }; for (let i = 0; i < a.getCount(); i++) { const e = new Array(ec).fill(0); a.getElement(i, e); data[s].arr.push(e); } }
    const mids = new Map(); const out = [];
    const mid = (i, j) => {
      const k = i < j ? i * 4294967296 + j : j * 4294967296 + i; let m = mids.get(k); if (m !== undefined) return m;
      m = data.POSITION.arr.length; mids.set(k, m);
      const d = [P[j][0] - P[i][0], P[j][1] - P[i][1], P[j][2] - P[i][2]];
      const lin = [(P[i][0] + P[j][0]) / 2, (P[i][1] + P[j][1]) / 2, (P[i][2] + P[j][2]) / 2];
      let pm = lin, nm;
      const ni = N[i], nj = N[j];
      if (smooth[i] && smooth[j]) {
        const wi = d[0] * ni[0] + d[1] * ni[1] + d[2] * ni[2], wj = d[0] * nj[0] + d[1] * nj[1] + d[2] * nj[2];
        pm = [lin[0] + ALPHA * (- wi * ni[0] + wj * nj[0]) / 8, lin[1] + ALPHA * (- wi * ni[1] + wj * nj[1]) / 8, lin[2] + ALPHA * (- wi * ni[2] + wj * nj[2]) / 8];
        const dd = d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1; const vij = 2 * (d[0] * (nj[0] - ni[0]) + d[1] * (nj[1] - ni[1]) + d[2] * (nj[2] - ni[2])) / dd;
        nm = PNN ? nrm([ni[0] + nj[0] - vij * d[0], ni[1] + nj[1] - vij * d[1], ni[2] + nj[2] - vij * d[2]]) : nrm([ni[0] + nj[0], ni[1] + nj[1], ni[2] + nj[2]]);
      } else nm = nrm([ni[0] + nj[0], ni[1] + nj[1], ni[2] + nj[2]]);
      for (const s of sems) {
        const D = data[s]; let e;
        if (s === 'POSITION') e = pm; else if (s === 'NORMAL') e = nm;
        else if (s === 'JOINTS_0' || s === 'WEIGHTS_0' || /^(JOINTS|WEIGHTS)_/.test(s)) { e = null; }
        else { e = D.arr[i].map((v, c) => (v + D.arr[j][c]) / 2); }
        if (e) D.arr.push(e);
      }
      if (data.JOINTS_0 && data.WEIGHTS_0) {
        const acc = new Map(); const add = (vi) => { for (let c = 0; c < 4; c++) { const w = data.WEIGHTS_0.arr[vi][c]; if (w > 0) acc.set(data.JOINTS_0.arr[vi][c], (acc.get(data.JOINTS_0.arr[vi][c]) || 0) + w / 2); } };
        add(i); add(j); const top = [...acc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4); const sum = top.reduce((s, t) => s + t[1], 0) || 1;
        const jj = [0, 0, 0, 0], ww = [0, 0, 0, 0]; top.forEach((t, c) => { jj[c] = t[0]; ww[c] = t[1] / sum; });
        data.JOINTS_0.arr.push(jj); data.WEIGHTS_0.arr.push(ww);
      }
      return m;
    };
    for (let t = 0; t < I0.length; t += 3) { const a = I0[t], b = I0[t + 1], c = I0[t + 2]; const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); out.push(a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca); }
    const nNew = data.POSITION.arr.length;
    for (const s of sems) { const D = data[s]; const old = ac[s]; const acc = doc.createAccessor(old.getName() || s).setType(D.type).setBuffer(old.getBuffer());
      const flat = new (old.getArray().constructor)(nNew * D.ec); D.arr.forEach((e, i) => { for (let c = 0; c < D.ec; c++) flat[i * D.ec + c] = (flat instanceof Float32Array) ? e[c] : Math.round(s.startsWith('WEIGHTS') ? e[c] * (D.norm ? 1 : 1) : e[c]); });
      // normalised integer weights: getElement() already de-normalised, so convert back
      if (!(flat instanceof Float32Array) && D.norm) { const mx = flat instanceof Uint8Array ? 255 : flat instanceof Uint16Array ? 65535 : flat instanceof Int8Array ? 127 : 32767; D.arr.forEach((e, i) => { for (let c = 0; c < D.ec; c++) flat[i * D.ec + c] = Math.round(e[c] * mx); }); }
      acc.setArray(flat).setNormalized(D.norm); p.setAttribute(s, acc); }
    const idxAcc = doc.createAccessor('idx').setType('SCALAR').setBuffer(pos.getBuffer()).setArray(nNew > 65535 ? new Uint32Array(out) : new Uint16Array(out)); p.setIndices(idxAcc);
    stats.vertsAfter += nNew; stats.trisAfter += out.length / 3;
  });
}
await doc.transform((d) => { d.getRoot().listAccessors().forEach(() => {}); });
import { prune, dequantize } from '@gltf-transform/functions';
if (process.argv.includes('--dequantize')) { await doc.transform(dequantize()); for (const e of doc.getRoot().listExtensionsUsed()) if (e.extensionName === 'EXT_meshopt_compression' || e.extensionName === 'KHR_mesh_quantization') e.dispose(); }
await doc.transform(prune({ keepAttributes: true, keepLeaves: true, keepExtras: true }));
await io.write(outp, doc);
console.log(JSON.stringify({ in: inp.split('/').pop(), out: outp, inBytes: fs.statSync(inp).size, outBytes: fs.statSync(outp).size, ...stats }));
