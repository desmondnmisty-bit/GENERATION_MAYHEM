// Vixen: SkatePawn (scripts/player/skate_pawn.gd, split-vector), SkaterTraversal (skater_traversal.gd) and
// VixenCombat (vixen_combat.gd). The split-vector maths is the shared web/src/skate.ts SkateState (already a 1:1 port of
// _physics_split_vector, heading = Godot yaw + PI); everything around it (probe, gravity, move_and_slide, slam/bounce
// wiring, contacts) follows skate_pawn.gd here.
import * as THREE from 'three';
import { SkateState, type SkateEvents, type WallContact } from '../skate';
import { Fighter, GameFlow, SignalBus, InputConfig, CombatQuery, DamageInfo, Team, Role, Health, flat, yawFor, fwdOfYaw, clamp, mistSlowAt, type WorldLike } from './core';
import { LAYER } from './physics';
import type { GdWorld, GrindRail, Breakable } from './world';

export class SkatePawn extends Fighter {
  isSkatePawn = true; sk = new SkateState();
  gravity = -28; groundedStick = -2; groundProbe = 0.35; groundMask = LAYER.WORLD | LAYER.PROPS | LAYER.BREAKABLES;
  externalControl = false; tractionMultiplier = 1; steeringLocked = false; inputLocked = false; speedMultiplier = 1; upgradeSpeedScale = 1;
  isGrounded = false; vel = new THREE.Vector3(); vSpeed = 0; slamLeft = 0;
  traversal!: SkaterTraversal; combat!: VixenCombat;
  onDriftStarted: (() => void)[] = []; onDriftEnded: ((charged: boolean) => void)[] = []; onWhip: ((b: number) => void)[] = []; onSlam: ((s: number) => void)[] = []; onBounce: ((s: number, slam: boolean) => void)[] = [];
  constructor(world: WorldLike, v: Record<string, any>) {
    super(world); this.role = Role.HERO; this.name = 'Vixen';
    this.gravity = v.gravity ?? -28; this.groundedStick = v.grounded_stick ?? -2; this.groundProbe = v.ground_probe_distance ?? 0.35; this.groundMask = v.ground_mask ?? 25;
    this.knockbackScale = v.knockback_scale ?? 0.6; this.groundFriction = v.ground_friction ?? 22;
    this.floorSnap = this.sk.st.floor_snap; this.floorMaxAngle = THREE.MathUtils.degToRad(this.sk.st.floor_max_angle_deg);
    this.capsule = { radius: 0.4, height: 1.8 };
  }
  // web heading convention for SkateState / SkaterWheelDriver
  get heading() { return this.yaw + Math.PI; } set heading(h: number) { this.yaw = h - Math.PI; }
  planarSpeed() { return Math.hypot(this.vel.x, this.vel.z); }
  planarVelocity() { return new THREE.Vector3(this.vel.x, 0, this.vel.z); }
  verticalSpeed() { return this.vSpeed; }
  maxSpeed() { return this.sk.st.max_forward_speed * this.upgradeSpeedScale; }
  isSprinting() { return !this.inputLocked && InputConfig.held('jump'); }
  get isDrifting() { return this.sk.isDrifting; } get steerInput() { return this.sk.steerInput; }
  setSkateVelocity(v: THREE.Vector3) { this.vel.copy(v); this.vSpeed = v.y; if (v.y > 0.01) this.isGrounded = false; }
  receiveKnockbackVelocity(v: THREE.Vector3) { this.setSkateVelocity(new THREE.Vector3(v.x, Math.max(v.y, 0), v.z)); }
  resetMotion() { this.sk.reset(); this.vel.set(0, 0, 0); this.vSpeed = 0; this.velocity.set(0, 0, 0); }
  moveExternal(delta: THREE.Vector3, dt: number) { this.velocity.copy(delta).divideScalar(Math.max(dt, 0.0001)); this.moveAndSlide(dt); this.reportContacts(); }
  teleport(to: THREE.Vector3, yaw: number) { super.teleport(to, yaw); this.vel.set(0, 0, 0); this.vSpeed = 0; }
  private axis(neg: string, pos: string) {
    if (!InputConfig.gameplayEnabled || this.inputLocked) return 0;
    const v = InputConfig.strength(pos) - InputConfig.strength(neg);
    return Math.abs(v) < this.sk.st.stick_deadzone ? 0 : v;
  }
  private probeGround() {
    const o = this.pos.clone().add(new THREE.Vector3(0, 0.1, 0));
    this.isGrounded = !!this.world.col.raycast(o, o.clone().add(new THREE.Vector3(0, -(this.groundProbe + 0.1), 0)), this.groundMask) || this.onFloor;
  }
  private endDrift(instant: boolean, paid: boolean) { const ev: SkateEvents = {}; this.sk.endDrift(instant, paid, ev); this.fire(ev); }
  private fire(ev: SkateEvents) {
    if (ev.driftStarted) for (const f of this.onDriftStarted) f();
    if (ev.driftEnded) for (const f of this.onDriftEnded) f(ev.driftEnded.charged);
    if (ev.whipFired !== undefined) for (const f of this.onWhip) f(ev.whipFired);
  }
  physics(dt: number) {
    if (this.tickPin()) { this.inputLocked = true; this.setSkateVelocity(new THREE.Vector3()); return; }
    if (this.externalControl) { this.endDrift(true, false); return; }
    this.probeGround();
    const st = this.sk.st, locked = this.steeringLocked || this.inputLocked;
    const throttle = locked ? 0 : this.axis('move_back', 'move_forward'), steer = locked ? 0 : this.axis('move_left', 'move_right');
    if (this.isGrounded && this.vSpeed > 0.01) this.isGrounded = false;
    this.sk.tractionMultiplier = this.tractionMultiplier; this.sk.speedMultiplier = this.speedMultiplier; this.sk.speedScale = this.upgradeSpeedScale;
    const ev: SkateEvents = {};
    const h = { heading: this.heading, vel: { x: this.vel.x, z: this.vel.z } };
    const pre = this.sk.preStep(dt, { throttle, steer, brakeHeld: !this.inputLocked && InputConfig.held('brake'), driftHeld: !this.inputLocked && InputConfig.held('drift'), sprint: this.isSprinting() }, h, this.isGrounded, this.externalControl, ev);
    this.heading = h.heading; this.vel.x = h.vel.x; this.vel.z = h.vel.z;
    if (ev.whipFired !== undefined) this.slamLeft = st.whip_slam_window;
    this.fire(ev);
    if (this.isGrounded) this.vSpeed = this.groundedStick; else this.vSpeed -= st.gravity * dt;
    this.velocity.set(this.vel.x, this.vSpeed, this.vel.z);
    const impact = Math.hypot(pre.x, pre.z);
    this.moveAndSlide(dt);
    // whip slam needs a solid (non-fighter) wall; bounce reflects off the hardest wall normal
    let slammed = false;
    const walls: WallContact[] = this.collisions.filter((c) => Math.abs(c.normal.y) < 0.5 && !c.fighter).map((c) => ({ nx: c.normal.x, nz: c.normal.z }));
    if (this.sk.whipSlamArmed) {
      this.slamLeft -= dt;
      if (this.slamLeft <= 0) this.sk.whipSlamArmed = false;
      else if (this.onWall && impact >= st.whip_slam_min_speed && walls.length) {
        slammed = true; this.sk.whipSlamArmed = false; this.sk.slamCount++;
        GameFlow.requestHitStop(st.whip_slam_hit_stop); SignalBus.emit('camera_shake', st.whip_slam_shake_strength, st.whip_slam_shake_seconds);
        for (const f of this.onSlam) f(impact);
      }
    }
    // SkateState.postStep without its own slam bookkeeping (done above with the solid-wall rule)
    const armed = this.sk.whipSlamArmed; this.sk.whipSlamArmed = false;
    const bev: SkateEvents = {}; const hb = { heading: this.heading, vel: { x: this.vel.x, z: this.vel.z } };
    const bounced = (this.sk as any).tryWallBounce(pre, walls, slammed, hb, bev) as boolean;
    this.sk.whipSlamArmed = armed;
    if (bounced) {
      this.vel.x = hb.vel.x; this.vel.z = hb.vel.z; this.velocity.x = this.vel.x; this.velocity.z = this.vel.z;
      if (!slammed) SignalBus.emit('camera_shake', st.bounce_shake_strength * clamp(bev.bounced!.normalSpeed / st.max_forward_speed, 0.3, 1.5), st.bounce_shake_seconds);
      this.fire(bev); for (const f of this.onBounce) f(bev.bounced!.normalSpeed, slammed);
    } else if (this.onWall) { this.vel.x = this.velocity.x; this.vel.z = this.velocity.z; }
    if (this.onFloor && this.vSpeed <= 0) { this.isGrounded = true; this.vSpeed = this.groundedStick; }
    else if (this.onCeiling && this.vSpeed > 0) this.vSpeed = 0;
    this.reportContacts();
  }
  private reportContacts() { for (const c of this.collisions) { const s = this.colliderScript(c); if (s && s.kind === 'breakable') (s as Breakable).onSkaterContact(this, this.planarSpeed()); } }
  process(dt: number) { this.tickFlash(dt); }
}

