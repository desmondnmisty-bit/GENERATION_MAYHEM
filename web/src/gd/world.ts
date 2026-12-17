// Godot Dockyard world (scenes/world/dockyard.tscn) for the web: the exported world GLB (same layout, every model),
// world_data.json (node transforms, script vars, groups, lights, environment, materials, navmesh) and world_tris.bin
// (every CollisionShape3D as world-space triangles). Traversal scripts are ported 1:1 from scripts/traversal/*.gd.
import * as THREE from 'three';
import { CollisionWorld, LAYER, type Body } from './physics';
import { loadGltf } from './rig';
import { GameFlow, SignalBus, Timers, Tasks, Registry, Role, clamp, flat, fwdOfYaw, gcol, yawFor, type Fighter, type StrikeTarget } from './core';

export interface NodeData { p: string; t: string; gid?: number; xf?: number[]; s?: string; g?: string[]; v?: Record<string, any>; hidden?: boolean; m?: any; aabb?: number[] }
export interface WorldData { bodies: any[]; nodes: NodeData[]; lights: any[]; env: any; materials: Record<string, any>; nav: { vertices: number[][]; polygons: number[][]; agent_radius: number } }

/** Godot Transform3D [basis x(3), y(3), z(3), origin(3)] (columns) -> Matrix4 */
export function xfMatrix(xf: number[]) {
  const m = new THREE.Matrix4();
  m.set(xf[0], xf[3], xf[6], xf[9], xf[1], xf[4], xf[7], xf[10], xf[2], xf[5], xf[8], xf[11], 0, 0, 0, 1);
  return m;
}
/** "node:/root/<SceneRoot>/a/b" -> "a/b" (Dockyard, Hyperdrive_L2, ...) */
export const nodeRef = (v: any): string | null => { if (typeof v !== 'string') return null; const m = /^node:\/root\/[^/]+\/(.+)$/.exec(v); return m ? m[1] : null; };
const v3 = (a: number[]) => new THREE.Vector3(a[0], a[1], a[2]);

// ---------------------------------------------------------------- Area3D triggers (body_entered / body_exited)
export class Area {
  inside = new Set<Fighter>(); inv = new THREE.Matrix4(); half = new THREE.Vector3(); box: THREE.Box3 | null = null;
  enter: (f: Fighter) => void = () => {}; exit: (f: Fighter) => void = () => {};
  constructor(public body: Body, xf: number[] | null, size: number[] | null) {
    if (xf && size) { this.inv.copy(xfMatrix(xf)).invert(); this.half.set(size[0] / 2, size[1] / 2, size[2] / 2); }
    else this.box = new THREE.Box3().setFromBufferAttribute(new THREE.BufferAttribute(body.tris, 3));
  }
  overlaps(f: Fighter) {
    const r = f.capsule.radius, h = f.capsule.height;
    for (let i = 0; i <= 4; i++) {
      const y = f.pos.y + r + (h - 2 * r) * (i / 4);
      const p = new THREE.Vector3(f.pos.x, y, f.pos.z);
      if (this.box) { if (this.box.distanceToPoint(p) <= r) return true; continue; }
      p.applyMatrix4(this.inv);
      const dx = Math.max(Math.abs(p.x) - this.half.x, 0), dy = Math.max(Math.abs(p.y) - this.half.y, 0), dz = Math.max(Math.abs(p.z) - this.half.z, 0);
      if (dx * dx + dy * dy + dz * dz <= r * r) return true;
    }
    return false;
  }
  tick(fighters: Fighter[]) {
    if (!this.body.active) return;
    for (const f of fighters) {
      const live = f.inTree && f.processing && (f.layer & LAYER.FIGHTERS) !== 0;
      const ov = live && this.overlaps(f);
      if (ov && !this.inside.has(f)) { this.inside.add(f); this.enter(f); }
      else if (!ov && this.inside.has(f)) { this.inside.delete(f); this.exit(f); }
    }
  }
}

