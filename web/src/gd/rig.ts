// WarRigVisual.hang + SkaterRigDresser + SkaterWheelDriver + CharacterSpecials for the Godot Dockyard fighters,
// plus the Iron Rose Syndicate IRS_02 brute (IronRoseBrute._fit_mesh) and the family TeamRing discs.
// Fighter root: rotation.y = yaw + PI (the shared web rig code expects web heading; the model holder adds the other PI).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { HERO_HEIGHT, V002_WARRIG_URLS, SkaterWheelDriver, dressSkaterRig, glideClips } from '../skaterrig';
import { inPlaceClip } from '../lockstep';
import { addFlash, type FlashMat } from '../assets';
import { GameFlow, gcol, moveToward } from './core';
import type { Fighter } from './core';
import { FighterAnimator } from './anim';

const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
/** Character textures sample with 8x anisotropy (three clamps to the GPU maximum) so grazing angles do not smear into blocky bands. */
export function anisotropic(root: THREE.Object3D, level = 8) {
  root.traverse((o) => { const m = (o as THREE.Mesh).material; if (!m) return; for (const mm of Array.isArray(m) ? m : [m]) for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap']) { const t = (mm as any)[k] as THREE.Texture | null; if (t && t.anisotropy < level) { t.anisotropy = level; t.needsUpdate = true; } } });
}
/** aniso=false for level worlds (their materials stay as authored); characters keep the default. */
export function loadGltf(url: string, aniso = true) { return new Promise<import('three/examples/jsm/loaders/GLTFLoader.js').GLTF>((res, rej) => loader.load(url, (g) => { if (aniso) anisotropic(g.scene); res(g); }, undefined, rej)); }

export interface RigHandle {
  root: THREE.Group; lean: THREE.Group; model: THREE.Object3D | null; driver: SkaterWheelDriver | null; mixer: THREE.AnimationMixer | null;
  mats: THREE.Material[]; sockets: Map<string, THREE.Object3D>; visualScale: number; wheelTrack: { half: number; z: number } | null;
  socket(bone: string): THREE.Object3D | null;
}

/** Godot StandardMaterial3D with emission (energy multiplier, sRGB colours). */
export function emissiveMat(c: THREE.Color, energy: number, opts: { metallic?: number; roughness?: number; darken?: number } = {}) {
  const base = c.clone().multiplyScalar(1 - (opts.darken ?? 0));
  return new THREE.MeshStandardMaterial({ color: base, metalness: opts.metallic ?? 0, roughness: opts.roughness ?? 0.5, emissive: c, emissiveIntensity: energy });
}

export function makeRoot(name: string) { const root = new THREE.Group(); root.name = name; const lean = new THREE.Group(); lean.name = name + '-VisualRoot'; root.add(lean); return { root, lean }; }

/** TeamRing (scenes/characters/*.tscn): CylinderMesh r 0.65 h 0.01 at y 0.03, emissive 1.5, no shadow. */
export function teamRing(color: THREE.Color) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.4, emissive: color, emissiveIntensity: 1.5 });
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 0.01, 48), m); mesh.position.y = 0.03; mesh.name = 'TeamRing'; mesh.castShadow = false; mesh.receiveShadow = true;
  return mesh;
}

