// Port of the Godot v002 skater rig pipeline (branch skater-rules-1202, commits b6186aa + 21ed1ef):
//   scripts/art/war_rig_visual.gd       (HERO_HEIGHT 1.8, yaw 0 in Godot = PI here, no XZ re-centre)
//   scripts/art/skater_rig_dresser.gd   (adopt shipped Wheel_L / Wheel_R, neon slot re-emissive 3.0, body slots -> Mat_Armor_Matte / Mat_Metal_Silver)
//   scripts/art/skater_materials.gd     (slot colours / PBR values, scuff normal map baked from the same FastNoiseLite settings)
//   scripts/art/skater_wheel_driver.gd  (velocity-synced spin about the wheel's own axle, carve lean, ground lock, camber)
//   scripts/combat/fighter_animator.gd  (Lean_L/R + Drift_L/R held poses for the SkatePawn body, 0.2 s blends)
// Frame conversion: Godot forward = -Z, web forward = +Z (root.rotation.y = heading). v002 GLBs face glTF -Z, so the
// web hang turns them 180 deg; Godot's yaw_offset 0 is the same orientation relative to each engine's forward.
import * as THREE from 'three';

export const HERO_HEIGHT = 1.8;
export const RIG_REVISION = '_v002';
export const V002_WARRIG_URLS: Record<string, string> = {
  vixen: 'warrigs/prepared/GM_Vixen_WarRig_Prepared_v002.glb',
  payton: 'warrigs/prepared/GM_Payton_WarRig_Prepared_v002.glb',
  brianna: 'warrigs/prepared/GM_Brianna_WarRig_Prepared_v002.glb',
  kailee: 'warrigs/prepared/GM_Kailee_WarRig_Prepared_v002.glb',
};

// ---------------------------------------------------------------- SkaterMaterials
export const SKATER_MATS = {
  ARMOR_ALBEDO: 0x0d0d12, METAL_ALBEDO: 0xc4ccd4, NEON_PINK: 0xff2d92, NEON_CYAN: 0x3aedff, NEON_ENERGY: 3.0,
  armor: { metallic: 0.15, roughness: 0.55, normalScale: 0.6, uv1Scale: 3.0 },
  metal: { metallic: 0.9, roughness: 0.25 },
  neon: { metallic: 0.0, roughness: 0.4 },
};
let scuffTex: THREE.Texture | null = null;
/** SkaterMaterials.scuff_normal_map(): 256x256 seamless simplex FBM (seed 1202, freq 0.045, 3 octaves, bump 2.0), baked by Godot. */
function scuff(): THREE.Texture {
  if (!scuffTex) {
    scuffTex = new THREE.TextureLoader().load('tex/scuff_normal.png');
    scuffTex.wrapS = scuffTex.wrapT = THREE.RepeatWrapping;
    scuffTex.repeat.set(SKATER_MATS.armor.uv1Scale, SKATER_MATS.armor.uv1Scale);
    scuffTex.colorSpace = THREE.NoColorSpace;
  }
  return scuffTex;
}
export function armorMaterial() {
  const a = SKATER_MATS.armor;
  return new THREE.MeshStandardMaterial({ name: 'Mat_Armor_Matte', color: SKATER_MATS.ARMOR_ALBEDO, metalness: a.metallic, roughness: a.roughness,
    normalMap: scuff(), normalScale: new THREE.Vector2(a.normalScale, a.normalScale) });
}
export function metalMaterial() {
  return new THREE.MeshStandardMaterial({ name: 'Mat_Metal_Silver', color: SKATER_MATS.METAL_ALBEDO, metalness: SKATER_MATS.metal.metallic, roughness: SKATER_MATS.metal.roughness });
}
export function neonMaterial(c: THREE.Color) {
  return new THREE.MeshStandardMaterial({ name: 'Mat_Neon_Emissive', color: c.clone(), emissive: c.clone(), emissiveIntensity: SKATER_MATS.NEON_ENERGY,
    metalness: SKATER_MATS.neon.metallic, roughness: SKATER_MATS.neon.roughness });
}

// ---------------------------------------------------------------- SkaterRigDresser
const WHEEL_NODES = ['Wheel_L', 'Wheel_R'];
const WHEEL_BONES = ['LeftWheel', 'RightWheel'];
const KEEP_ORIGINAL_BONES = ['Head', 'Neck', 'Hand', 'Arm', 'Shoulder'];
const SMALL_HARDWARE_EXTENT = 0.07;
const PROFILE_BINS = 64;