// ---------------------------------------------------------------- GrindRail (Catmull-Rom, distance parameterised)
export class GrindRail {
  pts: THREE.Vector3[] = []; dist: number[] = []; railId = 'R1'; snapDistance = 1.2; snapAngleDeg = 35; minGrindSpeed = 8; rideHeight = 0.05; samples = 8;
  constructor(public path: string, cps: THREE.Vector3[], v: any) {
    Object.assign(this, { railId: v.rail_id ?? 'R1', snapDistance: v.snap_distance ?? 1.2, snapAngleDeg: v.snap_angle_deg ?? 35, minGrindSpeed: v.min_grind_speed ?? 8, rideHeight: v.ride_height ?? 0.05, samples: v.samples_per_segment ?? 8 });
    const n = cps.length; if (n < 2) return;
    for (let seg = 0; seg < n - 1; seg++) {
      const p0 = cps[Math.max(seg - 1, 0)], p1 = cps[seg], p2 = cps[seg + 1], p3 = cps[Math.min(seg + 2, n - 1)];
      for (let s = seg === 0 ? 0 : 1; s <= this.samples; s++) this.pts.push(GrindRail.cr(p0, p1, p2, p3, s / this.samples));
    }
    let d = 0; this.dist.push(0); for (let i = 1; i < this.pts.length; i++) { d += this.pts[i - 1].distanceTo(this.pts[i]); this.dist.push(d); }
  }
  static cr(p0: THREE.Vector3, p1: THREE.Vector3, p2: THREE.Vector3, p3: THREE.Vector3, t: number) {
    const t2 = t * t, t3 = t2 * t; const o = new THREE.Vector3();
    for (const k of ['x', 'y', 'z'] as const) o[k] = 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3);
    return o;
  }
  length() { return this.dist.length ? this.dist[this.dist.length - 1] : 0; }
  private index(d: number) { let i = 0; while (i < this.dist.length - 2 && this.dist[i + 1] < d) i++; return i; }
  pointAt(distance: number) { if (this.pts.length < 2) return new THREE.Vector3(); const dd = clamp(distance, 0, this.length()); const i = this.index(dd); const sl = this.dist[i + 1] - this.dist[i]; const t = sl > 1e-5 ? (dd - this.dist[i]) / sl : 0; return this.pts[i].clone().lerp(this.pts[i + 1], t); }
  tangentAt(distance: number) { if (this.pts.length < 2) return new THREE.Vector3(0, 0, -1); const i = this.index(clamp(distance, 0, this.length())); return this.pts[i + 1].clone().sub(this.pts[i]).normalize(); }
  closest(p: THREE.Vector3): [number, number] {
    let best = Infinity, along = 0;
    for (let i = 0; i < this.pts.length - 1; i++) { const a = this.pts[i], ab = this.pts[i + 1].clone().sub(a); const l2 = ab.lengthSq(); const t = l2 > 1e-6 ? clamp(p.clone().sub(a).dot(ab) / l2, 0, 1) : 0; const q = a.clone().addScaledVector(ab, t); const d2 = p.distanceToSquared(q); if (d2 < best) { best = d2; along = this.dist[i] + (this.dist[i + 1] - this.dist[i]) * t; } }
    return [along, best];
  }
  canSnap(feet: THREE.Vector3, vel: THREE.Vector3): [number, number] | null {
    if (this.pts.length < 2) return null;
    const [along, d2] = this.closest(feet); if (Math.sqrt(d2) > this.snapDistance) return null;
    if (along <= 0.05 && vel.dot(this.tangentAt(0)) < 0) return null;
    if (along >= this.length() - 0.05 && vel.dot(this.tangentAt(this.length())) > 0) return null;
    const tng = this.tangentAt(along); const v = new THREE.Vector3(vel.x, 0, vel.z), tf = new THREE.Vector3(tng.x, 0, tng.z);
    if (v.lengthSq() < 0.01 || tf.lengthSq() < 0.0001) return null;
    const ang = THREE.MathUtils.radToDeg(v.angleTo(tf));
    if (ang <= this.snapAngleDeg) return [along, 1]; if (ang >= 180 - this.snapAngleDeg) return [along, -1]; return null;
  }
}

// ---------------------------------------------------------------- the world
export interface ScriptHost { kind: string; [k: string]: any }
export class GdWorld {
  data!: WorldData; col = new CollisionWorld(); scene = new THREE.Group(); root: THREE.Object3D | null = null;
  byPath = new Map<string, NodeData>(); objByPath = new Map<string, THREE.Object3D>(); meshesUnder = (p: string) => this.allMeshes.filter((m) => m.userData.gdPath === p || (m.userData.gdPath as string).startsWith(p + '/'));
  allMeshes: THREE.Mesh[] = []; zones: HyperdriveZoneTrigger[] = []; areas: Area[] = []; rails: GrindRail[] = []; dithers: ContainerDitherFade[] = []; breakables: Breakable[] = []; oils: ToxicOil[] = []; cranes: CraneHazard[] = [];
  bodyHost = new Map<number, ScriptHost>(); wallRideBodies = new Set<number>(); ditherOfBody = new Map<number, ContainerDitherFade>();
  materials = new Map<string, THREE.Material>(); waterMats: THREE.ShaderMaterial[] = []; uTime = { value: 0 };
  fighters: () => Fighter[] = () => Registry.fighters;
  bodyScript(b: { userData: Record<string, any> } | null) { return b ? this.bodyHost.get((b as Body).id) ?? null : null; }
  node(p: string) { return this.byPath.get(p) ?? null; }
  pos(p: string) { const n = this.byPath.get(p); return n?.xf ? v3(n.xf.slice(9, 12)) : new THREE.Vector3(); }
  yawOf(p: string) { const n = this.byPath.get(p); if (!n?.xf) return 0; return yawFor(new THREE.Vector3(-n.xf[6], 0, -n.xf[8])); }
  forwardOf(p: string) { const n = this.byPath.get(p)!; return new THREE.Vector3(-n.xf![6], -n.xf![7], -n.xf![8]).normalize(); }