export async function hangWarRig(key: string, f: Fighter, root: THREE.Group, lean: THREE.Group, animator: FighterAnimator): Promise<RigHandle> {
  const h: RigHandle = { root, lean, model: null, driver: null, mixer: null, mats: [], sockets: new Map(), visualScale: 1, wheelTrack: null, socket: () => null };
  const g = await loadGltf(V002_WARRIG_URLS[key]);
  const m = g.scene; m.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(m); const sz = bb.getSize(new THREE.Vector3());
  const sc = HERO_HEIGHT / Math.max(1e-4, sz.y);
  m.scale.setScalar(sc); m.position.set(0, -bb.min.y * sc, 0); h.visualScale = sc;
  const holder = new THREE.Group(); holder.name = key + '-WarRig'; holder.add(m); holder.rotation.y = Math.PI;
  lean.add(holder); holder.updateMatrixWorld(true);
  const dressed = dressSkaterRig(m, sc);
  holder.traverse((o) => { const me = o as THREE.Mesh; if (me.isMesh) { me.castShadow = true; me.receiveShadow = true; me.frustumCulled = false; const arr = Array.isArray(me.material) ? me.material : [me.material]; for (const mm of arr) { addFlash(mm); h.mats.push(mm); } } });
  lean.updateMatrixWorld(true);
  if (dressed.wheels.length) {
    root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(); let low = Infinity; const p = new THREE.Vector3();
    for (const w of dressed.wheels) w.node.traverse((o) => { const me = o as THREE.Mesh; if (!me.isMesh) return; const pa = me.geometry.getAttribute('position'); for (let i = 0; i < pa.count; i++) { p.fromBufferAttribute(pa, i).applyMatrix4(me.matrixWorld).applyMatrix4(inv); low = Math.min(low, p.y); } });
    if (isFinite(low)) m.position.y -= low / Math.max(1e-6, holder.scale.y);
    const r = dressed.wheels.reduce((a, w) => a + w.radius, 0) / dressed.wheels.length;
    const body = { pos: f.pos, get vel() { return f.velocity; }, get heading() { return f.yaw + Math.PI; }, get y() { return f.pos.y; }, get grounded() { return f.onFloor || (f as any).isGrounded === true; } };
    h.driver = new SkaterWheelDriver(body as any, root, lean, m, dressed.wheels, r);
    h.driver.drifting = () => (f as any).isDrifting === true;
    root.updateMatrixWorld(true); const inv2 = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const xs = dressed.wheels.map((w) => new THREE.Vector3().setFromMatrixPosition(w.node.matrixWorld).applyMatrix4(inv2));
    h.wheelTrack = { half: Math.abs(xs[0].x - xs[xs.length - 1].x) / 2, z: (xs[0].z + xs[xs.length - 1].z) / 2 };
  }
  if (g.animations.length) {
    const mixer = new THREE.AnimationMixer(m); const actions: Record<string, THREE.AnimationAction> = {};
    for (const clip of glideClips(g.animations)) actions[clip.name] = mixer.clipAction(inPlaceClip(clip));
    h.mixer = mixer; animator.configure(mixer, actions);
  }
  // WarRigVisual.socket(bone): BoneAttachment3D under the skeleton
  const bones = new Map<string, THREE.Object3D>(); m.traverse((o) => { if ((o as THREE.Bone).isBone) bones.set(o.name, o); });
  h.socket = (bone: string) => {
    if (h.sockets.has(bone)) return h.sockets.get(bone)!;
    const b = bones.get(bone); if (!b) return null;
    const att = new THREE.Group(); att.name = 'Attach_' + bone; b.add(att); h.sockets.set(bone, att); return att;
  };
  h.model = m;
  f.setFlash = (v, c) => { for (const mm of h.mats) { const u = (mm as FlashMat).userData; if (u.flash) { u.flash.value = v; u.flashColor.value.copy(c); } } };
  return h;
}

/** IronRoseBrute: IRS_02 under MeshRoot, scaled to model_height 1.8 and centred on XZ, feet on Y=0. No clips ship with it. */
export async function hangBrute(f: Fighter, lean: THREE.Group): Promise<RigHandle> { return hangFitted('gd/enemies/IRS_02_LOD0.glb', 1.8, f, lean); }

const fittedCache = new Map<string, Promise<THREE.Object3D>>();
/** WorldPropHang.fit_bottom_center(mesh_root, inst, height, Fit.HEIGHT) under a MeshRoot (Pink Vipers, Slither, brutes).
 *  GLBs are parsed once; each instance clones the hierarchy and its materials (per-fighter hit flash). */