export interface DressedWheel {
  node: THREE.Object3D;
  /** outer tire radius (m, incl. rig scale) */
  radius: number; halfWidth: number;
  /** surface-of-revolution profile (axle offset m / radius m), spin invariant */
  profX: Float32Array; profR: Float32Array;
  neon: THREE.Color;
}
export interface DressResult { wheels: DressedWheel[]; slotCounts: Record<string, number>; materials: THREE.Material[] }

function dominantBone(m: THREE.SkinnedMesh): string {
  const si = m.geometry.getAttribute('skinIndex'), sw = m.geometry.getAttribute('skinWeight');
  if (!si || !sw || !m.skeleton) return '';
  const acc = new Map<number, number>();
  for (let v = 0; v < si.count; v++) for (let k = 0; k < si.itemSize; k++) {
    const w = sw.getComponent(v, k); if (w <= 0) continue;
    const b = si.getComponent(v, k); acc.set(b, (acc.get(b) ?? 0) + w);
  }
  let best = -1, bw = -1; for (const [b, w] of acc) if (w > bw) { bw = w; best = b; }
  return best >= 0 ? m.skeleton.bones[best]?.name ?? '' : '';
}

function wheelMeshes(node: THREE.Object3D) { const out: THREE.Mesh[] = []; node.traverse((o) => { const me = o as THREE.Mesh; if (me.isMesh) out.push(me); }); return out; }

/** Vertices of the wheel in the wheel node's local frame (local X = axle). */
function wheelVerts(node: THREE.Object3D): THREE.Vector3[] {
  node.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(node.matrixWorld).invert(), out: THREE.Vector3[] = [];
  for (const me of wheelMeshes(node)) {
    const p = me.geometry.getAttribute('position'), mx = new THREE.Matrix4().multiplyMatrices(inv, me.matrixWorld);
    for (let i = 0; i < p.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(mx));
  }
  return out;
}

/** Kasa least-squares circle fit (SkaterRigDresser.fit_circle_center). */
function fitCircle(pts: [number, number][]): [number, number] {
  const n = pts.length; if (n < 3) return [0, 0];
  let mx = 0, my = 0; for (const [u, v] of pts) { mx += u; my += v; } mx /= n; my /= n;
  let suu = 0, svv = 0, suv = 0, suuu = 0, svvv = 0, suvv = 0, svuu = 0;
  for (const [pu, pv] of pts) { const u = pu - mx, v = pv - my; suu += u * u; svv += v * v; suv += u * v; suuu += u * u * u; svvv += v * v * v; suvv += u * v * v; svuu += v * u * u; }
  const det = suu * svv - suv * suv; if (Math.abs(det) < 1e-10) return [mx, my];
  const b1 = 0.5 * (suuu + suvv), b2 = 0.5 * (svvv + svuu);
  return [(b1 * svv - b2 * suv) / det + mx, (b2 * suu - b1 * suv) / det + my];
}

