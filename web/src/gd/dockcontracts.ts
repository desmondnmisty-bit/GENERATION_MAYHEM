// Oct 30 Dock Contracts additions (Misty, 12-13), mirroring scripts/match/dock_contracts_kit.gd and
// scripts/ui/dock_contracts_hud.gd exactly: Vixen's SONIC SCREAM whirlwind, the slingshot-ready aura, chaos-surge
// feedback when a daughter is hit, Misty's sound slots, the score / combo feed and Misty's Dock Contracts HUD.
import * as THREE from 'three';
import { GameFlow, SignalBus, InputConfig, CombatQuery, DamageInfo, Team, Role, Health, flat, yawFor, clamp, moveToward, smoothstep, gcol, type Fighter } from './core';
import { AllyAI, AllyRole, Projectile } from './ai';
import type { SkatePawn } from './pawn';
import type { MomsChaosMeter, ShatterSlingshot, MatchDirector, Fx } from './match';
import type { MatchHUD } from './hud';
import type { HyperdriveHUD } from './hyperdrive';
import { Layer, loadFonts } from './ui';
import { sfx } from '../audio';

const WHIRL_MODEL_LENGTH = 13, WHIRL_MODEL_RADIUS = 3.4;
const angleBetween = (a: THREE.Vector3, b: THREE.Vector3) => { const la = a.length(), lb = b.length(); if (la < 1e-6 || lb < 1e-6) return 0; return Math.acos(clamp(a.dot(b) / (la * lb), -1, 1)); };

const WHIRL_VS = 'varying vec3 v_p;\nvoid main() { v_p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const WHIRL_FS = [
  'uniform float u_t; uniform float u_a; varying vec3 v_p;',
  'void main() {',
  '  float a = atan(v_p.y, v_p.x); float z = v_p.z;',
  '  float s = sin(a * 6.0 + z * 1.7 - u_t * 26.0) * 0.5 + 0.5;',
  '  float s2 = sin(a * 11.0 - z * 2.3 - u_t * 17.0) * 0.5 + 0.5;',
  '  float st = smoothstep(0.55, 1.0, s) * 0.8 + smoothstep(0.7, 1.0, s2) * 0.6;',
  '  float fade = smoothstep(0.0, 1.5, z) * (1.0 - smoothstep(9.0, 13.0, z));',
  '  vec3 c = mix(vec3(1.0, 0.12, 0.8), vec3(0.75, 0.95, 1.0), s2);',
  '  gl_FragColor = vec4(c * st * fade * u_a, clamp(st * fade * u_a, 0.0, 1.0));',
  '  #include <tonemapping_fragment>',
  '  #include <colorspace_fragment>',
  '}'].join('\n');

type Whirl = { node: THREE.Mesh; mat: THREE.ShaderMaterial; origin: THREE.Vector3; dir: THREE.Vector3; len: number; t: number; hit: Set<Health> };
type Motes = { pts: THREE.Points; pos: Float32Array; vel: Float32Array; age: Float32Array; mat: THREE.PointsMaterial; emitting: boolean };

export class DockContractsKit {
  // Sonic Scream
  screamCooldown = 1.5; screamRange = 7.5; screamHalfAngle = 0.62; screamDamage = 16; screamKnock = 14; screamAimRange = 9; screamAimAngle = 0.9; screamSwatRadius = 7.5; shotsSwatted = 0; targetRadius = 0.5;
  // Whirlwind
  whirlSeconds = 0.95; whirlHitWindow = 0.6; whirlLength = 13; whirlMaxLength = 20; whirlPastDaughter = 7; whirlDaughterAngle = 0.35; whirlHalfWidth = 1.6; whirlSpread = 0.16;
  whirlDamage = 18; whirlKnock = 16; whirlPush = 34; whirlSidePush = 14; whirlUp = 3.5; whirlStun = 1.6;
  // Aura
  auraPink = gcol(1, 0.12, 0.81); auraCyan = gcol(0.31, 0.94, 1); auraCyanText: [number, number, number] = [0.31, 0.94, 1]; auraFadeIn = 3; auraFadeOut = 5;
  surgeShake = 0.09;
  koPoints = 100; slingKoPoints = 50; splashKoPoints = 50; comboSeconds = 2.5;
  score = 0; kos = 0; slingKos = 0; splashKos = 0; combo = 0; maxCombo = 0; screamCd = 0; auraK = 0; screams = 0;
  private comboT = 0; private aura = new THREE.Group(); private auraMats: THREE.MeshBasicMaterial[] = []; private pinkRing!: THREE.Mesh; private cyanRing!: THREE.Mesh;
  private motes: Motes[] = []; private auraT = 0; private whirls: Whirl[] = []; private whirlGeo: THREE.BufferGeometry | null = null; private offs: (() => void)[] = [];
  cam: THREE.PerspectiveCamera | null = null;
  /** debug: ally callouts (signature names) with GameFlow.now */
  log: [string, number][] = [];

  constructor(public scene: THREE.Object3D, public fx: Fx, public vixen: SkatePawn, public chaos: MomsChaosMeter, public stub: ShatterSlingshot, public director: MatchDirector, public allies: AllyAI[]) {
    this.offs.push(
      SignalBus.on('fighter_damaged', (h: Health, d: DamageInfo, applied: number) => this.onFighterDamaged(h, d, applied)),
      SignalBus.on('fighter_died', (h: Health) => { if (h.team !== Team.FAMILY) { this.kos++; this.rescore(); } }),
      SignalBus.on('grunt_out_of_match', () => { this.splashKos++; this.rescore(); }),
      SignalBus.on('chaos_surge', (_a: number, who: Fighter | null) => this.onChaosSurge(who)),
      SignalBus.on('ally_callout', (t: string) => { if (!t.endsWith(' ROUNDS')) { this.log.push([t, GameFlow.now]); if (this.log.length > 200) this.log.shift(); } }),
    );
    stub.onLaunchAccepted.push(() => SignalBus.emit('sfx_slot', 'sling_snap', 1, 1));
    vixen.combat.onAttackLanded.push((_n: string, hits: number) => { if (hits > 0) SignalBus.emit('sfx_slot', 'punch_hit', 0.8, 1); });
    this.buildAura();
  }
  dispose() { for (const o of this.offs) o(); this.offs = []; this.aura.removeFromParent(); for (const w of this.whirls) w.node.removeFromParent(); this.whirls = []; }

