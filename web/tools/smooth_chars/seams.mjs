import { mkIO } from './inspect.mjs';
const io=await mkIO();
for (const f of process.argv.slice(2)) { const doc=await io.read(f);
 const bins={same:0,'1-5':0,'5-15':0,'15-30':0,'30-60':0,'60+':0}; let groups=0, tris=0, degenerate=0, nm=0, mats=new Set();
 for (const m of doc.getRoot().listMaterials()) { if (m.getNormalTexture()) nm++; }
 for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) {
  const pos=p.getAttribute('POSITION'), nor=p.getAttribute('NORMAL'); const n=pos.getCount(); const g=new Map();
  const v=[0,0,0], w=[0,0,0];
  for (let i=0;i<n;i++){ pos.getElement(i,v); const k=v[0].toFixed(4)+','+v[1].toFixed(4)+','+v[2].toFixed(4); (g.get(k)||g.set(k,[]).get(k)).push(i); }
  const N=[]; for(let i=0;i<n;i++){ const a=[0,0,0]; nor.getElement(i,a); const l=Math.hypot(...a)||1; N.push([a[0]/l,a[1]/l,a[2]/l]); }
  for (const idx of g.values()) { if (idx.length<2) continue; groups++; let mn=1; for (let a=0;a<idx.length;a++) for(let b=a+1;b<idx.length;b++){ const A=N[idx[a]],B=N[idx[b]]; mn=Math.min(mn,A[0]*B[0]+A[1]*B[1]+A[2]*B[2]); }
    const ang=Math.acos(Math.max(-1,Math.min(1,mn)))*180/Math.PI; const k=ang<0.5?'same':ang<5?'1-5':ang<15?'5-15':ang<30?'15-30':ang<60?'30-60':'60+'; bins[k]++; }
 }
 console.log(f.split('/').pop(), 'normalMapMaterials', nm, 'splitPositions', groups, JSON.stringify(bins)); }
