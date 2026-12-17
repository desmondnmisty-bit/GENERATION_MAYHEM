import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import * as meshopt from 'meshoptimizer';
export async function mkIO(){ const io=new NodeIO().registerExtensions(ALL_EXTENSIONS); try{ io.registerDependencies({'meshopt.decoder':meshopt.MeshoptDecoder,'meshopt.encoder':meshopt.MeshoptEncoder}); await meshopt.MeshoptDecoder.ready; await meshopt.MeshoptEncoder.ready;}catch(e){console.error('meshopt',e.message)} try{io.registerDependencies({'draco3d.decoder':await draco3d.createDecoderModule(),'draco3d.encoder':await draco3d.createEncoderModule()})}catch(e){console.error('draco',e.message)} return io; }
if (process.argv[1].endsWith('inspect.mjs')) {
 const io=await mkIO();
 for (const f of process.argv.slice(2)) {
  const doc=await io.read(f); let out={file:f.split('/').pop(), exts:doc.getRoot().listExtensionsUsed().map(e=>e.extensionName), prims:0, verts:0, tris:0, noNormal:0, flatTris:0, splitRatio:0, tex:[]};
  let uniq=0;
  for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) {
   out.prims++; const pos=p.getAttribute('POSITION'); const nor=p.getAttribute('NORMAL'); const idx=p.getIndices();
   out.verts+=pos.getCount(); if(!nor){out.noNormal++; continue;}
   const P=pos.getArray(), N=nor.getArray(); const I=idx?idx.getArray():[...Array(pos.getCount()).keys()]; out.tris+=I.length/3;
   const m=new Set(); for(let i=0;i<pos.getCount();i++) m.add(P[3*i].toFixed(5)+','+P[3*i+1].toFixed(5)+','+P[3*i+2].toFixed(5)); uniq+=m.size;
   for(let t=0;t<I.length;t+=3){ const a=I[t],b=I[t+1],c=I[t+2]; const d=(i,j)=>N[3*i]*N[3*j]+N[3*i+1]*N[3*j+1]+N[3*i+2]*N[3*j+2]; if(d(a,b)>0.9995&&d(b,c)>0.9995&&d(a,c)>0.9995) out.flatTris++; }
  }
  out.splitRatio=+(out.verts/uniq).toFixed(2); out.flatPct=+(100*out.flatTris/Math.max(1,out.tris)).toFixed(1);
  for (const t of doc.getRoot().listTextures()) { const im=t.getImage(); out.tex.push(t.getMimeType().split('/')[1]+':'+(t.getSize()||[]).join('x')); }
  out.tex=[...new Set(out.tex)].join(' ');
  console.log(JSON.stringify(out));
 }
}