  async load(base = 'dockyard/', onProgress?: (f: number) => void, glb = 'gm_dockyard_world.glb') {
    const [data, tris] = await Promise.all([
      fetch(base + 'world_data.json').then((r) => r.json()) as Promise<WorldData>,
      fetch(base + 'world_tris.bin').then((r) => r.arrayBuffer()),
    ]);
    this.data = data; for (const n of data.nodes) this.byPath.set(n.p, n);
    this.buildCollision(new Float32Array(tris));
    onProgress?.(0.2);
    const g = await loadGltf(base + glb, false);
    onProgress?.(0.9);
    this.buildVisuals(g.scene);
    this.buildScripts();
    return this;
  }

  private buildCollision(all: Float32Array) {
    for (const b of this.data.bodies) {
      const tris = all.subarray(b.off, b.off + b.n);
      const dyn = b.script === 'breakable' || b.script === 'jersey_barrier' || b.type === 'Area3D';
      const body = this.col.add({ path: b.body, type: b.type, script: b.script, groups: b.groups ?? [], layer: b.type === 'Area3D' ? 0 : b.layer, active: true, dynamic: dyn, tris: new Float32Array(tris), userData: { src: b } });
      if (b.type === 'Area3D') { body.userData.area = true; }
      // wall_ride group is tagged on the body or an ancestor (SkaterTraversal._has_wall_tag)
      if (this.ancestorInGroup(b.body, 'wall_ride') || this.ancestorInGroup(b.path, 'wall_ride')) this.wallRideBodies.add(body.id);
    }
    this.col.build();
  }
  ancestorInGroup(path: string, group: string) { let p = path; for (;;) { const n = this.byPath.get(p); if (n?.g?.includes(group)) return true; const i = p.lastIndexOf('/'); if (i < 0) { const r = this.byPath.get(p); return !!r?.g?.includes(group); } p = p.slice(0, i); } }
  ancestorWithScript(path: string, script: string): string | null { let p = path; for (;;) { const n = this.byPath.get(p); if (n?.s === script) return p; const i = p.lastIndexOf('/'); if (i < 0) return null; p = p.slice(0, i); } }

  private buildVisuals(scene: THREE.Object3D) {
    const kill: THREE.Object3D[] = [];
    scene.traverse((o) => { if ((o as THREE.Light).isLight) kill.push(o); });
    for (const o of kill) o.removeFromParent();
    scene.traverse((o) => {
      const m = /^G(\d+)$/.exec(o.name); if (m) { const n = this.data.nodes.find((x) => x.gid === +m[1]); if (n) { o.userData.gdPath = n.p; this.objByPath.set(n.p, o); if (n.hidden) o.visible = false; } }
    });
    scene.traverse((o) => {
      const me = o as THREE.Mesh; if (!me.isMesh) return;
      // multi-surface meshes come in as a Group of primitives; inherit the node path
      let p = o.userData.gdPath as string | undefined; let a: THREE.Object3D | null = o; while (!p && a) { a = a.parent; p = a?.userData.gdPath; }
      me.userData.gdPath = p ?? ''; me.castShadow = true; me.receiveShadow = true;
      const arr = Array.isArray(me.material) ? me.material : [me.material];
      const out = arr.map((mt) => this.gdMaterial(mt));
      me.material = Array.isArray(me.material) ? out : out[0];
      this.allMeshes.push(me);
    });
    this.root = scene; this.scene.add(scene);
  }

