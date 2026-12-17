// Level 2 · Hyperdrive (scenes/world/hyperdrive.tscn): PinkViper (scripts/hyperdrive/pink_viper.gd), SlitherBoss
// (slither_boss.gd), MistCloud (match/mist_cloud.gd), HyperdriveTrickScore, HyperdriveHUD, VictoryController and the
// RoundUpgradeOverlay (ui/round_upgrade_overlay.gd). Coroutines (await process_frame / create_timer) are Tasks / Timers.
import * as THREE from 'three';
import { Fighter, GameFlow, SignalBus, Timers, Tasks, Registry, CombatQuery, DamageInfo, Team, Role, Health, flat, clamp, gcol, InputConfig } from './core';
import { LAYER } from './physics';
import { NavFighter } from './ai';
import type { Fx, SlingshotFinisher } from './match';
import type { MomsChaosMeter } from './match';
import { Layer, Focus, rect, label, panel, button, PINK, WHITE, type RGBA } from './ui';
import { LoadoutCatalog, Loadout, type UpgradeId } from './loadout';

export const TOXIC_GREEN = gcol(0.4, 1, 0.12), SHATTER_ORANGE = gcol(1, 0.45, 0.05);
const UP = new THREE.Vector3(0, 1, 0);
export interface HdDirector { isOver(): boolean; saidOnce(key: string): boolean }

/** Ray vs a fighter's capsule (origin at the feet). Returns the hit distance along dir, or -1. */
function rayCapsule(o: THREE.Vector3, dir: THREE.Vector3, f: Fighter): number {
  const r = f.capsule.radius, a = new THREE.Vector3(f.pos.x, f.pos.y + r, f.pos.z), b = new THREE.Vector3(f.pos.x, f.pos.y + f.capsule.height - r, f.pos.z);
  const ba = b.clone().sub(a), oa = o.clone().sub(a);
  const baba = ba.dot(ba), bard = ba.dot(dir), baoa = ba.dot(oa), rdoa = dir.dot(oa), oaoa = oa.dot(oa);
  const A = baba - bard * bard, B = baba * rdoa - baoa * bard, C = baba * oaoa - baoa * baoa - r * r * baba;
  let h = B * B - A * C;
  if (h >= 0 && A > 1e-9) { const t = (-B - Math.sqrt(h)) / A; const y = baoa + t * bard; if (y > 0 && y < baba && t >= 0) return t; }
  // caps
  let best = -1;
  for (const c of [a, b]) { const oc = o.clone().sub(c); const bb = dir.dot(oc), cc = oc.dot(oc) - r * r; h = bb * bb - cc; if (h >= 0) { const t = -bb - Math.sqrt(h); if (t >= 0 && (best < 0 || t < best)) best = t; } }
  return best;
}
/** intersect_ray over WORLD | PROPS (static) and optionally FIGHTERS (capsules), excluding `self`. */
function intersectRay(world: any, from: THREE.Vector3, to: THREE.Vector3, mask: number, self: Fighter): { point: THREE.Vector3; fighter: Fighter | null } | null {
  const d = to.clone().sub(from), len = d.length(); if (len < 1e-6) return null; d.divideScalar(len);
  const hw = world.col.raycast(from, to, mask & ~LAYER.FIGHTERS); let best = hw ? hw.distance : Infinity; let fb: Fighter | null = null;
  if (mask & LAYER.FIGHTERS) for (const f of Registry.fighters) {
    if (f === self || !f.inTree || !(f.layer & LAYER.FIGHTERS)) continue;
    const t = rayCapsule(from, d, f); if (t >= 0 && t <= len && t < best) { best = t; fb = f; }
  }
  if (!isFinite(best)) return null;
  return { point: from.clone().addScaledVector(d, best), fighter: fb };
}

// ---------------------------------------------------------------- MistCloud
export class MistCloud {
  radius: number; slow = 0.7; pos: THREE.Vector3; mesh: THREE.Mesh; dieAt: number;
  constructor(fx: Fx, at: THREE.Vector3, radius = 3.5, lifetime = 8) {
    this.radius = radius; this.pos = at.clone().add(new THREE.Vector3(0, 0.8, 0)); this.dieAt = GameFlow.now + lifetime;
    this.mesh = new THREE.Mesh(fx.sphereGeo, fx.mat(TOXIC_GREEN, 0.6, true, 0.35)); this.mesh.name = 'Mist_Cloud'; this.mesh.castShadow = false;
    this.mesh.position.copy(this.pos); this.mesh.scale.set(radius * 2, radius * 0.9, radius * 2); fx.scene.add(this.mesh);
    Registry.mists.push(this);
    fx.processList.push(() => { if (GameFlow.now >= this.dieAt || !this.mesh.parent) { this.free(); return false; } return true; });
  }
  free() { this.mesh.removeFromParent(); const i = Registry.mists.indexOf(this); if (i >= 0) Registry.mists.splice(i, 1); }
}