  physics(dt: number) {
    this.screamCd = Math.max(0, this.screamCd - dt);
    if (this.comboT > 0) { this.comboT -= dt; if (this.comboT <= 0 && this.combo !== 0) this.combo = 0; }
    this.tickAura(dt); this.tickWhirls(dt);
    if (InputConfig.pressed('sonic_scream')) this.tryScream();
  }
  screamReady() { return this.screamCd <= 0 && this.canAct(); }
  slingshotAuraOn() { return this.chaos.isFull() && !this.slingPhase(); }
  private slingPhase() { return this.stub.isPlanting || this.stub.windowOpen; }
  private canAct() { const v = this.vixen; return v.inTree && v.health.isAlive() && !this.director.isOver() && !this.slingPhase(); }
  private hostiles() { return CombatQuery.allHealth().filter((h) => h.team !== Team.FAMILY && h.isAlive()); }

  // ---------------- SONIC SCREAM ----------------
  tryScream() {
    if (!this.screamReady()) return false;
    this.screamCd = this.screamCooldown;
    const v = this.vixen, fwd = v.forward(), origin = v.pos.clone(); let dir = fwd.clone(); let best = this.screamAimRange;
    for (const h of this.hostiles()) { const to = flat(h.body.pos.clone().sub(origin)); const d = to.length(); if (d < best && d > 0.01 && angleBetween(fwd, to) < this.screamAimAngle) { best = d; dir = to.divideScalar(d); } }
    for (const h of this.hostiles()) {
      const to = flat(h.body.pos.clone().sub(origin)); const d = to.length();
      if (d < this.screamRange + this.targetRadius && d > 0.01 && angleBetween(dir, to) < this.screamHalfAngle) {
        const info = DamageInfo.make(this.screamDamage, v, 'sonic_scream'); info.knockDir.copy(to.clone().divideScalar(d)); info.knockForce = Math.max(0, this.screamKnock * (1 - d / 10)); info.knockUp = 3; info.stun = 0.9; h.takeDamage(info);
      }
    }
    for (const p of [...Projectile.live]) { if (!p.isHostileShot()) continue; if (flat(p.mesh.position.clone().sub(origin)).length() < this.screamSwatRadius) { this.fx.pulseRing(p.mesh.position.clone(), 0.3, 1.6, this.auraCyan, 0.3); p.free(); this.shotsSwatted++; } }
    if (v.animator?.hasState('Slingshot_Release')) v.animator.play('Slingshot_Release', 0.4);
    SignalBus.emit('sfx_slot', 'muzzle_whirlwind', 1, 1); SignalBus.emit('camera_shake', 0.2, 0.2);
    this.spawnWhirl(origin, dir); this.screams++; return true;
  }
  private spawnWhirl(origin: THREE.Vector3, dir: THREE.Vector3) {
    let length = this.whirlLength;
    for (const a of this.allies) {
      if (!a.health.isAlive()) continue; const to = flat(a.pos.clone().sub(origin)); const d = to.length();
      if (d > 1 && d < this.whirlLength && angleBetween(dir, to) < this.whirlDaughterAngle) { length = Math.min(this.whirlMaxLength, d + this.whirlPastDaughter); SignalBus.emit('ally_callout', 'LANE CLEAR', 'SONIC SCREAM', this.auraCyanText, 1); break; }
    }
    const mat = new THREE.ShaderMaterial({ vertexShader: WHIRL_VS, fragmentShader: WHIRL_FS, uniforms: { u_t: { value: 0 }, u_a: { value: 0 } }, transparent: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false });
    const mi = new THREE.Mesh(this.whirlCone(), mat); mi.name = 'FX_Whirlwind'; mi.castShadow = false; mi.frustumCulled = false; this.scene.add(mi);
    mi.position.copy(origin).add(new THREE.Vector3(0, 1, 0)); mi.rotation.y = yawFor(dir) + Math.PI; mi.scale.set(0.7, 0.7, length / WHIRL_MODEL_LENGTH);
    SignalBus.emit('camera_amplify', 6, this.whirlSeconds); SignalBus.emit('camera_shake', 0.35, 0.3);
    this.whirls.push({ node: mi, mat, origin, dir: dir.clone(), len: length, t: 0, hit: new Set() });
  }
  private tickWhirls(dt: number) {
    for (let i = this.whirls.length - 1; i >= 0; i--) {
      const w = this.whirls[i]; w.t += dt; const t = w.t;
      if (t >= this.whirlSeconds) { w.node.removeFromParent(); w.mat.dispose(); this.whirls.splice(i, 1); continue; }
      const k = t / this.whirlSeconds; const alpha = Math.min(1, t / 0.1) * (1 - smoothstep(0.6, 1, k));
      w.mat.uniforms.u_t.value = t; w.mat.uniforms.u_a.value = alpha;
      const sw = 0.7 + 0.5 * k; w.node.scale.set(sw, sw, w.len / WHIRL_MODEL_LENGTH);
      if (t > this.whirlHitWindow) continue;
      for (const h of this.hostiles()) {
        const rel = flat(h.body.pos.clone().sub(w.origin)); const along = rel.dot(w.dir);
        if (along <= 0 || along >= w.len) continue;
        const lat = rel.clone().addScaledVector(w.dir, -along);
        if (lat.length() >= this.whirlHalfWidth + along * this.whirlSpread + this.targetRadius || w.hit.has(h)) continue;
        w.hit.add(h);
        const side = lat.lengthSq() > 0.0001 ? lat.clone().normalize() : new THREE.Vector3();
        const left = this.whirlHitWindow - t;
        const info = DamageInfo.make(this.whirlDamage, this.vixen, 'sonic_whirlwind');
        info.knockDir.copy(w.dir.clone().multiplyScalar(this.whirlKnock + this.whirlPush * left).addScaledVector(side, this.whirlSidePush * left).normalize());
        info.knockForce = this.whirlKnock + this.whirlPush * left * 0.5; info.knockUp = this.whirlUp; info.stun = this.whirlStun; h.takeDamage(info);
      }
    }
  }
  /** open cone, apex at the origin, axis +Z, radius 3.4 at 13 m (same local space as the Dock Contracts shader) */
  private whirlCone() {
    if (this.whirlGeo) return this.whirlGeo;
    const radial = 32, rings = 8, v: number[] = [];
    for (let j = 0; j < rings; j++) {
      const z0 = WHIRL_MODEL_LENGTH * j / rings, z1 = WHIRL_MODEL_LENGTH * (j + 1) / rings, r0 = WHIRL_MODEL_RADIUS * z0 / WHIRL_MODEL_LENGTH, r1 = WHIRL_MODEL_RADIUS * z1 / WHIRL_MODEL_LENGTH;
      for (let i = 0; i < radial; i++) {
        const a0 = Math.PI * 2 * i / radial, a1 = Math.PI * 2 * (i + 1) / radial;
        const p00 = [Math.cos(a0) * r0, Math.sin(a0) * r0, z0], p01 = [Math.cos(a1) * r0, Math.sin(a1) * r0, z0], p10 = [Math.cos(a0) * r1, Math.sin(a0) * r1, z1], p11 = [Math.cos(a1) * r1, Math.sin(a1) * r1, z1];
        for (const p of [p00, p10, p11, p00, p11, p01]) v.push(p[0], p[1], p[2]);
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); this.whirlGeo = g; return g;
  }

  // ---------------- slingshot-ready aura ----------------
  private auraMat(c: THREE.Color) { const m = new THREE.MeshBasicMaterial({ color: c.clone(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }); this.auraMats.push(m); return m; }
  private annulus(inner: number, outer: number) {
    const seg = 48, v: number[] = [];
    for (let i = 0; i < seg; i++) {
      const a0 = Math.PI * 2 * i / seg, a1 = Math.PI * 2 * (i + 1) / seg;
      const i0 = [Math.cos(a0) * inner, 0, Math.sin(a0) * inner], i1 = [Math.cos(a1) * inner, 0, Math.sin(a1) * inner], o0 = [Math.cos(a0) * outer, 0, Math.sin(a0) * outer], o1 = [Math.cos(a1) * outer, 0, Math.sin(a1) * outer];
      for (const p of [i0, o0, o1, i0, o1, i1]) v.push(p[0], p[1], p[2]);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); return g;
  }
  private piece(g: THREE.BufferGeometry, m: THREE.Material, y: number, name: string) { const mi = new THREE.Mesh(g, m); mi.name = name; mi.position.y = y; mi.castShadow = false; this.aura.add(mi); return mi; }
  /** CPUParticles3D: 24 motes, lifetime 1.2, ring emission r 0.6..0.9 (height 0.1), velocity 1.2..2 up, spread 12 deg, quad 0.07 */
  private addMotes(c: THREE.Color) {
    const n = 24, pos = new Float32Array(n * 3), vel = new Float32Array(n * 3), age = new Float32Array(n);
    for (let i = 0; i < n; i++) age[i] = -(i / n) * 1.2;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color: c.clone(), size: 0.07, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true });
    const pts = new THREE.Points(g, mat); pts.name = 'Motes'; pts.frustumCulled = false; this.aura.add(pts);
    this.motes.push({ pts, pos, vel, age, mat, emitting: false });
  }
  private respawn(m: Motes, i: number) {
    const a = Math.random() * Math.PI * 2, r = 0.6 + Math.random() * 0.3; m.pos[i * 3] = Math.cos(a) * r; m.pos[i * 3 + 1] = (Math.random() - 0.5) * 0.1; m.pos[i * 3 + 2] = Math.sin(a) * r;
    const sp = (Math.random() * 12 * Math.PI) / 180, b = Math.random() * Math.PI * 2, s = 1.2 + Math.random() * 0.8;
    m.vel[i * 3] = Math.sin(sp) * Math.cos(b) * s; m.vel[i * 3 + 1] = Math.cos(sp) * s; m.vel[i * 3 + 2] = Math.sin(sp) * Math.sin(b) * s;
  }
  private buildAura() {
    this.aura.name = 'SlingshotAura'; this.aura.visible = false; this.scene.add(this.aura);
    this.pinkRing = this.piece(this.annulus(0.75, 1.05), this.auraMat(this.auraPink), 0.05, 'PinkRing');
    this.cyanRing = this.piece(this.annulus(1.15, 1.25), this.auraMat(this.auraCyan), 0.06, 'CyanRing');
    this.piece(new THREE.CylinderGeometry(0.85, 0.95, 2.4, 32, 1, true), this.auraMat(this.auraPink), 1.2, 'Column');
    this.addMotes(this.auraPink); this.addMotes(this.auraCyan);
  }
  private tickAura(dt: number) {
    const on = this.slingshotAuraOn() && this.vixen.inTree;
    this.auraK = moveToward(this.auraK, on ? 1 : 0, dt * (on ? this.auraFadeIn : this.auraFadeOut));
    this.aura.visible = this.auraK > 0.001;
    const emit = this.auraK > 0.05;
    // three's attenuated point size is size * (H/2) / depth; Godot's quad is world-sized, so divide by tan(fov/2)
    const k = this.cam ? 1 / Math.tan((this.cam.fov * Math.PI) / 360) : 1;
    for (const m of this.motes) {
      m.mat.size = 0.07 * k;
      if (emit && !m.emitting) for (let i = 0; i < m.age.length; i++) m.age[i] = -(i / m.age.length) * 1.2;
      m.emitting = emit;
      for (let i = 0; i < m.age.length; i++) {
        m.age[i] += dt;
        if (m.age[i] >= 1.2 || (m.age[i] >= 0 && m.age[i] - dt < 0)) { if (m.emitting) { this.respawn(m, i); if (m.age[i] >= 1.2) m.age[i] -= 1.2; } else { m.pos[i * 3 + 1] = -999; } }
        else if (m.age[i] > 0) { m.pos[i * 3] += m.vel[i * 3] * dt; m.pos[i * 3 + 1] += m.vel[i * 3 + 1] * dt; m.pos[i * 3 + 2] += m.vel[i * 3 + 2] * dt; }
        else m.pos[i * 3 + 1] = -999;
      }
      (m.pts.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    }
    if (!this.aura.visible) return;
    this.auraT += dt; this.aura.position.copy(this.vixen.pos);
    const pulse = Math.sin(this.auraT * 9) * 0.5 + 0.5;
    this.auraMats[0].opacity = this.auraK * (0.55 + 0.4 * pulse);
    this.auraMats[1].opacity = this.auraK * (0.35 + 0.4 * (1 - pulse));
    this.auraMats[2].opacity = this.auraK * 0.16 * (0.6 + 0.4 * pulse);
    this.pinkRing.rotation.y = this.auraT * 1.6; this.cyanRing.rotation.y = -this.auraT * 1.1;
  }

  // ---------------- surge / score ----------------
  private onChaosSurge(who: Fighter | null) {
    SignalBus.emit('camera_shake', this.surgeShake, 0.12);
    if (who && who.inTree) this.fx.pulseRing(who.pos.clone().add(new THREE.Vector3(0, 0.1, 0)), 0.5, 3.2, this.auraPink, 0.45);
  }
  private onFighterDamaged(h: Health, info: DamageInfo, applied: number) {
    if (applied <= 0) return;
    if (h === this.vixen.health) { if (this.combo !== 0) this.combo = 0; return; }
    if (h.team === Team.FAMILY || !info.source) return;
    this.combo++; this.comboT = this.comboSeconds; this.maxCombo = Math.max(this.maxCombo, this.combo);
    if (h.current <= 0 && info.kind.includes('sling')) { this.slingKos++; this.rescore(); }
  }
  private rescore() { this.score = this.kos * this.koPoints + this.slingKos * this.slingKoPoints + this.splashKos * this.splashKoPoints; }
}

// ======================================================================= HUD
const ART = 'gd/ui/dock_contracts/';
const S = 0.75, PANEL_W = 813, PANEL_H = 286;
type BarGeo = { x0: number; x1: number; y0: number; y1: number; baked: number; cap: number; a: number; b: number };
const PINK: BarGeo = { x0: 452, x1: 788, y0: 119, y1: 161, baked: 751, cap: 8, a: 470, b: 700 };
const CYAN: BarGeo = { x0: 292, x1: 785, y0: 249, y1: 282, baked: 538, cap: 8, a: 330, b: 520 };
const SEG_X0 = 308, SEG_PITCH = 27.35, SEG_W = 22, SEG_N = 17, SEG_Y0 = 195, SEG_Y1 = 233, SEG_LIT_X = 416, SEG_END_X = 527;
const RING_CX = 926.3, RING_CY = 194.1, RING_R0 = 67, RING_R1 = 88, RADAR_CX = 209.6, RADAR_CY = 208.5, RADAR_R = 138;
const BUTTONS = ['slingshot', 'scream', 'drift', 'brake', 'pause', 'volume'];
const BUTTON_NAT: Record<string, number> = { slingshot: 118, scream: 120, drift: 123, brake: 122, pause: 120, volume: 123 };
const BUTTON_ACTION: Record<string, string> = { slingshot: 'shatter_slingshot', scream: 'sonic_scream', drift: 'drift', brake: 'brake', pause: 'pause' };
const BUTTON_HOLD = ['drift', 'brake'];
const TEX = ['title', 'chaos', 'radar', 'panel_base_vixen', 'panel_art', 'btn_slingshot', 'btn_scream', 'btn_drift', 'btn_brake', 'btn_pause', 'btn_volume'];
const rgba = (c: number[], a = c[3] ?? 1) => 'rgba(' + Math.round(c[0] * 255) + ',' + Math.round(c[1] * 255) + ',' + Math.round(c[2] * 255) + ',' + a + ')';
const pingpong = (v: number, l: number) => { const m = v % (2 * l); return m <= l ? m : 2 * l - m; };
const easeOutQuad = (u: number) => 1 - (1 - u) * (1 - u);

export class DockContractsHUD {
  layer: Layer; root: HTMLDivElement;
  radarRange = 40; speedFull = 11;
  scoreColor = [1, 0.36, 0.576]; enemyDot = [1, 0.882, 0.29]; bossDot = [1, 0.478, 0.102]; kaileeDot = [0.208, 0.949, 1]; paytonDot = [0.69, 0.486, 1]; briannaDot = [0.176, 1, 0.62]; ringDim = [0.031, 0.008, 0.047, 0.8];
  hyperdriveHud: HyperdriveHUD | null = null;
  private img: Record<string, HTMLImageElement> = {}; private el: Record<string, HTMLElement> = {};
  private panel!: HTMLCanvasElement; private glow!: HTMLCanvasElement; private radarCv!: HTMLCanvasElement; private buttons: Record<string, HTMLImageElement> = {}; private down = new Set<string>();
  private u = 1; private panelK = 1; private lastScore = -1; private glowFlash = 0; private hp = -1; private speed = 0; private chaosV = 0; private comboV = 0; private lastW = 0; private lastH = 0;
  private calloutUntil = 0; private scorePopAt = -1; private surgeAt = -1; private surgeBase = { x: 0, y: 0 }; private glowR = 0; private offs: (() => void)[] = [];
  private kaileeW = 0;
  constructor(container: HTMLElement, public kit: DockContractsKit, public vixen: SkatePawn, public chaos: MomsChaosMeter, public allies: AllyAI[], public matchHud: MatchHUD | null, public onMute: (m: boolean) => void) {
    loadFonts();
    this.layer = new Layer(container, 51, 'DockContractsHUD'); this.root = document.createElement('div'); this.root.dataset.n = 'DC_Root'; Object.assign(this.root.style, { position: 'absolute', inset: '0', pointerEvents: 'none' }); this.layer.root.appendChild(this.root);
    for (const n of TEX) { const i = new Image(); i.src = ART + n + '.webp'; this.img[n] = i; i.addEventListener('load', () => { this.layout(); this.hp = -1; }); }
    this.build();
    this.offs.push(SignalBus.on('chaos_surge', (a: number) => this.onSurge(a)), SignalBus.on('ally_callout', (t: string, s: string, c: number[], sec: number) => this.onCallout(t, s, c, sec)));
    matchHud?.applyDockContractsSkin();
    this.layout();
  }
  dispose() { for (const o of this.offs) o(); this.offs = []; for (const n of this.down) { const a = BUTTON_ACTION[n]; if (a) InputConfig.actionRelease(a); } this.layer.dispose(); }
  private abs(name: string, tag = 'div') { const d = document.createElement(tag); d.dataset.n = name; Object.assign(d.style, { position: 'absolute', boxSizing: 'border-box', pointerEvents: 'none' }); this.root.appendChild(d); return d; }
  private texRect(tex: string, name: string) { const i = this.abs(name, 'img') as HTMLImageElement; i.src = ART + tex + '.webp'; i.draggable = false; return i; }
  private lbl(name: string, c: number[], outline: number, outlineColor: string) {
    const l = this.abs(name); Object.assign(l.style, { fontFamily: 'GMOswaldBold', color: rgba(c), whiteSpace: 'pre', lineHeight: 'calc(1.482em + 3px)', paintOrder: 'stroke fill', textAlign: 'center' });
    (l.style as any).webkitTextStroke = outline / 2 + 'px ' + outlineColor; return l;
  }
  private build() {
    this.el.title = this.texRect('title', 'Title'); this.el.chaos = this.texRect('chaos', 'ChaosPlate');
    const sc = this.lbl('Score', this.scoreColor, 6, '#000'); sc.textContent = '000000'; sc.style.textShadow = '1px 1px 5px rgba(255,31,106,0.8)'; this.el.score = sc;
    this.el.radar = this.texRect('radar', 'Radar');
    this.radarCv = this.abs('RadarDots', 'canvas') as HTMLCanvasElement; this.panel = this.abs('VixenPanel', 'canvas') as HTMLCanvasElement; this.glow = this.abs('RingGlow', 'canvas') as HTMLCanvasElement; this.glow.style.opacity = '0';
    const sg = this.lbl('Surge', [1, 0.878, 0.439], 4, 'rgb(255,61,31)'); sg.style.opacity = '0'; this.el.surge = sg;
    const kl = this.lbl('KaileeLabel', [1, 0.69, 0.439], 3, '#000'); kl.textContent = 'KAILEE'; kl.style.textAlign = 'left'; kl.style.fontSize = '11px'; kl.style.lineHeight = '13px'; this.el.kaileeLabel = kl;
    const kb = this.abs('KaileeBar'); kb.style.background = 'rgba(10,4,8,0.8)'; this.el.kaileeBack = kb;
    const kf = document.createElement('div'); kf.dataset.n = 'Fill'; Object.assign(kf.style, { position: 'absolute', left: '0', top: '0', bottom: '0', background: 'linear-gradient(90deg,#ff5a1f,#ffb070)' }); kb.appendChild(kf); this.el.kaileeFill = kf;
    const co = this.abs('Callout'); Object.assign(co.style, { display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', opacity: '0' }); this.el.callout = co;
    for (const k of ['calloutTitle', 'calloutSub']) { const l = document.createElement('div'); Object.assign(l.style, { fontFamily: 'GMOswaldBold', color: '#fff', whiteSpace: 'pre', textAlign: 'center', paintOrder: 'stroke fill', lineHeight: 'calc(1.482em + 3px)' }); (l.style as any).webkitTextStroke = '3px #000'; co.appendChild(l); this.el[k] = l; }
    for (const n of BUTTONS) {
      const b = this.texRect('btn_' + n, 'Btn_' + n); b.style.pointerEvents = 'auto'; b.style.touchAction = 'none'; b.style.transformOrigin = '50% 50%'; b.style.cursor = 'pointer';
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.onButton(n, true); });
      const up = (e: Event) => { e.stopPropagation(); this.onButton(n, false); };
      b.addEventListener('pointerup', up); b.addEventListener('pointerleave', (e) => { if (BUTTON_HOLD.includes(n) && this.down.has(n)) up(e); });
      this.buttons[n] = b;
    }
  }
  private nat(n: string) { const i = this.img[n]; return i && i.naturalWidth > 0 ? { x: i.naturalWidth, y: i.naturalHeight } : { x: 100, y: 100 }; }
  private box(e: HTMLElement, left: number, top: number, w: number, nat: { x: number; y: number }) {
    const W = Math.round(w), H = Math.round(w * nat.y / nat.x); Object.assign(e.style, { left: Math.round(left) + 'px', top: Math.round(top) + 'px', width: W + 'px', height: H + 'px' });
    if (e instanceof HTMLCanvasElement) { const dpr = Math.min(2, (window.devicePixelRatio || 1) * Math.max(1, Math.min(innerWidth / 1920, innerHeight / 1080))); const cw = Math.max(1, Math.round(W * dpr)), ch = Math.max(1, Math.round(H * dpr)); if (e.width !== cw || e.height !== ch) { e.width = cw; e.height = ch; } }
  }
  /** design-space viewport (Godot canvas_items / expand): the visible rect grows on the long axis */
  private viewport() { const s = Math.min(innerWidth / 1920, innerHeight / 1080); return { vw: innerWidth / s, vh: innerHeight / s }; }
  /** hud.js layout(): landscape u = clamp(min(vw / 1150, vh / 640), 0.55, 1.15); portrait u = clamp(vw / 760, 0.4, 0.8) */
  layout() {
    const { vw, vh } = this.viewport(); this.lastW = innerWidth; this.lastH = innerHeight;
    const portrait = vh > vw * 1.05, m = 10, tr = this.nat('title'), cr = this.nat('chaos'), rr = this.nat('radar'), titleTop = 6;
    let titleW: number, titleLeft: number, chaosW: number, chaosL: number, chaosT: number, radarW: number, panelW: number, tile: number, cols: number;
    if (!portrait) {
      this.u = clamp(Math.min(vw / 1150, vh / 640), 0.55, 1.15); titleW = 300 * this.u; titleLeft = (vw - titleW) / 2; chaosW = 190 * this.u; chaosL = titleLeft + titleW + 2 * this.u;
      chaosT = titleTop + 0.08 * titleW * tr.y / tr.x; radarW = 200 * this.u; panelW = 430 * this.u * 0.6; tile = Math.max(46, 63 * this.u); cols = 3;
    } else {
      this.u = clamp(vw / 760, 0.4, 0.8); titleW = 0.4 * vw; titleLeft = 8; chaosW = 0.27 * vw; chaosL = 8 + (titleW - chaosW) / 2; chaosT = titleTop + titleW * tr.y / tr.x + 2;
      radarW = 0.3 * vw; panelW = Math.min(0.62 * vw, 430) * 0.6; tile = Math.max(46, Math.min(56, 0.14 * vw)); cols = 2;
    }
    const chaosH = chaosW * cr.y / cr.x;
    this.box(this.el.title, titleLeft, titleTop, titleW, tr); this.box(this.el.chaos, chaosL, chaosT, chaosW, cr);
    const fs = Math.max(14, chaosW * 0.17);
    Object.assign(this.el.score.style, { left: Math.round(chaosL) + 'px', top: Math.round(chaosT + chaosH + 1) + 'px', width: Math.round(chaosW) + 'px', height: Math.round(fs * 1.2) + 'px', fontSize: Math.round(fs) + 'px', lineHeight: Math.round(fs * 1.2) + 'px' });
    const radarL = vw - radarW - 6; this.box(this.el.radar, radarL, 6, radarW, rr); this.box(this.radarCv, radarL, 6, radarW, rr);
    let tlLeft = m, tlTop = m; if (portrait) { tlLeft = 8; tlTop = chaosT + chaosH + fs + 8; }
    const panelL = tlLeft - 4, panelT = tlTop + 42; this.box(this.panel, panelL, panelT, panelW, { x: PANEL_W, y: PANEL_H }); this.panelK = panelW / PANEL_W;
    const ringR = (RING_R1 + 6) * S * this.panelK, gx = panelL + RING_CX * S * this.panelK, gy = panelT + RING_CY * S * this.panelK; this.glowR = ringR;
    this.box(this.glow, gx - ringR, gy - ringR, ringR * 2, { x: 1, y: 1 });
    this.surgeBase = { x: gx - ringR, y: gy - ringR * 2.1 };
    const sfs = Math.round(Math.max(22, ringR * 1.1));
    Object.assign(this.el.surge.style, { left: this.surgeBase.x + 'px', top: this.surgeBase.y + 'px', width: ringR * 2 + 'px', height: ringR * 1.2 + 'px', fontSize: sfs + 'px', lineHeight: ringR * 1.2 + 'px' });
    const gap = Math.max(3, tile * 0.04), rows = Math.ceil(6 / cols), btnW = cols * tile + (cols - 1) * gap, btnH = rows * tile + (rows - 1) * gap, x0 = vw - m - btnW, y0 = vh - m - btnH;
    BUTTONS.forEach((n, i) => { const c = i % cols, r = Math.floor(i / cols), w = tile * BUTTON_NAT[n] / 120; this.box(this.buttons[n], x0 + c * (tile + gap) + (tile - w) / 2, y0 + r * (tile + gap), w, this.nat('btn_' + n)); });
    const panelH = panelW * PANEL_H / PANEL_W, kw = Math.max(90, panelW * 0.5), kTop = panelT + panelH + 2;
    Object.assign(this.el.kaileeLabel.style, { left: Math.round(panelL + panelW * 0.28) + 'px', top: Math.round(kTop) + 'px', width: kw + 'px', height: '13px' });
    this.kaileeW = Math.round(kw); Object.assign(this.el.kaileeBack.style, { left: Math.round(panelL + panelW * 0.28) + 'px', top: Math.round(kTop + 14) + 'px', width: this.kaileeW + 'px', height: '7px' });
    let calloutY = vh * 0.19;
    if (this.hyperdriveHud) { const belowTitle = titleTop + titleW * tr.y / tr.x + 6; this.hyperdriveHud.applyDockContractsLayout(tlLeft, kTop + 26, belowTitle); calloutY = Math.max(vh * 0.19, belowTitle + 130); }
    Object.assign(this.el.callout.style, { left: '0', top: calloutY + 'px', width: vw + 'px', height: 80 * this.u + 'px' });
    this.el.calloutTitle.style.fontSize = Math.round(30 * this.u) + 'px'; this.el.calloutSub.style.fontSize = Math.round(15 * this.u) + 'px';
    this.matchHud?.placeWaveCount(tlLeft, tlTop, Math.max(120, (vw - titleW) / 2 - 20), 30);
    this.hp = -1;
  }
  process(cam: THREE.PerspectiveCamera, delta: number) {
    if (innerWidth !== this.lastW || innerHeight !== this.lastH) this.layout();
    this.root.style.display = !this.matchHud || this.matchHud.root.style.display !== 'none' ? '' : 'none';
    const v = this.vixen; if (!v.inTree) return;
    const hp = v.health.normalized(), spd = clamp(v.planarSpeed() / this.speedFull, 0, 1), cv = this.chaos.current, cmb = this.kit.combo;
    if (Math.abs(hp - this.hp) > 0.004 || Math.abs(spd - this.speed) > 0.01 || Math.abs(cv - this.chaosV) > 0.004 || cmb !== this.comboV) { this.hp = hp; this.speed = spd; this.chaosV = cv; this.comboV = cmb; this.drawPanel(); }
    const full = this.chaos.isFull(), nowMs = performance.now();
    this.glowFlash = Math.max(0, this.glowFlash - delta / 0.9);
    const steady = full ? 0.25 + 0.75 * pingpong(GameFlow.now / 0.55, 1) : 0;
    this.glow.style.opacity = String(Math.max(steady, this.glowFlash)); this.glow.style.transform = 'scale(' + (1 + 0.35 * this.glowFlash) + ')'; this.drawGlow();
    const sc = this.kit.score;
    if (sc !== this.lastScore) { const d = String(sc); this.el.score.textContent = d.padStart(Math.max(6, d.length), '0'); if (this.lastScore >= 0) this.scorePopAt = nowMs; this.lastScore = sc; }
    if (this.scorePopAt >= 0) { const u = clamp((nowMs - this.scorePopAt) / 250, 0, 1); this.el.score.style.transform = 'scale(' + (1.25 - 0.25 * easeOutQuad(u)) + ')'; if (u >= 1) this.scorePopAt = -1; }
    this.tickSurge(nowMs);
    const kai = this.allies[0];
    if (kai) {
      const kh = kai.health; const kf = kh.isDown ? 1 - kh.downedTimeLeft() / Math.max(0.01, kh.downedRecoverSeconds) : kh.normalized();
      const f = this.el.kaileeFill; f.style.width = Math.round(clamp(kf, 0, 1) * this.kaileeW) + 'px'; f.style.filter = kh.isDown ? 'brightness(0.4)' : '';
      this.el.kaileeLabel.textContent = kh.isDown ? 'KAILEE DOWN ' + Math.ceil(kh.downedTimeLeft()) + 's' : 'KAILEE';
    }
    this.el.callout.style.opacity = String(clamp((this.calloutUntil - GameFlow.now) / 0.25, 0, 1));
    this.styleButton('slingshot', full, !full); this.styleButton('scream', false, this.kit.screamCd > 0.05); this.styleButton('volume', false, sfx.muted);
    this.drawRadar(cam);
  }
  private styleButton(n: string, glowing: boolean, dim: boolean) {
    const b = this.buttons[n];
    if (this.down.has(n)) { b.style.filter = 'brightness(1.35)'; b.style.transform = 'scale(0.92)'; return; }
    b.style.transform = '';
    if (glowing) { const p = pingpong(GameFlow.now / 0.6, 1); b.style.filter = 'brightness(' + (1 + 0.15 * p) + ')'; }
    else b.style.filter = dim ? 'brightness(0.55)' : '';
  }
  private onButton(n: string, pressed: boolean) {
    if (n === 'volume') { if (pressed) { sfx.setMuted(!sfx.muted); this.onMute(sfx.muted); } return; }
    const action = BUTTON_ACTION[n];
    if (pressed) { this.down.add(n); InputConfig.actionPress(action); if (!BUTTON_HOLD.includes(n)) setTimeout(() => { this.down.delete(n); InputConfig.actionRelease(action); }, 70); }
    else if (BUTTON_HOLD.includes(n)) { this.down.delete(n); InputConfig.actionRelease(action); }
  }
  private onSurge(amount: number) {
    this.glowFlash = 1; const pts = Math.round(amount * 100); if (pts <= 0) return;
    this.el.surge.textContent = '+' + pts; this.surgeAt = performance.now();
  }
  private tickSurge(nowMs: number) {
    const s = this.el.surge; if (this.surgeAt < 0) return; const t = (nowMs - this.surgeAt) / 1000;
    let sc: number, dy: number, a: number;
    if (t < 0.98) { const u = t / 0.98; sc = 1.6 - 0.5 * u; dy = 8 - 12 * u; a = 1; }
    else if (t < 1.4) { const u = (t - 0.98) / 0.42; sc = 1.1; dy = -4 - 10 * u; a = 1 - u; }
    else { s.style.opacity = '0'; this.surgeAt = -1; return; }
    s.style.opacity = String(a); s.style.top = this.surgeBase.y + dy + 'px'; s.style.transform = 'scale(' + sc + ')';
  }
  private onCallout(title: string, sub: string, c: number[], seconds: number) {
    this.el.calloutTitle.textContent = title; this.el.calloutSub.textContent = sub; this.el.calloutSub.style.color = rgba(c);
    (this.el.calloutTitle.style as any).webkitTextStroke = '3px ' + rgba(c.map((x) => x * 0.4)); this.calloutUntil = GameFlow.now + seconds;
  }
  // ---------------- drawing ----------------
  private fillBar(g: CanvasRenderingContext2D, geo: BarGeo, frac: number) {
    const f = clamp(frac, 0, 1), w = (geo.x1 - geo.x0) * f; if (w < 1) return; const art = this.img.panel_art; if (!art.naturalWidth) return;
    const y0 = geo.y0 * S, h = (geo.y1 - geo.y0) * S, capW = Math.min(geo.cap, w) * S, dx = geo.x0 * S;
    g.drawImage(art, geo.a * S, y0, (geo.b - geo.a) * S, h, dx, y0, Math.max(0, w * S - capW + 1), h);
    g.drawImage(art, (geo.baked - geo.cap) * S, y0, capW, h, dx + w * S - capW, y0, capW, h);
  }
  private drawPanel() {
    const cv = this.panel, g = cv.getContext('2d')!; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height);
    const k = this.panelK * (cv.width / Math.max(1, parseFloat(cv.style.width) || cv.width)); g.setTransform(k, 0, 0, k, 0, 0);
    const base = this.img.panel_base_vixen; if (base.naturalWidth) g.drawImage(base, 0, 0);
    this.fillBar(g, PINK, this.hp); this.fillBar(g, CYAN, this.speed);
    const art = this.img.panel_art, lit = clamp(this.comboV, 0, SEG_N), sy = SEG_Y0 * S, sh = (SEG_Y1 - SEG_Y0) * S;
    if (art.naturalWidth) for (let i = 0; i < lit; i++) { const sx = i === lit - 1 ? SEG_END_X : SEG_LIT_X; g.drawImage(art, sx * S, sy, SEG_W * S, sh, (SEG_X0 + SEG_PITCH * i) * S, sy, SEG_W * S, sh); }
    const f = clamp(this.chaosV, 0, 1);
    if (f < 0.999) {
      const a0 = -Math.PI / 2, a1 = a0 + Math.PI * 2 * (1 - f), steps = Math.max(2, Math.ceil(64 * (1 - f))), cx = RING_CX * S, cy = RING_CY * S;
      g.beginPath();
      for (let i = 0; i <= steps; i++) { const a = a0 + (a1 - a0) * i / steps; const x = cx + Math.cos(a) * RING_R1 * S, y = cy + Math.sin(a) * RING_R1 * S; if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); }
      for (let i = steps; i >= 0; i--) { const a = a0 + (a1 - a0) * i / steps; g.lineTo(cx + Math.cos(a) * RING_R0 * S, cy + Math.sin(a) * RING_R0 * S); }
      g.closePath(); g.fillStyle = rgba(this.ringDim); g.fill();
    }
  }
  private drawGlow() {
    const cv = this.glow, g = cv.getContext('2d')!, k = cv.width / Math.max(1, this.glowR * 2); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); g.setTransform(k, 0, 0, k, 0, 0);
    const r = this.glowR, m = this.glowFlash, lerp = (a: number[], b: number[]) => a.map((x, i) => x + (b[i] - x) * m);
    const outer = lerp([1, 0.122, 0.812, 0.9], [1, 0.35, 0.16, 1]), inner = lerp([0.314, 0.941, 1, 0.6], [1, 0.86, 0.31, 0.9]);
    const arc = (rad: number, c: number[], a: number, w: number) => { g.beginPath(); g.arc(r, r, Math.max(0.1, rad), 0, Math.PI * 2); g.strokeStyle = rgba(c, a); g.lineWidth = w; g.stroke(); };
    arc(r - 2, outer, outer[3], 4); arc(r + 2, outer, outer[3] * 0.4, 6); arc(r - 6, inner, inner[3], 3);
  }
  private drawRadar(cam: THREE.PerspectiveCamera) {
    const cv = this.radarCv, g = cv.getContext('2d')!; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height);
    const k = cv.width / this.nat('radar').x; g.setTransform(k, 0, 0, k, 0, 0);
    const fwd = flat(cam.getWorldDirection(new THREE.Vector3())); if (fwd.lengthSq() < 0.01) fwd.set(0, 0, -1); fwd.normalize();
    for (const h of CombatQuery.allHealth()) {
      if (!h.isAlive() || h.team === Team.FAMILY) continue; const fb = h.body;
      if (fb.role === Role.BOSS) this.dot(g, fb.pos, fwd, 8.5, this.bossDot, [1, 1, 1, 1]); else this.dot(g, fb.pos, fwd, 5, this.enemyDot, [0, 0, 0, 0.85]);
    }
    for (const a of this.allies) { if (!a.inTree || a.health.isDown) continue; const col = a.allyRole === AllyRole.KAILEE ? this.kaileeDot : a.allyRole === AllyRole.PAYTON ? this.paytonDot : this.briannaDot; this.dot(g, a.pos, fwd, 5, col, [0, 0, 0, 0.85]); }
  }
  private dot(g: CanvasRenderingContext2D, p: THREE.Vector3, fwd: THREE.Vector3, r: number, c: number[], ring: number[]) {
    const dx = p.x - this.vixen.pos.x, dz = p.z - this.vixen.pos.z, up = dx * fwd.x + dz * fwd.z, rt = -dx * fwd.z + dz * fwd.x, d = Math.sqrt(rt * rt + up * up);
    const kk = d > this.radarRange ? this.radarRange / d : 1, sc = RADAR_R / this.radarRange, x = RADAR_CX + rt * kk * sc, y = RADAR_CY - up * kk * sc, alpha = d > this.radarRange ? 0.55 : 1;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = rgba(c, (c[3] ?? 1) * alpha); g.fill(); g.lineWidth = 1.5; g.strokeStyle = rgba(ring, (ring[3] ?? 1) * alpha); g.stroke();
  }
}