  /** Re-derive each material from the Godot StandardMaterial3D values (sRGB colours, emission energy, transparency, triplanar). */
  private gdMaterial(mt: THREE.Material): THREE.Material {
    const id = /^GDM_(\d+)/.exec(mt.name)?.[1]; if (!id) return mt;
    const key = id; const cached = this.materials.get(key); if (cached) return cached;
    const d = this.data.materials[id]; let out: THREE.Material = mt;
    if (d?.class === 'ShaderMaterial') out = d.orig_name === 'm_harbor_water' ? this.waterMaterial(d.params) : this.oilMaterial(d.params);
    else if (d && (mt as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
      const s = mt as THREE.MeshStandardMaterial;
      const ac = d.albedo_color ?? [1, 1, 1, 1];
      s.color.copy(gcol(ac[0], ac[1], ac[2]));
      s.roughness = d.roughness ?? 1; s.metalness = d.metallic ?? 0;
      if (d.emission_enabled) { const e = d.emission ?? [0, 0, 0]; s.emissive.copy(gcol(e[0], e[1], e[2])); s.emissiveIntensity = d.emission_energy_multiplier ?? 1; }
      else { s.emissive.setRGB(0, 0, 0); s.emissiveMap = null; s.emissiveIntensity = 0; }
      if (d.transparency === 1) { s.transparent = true; s.opacity = ac[3]; s.depthWrite = false; }
      else if (d.transparency === 2) { s.alphaTest = d.alpha_scissor_threshold ?? 0.5; s.transparent = false; }
      else { s.transparent = false; s.opacity = 1; }
      s.side = d.cull_mode === 2 ? THREE.DoubleSide : d.cull_mode === 1 ? THREE.BackSide : THREE.FrontSide;
      if (d.normal_enabled === false) { s.normalMap = null; } else if (s.normalMap) s.normalScale.set(d.normal_scale ?? 1, -(d.normal_scale ?? 1));
      if (d.uv1_triplanar) this.triplanar(s, d);
      s.needsUpdate = true;
    }
    out.userData.gdId = id; this.materials.set(key, out); return out;
  }
  /** Godot uv1_triplanar + uv1_world_triplanar (m_asphalt_wet 0.125, m_concrete 0.25): blend = pow(|N|, sharpness) normalised. */
  private triplanar(s: THREE.MeshStandardMaterial, d: any) {
    const scale = (d.uv1_scale ?? [1, 1, 1])[0], sharp = d.uv1_triplanar_sharpness ?? 1;
    s.onBeforeCompile = (sh) => {
      sh.uniforms.uTriScale = { value: scale }; sh.uniforms.uTriSharp = { value: sharp };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTriPos; varying vec3 vTriNrm;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvTriPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vTriNrm = normalize(mat3(modelMatrix) * objectNormal);');
      const tri = `
        vec3 triW = pow(abs(normalize(vTriNrm)), vec3(uTriSharp)); triW /= max(dot(triW, vec3(1.0)), 1e-5);
        vec3 tp = vTriPos * uTriScale * vec3(1.0, -1.0, 1.0);
        #define TRI(tex) (texture2D(tex, tp.xy) * triW.z + texture2D(tex, tp.xz) * triW.y + texture2D(tex, tp.zy * vec2(-1.0, 1.0)) * triW.x)
      `;
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTriPos; varying vec3 vTriNrm; uniform float uTriScale; uniform float uTriSharp;')
        .replace('#include <map_fragment>', `${tri}\n#ifdef USE_MAP\n vec4 sampledDiffuseColor = TRI(map);\n diffuseColor *= sampledDiffuseColor;\n#endif`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness;\n#ifdef USE_ROUGHNESSMAP\n roughnessFactor *= TRI(roughnessMap).g;\n#endif')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness;\n#ifdef USE_METALNESSMAP\n metalnessFactor *= TRI(metalnessMap).b;\n#endif')
        .replace('#include <normal_fragment_maps>', '#ifdef USE_NORMALMAP_TANGENTSPACE\n vec3 mapN = TRI(normalMap).xyz * 2.0 - 1.0; mapN.xy *= normalScale; normal = normalize(tbn * mapN);\n#endif');
    };
    s.customProgramCacheKey = () => 'gdtri' + scale + '_' + sharp;
  }
  private waterMaterial(p: any) {
    const dc = p.deep_color, sc = p.shallow_color;
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.05, metalness: 0.1 });
    const u = { uDeep: { value: gcol(dc[0], dc[1], dc[2]) }, uShallow: { value: gcol(sc[0], sc[1], sc[2]) }, uWaveSpeed: { value: p.wave_speed }, uWaveScale: { value: p.wave_scale }, uTime: this.uTime };
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uWaveSpeed; varying vec3 vWPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n{ vec3 w = (modelMatrix * vec4(transformed, 1.0)).xyz; transformed.y += (sin(w.x * 0.35 + uTime * uWaveSpeed * 3.0) + cos(w.z * 0.5 + uTime * uWaveSpeed * 2.0)) * 0.03; }')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uWaveSpeed; uniform float uWaveScale; uniform vec3 uDeep; uniform vec3 uShallow; varying vec3 vWPos;')
        .replace('#include <color_fragment>', '#include <color_fragment>\nfloat wn = sin(vWPos.x * uWaveScale * 7.0 + uTime * uWaveSpeed) * cos(vWPos.z * uWaveScale * 5.0 - uTime * uWaveSpeed * 1.3);\ndiffuseColor.rgb = mix(uDeep, uShallow, 0.5 + 0.5 * wn);')
        .replace('#include <normal_fragment_maps>', '{ vec3 mapN = vec3(wn * 0.04, -wn * 0.03, 1.0) * vec3(2.0, 2.0, 1.0); mapN.z = 1.0; vec3 t = normalize(vec3(viewMatrix * vec4(1.0, 0.0, 0.0, 0.0))); vec3 b = normalize(cross(normal, t)); t = cross(b, normal); normal = normalize(mat3(t, b, normal) * mapN); }');
    };
    m.customProgramCacheKey = () => 'gdwater'; return m;
  }
  oilToxic = { value: 0 };
  private oilMaterial(p: any) {
    const bc = p.base_color, tc = p.toxic_color;
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.06, metalness: 0 });
    const u = { uBase: { value: gcol(bc[0], bc[1], bc[2]) }, uToxicC: { value: gcol(tc[0], tc[1], tc[2]) }, uToxic: this.oilToxic, uIri: { value: p.iridescence_strength }, uFlow: { value: p.flow_speed }, uEm: { value: p.emission_energy }, uTime: this.uTime };
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform vec3 uBase; uniform vec3 uToxicC; uniform float uToxic; uniform float uIri; uniform float uFlow; uniform float uEm; uniform float uTime;
vec3 thinFilm(float t) { return 0.5 + 0.5 * cos(6.28318 * (vec3(0.0, 0.33, 0.67) + t)); }
float ohash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float onoise(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f); return mix(mix(ohash(i), ohash(i + vec2(1.0, 0.0)), u.x), mix(ohash(i + vec2(0.0, 1.0)), ohash(i + vec2(1.0, 1.0)), u.x), u.y); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
vec2 ouv = vUv * 3.0 + vec2(uTime * uFlow, uTime * uFlow * 0.6);
float on = onoise(ouv * 2.0) * 0.6 + onoise(ouv * 5.0) * 0.4;
float facing = clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0);
vec3 film = thinFilm(on * 1.5 + facing * 0.8 + uTime * 0.03) * uIri * (1.0 - facing * 0.6);
diffuseColor.rgb = mix(uBase + film * 0.25, uToxicC * 0.6, uToxic);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.06, 0.25, uToxic);')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = uToxicC * uToxic * uEm * (0.6 + 0.4 * on) + film * 0.04;');
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n#ifndef USE_UV\nvarying vec2 vUv;\n#endif').replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifndef USE_UV\nvUv = uv;\n#endif');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n#ifndef USE_UV\nvarying vec2 vUv;\n#endif');
    };
    m.customProgramCacheKey = () => 'gdoil'; return m;
  }

  // ---------------------------------------------------------------- scripts
  private bodiesOf(path: string) { return this.col.bodies.filter((b) => b.path === path); }
  private buildScripts() {
    const nodes = this.data.nodes;
    for (const n of nodes) {
      const v = n.v ?? {};
      switch (n.s) {
        case 'container_dither_fade': { const f = new ContainerDitherFade(this.meshesUnder(n.p), v.faded_amount ?? 0.7, v.fade_speed ?? 6); this.dithers.push(f);
          for (const b of this.col.bodies) if (b.path === n.p || b.path.startsWith(n.p + '/')) this.ditherOfBody.set(b.id, f); break; }
        case 'grind_rail': { const cps = nodes.filter((c) => c.p.startsWith(n.p + '/') && c.p.split('/').length === n.p.split('/').length + 1 && /^P\d/.test(c.p.split('/').pop()!)).map((c) => v3(c.xf!.slice(9, 12)));
          this.rails.push(new GrindRail(n.p, cps, v)); break; }
        case 'kicker_ramp': { const lip = nodeRef(v.lip_trigger); if (!lip) break; const k = new KickerRamp(this, n.p, v);
          for (const b of this.bodiesOf(lip)) { const a = this.areaFor(b); a.enter = (f) => k.onLip(f); } break; }
        case 'gap_jump_trigger': for (const b of this.bodiesOf(n.p)) { const a = this.areaFor(b); const mode = v.mode ?? 1, mul = v.fail_speed_multiplier ?? 0.6;
          a.enter = (f: any) => { if (f.traversal) { if (mode === 0) { if (f.traversal.state === 1) SignalBus.emit('gap_jump', f, true); } else { f.setSkateVelocity(f.planarVelocity().multiplyScalar(mul).add(new THREE.Vector3(0, f.verticalSpeed(), 0))); SignalBus.emit('gap_jump', f, false); } return; } SignalBus.emit('gap_jump', f, mode === 0); }; } break;
        case 'toxic_oil': { const o = new ToxicOil(v); this.oils.push(o); for (const b of this.bodiesOf(n.p)) { const a = this.areaFor(b); a.enter = (f) => o.entered(f); a.exit = (f) => o.exited(f); } break; }
        case 'harbor_ko_edge': { const h = new HarborKOEdge(this, v); for (const b of this.bodiesOf(n.p)) { const a = this.areaFor(b); a.enter = (f) => h.entered(f); } break; }
        case 'hyperdrive_smashable': { const br = new HyperdriveSmashable(this, n.p, v, n.xf ? v3(n.xf.slice(9, 12)) : new THREE.Vector3()); this.breakables.push(br); Registry.breakables.push(br); for (const b of this.bodiesOf(n.p)) { br.bodies.push(b); this.bodyHost.set(b.id, br); } break; }
        case 'hyperdrive_zone_trigger': { const z = new HyperdriveZoneTrigger(v.title ?? 'HYPERDRIVE · APPROACH'); this.zones.push(z); for (const b of this.bodiesOf(n.p)) { const a = this.areaFor(b); a.enter = (f) => z.onBody(f); } break; }
        case 'breakable': { const br = new Breakable(this, n.p, v); this.breakables.push(br); Registry.breakables.push(br); for (const b of this.bodiesOf(n.p)) { br.bodies.push(b); this.bodyHost.set(b.id, br); } break; }
        case 'jersey_barrier': { const jb = { kind: 'jersey_barrier', reportWallSlam: (f: Fighter) => { SignalBus.emit('wall_slam', f, n.p); SignalBus.emit('camera_shake', 0.25, 0.2); } }; for (const b of this.bodiesOf(n.p)) this.bodyHost.set(b.id, jb); break; }
        case 'crane_hazard': this.cranes.push(new CraneHazard(this, n.p, v)); break;
      }
    }
  }
  private areaFor(b: Body) { const src = b.userData.src; const a = new Area(b, src.shape === 'box' ? src.xf : null, src.shape === 'box' ? src.size : null); this.areas.push(a); return a; }

  physics(dt: number) { void dt; const fs = this.fighters(); for (const a of this.areas) a.tick(fs); for (const o of this.oils) o.physics(); }
  process(dt: number) { this.uTime.value += dt; for (const d of this.dithers) d.process(dt); for (const b of this.breakables) b.process(); }
}