// ---------------------------------------------------------------- PinkViper
export enum ViperKind { SWARM, COBRA, FANG, HIVE }
export const VIPER_NAMES = ['Scar Swarm', 'Hood Strike', 'Jet Fang', 'Hex Nest'];
export const VIPER_MESHES = ['hyperdrive/vipers/GM_Viper_Swarm_Parts.glb', 'hyperdrive/vipers/GM_Viper_Cobra_Parts.glb', 'hyperdrive/vipers/GM_Viper_Fang_Parts.glb', 'hyperdrive/vipers/GM_Viper_Hive_redsuit_Parts.glb'];
export class PinkViper extends NavFighter {
  kind: ViperKind; modelHeight = 2; attackRange = 1.8; attackRadius = 1.2; damage = 12; windup = 0.35; cooldown = 1.2; knockForce = 4; maxHp = 60;
  snipeMin = 8; snipeMax = 16; laserTelegraph = 1.2; grenadeEvery = 7; grenadeDamage = 14; grenadeRadius = 2.5;
  meshRoot: THREE.Object3D | null = null; attacking = false; isViper = true;
  private tgt: Health | null = null; private retargetAt = 0; private nextAttack = 0; private nextPath = 0; private nextGrenade = 0; private laser: THREE.Mesh | null = null;
  constructor(world: any, fx: Fx, public director: HdDirector, kind: ViperKind, name: string) {
    super(world, Role.GRUNT, fx); this.kind = kind; this.name = name;
    this.knockbackScale = kind === ViperKind.HIVE ? 0.6 : 1; this.configure(kind);
    this.health.team = Team.HOSTILE; this.health.displayName = 'Pink Viper ' + VIPER_NAMES[kind]; this.health.setMax(this.maxHp);
    this.health.onDied.push(() => this.onDied());
    if (kind === ViperKind.HIVE) this.capsule = { radius: 0.6, height: 3 };
    this.nextGrenade = GameFlow.now + 2;
  }
  configure(k: ViperKind) {
    const T: Record<number, number[]> = { // speed, range, damage, windup, cooldown, knock, hp, height
      [ViperKind.FANG]: [9.5, 1.8, 12, 0.35, 1.2, 4, 60, 2], [ViperKind.SWARM]: [8.5, 1.6, 7, 0.3, 1, 2, 45, 2],
      [ViperKind.COBRA]: [7, 16, 30, 0, 4.5, 3, 50, 2], [ViperKind.HIVE]: [6, 2.4, 20, 0.6, 2, 7, 180, 3] };
    const t = T[k]; [this.speed, this.attackRange, this.damage, this.windup, this.cooldown, this.knockForce, this.maxHp, this.modelHeight] = t;
    if (k === ViperKind.HIVE) this.attackRadius = 1.8;
  }
  private onDied() { this.attacking = false; this.stopAgent(); if (this.laser) this.laser.visible = false; if (this.meshRoot) this.meshRoot.rotation.set(THREE.MathUtils.degToRad(-80), Math.PI, 0, 'YXZ'); }
  physics(dt: number) { this.brain(); super.physics(dt); }
  private nearestFamily(): Health | null {
    let best: Health | null = null, bd = Infinity;
    for (const h of CombatQuery.allHealth()) if (h.team === Team.FAMILY && h.isAlive()) { const d = h.body.pos.distanceToSquared(this.pos); if (d < bd) { bd = d; best = h; } }
    return best;
  }
  private moveTo(p: THREE.Vector3) { this.isStopped = false; if (GameFlow.now >= this.nextPath) { this.setDestination(p); this.nextPath = GameFlow.now + 0.2; } }
  private brain() {
    if (!this.health.isAlive() || this.director.isOver()) { this.stopAgent(); return; }
    if (this.attacking || !this.agentReady() || this.isStunned()) return;
    if (!this.tgt || !this.tgt.isAlive() || GameFlow.now >= this.retargetAt) { this.retargetAt = GameFlow.now + 1; this.tgt = this.nearestFamily(); }
    if (!this.tgt) { this.stopAgent(); return; }
    const tp = this.tgt.body.pos.clone(); const to = flat(tp.clone().sub(this.pos)); const dist = to.length();
    if (dist > 30) { this.stopAgent(); return; } // dormant until the family is near
    if (this.kind === ViperKind.COBRA) {
      const los = this.lineOfSight(this.tgt);
      if (dist < this.snipeMin) this.moveTo(this.pos.clone().sub(to.clone().normalize().multiplyScalar(6)));
      else if (dist > this.snipeMax || !los) this.moveTo(tp);
      else { this.stopAgent(); this.snapFace(tp); if (GameFlow.now >= this.nextAttack) this.snipe(this.tgt); }
      return;
    }
    if (this.kind === ViperKind.SWARM && GameFlow.now >= this.nextGrenade && dist > 5 && dist < 12) { this.nextGrenade = GameFlow.now + this.grenadeEvery; this.grenade(tp); }
    if (dist > this.attackRange) { this.moveTo(tp); return; }
    this.stopAgent(); this.snapFace(tp);
    if (GameFlow.now >= this.nextAttack) this.melee();
  }
  private lineOfSight(h: Health) { return !(this.world as any).col.raycast(this.pos.clone().add(new THREE.Vector3(0, 1.5, 0)), h.body.pos.clone().add(UP), LAYER.WORLD | LAYER.PROPS); }
  private melee() {
    this.attacking = true; this.nextAttack = GameFlow.now + this.cooldown + this.windup;
    Timers.after(this.windup, () => {
      if (!this.inTree || !this.health.isAlive() || this.isStunned()) { this.attacking = false; return; }
      const fwd = this.forward(); if (this.kind === ViperKind.FANG) this.agentMove(fwd.clone().multiplyScalar(1.2));
      const d = DamageInfo.make(this.damage, this, 'viper_hit'); d.knockDir.copy(fwd); d.knockForce = this.knockForce; d.knockUp = 0.5; d.stun = 0.25;
      CombatQuery.strike(this, Team.HOSTILE, this.pos.clone().add(UP).addScaledVector(fwd, this.attackRange * 0.6), this.attackRadius, d);
      SignalBus.emit('sfx', 'punch', 0.5);
      Timers.after(0.35, () => { this.attacking = false; });
    });
  }
  private snipe(target: Health) {
    this.attacking = true; this.nextAttack = GameFlow.now + this.cooldown + this.laserTelegraph;
    if (!this.director.saidOnce('cobra')) SignalBus.emit('say', 'Brianna', 'Sniper, corridor mouth! Red line!');
    if (!this.laser || !this.laser.parent) this.laser = this.fx.beam(gcol(1, 0.1, 0.1), 0.05);
    const laser = this.laser; laser.visible = true;
    let t = 0; let aim = target.body.pos.clone().add(UP);
    Tasks.process((dt) => {
      if (!this.inTree) return false;
      t += dt;
      if (t < this.laserTelegraph && target.isAlive()) aim = target.body.pos.clone().add(UP);
      this.fx.setBeam(laser, this.pos.clone().add(new THREE.Vector3(0, 1.5, 0)), aim);
      if (!this.health.isAlive() || this.isStunned()) { laser.visible = false; this.attacking = false; return false; }
      if (t < this.laserTelegraph + 0.25) return true;
      laser.visible = false;
      const from = this.pos.clone().add(new THREE.Vector3(0, 1.5, 0)); const dir = aim.clone().sub(from);
      const hit = intersectRay(this.world, from, from.clone().addScaledVector(dir.clone().normalize(), dir.length() + 1), LAYER.WORLD | LAYER.PROPS | LAYER.FIGHTERS, this);
      if (hit) {
        const fb = hit.fighter;
        if (fb && fb.health.team === Team.FAMILY && fb.health.isAlive()) { const d = DamageInfo.make(this.damage, this, 'cobra_snipe'); d.knockDir.copy(dir.clone().normalize()); d.knockForce = this.knockForce; d.stun = 0.3; fb.health.takeDamage(d); }
        this.fx.sphere(hit.point, 0.5, gcol(1, 0, 0), 0.25, 3);
      }
      this.attacking = false; return false;
    });
  }
  private grenade(at: THREE.Vector3) {
    const dmg = this.grenadeDamage, radius = this.grenadeRadius, c = gcol(1, 0.3, 0.8);
    this.fireProjectile(this.pos.clone().add(new THREE.Vector3(0, 1.4, 0)), at, 14, 3, c, 0.3, (p) => {
      this.fx.ring(new THREE.Vector3(p.x, p.y + 0.05, p.z), radius * 2, c, 0.4);
      const d = DamageInfo.make(dmg, null, 'viper_grenade'); d.origin.copy(p); d.knockForce = 3; d.knockUp = 1; d.stun = 0.2;
      CombatQuery.strike(this, Team.HOSTILE, p, radius, d);
    });
  }
  fireProjectile: (from: THREE.Vector3, to: THREE.Vector3, speed: number, apex: number, c: THREE.Color, size: number, onImpact: (p: THREE.Vector3) => void) => void = () => {};
}