// ---------------------------------------------------------------- SkaterTraversal
export enum TState { GROUND, AIR, GRIND, WALL_RIDE }
export class SkaterTraversal {
  ollie = 7; trickDuration = 0.45; bailStumble = 0.6; trickClips = ['Jump', 'Dodge_R', 'Taunt', 'Dodge_L'];
  railJumpOff = 8; balanceDrift = 0.6; wallMinSpeed = 6; wallMaxAngle = 30; wallMaxTime = 1.5; wallProbe = 0.9; standOff = 0.45; wallGravScale = 0.15; wallJumpOut = 6; wallJumpUp = 8; bodyRadius = 0.38;
  state = TState.GROUND; airFromRamp = false; stateStart = 0; airStartHeight = 0; currentRail: GrindRail | null = null; railTangent = new THREE.Vector3(); wallNormal = new THREE.Vector3(); balance = 0;
  trick = -1; trickStart = 0; stumbleUntil = 0; railAlong = 0; railDir = 1; railSpeed = 0; wallVy = 0; wallTangent = new THREE.Vector3(); wallSpeed = 0;
  constructor(public pawn: SkatePawn, public world: GdWorld) {}
  private jumpPressed() { return InputConfig.pressed('jump'); }
  physics(dt: number) {
    switch (this.state) { case TState.GROUND: this.tickGround(); break; case TState.AIR: this.tickAir(); break; case TState.GRIND: this.tickGrind(dt); break; case TState.WALL_RIDE: this.tickWall(dt); break; }
    if (this.stumbleUntil > 0 && GameFlow.now >= this.stumbleUntil) { this.stumbleUntil = 0; this.pawn.steeringLocked = false; }
  }
  private tickGround() {
    const p = this.pawn;
    if (!p.isGrounded) { this.enterAir(p.planarVelocity().add(new THREE.Vector3(0, p.verticalSpeed(), 0)), false, false); return; }
    if (!p.inputLocked && this.jumpPressed() && this.stumbleUntil <= 0) { if (this.tryWall(false)) return; this.enterAir(p.planarVelocity().add(new THREE.Vector3(0, this.ollie, 0)), false); }
  }
  enterAir(v: THREE.Vector3, fromRamp: boolean, setVel = true) {
    this.setState(TState.AIR); this.airFromRamp = fromRamp; this.airStartHeight = this.pawn.pos.y; this.trick = -1;
    if (setVel) { this.pawn.setSkateVelocity(v); if (v.y > 0) this.pawn.animator?.play('Jump', 0.4); }
  }
  private tickAir() {
    const p = this.pawn;
    if (this.trick < 0 && !p.inputLocked && InputConfig.pressed('trick')) {
      const m = InputConfig.moveVector();
      this.trick = Math.abs(m.y) >= Math.abs(m.x) ? (m.y >= 0 ? 0 : 2) : m.x > 0 ? 1 : 3;
      this.trickStart = GameFlow.now; p.animator?.play(this.trickClips[this.trick], this.trickDuration);
    }
    if (GameFlow.now - this.stateStart > 0.1 && this.tryGrind()) return;
    if (this.tryWall(true)) return;
    if (p.isGrounded && GameFlow.now - this.stateStart > 0.1 && p.verticalSpeed() <= 0) this.land();
  }
  private land() {
    if (this.trick >= 0) { if (GameFlow.now - this.trickStart >= this.trickDuration) SignalBus.emit('trick_landed', this.pawn, this.trick); else this.bail(); }
    this.trick = -1; this.pawn.animator?.play('Land', 0.25); this.setState(TState.GROUND);
  }
  private bail() {
    SignalBus.emit('trick_bailed', this.pawn); this.stumbleUntil = GameFlow.now + this.bailStumble; this.pawn.steeringLocked = true;
    this.pawn.setSkateVelocity(this.pawn.planarVelocity().multiplyScalar(0.4)); this.pawn.animator?.play('HitReact_Light', this.bailStumble);
  }
  private tryGrind() {
    const p = this.pawn, feet = p.pos.clone(), vel = p.planarVelocity().add(new THREE.Vector3(0, p.verticalSpeed(), 0));
    for (const rail of this.world.rails) {
      const s = rail.canSnap(feet, vel); if (!s) continue;
      if (this.trick >= 0 && GameFlow.now - this.trickStart >= this.trickDuration) SignalBus.emit('trick_landed', p, this.trick);
      this.trick = -1; this.currentRail = rail; this.railAlong = s[0]; this.railDir = s[1]; this.railSpeed = Math.max(p.planarVelocity().length(), rail.minGrindSpeed);
      this.balance = 0; p.externalControl = true; this.setState(TState.GRIND); return true;
    }
    return false;
  }
  private tickGrind(dt: number) {
    const p = this.pawn, r = this.currentRail!;
    SignalBus.emit('grind_tick', p, dt);
    this.railAlong += this.railDir * this.railSpeed * dt;
    const tng = r.tangentAt(this.railAlong).multiplyScalar(this.railDir); this.railTangent.copy(tng);
    const target = r.pointAt(this.railAlong).add(new THREE.Vector3(0, r.rideHeight, 0));
    p.moveExternal(target.sub(p.pos), dt);
    const f = flat(tng); if (f.lengthSq() > 0.0001) p.yaw = yawFor(f.normalize());
    const input = InputConfig.moveVector().x;
    this.balance = clamp(this.balance + (Math.sin(GameFlow.now * 2.3) * this.balanceDrift - input * 1.5 * this.balanceDrift) * dt, -1, 1);
    if (this.railAlong <= 0 || this.railAlong >= r.length()) this.exitGrind(tng.clone().multiplyScalar(this.railSpeed).add(new THREE.Vector3(0, 2, 0)));
    else if (this.jumpPressed()) this.exitGrind(tng.clone().multiplyScalar(this.railSpeed).add(new THREE.Vector3(0, this.railJumpOff, 0)));
  }
  private exitGrind(v: THREE.Vector3) { this.pawn.externalControl = false; this.currentRail = null; this.enterAir(v, false); }
  private ray(from: THREE.Vector3, to: THREE.Vector3) { return this.world.col.raycast(from, to, this.pawn.groundMask); }
  private wallTagged(h: { body: { id: number } }) { return this.world.wallRideBodies.has(h.body.id); }
  private tryWall(requireAir: boolean) {
    const p = this.pawn, v = p.planarVelocity();
    if (v.length() <= this.wallMinSpeed) return false;
    if (requireAir && GameFlow.now - this.stateStart < 0.05) return false;
    const origin = p.pos.clone().add(new THREE.Vector3(0, 1, 0)), right = new THREE.Vector3(0, 1, 0).cross(v.clone().normalize());
    for (const side of [-1, 1]) {
      const hit = this.ray(origin, origin.clone().addScaledVector(right, side * this.wallProbe));
      if (!hit || !this.wallTagged(hit)) continue;
      const n = hit.normal.clone(); n.y = 0; if (n.lengthSq() < 0.5) continue; n.normalize();
      const ang = THREE.MathUtils.radToDeg(Math.asin(clamp(Math.abs(v.clone().normalize().dot(n)), 0, 1)));
      if (ang >= this.wallMaxAngle) continue;
      this.wallNormal.copy(n); this.wallTangent.copy(v.clone().sub(n.clone().multiplyScalar(v.dot(n)))).normalize(); this.wallSpeed = v.length(); this.wallVy = Math.max(p.verticalSpeed(), 1.5);
      p.externalControl = true; this.trick = -1; this.setState(TState.WALL_RIDE); return true;
    }
    return false;
  }
  private tickWall(dt: number) {
    const p = this.pawn;
    this.wallVy += p.gravity * this.wallGravScale * dt;
    const delta = this.wallTangent.clone().multiplyScalar(this.wallSpeed).add(new THREE.Vector3(0, this.wallVy, 0)).multiplyScalar(dt);
    const origin = p.pos.clone().add(new THREE.Vector3(0, 1, 0));
    const hit = this.ray(origin, origin.clone().addScaledVector(this.wallNormal, -(this.wallProbe + 0.3)));
    const still = !!hit && this.wallTagged(hit);
    if (still) delta.addScaledVector(this.wallNormal, (this.standOff - (hit!.distance - this.bodyRadius)) * 0.5);
    p.moveExternal(delta, dt); p.yaw = yawFor(this.wallTangent);
    const t = GameFlow.now - this.stateStart;
    if (this.jumpPressed()) this.endWall(this.wallTangent.clone().multiplyScalar(this.wallSpeed).addScaledVector(this.wallNormal, this.wallJumpOut).add(new THREE.Vector3(0, this.wallJumpUp, 0)));
    else if (!still || t >= this.wallMaxTime) this.endWall(this.wallTangent.clone().multiplyScalar(this.wallSpeed).add(this.wallNormal).add(new THREE.Vector3(0, Math.min(this.wallVy, 0), 0)));
  }
  private endWall(v: THREE.Vector3) { this.pawn.externalControl = false; this.enterAir(v, false); }
  private setState(s: TState) { this.state = s; this.stateStart = GameFlow.now; }
  resetTraversal() { this.pawn.externalControl = false; this.pawn.steeringLocked = false; this.currentRail = null; this.trick = -1; this.setState(TState.GROUND); }
}