// ---------------------------------------------------------------- ContainerDitherFade (GeometryInstance3D.transparency)
export class ContainerDitherFade {
  current = 0; target = 0; private mats: { m: THREE.Material; base: number }[] = []; private active = false;
  constructor(public meshes: THREE.Mesh[], public fadedAmount: number, public fadeSpeed: number) {}
  setOccluding(o: boolean) { this.target = o ? this.fadedAmount : 0; this.active = true; }
  process(dt: number) {
    if (!this.active) return;
    const was = this.current;
    this.current = this.current + Math.sign(this.target - this.current) * Math.min(Math.abs(this.target - this.current), this.fadeSpeed * dt);
    if (was === 0 && this.current > 0 && !this.mats.length) {
      // own a transparent copy per mesh so the shared material stays opaque elsewhere
      for (const me of this.meshes) { const arr = Array.isArray(me.material) ? me.material : [me.material]; const cl = arr.map((m) => { const c = m.clone(); (c as any).onBeforeCompile = (m as any).onBeforeCompile; (c as any).customProgramCacheKey = (m as any).customProgramCacheKey; this.mats.push({ m: c, base: c.opacity }); c.userData.orig = m; return c; }); me.material = Array.isArray(me.material) ? cl : cl[0]; }
    }
    for (const { m, base } of this.mats) { m.transparent = this.current > 0; m.opacity = base * (1 - this.current); m.depthWrite = this.current <= 0; }
    if (this.current === this.target) {
      this.active = false;
      if (this.current === 0 && this.mats.length) { for (const me of this.meshes) { const arr = Array.isArray(me.material) ? me.material : [me.material]; const orig = arr.map((m) => m.userData.orig ?? m); me.material = Array.isArray(me.material) ? orig : orig[0]; } this.mats = []; }
    }
  }
}