// ---------------------------------------------------------------- SlitherBoss
export enum Phase { INTRO, PHASE1, PHASE2, PHASE3, LAST_STAND, KO }
export class SlitherBoss extends NavFighter {
  maxHp = 900; modelHeight = 2.3; wakeRadius = 22; moveSpeed = 7.5;
  lashTelegraph = 0.8; lashReach = 6; lashRange = 6.5; lashDamage = 22;
  mistTelegraph = 1.2; mistCooldown = 9; mistRangeMin = 4; mistRangeMax = 20;
  lockTelegraph = 1; lockReach = 7; lockRange = 7.5; lockHoldMax = 4; lockDps = 14;
  recovery = 0.9; whiffRecovery = 1.4; phase3RecoveryScale = 0.75; lockBrokenWindow = 3; lastStandWindow = 12;
  phase = Phase.INTRO; currentMove = ''; windowLeft = 0; windowTotal = 1; meshRoot: THREE.Object3D | null = null; isBoss = true;
  finisher: SlingshotFinisher | null = null; spawnViper: (at: THREE.Vector3, k: ViperKind, name: string) => void = () => {};
  private busy = false; private lastMove = ''; private nextMist = 0; private tgt: Health | null = null; private retargetAt = 0; private victim: Fighter | null = null;
  private wave1 = false; private wave3 = false; private enraged = false; private line: THREE.Mesh | null = null; private brainToken = 0; private saidMist = false; private koSpin = 0;
  constructor(world: any, fx: Fx, public director: HdDirector) {
    super(world, Role.BOSS, fx); this.name = 'Slither'; this.knockbackScale = 0.35; this.speed = this.moveSpeed;
    const h = this.health; h.team = Team.HOSTILE; h.displayName = 'Slither'; h.setMax(this.maxHp); h.minHpFraction = 0.1; h.invulnerable = true;
    h.onDamaged.push((d) => this.onDamaged(d));
  }
  windowOpen() { return this.windowLeft > 0; }
  private lashLine() { if (!this.line || !this.line.parent) this.line = this.fx.beam(TOXIC_GREEN, 0.35); return this.line; }
  process(dt: number) { super.process(dt); if (this.windowLeft > 0 && !(this.finisher?.busy ?? false)) this.windowLeft = Math.max(0, this.windowLeft - dt); }
  physics(dt: number) {
    if (this.phase === Phase.INTRO) this.checkWake();
    else if (this.phase !== Phase.KO && !this.busy) this.brainTick(dt);
    if (this.phase !== Phase.KO) super.physics(dt);
  }
  private checkWake() {
    for (const h of CombatQuery.allHealth()) if (h.team === Team.FAMILY && h.isAlive() && flat(h.body.pos.clone().sub(this.pos)).length() < this.wakeRadius) { this.wake(); return; }
  }
  private wake() { this.health.invulnerable = false; this.phase = Phase.PHASE1; this.nextMist = GameFlow.now + 4; SignalBus.emit('banner', 'SLITHER', 2); SignalBus.emit('say', 'Slither', 'Watch the eyes, mama.'); }
  private pickTarget(): Health | null {
    if (this.tgt && this.tgt.isAlive() && GameFlow.now < this.retargetAt) return this.tgt;
    this.retargetAt = GameFlow.now + 5; let best: Health | null = null, bestScore = 0;
    for (const h of CombatQuery.allHealth()) {
      if (h.team !== Team.FAMILY || !h.isAlive()) continue;
      const d = flat(h.body.pos.clone().sub(this.pos)).length(); if (d > 35) continue;
      const w = h.body.role === Role.HERO ? 2 : h.body.isKailee ? 1.5 : 1;
      const score = (w / (1 + d * 0.12)) * (0.75 + Math.random() * 0.5);
      if (score > bestScore) { bestScore = score; best = h; }
    }
    this.tgt = best; return best;
  }
  private chooseMove(dist: number) {
    const mistReady = GameFlow.now >= this.nextMist && dist >= this.mistRangeMin && dist <= this.mistRangeMax;
    const lockOk = this.phase >= Phase.PHASE2 && this.lastMove !== 'lock' && dist <= this.lockRange; const lashOk = dist <= this.lashRange; const r = Math.random();
    if (this.phase === Phase.PHASE1) { if (lashOk) return mistReady && r < 0.3 ? 'mist' : 'lash'; return mistReady && r < 0.15 ? 'mist' : ''; }
    if (lashOk || lockOk) { if (r < 0.4) return lashOk ? 'lash' : lockOk ? 'lock' : ''; if (r < 0.7 && mistReady) return 'mist'; if (lockOk) return 'lock'; return lashOk ? 'lash' : ''; }
    return mistReady && r < 0.2 ? 'mist' : '';
  }
  private brainTick(dt: number) {
    if (this.director.isOver() || this.inKnockback || this.isStunned() || !this.agentReady()) { this.stopAgent(); return; }
    const target = this.pickTarget(); if (!target) { this.stopAgent(); return; }
    const tp = target.body.pos.clone(); const dist = flat(tp.clone().sub(this.pos)).length(); const move = this.chooseMove(dist);
    if (move === '') { this.setDestination(tp); this.faceTowards(tp, dt, 540); return; }
    this.lastMove = move; this.stopAgent(); this.brainToken++;
    if (move === 'lash') this.lash(target, this.brainToken); else if (move === 'mist') this.mist(target, this.brainToken); else this.lock(target, this.brainToken);
  }
  private wait(seconds: number, token: number, then: () => void) { Timers.after(seconds, () => { if (this.inTree && token === this.brainToken && this.phase !== Phase.KO) then(); }); }
  private recover(seconds: number, token: number) { this.currentMove = ''; const s = this.phase >= Phase.PHASE3 ? this.phase3RecoveryScale : 1; this.wait(seconds * s, token, () => { this.busy = false; }); }
  private lash(target: Health, token: number) {
    this.busy = true; this.currentMove = 'Venom-Lash'; this.snapFace(target.body.pos); this.lashLine().visible = true; let t = 0;
    Tasks.process((dt) => {
      if (!this.inTree || token !== this.brainToken) return false;
      t += dt;
      if (t < this.lashTelegraph * 0.5 && target.isAlive()) this.faceTowards(target.body.pos, dt, 240);
      const a = this.pos.clone().add(new THREE.Vector3(0, 0.05, 0)); this.fx.setBeam(this.lashLine(), a, a.clone().addScaledVector(this.forward(), this.lashReach));
      if (t < this.lashTelegraph) return true;
      this.lashLine().visible = false;
      const dir = this.forward(), start = this.pos.clone(); this.agentMove(dir.clone().multiplyScalar(this.lashReach * 0.6));
      const d = DamageInfo.make(this.lashDamage, this, 'venom_lash'); d.knockDir.copy(dir); d.knockForce = 6; d.knockUp = 2; d.stun = 0.35;
      let hits = CombatQuery.strike(this, Team.HOSTILE, this.pos.clone().add(UP).addScaledVector(dir, 1.3), 1.7, d);
      hits += CombatQuery.strike(this, Team.HOSTILE, start.clone().add(UP).addScaledVector(dir, this.lashReach * 0.7), 1.7, d);
      this.fx.strip(start, start.clone().addScaledVector(dir, this.lashReach), 1.2, TOXIC_GREEN, 3);
      if (this.phase >= Phase.PHASE3 && target.isAlive() && Math.random() < 0.5 && flat(target.body.pos.clone().sub(this.pos)).length() <= this.lockRange) { this.lastMove = 'lock'; this.lock(target, token); return false; }
      this.recover(hits > 0 ? this.recovery : this.whiffRecovery * 0.8, token); return false;
    });
  }
  private mist(target: Health, token: number) {
    this.busy = true; this.currentMove = 'Venom-Mist Blind'; this.snapFace(target.body.pos); this.nextMist = GameFlow.now + this.mistCooldown;
    const at = target.body.pos.clone(); this.fx.ring(at.clone().add(new THREE.Vector3(0, 0.05, 0)), 7, TOXIC_GREEN, this.mistTelegraph);
    this.wait(this.mistTelegraph, token, () => {
      new MistCloud(this.fx, at, 3.5, 8);
      if (!this.saidMist) { this.saidMist = true; SignalBus.emit('say', 'Slither', "Can't hit what you can't see."); }
      this.recover(this.recovery, token);
    });
  }
  private lock(target: Health, token: number) {
    this.busy = true; this.currentMove = 'Corrosive Viper-Lock'; this.snapFace(target.body.pos);
    this.fx.ring(this.pos.clone().add(new THREE.Vector3(0, 0.05, 0)), this.lockReach * 2, TOXIC_GREEN, this.lockTelegraph);
    this.wait(this.lockTelegraph, token, () => {
      const dir = this.forward(); let victim: Fighter | null = null;
      for (const h of CombatQuery.allHealth()) {
        if (h.team !== Team.FAMILY || !h.isAlive()) continue;
        const to = flat(h.body.pos.clone().sub(this.pos)); if (to.length() <= this.lockReach && to.clone().normalize().dot(dir) > 0.6) { victim = h.body; break; }
      }
      if (!victim) { this.recover(this.whiffRecovery, token); return; }
      const v = victim; this.victim = v; v.pin(this, new THREE.Vector3(0, 0, -1.4)); SignalBus.emit('say', 'Slither', 'Hold still, sweetheart.');
      let held = 0;
      const after = () => { this.releaseVictim(this.forward().multiplyScalar(6)); this.recover(this.recovery, token); };
      if (!(held < this.lockHoldMax && this.victim && v.health.isAlive())) { after(); return; }
      Tasks.process((dt) => {
        if (!this.inTree || token !== this.brainToken) return false;
        held += dt; const d = DamageInfo.make(this.lockDps * dt, this, 'viper_lock'); d.unblockable = true; v.health.takeDamage(d);
        if (held < this.lockHoldMax && this.victim && v.health.isAlive()) return true;
        after(); return false;
      });
    });
  }
  private releaseVictim(throwV: THREE.Vector3) { if (this.victim && this.victim.inTree) this.victim.release(throwV); this.victim = null; }
  private onDamaged(info: DamageInfo) {
    if (this.phase === Phase.INTRO || this.phase === Phase.KO) return;
    if (this.victim && info.shove) { this.releaseVictim(new THREE.Vector3()); this.stagger(this.lockBrokenWindow, 'LOCK BROKEN'); }
    const n = this.health.normalized();
    if (!this.wave1 && n <= 0.85) { this.wave1 = true; SignalBus.emit('say', 'Slither', 'Vipers! Take them!'); this.spawnWave([ViperKind.SWARM, ViperKind.FANG]); }
    if (this.phase === Phase.PHASE1 && n <= 0.7) { this.phase = Phase.PHASE2; SignalBus.emit('banner', 'SLITHER — PHASE 2', 1.6); }
    if (this.phase === Phase.PHASE2 && n <= 0.35 && !this.enraged) this.enrage();
    if (this.phase === Phase.PHASE3 && !this.wave3 && n <= 0.25) { this.wave3 = true; SignalBus.emit('say', 'Slither', 'Tail! Swarm! Bury them!'); this.spawnWave([ViperKind.SWARM, ViperKind.SWARM, ViperKind.FANG]); }
    if (n <= 0.1 + 0.0001 && this.phase !== Phase.LAST_STAND) this.lastStand();
  }
  private spawnWave(kinds: ViperKind[]) {
    kinds.forEach((k, i) => { const off = new THREE.Vector3(-6 + 6 * i, 0, 4); this.spawnViper(this.pos.clone().add(off), k, `SlitherWave_${VIPER_NAMES[k].replace(/ /g, '')}_${(Math.floor(performance.now()) % 100000) + i}`); });
  }
  private enrage() {
    this.brainToken++; this.releaseVictim(new THREE.Vector3()); this.busy = true; this.enraged = true; this.currentMove = 'ENRAGE'; this.stopAgent(); this.health.invulnerable = true;
    SignalBus.emit('camera_shake', 0.3, 0.6);
    this.wait(2.5, this.brainToken, () => { this.health.invulnerable = false; this.phase = Phase.PHASE3; this.speed = this.moveSpeed * 1.15; SignalBus.emit('say', 'Slither', 'Faster now, mama. Keep up.'); this.busy = false; this.currentMove = ''; });
  }
  private lastStand() {
    this.brainToken++; this.releaseVictim(new THREE.Vector3()); this.health.invulnerable = false; this.phase = Phase.LAST_STAND; this.busy = true; this.stopAgent(); this.currentMove = 'LAST STAND';
    SignalBus.emit('say', 'Ref Bot', "He's on one knee! Finish it!"); SignalBus.emit('say', 'Slither', 'If I go down, she comes with me!');
    this.openWindow(this.lastStandWindow);
    if (this.meshRoot) this.meshRoot.scale.set(1, 0.75, 1);
    const token = this.brainToken;
    const loop = () => { if (!(this.inTree && token === this.brainToken && this.phase === Phase.LAST_STAND)) return; Timers.after(0.25, () => { if (!this.inTree) return; if (this.windowLeft <= 0 && this.phase === Phase.LAST_STAND) this.openWindow(this.lastStandWindow); loop(); }); };
    loop();
  }
  private stagger(seconds: number, reason: string) {
    this.brainToken++; this.busy = true; this.currentMove = 'STAGGERED — ' + reason; this.stopAgent(); this.openWindow(seconds);
    this.wait(seconds, this.brainToken, () => { this.busy = false; this.currentMove = ''; });
  }
  private openWindow(seconds: number) { this.windowLeft = seconds; this.windowTotal = seconds; SignalBus.emit('shatter_window_opened'); }
  /** SlingshotFinisher impact. ≤10% -> KO (the only finishing blow); in a window 20% max HP + knockdown; else 6%. */
  applySlingshot(fromDir: THREE.Vector3) {
    if (this.phase === Phase.KO || this.phase === Phase.INTRO) return;
    if (this.health.normalized() <= 0.1 + 0.0001) { this.beginKo(fromDir); return; }
    const inWindow = this.windowOpen(); this.windowLeft = 0;
    const d = DamageInfo.make(this.health.maxHp * (inWindow ? 0.2 : 0.06), null, 'shatter_slingshot'); d.origin.copy(this.pos).sub(fromDir); d.unblockable = true; this.health.takeDamage(d);
    if (this.phase === Phase.LAST_STAND) return;
    if (inWindow) { SignalBus.emit('say', 'Slither', 'Gah!'); this.stagger(1.6, 'KNOCKED DOWN'); } else SignalBus.emit('say', 'Slither', 'That tickled.');
  }
  private beginKo(fromDir: THREE.Vector3) {
    this.brainToken++; this.releaseVictim(new THREE.Vector3()); this.phase = Phase.KO; this.currentMove = 'KNOCKOUT'; this.windowLeft = 0; this.health.invulnerable = true; this.agentEnabled = false; this.stopAgent();
    SignalBus.emit('say', 'Slither', "THIS ISN'T OVERRRR—");
    const from = this.pos.clone(); let dir = flat(fromDir.clone()).normalize(); if (dir.lengthSq() < 0.01) dir = new THREE.Vector3(0, 0, -1);
    const target = from.clone().addScaledVector(dir, 16).add(new THREE.Vector3(0, -3, 0)); let t = 0;
    Tasks.process((dt) => {
      if (!this.inTree) return false;
      t += dt; const u = clamp(t / 1.4, 0, 1); const p = from.clone().lerp(target, u); p.y += 24 * u * (1 - u); this.pos.copy(p);
      this.koSpin += Math.PI * 2 * dt; if (this.meshRoot) this.meshRoot.rotation.set(this.koSpin, Math.PI, 0, 'YXZ');
      if (t < 1.4) return true;
      this.fx.pulseRing(this.pos.clone(), 1, 8, TOXIC_GREEN, 1); this.visible = false; SignalBus.emit('boss_knocked_out'); return false;
    });
  }
}