export function dressSkaterRig(scene: THREE.Object3D, rigScale: number): DressResult {
  const res: DressResult = { wheels: [], slotCounts: {}, materials: [] };
  const count = (k: string) => { res.slotCounts[k] = (res.slotCounts[k] ?? 0) + 1; };
  const wheelSet = new Set<THREE.Object3D>();
  for (let i = 0; i < WHEEL_NODES.length; i++) {
    const node = scene.getObjectByName(WHEEL_NODES[i]);
    if (!node || !(node.parent as THREE.Bone)?.isBone || node.parent!.name !== WHEEL_BONES[i]) { console.warn('[GM] SkaterRigDresser: shipped', WHEEL_NODES[i], 'not found on', WHEEL_BONES[i]); continue; }
    node.traverse((o) => wheelSet.add(o));
    const verts = wheelVerts(node);
    let lo = new THREE.Vector3(Infinity, Infinity, Infinity), hi = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
    for (const v of verts) { lo.min(v); hi.max(v); }
    const bc = lo.clone().add(hi).multiplyScalar(0.5);
    let r0 = 0; for (const v of verts) r0 = Math.max(r0, Math.hypot(v.y - bc.y, v.z - bc.z));
    const ring: [number, number][] = []; for (const v of verts) if (Math.hypot(v.y - bc.y, v.z - bc.z) >= 0.9 * r0) ring.push([v.y, v.z]);
    const [cy, cz] = fitCircle(ring);
    let rmax = 0; for (const v of verts) rmax = Math.max(rmax, Math.hypot(v.y - cy, v.z - cz));
    const profX = new Float32Array(PROFILE_BINS), profR = new Float32Array(PROFILE_BINS);
    for (let b = 0; b < PROFILE_BINS; b++) profX[b] = (lo.x + (hi.x - lo.x) * (b + 0.5) / PROFILE_BINS) * rigScale;
    for (const v of verts) { const bi = THREE.MathUtils.clamp(Math.floor((v.x - lo.x) / Math.max(hi.x - lo.x, 1e-5) * PROFILE_BINS), 0, PROFILE_BINS - 1); profR[bi] = Math.max(profR[bi], Math.hypot(v.y - cy, v.z - cz) * rigScale); }
    // neon slot: shipped colour, ACES-friendly emissive 3.0; tire / rim / hub keep the shipped Mat_Wheel_* materials
    let neon = new THREE.Color(SKATER_MATS.NEON_PINK);
    for (const me of wheelMeshes(node)) {
      const arr = Array.isArray(me.material) ? me.material : [me.material];
      const nm = arr.map((mt) => {
        if (mt.name !== 'Mat_Wheel_Neon') return mt;
        const c = (mt as THREE.MeshStandardMaterial).color; if (c) neon = c.clone();
        count('wheel_neon'); const n = neonMaterial(neon); res.materials.push(n); return n;
      });
      me.material = Array.isArray(me.material) ? nm : nm[0];
    }
    res.wheels.push({ node, radius: rmax * rigScale, halfWidth: (hi.x - lo.x) * 0.5 * rigScale, profX, profR, neon });
  }
  // body slots: every skinned part not dominated by a skin / hair / hand bone becomes matte armor; small foot hardware metal
  scene.traverse((o) => {
    const sm = o as THREE.SkinnedMesh; if (!sm.isSkinnedMesh || wheelSet.has(sm)) return;
    const bone = dominantBone(sm);
    if (KEEP_ORIGINAL_BONES.some((k) => bone.includes(k))) { count('kept_original'); return; }
    sm.geometry.computeBoundingBox(); const s = sm.geometry.boundingBox!.getSize(new THREE.Vector3());
    const metal = bone.includes('Foot') && Math.max(s.x, s.y, s.z) <= SMALL_HARDWARE_EXTENT;
    const mt = metal ? metalMaterial() : armorMaterial();
    sm.material = mt; res.materials.push(mt); count(mt.name);
  });
  return res;
}

// ---------------------------------------------------------------- SkaterWheelDriver
export const WHEEL_DRIVER = {
  max_rig_correction: 0.1, max_wheel_correction: 0.04, camber_compensation: 1.0, relax_rate: 12.0,
  max_lean_angle: 0.062, lean_per_side_speed: 0.03, lean_smooth: 10.0, carve_gain: 0.25, drift_lean_multiplier: 1.3,
};
export interface DriverBody { pos: THREE.Vector3; vel: THREE.Vector3; heading: number; y: number; grounded: boolean }

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _m3 = new THREE.Matrix3(), _m4 = new THREE.Matrix4();