// ---------------------------------------------------------------- VixenCombat
export class AttackDef {
  constructor(public name: string, public anim: string, public damage: number, public windup: number, public recovery: number, public radius: number, public reach: number, public knockForce: number, public knockUp: number, public stun: number, public shove: boolean) {}
  clone() { return new AttackDef(this.name, this.anim, this.damage, this.windup, this.recovery, this.radius, this.reach, this.knockForce, this.knockUp, this.stun, this.shove); }
  scaled(dmg: number, spd: number) { const a = this.clone(); a.damage *= dmg; a.windup *= spd; a.recovery *= spd; return a; } // attack_def.gd scaled()
}
enum Buf { NONE, LIGHT, HEAVY, CHECK }
export interface SynergyLike { contributeSynergyOnHitOrAssist(): void }
export class VixenCombat {
  light = [new AttackDef('Jab', 'Attack_Punch_L', 14, 0.08, 0.22, 1.1, 1.2, 2, 0, 0.25, false), new AttackDef('Cross', 'Attack_Punch_R', 16, 0.1, 0.26, 1.1, 1.25, 2.5, 0, 0.3, false), new AttackDef('Kick', 'Attack_Kick_L', 24, 0.14, 0.4, 1.3, 1.4, 7, 1.5, 0.5, true)];
  heavy = [new AttackDef('Heavy Punch', 'Attack_Elbow', 32, 0.22, 0.42, 1.3, 1.3, 5, 1, 0.45, false), new AttackDef('Heavy Kick', 'Attack_Kick_R', 45, 0.28, 0.55, 1.4, 1.5, 10, 2.5, 0.7, true)];
  check = new AttackDef('Check', 'Check_R', 10, 0.1, 0.35, 1.3, 1.2, 9, 0.5, 0.5, true);
  comboWindow = 0.55; inputBuffer = 0.25; aerialMultiplier = 1.5; slamDown = -22; slamDamage = 60; slamRadius = 3.5; blockTaken = 0.3; lockRange = 18; softAim = 3.5; reviveRange = 2.5; reviveFraction = 0.5;
  hitStopLight = 0.045; hitStopHeavy = 0.085;
  lockTarget: Health | null = null; isBlocking = false; lastAttackName = ''; combatLocked = false; damageMultiplier = 1;
  busyUntil = 0; strikeAt = 0; comboUntil = 0; bufferUntil = 0; lightIdx = 0; heavyIdx = 0; pending: AttackDef | null = null; pendingAerial = false; buffered = Buf.NONE; slamPending = false;
  synergy: SynergyLike | null = null; onAttackStarted: ((n: string) => void)[] = []; onAttackLanded: ((n: string, hits: number) => void)[] = [];
  pulseRing: (at: THREE.Vector3, r0: number, r1: number, c: THREE.Color, sec: number) => void = () => {};
  mouthSocket: () => THREE.Vector3 | null = () => null;
  resonatorColor = new THREE.Color().setRGB(1, 0.25, 0.65, THREE.SRGBColorSpace);
  constructor(public pawn: SkatePawn, public traversal: SkaterTraversal, public health: Health) {
    health.modifier = (d) => this.blockModifier(d);
  }
  private base: { light: AttackDef[]; heavy: AttackDef[]; check: AttackDef; slam: number } | null = null;
  /** Round loadout (UpgradeApplier): damage and speed scale every chain. */
  applyLoadout(dmg: number, spd: number, slamMul: number) {
    if (!this.base) this.base = { light: this.light.map((a) => a.clone()), heavy: this.heavy.map((a) => a.clone()), check: this.check.clone(), slam: this.slamDamage };
    this.light = this.base.light.map((a) => a.scaled(dmg, spd)); this.heavy = this.base.heavy.map((a) => a.scaled(dmg, spd)); this.check = this.base.check.scaled(dmg, spd); this.slamDamage = this.base.slam * slamMul;
  }
  isAttacking() { return GameFlow.now < this.busyUntil; }
  private blockModifier(d: DamageInfo) {
    if (!this.isBlocking || d.unblockable) return 1;
    const to = flat(d.origin.clone().sub(this.pawn.pos));
    if (to.lengthSq() > 0.0001 && this.pawn.forward().dot(to.normalize()) < 0.1) return 1;
    d.knockForce *= 0.25; d.knockUp = 0; d.stun = 0; return this.blockTaken;
  }
  physics() {
    const p = this.pawn, down = !this.health.isAlive(), pinned = p.pinned;
    p.inputLocked = down || pinned || this.combatLocked;
    if (down || pinned || this.combatLocked) { this.isBlocking = false; this.pending = null; p.speedMultiplier = 1; return; }
    const stunned = p.isStunned();
    this.tickLock();
    const was = this.isBlocking;
    this.isBlocking = !stunned && !this.isAttacking() && InputConfig.held('block') && this.traversal.state === TState.GROUND;
    p.speedMultiplier = (this.isBlocking ? 0.5 : 1) * mistSlowAt(p.pos, true);
    if (this.isBlocking && !was) p.animator?.play('Block', 0.4);
    if (InputConfig.pressed('light_attack')) { this.buffered = Buf.LIGHT; this.bufferUntil = GameFlow.now + this.inputBuffer; }
    if (InputConfig.pressed('heavy_attack') && !InputConfig.heldOnGamepad('block')) { this.buffered = Buf.HEAVY; this.bufferUntil = GameFlow.now + this.inputBuffer; }
    if (InputConfig.pressed('check')) { this.buffered = Buf.CHECK; this.bufferUntil = GameFlow.now + this.inputBuffer; }
    if (GameFlow.now > this.bufferUntil) this.buffered = Buf.NONE;
    if (this.pending && GameFlow.now >= this.strikeAt) this.resolveStrike();
    if (this.slamPending && this.traversal.state === TState.GROUND && p.isGrounded) this.slamImpact();
    if (stunned || this.isAttacking() || this.isBlocking || this.buffered === Buf.NONE) return;
    const b = this.buffered; this.buffered = Buf.NONE;
    const inAir = this.traversal.state === TState.AIR;
    if (b === Buf.CHECK) { this.doCheck(); return; }
    if (inAir) {
      if (b === Buf.HEAVY && this.traversal.airFromRamp && !this.slamPending) { this.beginSlam(); return; }
      const a = (b === Buf.HEAVY ? this.heavy[0] : this.light[this.light.length - 1]).clone();
      a.name = 'Aerial Strike'; a.damage *= this.aerialMultiplier; a.knockUp = -1; a.stun = 0.8; a.shove = true; this.begin(a, true); return;
    }
    if (GameFlow.now > this.comboUntil) { this.lightIdx = 0; this.heavyIdx = 0; }
    if (b === Buf.LIGHT) { this.begin(this.light[this.lightIdx], false); this.lightIdx = (this.lightIdx + 1) % this.light.length; this.heavyIdx = 0; }
    else { this.begin(this.heavy[this.heavyIdx], false); this.heavyIdx = (this.heavyIdx + 1) % this.heavy.length; this.lightIdx = 0; }
  }
  private begin(a: AttackDef, aerial: boolean) {
    SignalBus.emit('sfx', a.damage >= 20 ? 'heavy' : 'punch', 0.8);
    this.faceTarget(); this.pending = a; this.pendingAerial = aerial;
    this.strikeAt = GameFlow.now + a.windup; this.busyUntil = GameFlow.now + a.windup + a.recovery; this.comboUntil = this.busyUntil + this.comboWindow;
    this.lastAttackName = a.name; for (const f of this.onAttackStarted) f(a.name);
    this.pawn.animator?.play(a.anim, a.windup + a.recovery);
  }
  private resolveStrike() {
    const a = this.pending!; this.pending = null;
    const fwd = this.pawn.forward(), center = this.pawn.pos.clone().add(new THREE.Vector3(0, 1, 0)).addScaledVector(fwd, a.reach);
    const kind = this.pendingAerial ? 'aerial_strike' : a.name.toLowerCase().replace(/ /g, '_');
    const info = DamageInfo.make(a.damage * this.damageMultiplier, this.pawn, kind);
    info.knockForce = a.knockForce; info.knockUp = Math.max(0, a.knockUp); info.stun = a.stun; info.shove = a.shove; info.knockDir.copy(fwd);
    const hits: Health[] = [];
    CombatQuery.strike(this.pawn, Team.FAMILY, center, a.radius, info, hits, []);
    for (const h of hits) { this.synergy?.contributeSynergyOnHitOrAssist(); if (this.pendingAerial) SignalBus.emit('aerial_strike', this.pawn, h.body); }
    if (hits.length) {
      const heavy = a.damage >= 20;
      GameFlow.requestHitStop(heavy ? this.hitStopHeavy : this.hitStopLight); SignalBus.emit('camera_shake', heavy ? 0.22 : 0.1, 0.15);
      if (heavy) this.pulseRing(this.mouthSocket() ?? center, 0.3, 2.6, this.resonatorColor, 0.35);
    }
    for (const f of this.onAttackLanded) f(a.name, hits.length);
  }
  private doCheck() {
    for (const h of CombatQuery.allHealth()) {
      if (h === this.health || h.team !== Team.FAMILY || !h.isDown) continue;
      if (h.body.pos.distanceToSquared(this.pawn.pos) > this.reviveRange * this.reviveRange) continue;
      h.revive(this.reviveFraction); SignalBus.emit('say', 'Vixen', 'Up. Now.'); this.busyUntil = GameFlow.now + 0.5; this.pawn.animator?.play('Check_L', 0.5); return;
    }
    this.begin(this.check, false);
  }
  private beginSlam() {
    this.slamPending = true; this.lastAttackName = 'Ramp Slam';
    this.pawn.setSkateVelocity(this.pawn.planarVelocity().multiplyScalar(0.35).add(new THREE.Vector3(0, this.slamDown, 0)));
    this.busyUntil = GameFlow.now + 2; this.pawn.animator?.play('Land', 0.6);
  }
  private slamImpact() {
    this.slamPending = false; this.busyUntil = GameFlow.now + 0.35;
    const info = DamageInfo.make(this.slamDamage * this.damageMultiplier, this.pawn, 'ramp_slam'); info.knockForce = 8; info.knockUp = 3; info.stun = 0.8; info.shove = true;
    const hits: Health[] = [];
    CombatQuery.strike(this.pawn, Team.FAMILY, this.pawn.pos.clone().add(new THREE.Vector3(0, 0.5, 0)), this.slamRadius, info, hits, []);
    SignalBus.emit('ramp_slam', this.pawn, this.pawn.pos.clone()); SignalBus.emit('camera_shake', 0.45, 0.3); GameFlow.requestHitStop(this.hitStopHeavy); SignalBus.emit('sfx', 'bang', 1.0);
    this.pulseRing(this.pawn.pos.clone().add(new THREE.Vector3(0, 0.1, 0)), 0.5, this.slamRadius * 2, this.resonatorColor, 0.4);
    for (const _ of hits) this.synergy?.contributeSynergyOnHitOrAssist();
  }
  private tickLock() {
    if (InputConfig.pressed('lock_on')) this.lockTarget = this.lockTarget ? null : CombatQuery.nearestEnemy(Team.FAMILY, this.pawn.pos, this.lockRange);
    if (this.lockTarget) { const far = this.lockRange * 1.5; if (!this.lockTarget.isAlive() || this.lockTarget.body.pos.distanceToSquared(this.pawn.pos) > far * far) this.lockTarget = null; }
  }
  private faceTarget() {
    let t = this.lockTarget;
    if (!t) { const near = CombatQuery.nearestEnemy(Team.FAMILY, this.pawn.pos, this.softAim); if (near && this.pawn.forward().dot(flat(near.body.pos.clone().sub(this.pawn.pos)).normalize()) > 0) t = near; }
    if (!t) return;
    const d = flat(t.body.pos.clone().sub(this.pawn.pos)); if (d.lengthSq() > 0.0001) this.pawn.yaw = yawFor(d.normalize());
  }
}
export { fwdOfYaw };