// ---------------------------------------------------------------- VictoryController (win ONLY on boss_knocked_out)
export class VictoryController {
  hasWon = false; onVictory: (() => void)[] = [];
  constructor() { SignalBus.on('boss_knocked_out', () => { if (this.hasWon) return; this.hasWon = true; SignalBus.emit('say', 'Ref Bot', 'Knockout! The family takes the match!'); for (const f of this.onVictory) f(); }); }
}

// ---------------------------------------------------------------- HyperdriveTrickScore
export class HyperdriveTrickScore {
  clutterPoints = 500; landedTrickPoints = 250; chainWindow = 3; maxMultiplier = 5; total = 0; smashes = 0; chain = 0; lastLabel = ''; private chainUntil = 0;
  constructor() {
    SignalBus.on('clutter_smashed', () => { this.smashes++; this.add('CLUTTER SMASH', this.clutterPoints); });
    SignalBus.on('trick_landed', (f: any) => { if (f?.isSkatePawn) this.add('KICKER AIR', this.landedTrickPoints); });
  }
  add(label: string, points: number) {
    if (GameFlow.now > this.chainUntil) this.chain = 0;
    this.chain++; this.chainUntil = GameFlow.now + this.chainWindow; const mult = Math.min(this.maxMultiplier, this.chain); const got = points * mult;
    this.total += got; this.lastLabel = label; SignalBus.emit('hd_trick_scored', label, got, mult, this.total); return got;
  }
}

