import { mkIO } from './inspect.mjs';
const io=await mkIO();
for (const f of process.argv.slice(2)) { const d=await io.read(f); const rows=[]; let skinned=0;
 for (const m of d.getRoot().listMeshes()) for (const p of m.listPrimitives()) { const ix=p.getIndices(); const t=(ix?ix.getCount():p.getAttribute('POSITION').getCount())/3; const P=p.getAttribute('POSITION').getArray(); const I=ix?ix.getArray():null; let sum=0,cnt=0; const mn=[1e9,1e9,1e9],mx=[-1e9,-1e9,-1e9]; for(let i=0;i<P.length;i+=3) for(let k=0;k<3;k++){mn[k]=Math.min(mn[k],P[i+k]);mx[k]=Math.max(mx[k],P[i+k]);}
  for(let q=0;q<Math.min(I?I.length:0,3000);q+=3){ for(let e=0;e<3;e++){const a=I[q+e],b=I[q+(e+1)%3]; sum+=Math.hypot(P[3*a]-P[3*b],P[3*a+1]-P[3*b+1],P[3*a+2]-P[3*b+2]); cnt++;} }
  rows.push([m.getName(), t, +(sum/cnt).toFixed(4), !!p.getAttribute('JOINTS_0')]); }
 rows.sort((a,b)=>b[1]-a[1]); console.log(f.split('/').pop(), 'prims', rows.length, 'top', JSON.stringify(rows.slice(0,6))); }