// ---------------------------------------------------------------- KickerRamp
class KickerRamp {
  fwd: THREE.Vector3; minLaunch: number; air: number; maxEntry: number;
  constructor(w: GdWorld, p: string, v: any) { this.fwd = flat(w.forwardOf(p)).normalize(); this.minLaunch = v.min_launch_speed ?? 8; this.air = v.target_air_time ?? 0.8; this.maxEntry = v.max_entry_angle ?? 60; }
  onLip(f: any) {
    const sk = f.traversal; if (!sk || sk.state !== 0) return;
    const planar: THREE.Vector3 = f.planarVelocity();
    if (planar.lengthSq() < 1 || THREE.MathUtils.radToDeg(planar.angleTo(this.fwd)) > this.maxEntry) return;
    const speed = Math.max(planar.length(), this.minLaunch); const vy = Math.abs(f.gravity) * this.air * 0.5;
    sk.enterAir(this.fwd.clone().multiplyScalar(speed).add(new THREE.Vector3(0, vy, 0)), true);
  }
}

// ---------------------------------------------------------------- ToxicOil (never burns)
export class ToxicOil {
  isToxic = false; traction = 0.15; dps = 20; tick = 0.5; slideEntry = 11; agentMul = 0.55; gruntSlide = 7; inside: Fighter[] = []; nextTick = 0;
  constructor(v: any) { Object.assign(this, { isToxic: !!v.is_toxic, traction: v.traction_multiplier ?? 0.15, dps: v.toxic_dps ?? 20, tick: v.dot_tick ?? 0.5, slideEntry: v.slide_entry_speed ?? 11, agentMul: v.agent_speed_multiplier ?? 0.55, gruntSlide: v.grunt_slide_speed ?? 7 }); }
  entered(f: any) {
    if (this.inside.includes(f)) return; this.inside.push(f);
    const shoved = f.isShovedNow();
    if (f.isSkatePawn) { f.tractionMultiplier = Math.min(f.tractionMultiplier, this.traction); if (f.planarSpeed() >= this.slideEntry) f.steeringLocked = true; SignalBus.emit('sfx', 'whiff', 0.6); }
    if (f.isNav) { f.speedScale = this.agentMul; f.accelScale = this.traction; }
    if (f.role === Role.BOSS && shoved) SignalBus.emit(this.isToxic ? 'toxic_slip' : 'checked_into_oil', f);
    else if (shoved && !f.isFamily() && f.isNav) this.gruntSlide_(f, f.shoveDir);
  }
  exited(f: any) {
    const i = this.inside.indexOf(f); if (i < 0) return; this.inside.splice(i, 1);
    if (f.isSkatePawn) { f.tractionMultiplier = 1; f.steeringLocked = false; }
    if (f.isNav) { f.speedScale = 1; f.accelScale = 1; }
  }
  physics() {
    if (!this.isToxic || !this.inside.length || GameFlow.now < this.nextTick) return;
    this.nextTick = GameFlow.now + this.tick;
    for (const f of [...this.inside]) f.health.onHazard(this.dps * this.tick, 'toxic_oil');
  }
  private gruntSlide_(nf: any, dir: THREE.Vector3) {
    let d = flat(dir); if (d.lengthSq() < 0.0001) d = nf.forward(); d.normalize();
    nf.stopAgent(); let safety = 3;
    Tasks.physics((dt) => {
      if (!nf.inTree || safety <= 0 || !this.inside.includes(nf)) { if (nf.inTree) { nf.animator?.play('HitReact_Heavy', 1.2); nf.stun(1.2); } return false; }
      nf.agentMove(d.clone().multiplyScalar(this.gruntSlide * dt)); safety -= dt; return true;
    });
  }
}