export class SkaterWheelDriver {
  roll = 0; spinAngle = 0; lastForwardSpeed = 0; rigCorrection = 0; wheelCorrection = 0;
  private lastYaw = 0; private hasYaw = false;
  private base: THREE.Vector3; private wheelBase: THREE.Vector3[]; private wheelY: number[]; private camber: THREE.Quaternion[]; private rigY = 0;
  /** Wheel fix (Misty 1207): each tire gets a clean pivot Group at the wheel's position (rotation zero). The wheel sits inside it with position (0,0,0)
   *  and keeps its own baked rotation. Only the pivot turns: spin about the true axle (+ carve camber), never `wheel.rotation.x +=`. */
  pivots: THREE.Group[] = []; private axle: THREE.Vector3[] = []; private spin: number[] = [];
  /** external roll (Vixen: game.skRoll is the same formula with SkateState); null = compute from the body. */
  rollSource: (() => number) | null = null;
  drifting: () => boolean = () => false;
  constructor(public body: DriverBody, public root: THREE.Object3D, public leanGroup: THREE.Object3D, public instance: THREE.Object3D, public wheels: DressedWheel[], public wheelRadius: number) {
    this.base = instance.position.clone();
    for (const w of wheels) {
      const node = w.node, mount = node.parent!;
      // 1. clean pivot node with zeroed rotation, at the wheel's position, under the wheel's mount (bone)
      const pivot = new THREE.Group(); pivot.name = node.name + '_SpinPivot'; pivot.position.copy(node.position); mount.add(pivot);
      // 2. wheel goes inside the pivot, position zeroed (its baked rotation/scale stay as shipped)
      node.position.set(0, 0, 0); pivot.add(node);
      // true axle in the pivot frame = wheel local X (dresser: "local X = axle") carried by the wheel's baked rotation; plain X when that is identity
      this.axle.push(new THREE.Vector3(1, 0, 0).applyQuaternion(node.quaternion).normalize());
      this.pivots.push(pivot); this.spin.push(0);
    }
    this.wheelBase = this.pivots.map((p) => p.position.clone());
    this.wheelY = wheels.map(() => 0); this.camber = wheels.map(() => new THREE.Quaternion());
  }
  /** pivot rotation = camber (carve lean compensation) * spin about the true axle; nothing else ever touches the pivot's rotation */
  private composePivot(i: number) {
    this.pivots[i].quaternion.copy(this.camber[i]).multiply(_q3.setFromAxisAngle(this.axle[i], this.spin[i]));
  }
  /** Spin + lean (Godot _physics_process). */
  physics(dt: number) {
    if (dt <= 0) return;
    const b = this.body, fx = Math.sin(b.heading), fz = Math.cos(b.heading), rx = -fz, rz = fx;
    const fs = b.vel.x * fx + b.vel.z * fz; this.lastForwardSpeed = fs;
    const step = (fs / Math.max(this.wheelRadius, 0.01)) * dt;
    this.root.updateMatrixWorld(true);
    const rootX = _w.setFromMatrixColumn(this.root.matrixWorld, 0).normalize();
    for (let i = 0; i < this.wheels.length; i++) {
      const w = this.wheels[i];
      const ax = _v.setFromMatrixColumn(w.node.matrixWorld, 0).normalize();
      // web root +X points left (Godot +X right) -> the Godot rotate_object_local(RIGHT, -step * sign) becomes +step * sign here
      const sign = ax.dot(rootX) >= 0 ? 1 : -1;
      this.spin[i] = THREE.MathUtils.euclideanModulo(this.spin[i] + step * sign, Math.PI * 2); // leftPivot.rotation += deltaRoll (angle kept, pivot rebuilt from it)
      this.composePivot(i);
      this.spinAngle = THREE.MathUtils.euclideanModulo(this.spinAngle - step + Math.PI * 2, Math.PI * 4) - Math.PI * 2;
    }
    if (this.rollSource) { this.roll = this.rollSource(); }
    else {
      const yawRate = this.hasYaw ? THREE.MathUtils.euclideanModulo(b.heading - this.lastYaw + Math.PI, Math.PI * 2) - Math.PI : 0;
      const side = (b.vel.x * rx + b.vel.z * rz) - (yawRate / dt) * fs * WHEEL_DRIVER.carve_gain;
      const cap = WHEEL_DRIVER.max_lean_angle * (this.drifting() ? WHEEL_DRIVER.drift_lean_multiplier : 1);
      const target = THREE.MathUtils.clamp(side * WHEEL_DRIVER.lean_per_side_speed, -cap, cap); // web frame: +roll = lean right (same as game.skRoll)
      this.roll += (target - this.roll) * (1 - Math.exp(-WHEEL_DRIVER.lean_smooth * dt));
    }
    this.lastYaw = b.heading; this.hasYaw = true;
    this.leanGroup.rotation.z = this.roll;
  }
  /** spin-invariant lowest tire point (world Y) of wheel i (SkaterRigDresser.contact_low_y) */
  contactLow(i: number) {
    const w = this.wheels[i]; w.node.updateWorldMatrix(true, false);
    const ay = _v.setFromMatrixColumn(w.node.matrixWorld, 0).normalize().y, flat = Math.sqrt(Math.max(1 - ay * ay, 0));
    const hubY = _w.setFromMatrixPosition(w.node.matrixWorld).y;
    let low = Infinity; for (let b = 0; b < w.profR.length; b++) { if (w.profR[b] <= 0) continue; low = Math.min(low, hubY + w.profX[b] * ay - w.profR[b] * flat); }
    return low;
  }
  /** Ground lock + camber (Godot _process; runs after the mixer update of this frame). */
  process(dt: number) {
    const n = this.wheels.length; if (!n) return;
    const roll = this.leanGroup.rotation.z;
    if (this.body.grounded) {
      this.applyOffsets(0, null); this.leanGroup.rotation.z = 0; this.applyCamber(0);
      this.root.updateMatrixWorld(true);
      const floorY = this.body.y; let clipMin = Infinity;
      for (let i = 0; i < n; i++) clipMin = Math.min(clipMin, this.contactLow(i) - floorY);
      this.leanGroup.rotation.z = roll; this.applyCamber(roll); this.root.updateMatrixWorld(true);
      this.rigY = THREE.MathUtils.clamp(-clipMin, -WHEEL_DRIVER.max_rig_correction, WHEEL_DRIVER.max_rig_correction);
      for (let i = 0; i < n; i++) { const leaned = this.contactLow(i) - floorY; this.wheelY[i] = THREE.MathUtils.clamp(-leaned - this.rigY, -WHEEL_DRIVER.max_wheel_correction, WHEEL_DRIVER.max_wheel_correction); }
    } else {
      this.applyCamber(roll);
      const k = 1 - Math.exp(-WHEEL_DRIVER.relax_rate * dt);
      this.rigY += (0 - this.rigY) * k; for (let i = 0; i < n; i++) this.wheelY[i] += (0 - this.wheelY[i]) * k;
    }
    this.applyOffsets(this.rigY, this.wheelY);
    this.rigCorrection = Math.abs(this.rigY); this.wheelCorrection = Math.max(0, ...this.wheelY.map(Math.abs));
  }
  /** world-Y offsets -> local positions (whole rig under the lean group, each wheel under its bone) */
  private applyOffsets(rigY: number, wheelY: number[] | null) {
    this.root.updateMatrixWorld(true);
    const par = this.instance.parent!;
    _m3.setFromMatrix4(_m4.copy(par.matrixWorld).invert());
    this.instance.position.copy(this.base).add(_v.set(0, rigY, 0).applyMatrix3(_m3));
    this.instance.updateMatrixWorld(true);
    for (let i = 0; i < this.wheels.length; i++) {
      const pv = this.pivots[i], att = pv.parent!, y = wheelY ? wheelY[i] : 0;
      _m3.setFromMatrix4(_m4.copy(att.matrixWorld).invert());
      pv.position.copy(this.wheelBase[i]).add(_v.set(0, y, 0).applyMatrix3(_m3));
    }
  }
  /** counter-rotate each wheel about the body's forward axis by the rig roll so the tire stays flat on the floor */
  private applyCamber(roll: number) {
    this.root.updateMatrixWorld(true);
    const axisWorld = _w.set(Math.sin(this.body.heading), 0, Math.cos(this.body.heading));
    for (let i = 0; i < this.wheels.length; i++) {
      const att = this.pivots[i].parent!;
      att.getWorldQuaternion(_q);
      const axisLocal = _v.copy(axisWorld).applyQuaternion(_q.invert()).normalize();
      const cNew = new THREE.Quaternion().setFromAxisAngle(axisLocal, -roll * WHEEL_DRIVER.camber_compensation);
      this.camber[i] = cNew; this.composePivot(i);
    }
  }
  resetGroundLock() { this.rigY = 0; this.wheelY.fill(0); this.applyOffsets(0, null); this.applyCamber(0); this.rigCorrection = 0; this.wheelCorrection = 0; }
}