// ---------------------------------------------------------------- HyperdriveHUD (CanvasLayer 51)
const rgba = (c: THREE.Color): RGBA => [c.r, c.g, c.b, 1];
export class HyperdriveHUD {
  layer: Layer; private level: HTMLElement; private frenzyFill: HTMLElement; private frenzyLabel: HTMLElement; private bossGroup: HTMLElement; private bossFill: HTMLElement;
  private phaseL: HTMLElement; private move: HTMLElement; private windowGroup: HTMLElement; private windowFill: HTMLElement; private windowLabel: HTMLElement; private zone: HTMLElement; private pop: HTMLElement;
  private zoneUntil = 0; private popUntil = 0; private reason = ''; private reasonUntil = 0;
  constructor(container: HTMLElement, public boss: SlitherBoss | null, public score: HyperdriveTrickScore, public chaos: MomsChaosMeter) {
    this.layer = new Layer(container, 51, 'HyperdriveHUD'); const R = this.layer.root; R.style.pointerEvents = 'none'; // CanvasLayer: never eats clicks
    this.level = label(rect(R, 'Level', [0, 1], [0, 1], [16, -44], [700, -12]), 'LEVEL 2 · HYPERDRIVE · TRICKS 0', 20, [0.9, 0.9, 1], 'left');
    const fr = rect(R, 'Frenzy', [0, 1], [0, 1], [16, -80], [420, -52]); this.frenzyFill = this.bar(fr, [1, 0.12, 0.81]);
    this.frenzyLabel = label(rect(fr, 'Label', [0, 0], [1, 1], [10, 0], [-6, 0]), "MOM'S FRENZY —", 16, WHITE, 'left');
    this.bossGroup = rect(R, 'Boss', [0.5, 1], [0.5, 1], [-470, -150], [470, -24]);
    label(rect(this.bossGroup, 'Name', [0, 1], [1, 1], [0, -30], [0, 0]), 'SLITHER  —  BOSS OF THE PINK VIPERS', 24, WHITE);
    const bb = rect(this.bossGroup, 'BossBar', [0.5, 1], [0.5, 1], [-450, -62], [450, -36]); this.bossFill = this.bar(bb, rgba(TOXIC_GREEN));
    const tick = panel(bb, 'KO_Tick', WHITE, [0.1, 0], [0.1, 1]); Object.assign(tick.style, { left: 'calc(10% - 1.5px)', right: 'calc(90% - 1.5px)', top: '-4px', bottom: '-4px' });
    this.move = label(rect(this.bossGroup, 'Move', [0, 1], [0, 1], [20, -88], [520, -66]), '', 16, [0.7, 1, 0.6], 'left');
    this.phaseL = label(rect(this.bossGroup, 'Phase', [1, 1], [1, 1], [-320, -88], [-20, -66]), '', 16, [1, 1, 1, 0.75], 'right');
    this.windowGroup = rect(this.bossGroup, 'Window', [0.5, 1], [0.5, 1], [-300, -126], [300, -92]);
    this.windowLabel = label(rect(this.windowGroup, 'Label', [0, 0.4], [1, 1]), 'SHATTER WINDOW', 18, rgba(SHATTER_ORANGE));
    this.windowFill = this.bar(rect(this.windowGroup, 'Bar', [0.5, 0], [0.5, 0], [-250, 0], [250, 10]), rgba(SHATTER_ORANGE));
    this.zone = label(rect(R, 'ZoneTitle', [0, 0.62], [1, 0.72]), '', 40, [0.42, 0.91, 1]);
    this.pop = label(rect(R, 'TrickPop', [0, 0.55], [1, 0.61]), '', 28, [1, 0.69, 0.44]);
    SignalBus.on('hd_trick_scored', (l: string, p: number, m: number) => { this.pop.textContent = `${l} +${p}${m > 1 ? ` x${m}` : ''}`; this.popUntil = GameFlow.now + 1.4; this.reason = l; this.reasonUntil = GameFlow.now + 2.2; });
    SignalBus.on('hd_zone_entered', (t: string) => { this.zone.textContent = t; this.zoneUntil = GameFlow.now + 2.5; });
    this.process();
  }
  /** GMUIKit.bar + FULL_RECT: black 0.6 bg, fill inset 2 px */
  private bar(parent: HTMLElement, c: RGBA) {
    const bg = document.createElement('div'); bg.className = 'b'; bg.dataset.n = 'BarBg'; bg.style.inset = '0'; bg.style.background = 'rgba(0,0,0,0.6)'; parent.appendChild(bg);
    const fill = document.createElement('div'); fill.className = 'b'; fill.dataset.n = 'Fill'; Object.assign(fill.style, { left: '2px', top: '2px', bottom: '2px', background: `rgb(${c.slice(0, 3).map((x) => Math.round(x * 255)).join(',')})` }); bg.appendChild(fill); return fill;
  }
  private setBar(fill: HTMLElement, v: number) { fill.style.width = `calc(${clamp(v, 0, 1) * 100}% - 4px)`; }
  static phaseName(p: Phase) { return ['Waiting at the Apex', 'Phase 1', 'Phase 2', 'Phase 3 · Enraged', 'Last Stand', 'KO'][p] ?? 'KO'; }
  process() {
    this.level.textContent = `LEVEL 2 · HYPERDRIVE · TRICKS ${this.score.total}`;
    this.setBar(this.frenzyFill, this.chaos.current); const full = this.chaos.isFull();
    this.frenzyLabel.textContent = "MOM'S FRENZY — " + (full ? 'FULL! SLINGSHOT READY' : GameFlow.now < this.reasonUntil ? this.reason : '');
    this.zone.style.visibility = GameFlow.now < this.zoneUntil ? 'visible' : 'hidden'; this.pop.style.visibility = GameFlow.now < this.popUntil ? 'visible' : 'hidden';
    const b = this.boss; this.bossGroup.style.display = b ? '' : 'none'; if (!b) return;
    this.setBar(this.bossFill, b.health.normalized());
    const g = TOXIC_GREEN.clone(); if (b.health.isHeated()) g.lerp(gcol(1, 0.4, 0), 0.6); this.bossFill.style.background = `rgb(${Math.round(g.r * 255)},${Math.round(g.g * 255)},${Math.round(g.b * 255)})`;
    this.phaseL.textContent = HyperdriveHUD.phaseName(b.phase); this.move.textContent = b.currentMove;
    const w = b.windowOpen(); this.windowGroup.style.display = w ? '' : 'none';
    if (w) { this.setBar(this.windowFill, b.windowLeft / Math.max(0.01, b.windowTotal)); this.windowLabel.textContent = b.phase === Phase.LAST_STAND ? 'LAST STAND — SLINGSHOT HIM!' : `SHATTER WINDOW  ${b.windowLeft.toFixed(1)}s`; }
  }
  dispose() { this.layer.dispose(); }
  /** Dock Contracts layout: the level strip, MOM'S FRENZY strip and Slither bar move out of the Dock Contracts art */
  applyDockContractsLayout(left: number, belowPanel: number, belowTitle: number) {
    const fr = this.layer.root.querySelector<HTMLElement>('[data-n="Frenzy"]');
    if (fr) Object.assign(fr.style, { left: left + 'px', top: belowPanel + 'px', right: 'auto', bottom: 'auto', width: '404px', height: '28px' });
    Object.assign(this.level.parentElement!.style, { left: left + 'px', top: belowPanel + 34 + 'px', right: 'auto', bottom: 'auto', width: '684px', height: '32px' });
    Object.assign(this.bossGroup.style, { top: belowTitle + 'px', bottom: 'auto', height: '126px' });
  }
}