// ---------------------------------------------------------------- HarborKOEdge
class HarborKOEdge {
  respawn: string | null; delay: number; quays: string[]; bossStun: number;
  constructor(public w: GdWorld, v: any) { this.respawn = nodeRef(v.quay_respawn); this.delay = v.hero_respawn_delay ?? 2; this.quays = (v.quay_points ?? []).map(nodeRef).filter(Boolean); this.bossStun = v.boss_bounce_stun ?? 1.5; }
  entered(f: any) {
    if (f.role === Role.BOSS) { let best = this.respawn, bd = Infinity; for (const q of this.quays) { const d = this.w.pos(q).distanceToSquared(f.pos); if (d < bd) { bd = d; best = q; } } if (best) f.teleport(this.w.pos(best), this.w.node(best)?.xf ? Math.atan2(this.w.node(best)!.xf![6], this.w.node(best)!.xf![8]) : 0); f.stun(this.bossStun); return; }
    if (f.role === Role.HERO || f.role === Role.ALLY) {
      SignalBus.emit('hero_fell_in_harbor', f); f.health.onFellInHarbor();
      Timers.after(this.delay, () => { if (!f.inTree || !this.respawn) return; f.teleport(this.w.pos(this.respawn), this.rotY(this.respawn)); if (f.isSkatePawn) { f.traversal?.resetTraversal(); f.setSkateVelocity(new THREE.Vector3()); } });
      return;
    }
    SignalBus.emit('grunt_out_of_match', f); f.health.removeFromMatch(); f.visible = false; f.processing = false; f.layer = 0;
  }
  /** Node3D.rotation.y from the basis (yaw about Y) */
  rotY(p: string) { const xf = this.w.node(p)!.xf!; return Math.atan2(xf[6], xf[8]); }
}