// ---------------------------------------------------------------- FighterAnimator skate poses
export const SKATE_POSES = { lean_steer_threshold: 0.35, lean_min_speed: 3.0, move_threshold: 1.2, blend: 0.2 };
/** FighterAnimator._skate_pose(): Drift_L/R while power-sliding (side = last steer sign), Lean_L/R on a hard carve, else ''. steer > 0 = right turn. */
export class SkatePosePicker {
  private driftSide = 1;
  pick(steer: number, drifting: boolean, speed: number, has: (s: string) => boolean): string {
    if (Math.abs(steer) > 0.01) this.driftSide = Math.sign(steer);
    if (drifting) { const d = this.driftSide > 0 ? 'Drift_R' : 'Drift_L'; return has(d) ? d : ''; }
    if (Math.abs(steer) >= SKATE_POSES.lean_steer_threshold && speed > SKATE_POSES.lean_min_speed) { const l = steer > 0 ? 'Lean_R' : 'Lean_L'; return has(l) ? l : ''; }
    return '';
  }
}

// ---- SkaterGlide (Godot scripts/art/skater_glide.gd): Misty 1204 "it looks like she's stepping".
// Locomotion_Fwd lifts each wheel 5-7 cm and swings it +-10 cm per stride; Lean_*/Drift_* hold the inside wheel 13-14 cm up.
// Pelvis, legs, feet and wheels hold the Idle_Skate t=0 stance (held glide, both wheels planted); the clip's Hips motion is
// moved onto Spine so the upper body keeps the pump / bank / drift. Same bones and 30 fps bake as Godot.
export const GLIDE_CLIPS = ['Locomotion_Fwd', 'Lean_L', 'Lean_R', 'Drift_L', 'Drift_R'];
const GLIDE_LOWER = ['UpperLeg', 'LowerLeg', 'Foot', 'Socket_Skate', 'Wheel'];
export const glideIsLower = (bone: string) => bone === 'Hips' || GLIDE_LOWER.some((k) => bone.includes(k));
function sampleTrack(t: THREE.KeyframeTrack | undefined, time: number): number[] | null {
  if (!t) return null;
  const it = t.createInterpolant(); return Array.from(it.evaluate(time) as ArrayLike<number>);
}
export function glideClip(src: THREE.AnimationClip, idle: THREE.AnimationClip): THREE.AnimationClip {
  if (!GLIDE_CLIPS.includes(src.name) || (src as any).userData?.gmGlide) return src;
  const find = (c: THREE.AnimationClip, bone: string, prop: string) => c.tracks.find((t) => t.name === `${bone}.${prop}`);
  const hr = find(src, 'Hips', 'quaternion'), hp = find(src, 'Hips', 'position'), sr = find(src, 'Spine', 'quaternion'), sp = find(src, 'Spine', 'position');
  const ir = find(idle, 'Hips', 'quaternion'), ip = find(idle, 'Hips', 'position');
  if (!hr || !hp || !sr || !sp || !ir || !ip) return src;
  const tracks: THREE.KeyframeTrack[] = [];
  for (const t of src.tracks) {
    const bone = t.name.slice(0, t.name.lastIndexOf('.'));
    if (glideIsLower(bone) || t === sr || t === sp) continue;
    tracks.push(t.clone());
  }
  for (const t of idle.tracks) {
    const bone = t.name.slice(0, t.name.lastIndexOf('.'));
    if (!glideIsLower(bone)) continue;
    const v = sampleTrack(t, 0)!;
    tracks.push(t instanceof THREE.QuaternionKeyframeTrack ? new THREE.QuaternionKeyframeTrack(t.name, [0], v) : new THREE.VectorKeyframeTrack(t.name, [0], v));
  }
  const qi = new THREE.Quaternion().fromArray(sampleTrack(ir, 0)!), pi = new THREE.Vector3().fromArray(sampleTrack(ip, 0)!), qii = qi.clone().invert();
  const frames = Math.max(1, Math.ceil(src.duration * 30)); const times: number[] = [], qv: number[] = [], pv: number[] = [];
  const qh = new THREE.Quaternion(), qs = new THREE.Quaternion(), ph = new THREE.Vector3(), ps = new THREE.Vector3();
  for (let f = 0; f <= frames; f++) {
    const t = Math.min(src.duration, f / 30); times.push(t);
    qh.fromArray(sampleTrack(hr, t)!); ph.fromArray(sampleTrack(hp, t)!); qs.fromArray(sampleTrack(sr, t)!); ps.fromArray(sampleTrack(sp, t)!);
    const q = qii.clone().multiply(qh).multiply(qs).normalize(); qv.push(q.x, q.y, q.z, q.w);
    const p = ps.clone().applyQuaternion(qh).add(ph).sub(pi).applyQuaternion(qii); pv.push(p.x, p.y, p.z);
  }
  tracks.push(new THREE.QuaternionKeyframeTrack(sr.name, times, qv), new THREE.VectorKeyframeTrack(sp.name, times, pv));
  const out = new THREE.AnimationClip(src.name, src.duration, tracks); (out as any).userData = { gmGlide: true };
  return out;
}
export function glideClips(clips: THREE.AnimationClip[]): THREE.AnimationClip[] {
  const idle = clips.find((c) => c.name === 'Idle_Skate'); if (!idle) return clips;
  if ((globalThis as any).__gmNoGlide) return clips; // test hook: before/after stills of the stepping fix
  return clips.map((c) => glideClip(c, idle));
}