export async function hangFitted(url: string, height: number, f: Fighter, lean: THREE.Group): Promise<RigHandle> {
  let p = fittedCache.get(url); if (!p) { p = loadGltf(url).then((g) => g.scene); fittedCache.set(url, p); }
  const src = await p; const inst = src.clone(true);
  inst.traverse((o) => { const me = o as THREE.Mesh; if (me.isMesh) me.material = Array.isArray(me.material) ? me.material.map((m) => m.clone()) : me.material.clone(); });
  const meshRoot = new THREE.Group(); meshRoot.name = 'MeshRoot'; lean.add(meshRoot); meshRoot.add(inst);
  // Godot faces -Z; web root carries +PI, so turn the instance holder by PI like the rigs
  meshRoot.rotation.set(0, Math.PI, 0, 'YXZ');
  inst.updateMatrixWorld(true); meshRoot.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(meshRoot.matrixWorld).invert(); const box = new THREE.Box3(); const tmp = new THREE.Box3();
  inst.traverse((o) => { const me = o as THREE.Mesh; if (me.isMesh) { me.geometry.computeBoundingBox(); tmp.copy(me.geometry.boundingBox!).applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, me.matrixWorld)); box.union(tmp); } });
  const s = height / Math.max(1e-4, box.max.y - box.min.y); const c = box.getCenter(new THREE.Vector3());
  inst.applyMatrix4(new THREE.Matrix4().makeScale(s, s, s).setPosition(-c.x * s, -box.min.y * s, -c.z * s)); // pre * inst.transform
  const mats: THREE.Material[] = [];
  inst.traverse((o) => { const me = o as THREE.Mesh; if (me.isMesh) { me.castShadow = true; me.receiveShadow = true; const arr = Array.isArray(me.material) ? me.material : [me.material]; for (const mm of arr) { addFlash(mm); mats.push(mm); } } });
  f.setFlash = (v, col) => { for (const mm of mats) { const u = (mm as FlashMat).userData; if (u.flash) { u.flash.value = v; u.flashColor.value.copy(col); } } };
  return { root: lean.parent as THREE.Group, lean, model: meshRoot, driver: null, mixer: null, mats, sockets: new Map(), visualScale: s, wheelTrack: null, socket: () => null };
}