// ---------------------------------------------------------------- Breakable
export class Breakable implements StrikeTarget {
  kind = 'breakable' as const; state = 0; bodies: Body[] = []; goneAt = 0; debrisSeconds = 6; smashSpeed = 9; mult = 1.1;
  intact: THREE.Object3D[] = []; debris: THREE.Object3D[] = []; cracked: THREE.Object3D[] = []; all: THREE.Object3D[] = []; tint: THREE.Color;
  constructor(public w: GdWorld, public path: string, v: any) {
    this.debrisSeconds = v.debris_seconds ?? 6; this.smashSpeed = v.smash_speed ?? 9; this.mult = v.checked_into_damage_multiplier ?? 1.1;
    const t = v.cracked_tint ?? [0.65, 0.55, 0.45]; this.tint = gcol(t[0], t[1], t[2]);
    const get = (r: any) => { const p = nodeRef(r); const o = p ? w.objByPath.get(p) : null; return o ? [o] : []; };
    this.intact = get(v.intact_root); this.cracked = get(v.cracked_root); this.debris = get(v.debris_root);
    for (const o of this.intact) o.visible = true; for (const o of this.cracked) o.visible = false; for (const o of this.debris) o.visible = false;
    const me = w.objByPath.get(path); if (me) this.all = [me];
  }
  overlapsSphere(c: THREE.Vector3, r: number) {
    if (this.state >= 2) return false;
    for (const b of this.bodies) { if (!b.active) continue; const box = b.box ?? new THREE.Box3().setFromBufferAttribute(new THREE.BufferAttribute(b.tris, 3)); if (box.distanceToPoint(c) <= r) return true; }
    return false;
  }
  hit() { if (this.state === 0) this.setCracked(); else if (this.state === 1) this.break_(); }
  receiveCheckedFighter(f: Fighter) { if (this.state >= 2) return 1; this.break_(); SignalBus.emit('checked_into_breakable', f, this.mult); f.health.onCheckedIntoBreakable(this.mult); return this.mult; }
  onSkaterContact(sk: Fighter, speed: number) { if (sk.isShovedNow()) { this.receiveCheckedFighter(sk); return; } if (speed >= this.smashSpeed) this.break_(); }
  protected setCracked() {
    this.state = 1;
    if (this.intact.length && this.cracked.length) { for (const o of this.intact) o.visible = false; for (const o of this.cracked) o.visible = true; }
    else for (const o of this.intact) o.traverse((c) => { const me = c as THREE.Mesh; if (me.isMesh) me.material = new THREE.MeshStandardMaterial({ color: this.tint, roughness: 0.85 }); });
  }
  protected break_() {
    if (this.state >= 2) return;
    SignalBus.emit('sfx', 'bang', 0.8); SignalBus.emit('camera_shake', 0.15, 0.2);
    this.state = 2; for (const b of this.bodies) b.active = false;
    for (const o of this.intact) o.visible = false; for (const o of this.cracked) o.visible = false; for (const o of this.debris) o.visible = true;
    this.goneAt = GameFlow.now + this.debrisSeconds;
  }
  process() { if (this.state === 2 && GameFlow.now >= this.goneAt) { this.state = 3; for (const o of this.all) o.visible = false; } }
}

// ---------------------------------------------------------------- CraneHazard (idle in the Dockyard: no boss calls drop())
export class CraneHazard { isBusy = false; constructor(public w: GdWorld, public path: string, public v: any) {} }
export { fwdOfYaw };

// ---------------------------------------------------------------- HyperdriveSmashable (scripts/hyperdrive/hyperdrive_smashable.gd)
/** Floor clutter: any player-skater contact below the top smashes it (riding on top does not), as does any attack.
 *  Each smash emits clutter_smashed (HyperdriveTrickScore -> CLUTTER SMASH 500 -> ... -> 2500). */
export class HyperdriveSmashable extends Breakable {
  topHeight = 1.2; topBand = 0.35; smashColor: THREE.Color; origin: THREE.Vector3;
  static pulse: (at: THREE.Vector3, r0: number, r1: number, c: THREE.Color, s: number) => void = () => {};
  constructor(w: GdWorld, path: string, v: any, origin: THREE.Vector3) {
    super(w, path, v); this.topHeight = v.top_height ?? 1.2; this.topBand = v.top_band ?? 0.35; const c = v.smash_color ?? [1, 0.69, 0.44]; this.smashColor = gcol(c[0], c[1], c[2]); this.origin = origin;
  }
  hit() { this.smash(); }
  onSkaterContact(sk: Fighter) { if (!(sk as any).isSkatePawn) return; if (sk.pos.y - this.origin.y >= this.topHeight - this.topBand) return; this.smash(); }
  receiveCheckedFighter(f: Fighter) { const was = this.state === 0 || this.state === 1; const m = super.receiveCheckedFighter(f); if (was) this.scored(); return m; }
  isSmashed() { return this.state === 2 || this.state === 3; }
  smash() { if (this.isSmashed()) return; this.break_(); this.scored(); }
  private scored() {
    const at = this.origin.clone().add(new THREE.Vector3(0, this.topHeight * 0.5, 0));
    HyperdriveSmashable.pulse(new THREE.Vector3(at.x, this.origin.y + 0.05, at.z), 0.3, 2.2, this.smashColor, 0.35);
    SignalBus.emit('clutter_smashed', at);
  }
}
// ---------------------------------------------------------------- HyperdriveZoneTrigger (announces once when Vixen crosses it)
export class HyperdriveZoneTrigger {
  announced = false; constructor(public title: string) {}
  onBody(b: any) { if (this.announced || !b.isSkatePawn) return; this.announced = true; SignalBus.emit('hd_zone_entered', this.title); }
}