// ---------------------------------------------------------------- RoundUpgradeOverlay (CanvasLayer 250, PROCESS_MODE_ALWAYS)
export class RoundUpgradeOverlay {
  // fight_number: the overlay is re-instanced with the scene (reload_current_scene), so it is always 1 -> "FIGHT 2"
  layer: Layer; openDelay = 3.5; fightNumber = 1; offers: UpgradeId[] = []; sel = 0; confirming = false; private wonHandled = false; private root: HTMLDivElement | null = null; private chip: HTMLElement;
  private timer = 0; private disposed = false; private onKey = (e: KeyboardEvent) => this.key(e);
  constructor(container: HTMLElement, public director: { state: number; retry(): void }, public wonState: number, public setPaused: (p: boolean) => void, public rand: () => number = Math.random) {
    this.layer = new Layer(container, 250, 'RoundUpgradeOverlay'); this.layer.root.style.pointerEvents = 'none'; // only the open RoundUpgrade root (.stop) takes clicks
    const box = document.createElement('div'); box.className = 'b'; box.style.inset = '0'; this.layer.root.appendChild(box);
    this.chip = label(rect(box, 'LoadoutChip', [0, 0], [0, 0], [12, 10], [912, 40]), '', 18, WHITE, 'left', false);
    addEventListener('keydown', this.onKey, true);
    this.process();
  }
  process() {
    const vis = Loadout.totalPicks > 0 && this.root === null; this.chip.style.visibility = vis ? 'visible' : 'hidden';
    if (vis) this.chip.textContent = 'UPGRADES: ' + Loadout.summary();
    if (this.director.state === this.wonState && !this.wonHandled) { this.wonHandled = true; this.openAfter(this.openDelay); }
  }
  private openAfter(delay: number) {
    // create_timer(delay, process_always, physics=false, ignore_time_scale): real seconds, runs while paused
    this.timer = window.setTimeout(() => {
      if (this.disposed) return;
      this.offers = LoadoutCatalog.rollOffers(Loadout.levels, 3, this.rand);
      if (!this.offers.length) { this.nextFight(); return; }
      this.sel = 0; this.confirming = false; this.setPaused(true); this.build();
    }, delay * 1000);
  }
  isOpen() { return this.root !== null; }
  private build() {
    if (this.root) { Focus.pop(this.root); this.root.remove(); }
    const R = document.createElement('div'); R.className = 'b stop'; R.dataset.n = 'RoundUpgrade'; R.style.inset = '0'; this.layer.root.appendChild(R); this.root = R; Focus.push(R);
    panel(R, 'Dim', [0, 0, 0, 0.85], [0, 0], [1, 1]);
    label(rect(R, 'Head', [0, 0.83], [1, 0.95]), `KNOCKOUT! UPGRADE BEFORE FIGHT ${this.fightNumber + 1}`, 64, PINK);
    const row = rect(R, 'Row', [0.05, 0.3], [0.95, 0.8]); Object.assign(row.style, { display: 'flex', justifyContent: 'center', alignItems: 'stretch', gap: '40px' }); // HBox children FILL vertically (min 420)
    this.offers.forEach((id, i) => {
      const lv = Loadout.level(id);
      const b = document.createElement('div'); b.className = 'b'; b.dataset.n = 'Card_' + i;
      Object.assign(b.style, { position: 'relative', flex: '0 0 520px', width: '520px', minHeight: '420px', boxSizing: 'border-box', background: 'rgba(20,20,26,0.97)',
        borderStyle: 'solid', borderWidth: '14px 8px 8px 8px', borderColor: i === this.sel ? '#fff' : 'rgba(255,255,255,0.15)', pointerEvents: 'auto', cursor: 'pointer' });
      row.appendChild(b);
      const inner = document.createElement('div'); inner.className = 'b'; inner.style.inset = '0'; b.appendChild(inner); // Button children anchor to the full button rect
      Object.assign(inner.style, { left: '-8px', right: '-8px', top: '-14px', bottom: '-8px' });
      const c = LoadoutCatalog.colorOf(id); panel(inner, 'Stripe', [c[0], c[1], c[2], 1], [0, 0.967], [1, 1]);
      label(rect(inner, 'Who', [0.05, 0.84], [0.95, 0.93]), `${i + 1}  ${LoadoutCatalog.ownerOf(id).toUpperCase()} · ${LoadoutCatalog.weaponOf(id)}`, 24, WHITE, 'left', false);
      label(rect(inner, 'Title', [0.05, 0.68], [0.95, 0.83]), LoadoutCatalog.titleOf(id), 38, WHITE, 'left');
      label(rect(inner, 'Lv', [0.05, 0.58], [0.95, 0.67]), `LV ${lv} → ${lv + 1} / ${LoadoutCatalog.MAX_LEVEL}`, 24, WHITE, 'left', false);
      label(rect(inner, 'Desc', [0.05, 0.25], [0.95, 0.56]), LoadoutCatalog.describe(id, lv + 1), 28, WHITE, 'left', false);
      label(rect(inner, 'Line', [0.05, 0.04], [0.95, 0.18]), `"${LoadoutCatalog.lineOf(id)}"`, 24, [0.85, 0.85, 0.85], 'left', false);
      b.addEventListener('click', (e) => { e.stopPropagation(); this.click(i); });
    });
    label(rect(R, 'Current', [0, 0.22], [1, 0.27]), 'Current: ' + Loadout.summary(), 24, WHITE, 'center', false);
    if (this.confirming) {
      const box = rect(R, 'Confirm', [0.5, 0.04], [0.5, 0.04], [-420, 0], [420, 150]);
      panel(box, 'Bg', [1, 0.35, 0.1, 0.95], [0, 0], [1, 1]);
      label(rect(box, 'Q', [0, 0.55], [1, 0.95]), 'TAKE ' + LoadoutCatalog.titleOf(this.offers[this.sel]) + '?', 36, WHITE);
      const h = rect(box, 'Buttons', [0, 0.05], [1, 0.5]); Object.assign(h.style, { display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '40px' });
      const ok = button(h, 'CONFIRM', WHITE, () => this.confirm(), 56, 26); ok.style.minWidth = '280px';
      const bk = button(h, 'BACK', WHITE, () => { this.confirming = false; this.build(); }, 56, 26); bk.style.minWidth = '280px';
      ok.focus();
    } else label(rect(R, 'Foot', [0, 0.03], [1, 0.08]), 'A/D or 1-2-3 to pick  •  Enter / (A) to select, then CONFIRM  •  Esc / (B) back', 22, WHITE, 'center', false);
  }
  click(i: number) { if (this.confirming) return; if (this.sel === i) this.confirming = true; else this.sel = i; this.build(); }
  private key(e: KeyboardEvent) {
    if (!this.root || !this.offers.length) return;
    if (this.confirming) { if (e.code === 'Escape' || e.code === 'Backspace') { e.preventDefault(); e.stopPropagation(); this.confirming = false; this.build(); } return; }
    let changed = true; const n = this.offers.length;
    if (['ArrowLeft', 'ArrowUp', 'KeyA', 'KeyW'].includes(e.code)) this.sel = (this.sel + n - 1) % n;
    else if (['ArrowRight', 'ArrowDown', 'KeyD', 'KeyS'].includes(e.code)) this.sel = (this.sel + 1) % n;
    else if (['Digit1', 'Digit2', 'Digit3'].includes(e.code)) this.sel = Math.min(Number(e.code.slice(5)) - 1, n - 1);
    else if (['Enter', 'NumpadEnter', 'Space'].includes(e.code)) this.confirming = true;
    else changed = false;
    if (changed) { e.preventDefault(); e.stopImmediatePropagation(); InputConfig.flush?.(); this.build(); }
  }
  confirm() {
    const id = this.offers[this.sel]; Loadout.add(id); SignalBus.emit('say', LoadoutCatalog.ownerOf(id), LoadoutCatalog.lineOf(id));
    if (this.root) { Focus.pop(this.root); this.root.remove(); } this.root = null; this.confirming = false; this.setPaused(false); this.nextFight();
  }
  private nextFight() { this.fightNumber++; this.director.retry(); }
  dispose() { this.disposed = true; clearTimeout(this.timer); removeEventListener('keydown', this.onKey, true); if (this.root) Focus.pop(this.root); this.layer.dispose(); }
}