// ---------------------------------------------------------------- CharacterSpecials (weapon sockets)
export class CharacterSpecials {
  blades: THREE.Group[] = []; gauntlets: THREE.Mesh[] = []; resonator: THREE.Mesh | null = null; cannons: THREE.Object3D[] = [];
  bladeAmount = 0; bladeUntil = 0; nextGauntlet = 0; gauntletHeat = [0, 0];
  bladeColor = gcol(0.16, 0.48, 1); gauntletColor = gcol(0.1, 0.85, 0.5); coilHot = gcol(1, 0.5, 0.1); resonatorColor = gcol(1, 0.25, 0.65); cannonColor = gcol(0.55, 0.2, 0.85);
  bladeLength = 0.55; bladeExtend = 0.08; bladeHold = 0.7;
  constructor(public who: string, public rig: RigHandle, public fx: { sphere(at: THREE.Vector3, d: number, c: THREE.Color, sec: number, em?: number): void }) { this.build(); }
  private holder(bone: string) { const s = this.rig.socket(bone); if (!s) return null; const hh = new THREE.Group(); hh.name = 'Gear_' + bone; s.add(hh); s.updateWorldMatrix(true, false); const ws = new THREE.Vector3(); s.getWorldScale(ws); hh.scale.setScalar(1 / Math.max(1e-4, ws.x)); return hh; }
  private em(c: THREE.Color, e: number) { const m = new THREE.MeshStandardMaterial({ color: c.clone().multiplyScalar(0.6), metalness: 0.6, roughness: 0.35, emissive: c.clone(), emissiveIntensity: e }); return m; }
  private build() {
    const deg = THREE.MathUtils.degToRad;
    if (this.who === 'kailee') {
      for (const bone of ['Socket_Blade_L', 'Socket_Blade_R']) { const hh = this.holder(bone); if (!hh) continue;
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.08, this.bladeLength), this.em(this.bladeColor, 4)); blade.name = 'ThermalBlade'; blade.position.set(0, 0, -this.bladeLength * 0.5);
        const pivot = new THREE.Group(); pivot.name = 'BladePivot'; hh.add(pivot); pivot.add(blade); pivot.scale.set(1, 1, 0.001); pivot.visible = false; this.blades.push(pivot); }
    } else if (this.who === 'brianna') {
      for (const bone of ['Socket_L_Hand', 'Socket_R_Hand']) { const hh = this.holder(bone); if (!hh) continue;
        const gm = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.2, 24), this.em(this.gauntletColor, 1.5)); gm.name = 'ThermalCoilGauntlet'; gm.rotation.x = deg(90); hh.add(gm);
        // Godot TorusMesh lies in XZ (axis Y); three TorusGeometry lies in XY, so rotate it flat
        const r = (0.07 + 0.1) / 2, tube = (0.1 - 0.07) / 2; const coil = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 12, 32), this.em(this.coilHot, 2)); coil.rotation.x = deg(90); coil.name = 'Coil'; gm.add(coil); this.gauntlets.push(gm); }
    } else if (this.who === 'payton') {
      for (const bone of ['Socket_L_Shoulder_Gatling', 'Socket_R_Shoulder_Gatling']) { const hh = this.holder(bone); if (!hh) continue;
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.42, 24), this.em(this.cannonColor, 1.2)); b.name = 'Drum100Barrel'; b.rotation.x = deg(90); b.position.set(0, 0, -0.18); hh.add(b); this.cannons.push(hh); }
    } else {
      const hh = this.holder('Socket_Mouth_SonicScream');
      if (hh) { const r = (0.035 + 0.06) / 2, tube = (0.06 - 0.035) / 2; const t = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 12, 32), this.em(this.resonatorColor, 3)); t.name = 'SonicResonator';
        // TorusMesh (axis Y) rotated 90 deg about X -> axis along Z
        t.position.set(0, -0.06, -0.04); hh.add(t); this.resonator = t; }
    }
  }
  private resT = -1;
  onAttacked(kind: string) {
    if (kind === 'blade') this.bladeUntil = GameFlow.now + this.bladeHold;
    else if (kind === 'gauntlet' && this.gauntlets.length) { const i = this.nextGauntlet % this.gauntlets.length; this.nextGauntlet++; this.gauntletHeat[i] = 1; this.fx.sphere(this.gauntlets[i].getWorldPosition(new THREE.Vector3()), 0.25, this.coilHot, 0.12, 4); }
    else if (kind === 'cannon') for (const c of this.cannons) this.fx.sphere(c.getWorldPosition(new THREE.Vector3()), 0.22, gcol(1, 0.85, 0.1), 0.1, 4);
  }
  onVixenAttack(name: string) { if (this.resonator && (name.startsWith('Heavy') || name === 'Aerial Strike')) this.resT = 0; }
  process(dt: number) {
    if (this.blades.length) { const want = GameFlow.now < this.bladeUntil ? 1 : 0; this.bladeAmount = moveToward(this.bladeAmount, want, dt / Math.max(0.01, this.bladeExtend));
      for (const b of this.blades) { b.visible = this.bladeAmount > 0.01; b.scale.set(1, 1, Math.max(0.001, this.bladeAmount)); } }
    for (let i = 0; i < this.gauntlets.length; i++) if (this.gauntletHeat[i] > 0) { this.gauntletHeat[i] = Math.max(0, this.gauntletHeat[i] - dt * 3); const m = this.gauntlets[i].material as THREE.MeshStandardMaterial; m.emissive.copy(this.gauntletColor).lerp(this.coilHot, this.gauntletHeat[i]); m.emissiveIntensity = 1.5 + 3 * this.gauntletHeat[i]; }
    if (this.resonator && this.resT >= 0) { this.resT += dt; const t = this.resT; const s = t < 0.08 ? 1 + 0.8 * (t / 0.08) : t < 0.28 ? 1.8 - 0.8 * ((t - 0.08) / 0.2) : 1; this.resonator.scale.setScalar(s); if (t >= 0.28) this.resT = -1; }
  }
}
