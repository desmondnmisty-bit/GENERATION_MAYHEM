// NavFighter (scripts/ai/nav_fighter.gd), IronRoseBrute (iron_rose_brute.gd), AllyAI (ally_ai.gd) and Projectile
// (scripts/match/projectile.gd). The NavigationAgent3D is NavMesh.findPath + the same desired distances (path 0.5,
// target 0.2); NavigationLink3D traversal (ramp / gap arcs, rail rides) matches _traverse.
import * as THREE from 'three';
import { Fighter, GameFlow, SignalBus, Timers, Tasks, CombatQuery, DamageInfo, Team, Role, Health, flat, yawFor, rightOfYaw, wrapf, clamp, moveToward, smoothstep, gcol, mistSlowAt, type WorldLike } from './core';
import { NavMesh, NAV_LAYER, LinkKind, type PathPoint, type NavLink } from './nav';
import { nodeRef, type GdWorld } from './world';
import type { Fx } from './match';
import { Loadout, LoadoutCatalog, UpgradeId } from './loadout';

export interface Director { isOver(): boolean }
export interface Stub { contributeSynergy(a: number): void; trySpendSynergy(a: number): boolean; tryAcceptLaunch(f: Fighter): boolean; onWindowOpen: (() => void)[] }

export abstract class NavFighter extends Fighter {
  isNav = true; speed = 10; acceleration = 30; angularSpeedDeg = 540; stoppingDistance = 0.2; gravity = -25;
  speedScale = 1; accelScale = 1; mistScale = 1; isStopped = true; agentEnabled = true; onLink = false;
  planar = new THREE.Vector3(); vy = 0; manualMove = new THREE.Vector3();
  path: PathPoint[] = []; pathIdx = 0; target = new THREE.Vector3(); navLayers = NAV_LAYER.WALKABLE;
  constructor(world: WorldLike & { nav: NavMesh; gd: GdWorld }, role: Role, public fx: Fx) {
    super(world); this.role = role;
    this.floorSnap = 0.4; this.floorMaxAngle = THREE.MathUtils.degToRad(46);
    this.navLayers = role === Role.ALLY ? NAV_LAYER.WALKABLE | NAV_LAYER.RAMP | NAV_LAYER.GAP | NAV_LAYER.RAIL : role === Role.BOSS ? NAV_LAYER.WALKABLE | NAV_LAYER.RAMP : NAV_LAYER.WALKABLE;
  }
  get nav() { return (this.world as any).nav as NavMesh; }
  get gd() { return (this.world as any).gd as GdWorld; }
  agentReady() { return this.agentEnabled && !this.onLink && !this.inKnockback && !this.pinned; }
  setDestination(p: THREE.Vector3) { this.isStopped = false; this.target.copy(p); this.path = this.nav.findPath(this.pos, p, this.navLayers); this.pathIdx = 0; }
  stopAgent() { this.isStopped = true; this.path = []; this.pathIdx = 0; this.target.copy(this.pos); }
  agentMove(o: THREE.Vector3) { this.manualMove.add(o); }
  navFinished() { return this.pathIdx >= this.path.length; }
  faceTowards(p: THREE.Vector3, dt: number, degPerSec = 720) {
    const d = flat(p.clone().sub(this.pos)); if (d.lengthSq() <= 0.0001) return;
    const t = yawFor(d.normalize()), step = THREE.MathUtils.degToRad(degPerSec) * dt;
    this.yaw += clamp(wrapf(t - this.yaw, -Math.PI, Math.PI), -step, step);
  }
  snapFace(p: THREE.Vector3) { const d = flat(p.clone().sub(this.pos)); if (d.lengthSq() > 0.0001) this.yaw = yawFor(d.normalize()); }
  /** NavigationAgent3D.get_next_path_position with path_desired_distance 0.5 / target_desired_distance 0.2; fires link_reached */
  private nextPathPosition(): THREE.Vector3 | null {
    while (this.pathIdx < this.path.length) {
      const pp = this.path[this.pathIdx]; const last = this.pathIdx === this.path.length - 1;
      const reach = last ? Math.max(0.2, this.stoppingDistance) : 0.5;
      if (this.pos.distanceTo(pp.p) > reach) return pp.p;
      this.pathIdx++;
      if (pp.link) { this.onLinkReached(pp.link, pp.exit!); return null; }
    }
    return null;
  }
  process(dt: number) { this.tickFlash(dt); }
  physics(dt: number) {
    if (this.tickPin()) return;
    if (this.tickKnockback(dt)) return;
    if (this.onLink || !this.agentEnabled) return;
    let desired = new THREE.Vector3();
    if (!this.isStopped && !this.navFinished()) {
      const next = this.nextPathPosition();
      if (next) { const dir = flat(next.clone().sub(this.pos)); if (dir.lengthSq() > 0.0001) { dir.normalize(); desired = dir.clone().multiplyScalar(this.speed * this.speedScale * this.mistScale); this.faceTowards(this.pos.clone().add(dir), dt, this.angularSpeedDeg); } }
    }
    if (this.onLink) return;
    const d = desired.sub(this.planar); const step = this.acceleration * this.accelScale * dt;
    if (d.length() <= step) this.planar.add(d); else this.planar.addScaledVector(d.normalize(), step);
    if (this.onFloor) this.vy = -1; else this.vy += this.gravity * dt;
    this.velocity.copy(this.planar).add(new THREE.Vector3(0, this.vy, 0)).addScaledVector(this.manualMove, 1 / Math.max(dt, 0.0001));
    this.manualMove.set(0, 0, 0);
    this.moveAndSlide(dt);
    if (this.isShovedNow()) for (const c of this.collisions) { const s = this.colliderScript(c); if (s?.kind === 'breakable') s.receiveCheckedFighter(this); else if (s?.kind === 'jersey_barrier') s.reportWallSlam(this); }
  }
  private allows(l: NavLink) { return l.kind === LinkKind.RAMP ? this.role === Role.BOSS || this.role === Role.ALLY : l.kind === LinkKind.GAP || l.kind === LinkKind.RAIL ? this.role === Role.ALLY : true; }
  private onLinkReached(l: NavLink, exit: THREE.Vector3) {
    if (this.onLink) return;
    if (!this.allows(l)) { console.warn(`[CityBlockNav] ${this.name} not allowed on link ${l.id}. Check navigation layers.`); this.stopAgent(); return; }
    this.traverse(l, exit);
  }
  private traverse(l: NavLink, end: THREE.Vector3) {
    this.onLink = true; const start = this.pos.clone(); this.snapFace(end);
    const railPath = l.kind === LinkKind.RAIL ? (nodeRef(l.v.rail) ?? undefined) : undefined;
    const rail = railPath ? this.gd.rails.find((r) => r.path === railPath) : undefined;
    const finish = () => { if (this.inTree) this.pos.copy(end); this.vy = 0; this.onLink = false; };
    if (rail) {
      const a = rail.closest(start)[0], b = rail.closest(end)[0]; const dur = Math.abs(b - a) / Math.max(this.speed, rail.minGrindSpeed); let t = 0;
      Tasks.physics((dt) => { if (t >= dur || !this.inTree) { finish(); return false; } t += dt; this.pos.copy(rail.pointAt(THREE.MathUtils.lerp(a, b, t / dur))).add(new THREE.Vector3(0, rail.rideHeight, 0)); return true; });
    } else {
      const dur = l.v.duration ?? 0.6, apex = l.v.arc_height ?? 1;
      this.animator?.play(l.v.launch_clip ?? 'Jump', dur);
      const top = Math.max(start.y, end.y) + apex, y1 = 2 * top - 0.5 * (start.y + end.y); let t = 0;
      Tasks.physics((dt) => {
        if (t >= dur || !this.inTree) { this.animator?.play(l.v.land_clip ?? 'Land', 0.25); finish(); return false; }
        t += dt; const u = clamp(t / dur, 0, 1); const p = start.clone().lerp(end, u); p.y = (1 - u) * (1 - u) * start.y + 2 * (1 - u) * u * y1 + u * u * end.y; this.pos.copy(p); return true;
      });
    }
  }
}

// ---------------------------------------------------------------- IronRoseBrute
export class IronRoseBrute extends NavFighter {
  attackRange = 1.8; attackInterval = 1.55; windup = 0.35; meleeDamage = 12; strikeReach = 1.08; strikeRadius = 1.2; repath = 0.2;
  attacking = false; nextAttack = 0; nextPath = 0; lunge = 0; meshRoot: THREE.Object3D | null = null;
  constructor(world: any, fx: Fx, public director: Director, index: number) {
    super(world, Role.GRUNT, fx); this.knockbackScale = 1; this.speed = 9.5; this.name = `IronRoseBrute_${index}`;
    this.health.team = Team.HOSTILE; this.health.displayName = 'Iron Rose Syndicate Brute'; this.health.setMax(70);
    this.health.onDied.push(() => { this.attacking = false; this.stopAgent(); });
    SignalBus.on('grunt_out_of_match', (g: Fighter) => { if (g === this) this.health.removeFromMatch(); });
  }
  physics(dt: number) {
    this.brain(); super.physics(dt);
    this.lunge = moveToward(this.lunge, 0, dt * 2.5); if (this.meshRoot) this.meshRoot.rotation.x = -this.lunge * 0.35;
  }
  private brain() {
    if (!this.health.isAlive() || this.director.isOver()) { this.stopAgent(); return; }
    if (this.attacking || !this.agentReady() || this.isStunned()) return;
    let target: Health | null = null, best = Infinity;
    for (const h of CombatQuery.allHealth()) if (h.team === Team.FAMILY && h.isAlive()) { const d = h.body.pos.distanceToSquared(this.pos); if (d < best) { best = d; target = h; } }
    if (!target) { this.stopAgent(); return; }
    const dir = flat(target.body.pos.clone().sub(this.pos));
    if (dir.length() > this.attackRange) { this.isStopped = false; if (GameFlow.now >= this.nextPath) { this.setDestination(target.body.pos); this.nextPath = GameFlow.now + this.repath; } return; }
    this.stopAgent(); if (dir.lengthSq() > 0.01) this.yaw = yawFor(dir.normalize());
    if (GameFlow.now >= this.nextAttack) this.melee();
  }
  private melee() {
    this.attacking = true; this.nextAttack = GameFlow.now + this.attackInterval; this.lunge = 1;
    Timers.after(this.windup, () => {
      if (!this.inTree) return;
      if (this.health.isAlive() && !this.isStunned()) {
        const fwd = this.forward(); const d = DamageInfo.make(this.meleeDamage, this, 'iron_rose_hit'); d.knockDir.copy(fwd); d.knockForce = 4; d.knockUp = 0.5; d.stun = 0.25;
        CombatQuery.strike(this, Team.HOSTILE, this.pos.clone().add(new THREE.Vector3(0, 1, 0)).addScaledVector(fwd, this.strikeReach), this.strikeRadius, d);
        SignalBus.emit('sfx', 'punch', 0.6);
      }
      this.attacking = false;
    });
  }
}

// ---------------------------------------------------------------- Projectile
export class Projectile {
  /** live shots (Godot group "projectiles") so the SONIC SCREAM can swat enemy shots */
  static live = new Set<Projectile>();
  t = 0; dur: number; mesh: THREE.Mesh; done = false;
  constructor(public fx: Fx, public from: THREE.Vector3, public to: THREE.Vector3, public follow: Fighter | null, speed: number, public apex: number, color: THREE.Color, size: number, public onImpact: (p: THREE.Vector3) => void, public hostile = false) {
    SignalBus.emit('sfx', 'pistol', 1); SignalBus.emit('sfx', 'casing', 0.5);
    this.mesh = new THREE.Mesh(fx.sphereGeo, fx.mat(color, 2.5)); this.mesh.scale.setScalar(size); this.mesh.position.copy(from); fx.scene.add(this.mesh);
    this.dur = Math.max(0.08, from.distanceTo(to) / Math.max(1, speed));
    Projectile.live.add(this);
    fx.processList.push((dt) => this.process(dt));
  }
  /** an enemy shot: flagged hostile (Viper grenades have no follow target) or homing on a family fighter */
  isHostileShot() { return this.hostile || !!this.follow && this.follow.inTree && this.follow.isFamily(); }
  free() { this.done = true; Projectile.live.delete(this); this.mesh.removeFromParent(); }
  process(dt: number) {
    if (this.done) return false;
    if (this.follow && this.follow.inTree && this.follow.visible) this.to = this.follow.pos.clone().add(new THREE.Vector3(0, 1, 0));
    this.t += dt; const u = clamp(this.t / this.dur, 0, 1); const p = this.from.clone().lerp(this.to, u); p.y += 4 * this.apex * u * (1 - u); this.mesh.position.copy(p);
    if (u >= 1) { this.onImpact(this.to.clone()); this.free(); return false; }
    return true;
  }
}

// ---------------------------------------------------------------- AllyAI
export enum AllyRole { KAILEE, BRIANNA, PAYTON }
export class AllyAI extends NavFighter {
  allyRole: AllyRole; leader: Fighter | null = null; followOffset = new THREE.Vector3(-2, 0, 2); engageRadius = 14;
  attackRange = 1.8; damage = 14; cooldown = 0.8; finisherCooldown = 14; blitzCost = 35; overwatchCost = 30; volleyCost = 40; stub: Stub | null = null;
  slideCooldown = 7; slideJitter = 2; slideDuration = 0.6; slideSpeed = 15; slideHit1 = 22; slideHit2 = 18; slideHit1At = 0.2; slideHit2At = 0.36; slideTrigger = 2.4; slideDuck = -0.55; slideHitstop = 0.07;
  bladeCore = gcol(0.16, 0.48, 1);
  // Dock Contracts signatures (ally_ai.gd @export_group "Dock Contracts Signature")
  signatureEnabled = true; signatureLeash = 22;
  paytonColor = gcol(0.604, 0.298, 1); paytonText: [number, number, number] = [0.753, 0.545, 1]; briannaColor = gcol(0.122, 0.82, 0.541); briannaText: [number, number, number] = [0.176, 1, 0.62];
  areaClearFirstDelay = 5; areaClearCooldown = 11; areaClearJitter = 3; areaClearTrigger = 15; areaClearSpin = 0.55; areaClearFire = 3.2; areaClearRounds = 400; areaClearRoundDamage = 2.5;
  areaClearSweep = 0.5; areaClearSweepRate = 2.3; areaClearPulseSeconds = 0.4; areaClearPulseDamage = 6; areaClearPulseRange = 16; areaClearPulseDot = 0.75; areaClearBoomDamage = 14; areaClearBoomRadius = 6; areaClearBoomAhead = 6;
  chestFirstDelay = 4; chestCooldown = 10; chestJitter = 3; chestTrigger = 7; chestRideSpeed = 15; chestRideMax = 1.6; chestContact = 1.7; chestContactDamage = 8; chestOver = 0.35;
  chestPowInterval = 0.3; chestPowDamage = 12; chestFinalPow = 24; chestSmirk = 0.75; chestAway = 0.8; chestAwaySpeed = 11;
  nextSignature = 0;
  scripted = false; status = ''; nextAttack = 0; nextFinisher = 0; nextPath = 0; nextSlide = 0; reviveTimer = 0; busy = false; combo = 0;
  visualRoot: THREE.Object3D | null = null; onAttacked: ((k: string) => void)[] = []; onFinisher: ((n: string) => void)[] = [];
  constructor(world: any, fx: Fx, public director: Director, role: AllyRole, name: string) {
    super(world, Role.ALLY, fx); this.allyRole = role; this.name = name; this.isKailee = role === AllyRole.KAILEE;
    this.nextFinisher = GameFlow.now + 12; this.nextSlide = GameFlow.now + this.slideCooldown;
    this.nextSignature = GameFlow.now + (role === AllyRole.PAYTON ? this.areaClearFirstDelay : this.chestFirstDelay);
    if (role === AllyRole.KAILEE) { this.attackRange = 1.8; this.damage = 14; this.cooldown = 0.75; }
    else if (role === AllyRole.BRIANNA) { this.attackRange = 11; this.damage = 12; this.cooldown = 1.1; }
    else { this.attackRange = 12; this.damage = 15; this.cooldown = 1.6; }
  }
  resolveRefs(leader: Fighter, stub: Stub) {
    this.leader = leader; this.stub = stub;
    if (this.allyRole === AllyRole.KAILEE) stub.onWindowOpen.push(() => { if (!this.health.isAlive() || this.pinned || !this.leader) return; if (this.leader.pos.distanceToSquared(this.pos) > 900) return; stub.tryAcceptLaunch(this); });
  }
  private emitAttacked(k: string) { for (const f of this.onAttacked) f(k); }
  physics(dt: number) { this.brain(dt); super.physics(dt); }
  private flatDist(p: THREE.Vector3) { return flat(p.clone().sub(this.pos)).length(); }
  private moveTo(p: THREE.Vector3) { if (!this.agentReady() || GameFlow.now < this.nextPath) return; this.nextPath = GameFlow.now + 0.25; this.setDestination(p); }
  private brain(dt: number) {
    this.status = ''; const over = this.director.isOver();
    if (this.scripted || over) { if (over) this.stopAgent(); return; }
    if (!this.health.isAlive()) { this.status = 'DOWN'; this.stopAgent(); return; }
    if (this.busy || this.inKnockback || this.isStunned() || !this.agentReady()) return;
    this.mistScale = mistSlowAt(this.pos, true);
    if (this.allyRole === AllyRole.KAILEE && this.kaileeDuties(dt)) return;
    if (this.trySignature()) return;
    if (this.tryFinisher()) return;
    const t = this.pickTarget(); if (t) { this.engage(t, dt); return; }
    this.follow();
  }
  private kaileeDuties(dt: number) {
    for (const h of CombatQuery.allHealth()) {
      if (h === this.health || h.team !== Team.FAMILY || !h.isDown || this.flatDist(h.body.pos) > 20) continue;
      this.status = 'REVIVING';
      if (this.flatDist(h.body.pos) > 1.8) { this.reviveTimer = 0; this.moveTo(h.body.pos); return true; }
      this.stopAgent(); this.reviveTimer += dt;
      if (this.reviveTimer >= 1.2) { this.reviveTimer = 0; this.animator?.play('Check_L', 0.5); h.revive(0.5); SignalBus.emit('say', 'Kailee', "Up, up, we're not done."); }
      return true;
    }
    return false;
  }
  pickTarget(): Health | null {
    const anchor = this.leader ? this.leader.pos : this.pos; let best: Health | null = null, bd = this.engageRadius * this.engageRadius;
    for (const h of CombatQuery.allHealth()) { if (h.team === Team.FAMILY || !h.isAlive()) continue; const d = h.body.pos.distanceToSquared(anchor); if (d < bd) { bd = d; best = h; } }
    return best;
  }
  private engage(target: Health, dt: number) {
    const tpos = target.body.pos.clone(), d = this.flatDist(tpos), ranged = this.allyRole !== AllyRole.KAILEE;
    if (this.allyRole === AllyRole.KAILEE && d <= this.slideTrigger && GameFlow.now >= this.nextSlide) { this.slipAndSlide(target); return; }
    if (d > this.attackRange * 0.9) { this.moveTo(tpos); return; }
    if (ranged && d < this.attackRange * 0.35) { this.moveTo(this.pos.clone().sub(tpos.clone().sub(this.pos).normalize().multiplyScalar(4))); return; }
    this.stopAgent(); this.faceTowards(tpos, dt);
    if (GameFlow.now < this.nextAttack) return;
    this.nextAttack = GameFlow.now + this.cooldown; const fwd = this.forward();
    if (this.allyRole === AllyRole.KAILEE) {
      this.combo = (this.combo + 1) % 3;
      this.animator?.play(this.combo === 2 ? 'Attack_Kick_L' : this.combo === 1 ? 'Attack_Punch_R' : 'Attack_Punch_L', 0.4);
      this.emitAttacked('blade');
      const info = DamageInfo.make(this.combo === 2 ? this.damage * 1.6 : this.damage, this, 'kailee_blade'); info.knockDir.copy(fwd); info.knockForce = this.combo === 2 ? 6 : 2; info.stun = 0.3; info.shove = this.combo === 2;
      SignalBus.emit('sfx', 'blade', 0.7);
      if (CombatQuery.strike(this, Team.FAMILY, this.pos.clone().add(new THREE.Vector3(0, 1, 0)).addScaledVector(fwd, 1.1), 1.1, info) > 0) this.stub?.contributeSynergy(2);
    } else {
      const c = this.allyRole === AllyRole.BRIANNA ? gcol(1, 0.5, 0.1) : gcol(1, 0.85, 0.1);
      const apex = this.allyRole === AllyRole.PAYTON ? 1.5 : 0, aoe = this.allyRole === AllyRole.PAYTON ? 1.5 : 0.8;
      this.animator?.play('Attack_Punch_R', 0.4); this.emitAttacked(this.allyRole === AllyRole.BRIANNA ? 'gauntlet' : 'cannon');
      SignalBus.emit('sfx', this.allyRole === AllyRole.BRIANNA ? 'gauntlet' : 'gatling', 0.6);
      const kind = this.allyRole === AllyRole.BRIANNA ? 'thermal_bolt' : 'cannon_shell';
      new Projectile(this.fx, this.pos.clone().add(new THREE.Vector3(0, 1.6, 0)), tpos.clone().add(new THREE.Vector3(0, 1, 0)), target.body, 26, apex, c, 0.3, (p) => {
        if (!this.inTree) return; const i2 = DamageInfo.make(this.damage, this, kind); i2.knockForce = 1.5; i2.stun = 0.15;
        if (CombatQuery.strike(this, Team.FAMILY, p, aoe, i2) > 0) this.stub?.contributeSynergy(1.5);
      });
    }
  }
  private follow() {
    if (!this.leader) return;
    const slot = this.leader.pos.clone().add(this.followOffset.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), this.leader.yaw));
    if (this.flatDist(slot) > 1.5) this.moveTo(slot); else this.stopAgent();
  }
  private tryFinisher() {
    if (GameFlow.now < this.nextFinisher || !this.stub) return false;
    if (this.allyRole === AllyRole.KAILEE) { if (CombatQuery.countEnemies(Team.FAMILY, this.pos, 8) >= 2 && this.stub.trySpendSynergy(this.blitzCost)) { this.blitz(); return true; } }
    else if (this.allyRole === AllyRole.BRIANNA) { if (CombatQuery.countEnemies(Team.FAMILY, this.pos, 16) >= 2 && this.stub.trySpendSynergy(this.overwatchCost)) { this.overwatch(); return true; } }
    else if (CombatQuery.countEnemies(Team.FAMILY, this.pos, 16) >= 2 && this.stub.trySpendSynergy(this.volleyCost)) { this.volley(); return true; }
    return false;
  }
  private finisher(n: string) { for (const f of this.onFinisher) f(n); }
  private blitz() {
    this.busy = true; this.nextFinisher = GameFlow.now + this.finisherCooldown; this.finisher('BLUE BLAZE BLITZ'); SignalBus.emit('say', 'Kailee', 'BLUE BLAZE BLITZ!');
    const t0 = this.pickTarget(); let dir = t0 ? flat(t0.body.pos.clone().sub(this.pos)).normalize() : this.forward(); if (dir.lengthSq() < 0.01) dir = this.forward();
    this.yaw = yawFor(dir); this.stopAgent(); this.emitAttacked('blade');
    const hit: Health[] = []; let t = 0; const dur = 0.35; const trailFrom = this.pos.clone();
    Tasks.physics((dt) => {
      if (t >= dur || !this.inTree) { this.fx.strip(trailFrom, this.pos.clone(), 0.8, gcol(0.2, 0.5, 1), 1.5); Timers.after(0.3, () => { this.busy = false; }); return false; }
      t += dt; this.agentMove(dir.clone().multiplyScalar((9 / dur) * dt));
      for (const h of CombatQuery.allHealth()) {
        if (h.team === Team.FAMILY || !h.isAlive() || hit.includes(h) || h.body.pos.distanceToSquared(this.pos) > 1.8 * 1.8) continue;
        hit.push(h); const d = DamageInfo.make(40, this, 'blue_blaze_blitz'); d.knockDir.copy(dir); d.knockForce = 9; d.knockUp = 1; d.stun = 0.5; d.shove = true; d.aiFinisher = true; h.takeDamage(d);
      }
      return true;
    });
  }
  private overwatch() {
    this.nextFinisher = GameFlow.now + this.finisherCooldown; this.finisher('OVERWATCH LOCK'); SignalBus.emit('say', 'Brianna', 'Five tagged. Overwatch Lock, now!');
    const list = CombatQuery.allHealth().filter((h) => h.team !== Team.FAMILY && h.isAlive() && this.flatDist(h.body.pos) < 18).sort((a, b) => this.flatDist(a.body.pos) - this.flatDist(b.body.pos));
    this.emitAttacked('gauntlet');
    for (const h of list.slice(0, 5)) {
      h.heatedUntil = GameFlow.now + 8;
      this.fx.sphere(h.body.pos.clone().add(new THREE.Vector3(0, 2.6, 0)), 0.35, gcol(1, 0.4, 0), 8, 3, false, h.body);
      const d = DamageInfo.make(25, this, 'overwatch_lock'); d.stun = 0.3; d.aiFinisher = true; h.takeDamage(d);
    }
  }
  private volley() {
    this.busy = true; this.nextFinisher = GameFlow.now + this.finisherCooldown; this.stopAgent(); this.finisher('AFTERBURN VOLLEY');
    SignalBus.emit('say', 'Payton', 'All four tubes hot. AFTERBURN VOLLEY!'); SignalBus.emit('camera_amplify', 9, 1.4);
    const targets: Fighter[] = [];
    for (const h of CombatQuery.allHealth()) if (h.team !== Team.FAMILY && h.isAlive() && this.flatDist(h.body.pos) < 18 && targets.length < 4) targets.push(h.body);
    if (!targets.length) { this.busy = false; return; }
    const shot = (i: number) => {
      if (i >= 4) { Timers.after(0.8, () => { this.busy = false; }); return; }
      const tgt = targets[i % targets.length];
      if (tgt.inTree) {
        this.snapFace(tgt.pos); const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
        const from = this.pos.clone().add(new THREE.Vector3(0, 2, 0)).addScaledVector(right, i % 2 === 0 ? -0.4 : 0.4);
        this.emitAttacked('cannon'); SignalBus.emit('sfx', 'gatling', 0.8);
        new Projectile(this.fx, from, tgt.pos.clone(), tgt, 24, 2, gcol(1, 0.85, 0.1), 0.4, (p) => {
          if (!this.inTree) return; const c = gcol(1, 0.6, 0.1); this.fx.sphere(p, 2.5, c, 0.3, 2, true, null, 0.5); SignalBus.emit('camera_shake', 0.2, 0.15);
          for (const h3 of CombatQuery.allHealth()) {
            if (h3.team === Team.FAMILY || !h3.isAlive() || h3.body.pos.distanceToSquared(p) > 2.8 * 2.8) continue;
            const d3 = DamageInfo.make(35, this, 'afterburn_volley'); d3.knockDir.copy(flat(p.clone().sub(this.pos))); d3.knockForce = 6; d3.knockUp = 1; d3.stun = 0.3; d3.shove = true; d3.aiFinisher = true; h3.takeDamage(d3);
          }
        });
      }
      Timers.after(0.15, () => shot(i + 1));
    };
    shot(0);
  }
  // ---------------- Dock Contracts signatures (Oct 30 build) ----------------
  private trySignature() {
    if (!this.signatureEnabled || this.allyRole === AllyRole.KAILEE || GameFlow.now < this.nextSignature || !this.leader) return false;
    if (this.flatDist(this.leader.pos) > this.signatureLeash) return false;
    const target = this.pickTarget(); if (!target) return false;
    const d = this.flatDist(target.body.pos);
    if (this.allyRole === AllyRole.PAYTON) { if (d >= this.areaClearTrigger) return false; this.areaClear(target); }
    else { if (d >= this.chestTrigger) return false; this.chestBuster(target); }
    return true;
  }
  private hostileFighters() { return CombatQuery.allHealth().filter((h) => h.team !== Team.FAMILY && h.isAlive()); }
  private sigHit(h: Health, amount: number, kind: string, dir: THREE.Vector3, force: number, up: number, stun: number) {
    const d = DamageInfo.make(amount, this, kind); d.knockDir.copy(flat(dir.clone()).normalize()); d.knockForce = force; d.knockUp = up; d.stun = stun; d.aiFinisher = true; return h.takeDamage(d);
  }
  private nearestHostile(range: number) { let best: Health | null = null, bd = range; for (const h of this.hostileFighters()) { const d = this.pos.distanceTo(h.body.pos); if (d < bd) { bd = d; best = h; } } return best; }
  /** Payton: skate up beside Mom, spin the four shoulder Gatlings for 0.55 s, then sweep 400 rounds over 3.2 s */
  private areaClear(first: Health) {
    this.busy = true; this.nextSignature = GameFlow.now + this.areaClearCooldown + Math.random() * this.areaClearJitter; this.stopAgent();
    this.finisher('AREA CLEAR'); SignalBus.emit('ally_callout', 'PAYTON — AREA CLEAR', '4 SHOULDER GATLINGS · 400 ROUNDS', this.paytonText, 1.4);
    SignalBus.emit('camera_amplify', -5, 1.3); SignalBus.emit('camera_shake', 0.3, 0.3);
    this.fx.pulseRing(this.pos.clone().add(new THREE.Vector3(0, 0.05, 0)), 0.8, 12, this.paytonColor, 0.6);
    SignalBus.emit('sfx_slot', 'payton_gatling_spinup', 0.8, 1);
    const side = Math.abs(this.followOffset.x) > 0.01 ? Math.sign(this.followOffset.x) : 1;
    let tgt: Health | null = first; let baseYaw = yawFor(flat(first.body.pos.clone().sub(this.pos)).normalize());
    const total = this.areaClearSpin + this.areaClearFire; let t = 0, fired = 0, booms = 0, pulse = 0, nextCount = 0, firing = false;
    Tasks.physics((dt) => {
      if (!(t < total && this.inTree && this.health.isAlive())) { this.busy = false; return false; }
      t += dt;
      if (!tgt || !tgt.isAlive()) tgt = this.nearestHostile(18);
      if (tgt) baseYaw = lerpAngle(baseYaw, yawFor(flat(tgt.body.pos.clone().sub(this.pos)).normalize()), Math.min(1, dt * 2));
      const el = t - this.areaClearSpin;
      if (el < 0) {
        const lf = this.leader!.forward(), lr = new THREE.Vector3(-lf.z, 0, lf.x);
        const goal = this.leader!.pos.clone().addScaledVector(lf, 2.6).addScaledVector(lr, side * 3.4 * 0.85);
        const toGoal = flat(goal.sub(this.pos)); const gd = toGoal.length();
        if (gd > 0.4) this.agentMove(toGoal.multiplyScalar(Math.min(16, gd * 4) * dt / gd));
        this.yaw = lerpAngle(this.yaw, baseYaw, Math.min(1, dt * 14)); return true;
      }
      if (!firing) { firing = true; SignalBus.emit('sfx_slot_loop', 'payton_gatling_loop', this.areaClearFire, 0.9); if (this.animator?.hasState('Gatling_AreaClear')) this.animator.play('Gatling_AreaClear', this.areaClearFire); }
      this.yaw = lerpAngle(this.yaw, baseYaw + Math.sin(el * this.areaClearSweepRate) * this.areaClearSweep, Math.min(1, dt * 14));
      const dir = this.forward(), right = rightOfYaw(this.yaw);
      const want = Math.min(this.areaClearRounds, Math.floor((el / this.areaClearFire) * this.areaClearRounds));
      while (fired < want) {
        fired++; const gun = fired % 4, gunSide = gun < 2 ? -1 : 1, gunUp = gun % 2 === 0 ? 2.05 : 1.75;
        const from = this.pos.clone().add(new THREE.Vector3(0, gunUp, 0)).addScaledVector(right, gunSide * 0.45).addScaledVector(dir, 0.3);
        const shot = dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), (Math.random() * 2 - 1) * 0.07);
        if (fired % 3 === 0) this.gatlingRound(from, shot);
        if (fired % 2 === 0) this.fx.tracer(from, from.clone().addScaledVector(shot, 14 + Math.random() * 8), gcol(1, 0.85, 0.3), 0.06);
        if (fired % 4 === 0) this.fx.sphere(this.pos.clone().addScaledVector(shot, 6 + Math.random() * 9).add(new THREE.Vector3(0, 0.1, 0)), 0.35, gcol(0.75, 0.7, 0.62), 0.25, 0, true, null, 0.6);
      }
      if (t >= nextCount) { nextCount = t + 0.1; this.emitAttacked('cannon'); SignalBus.emit('ally_callout', (this.areaClearRounds - fired) + ' ROUNDS', 'PAYTON · AREA CLEAR', this.paytonText, 0.6); }
      pulse += dt;
      if (pulse >= this.areaClearPulseSeconds) {
        pulse -= this.areaClearPulseSeconds; SignalBus.emit('camera_shake', 0.12, 0.12);
        for (const h of this.hostileFighters()) { const to = flat(h.body.pos.clone().sub(this.pos)); const dist = to.length(); if (dist < this.areaClearPulseRange && dist > 0.01 && to.dot(dir) / dist > this.areaClearPulseDot) this.sigHit(h, this.areaClearPulseDamage, 'area_clear', to, 5, 0, 0.45); }
      }
      if ((booms === 0 && el > this.areaClearFire * 0.5) || (booms === 1 && el > this.areaClearFire - 0.15)) {
        booms++; this.areaClearBoom(this.pos.clone().addScaledVector(dir, this.areaClearBoomAhead));
        if (booms === 2) SignalBus.emit('ally_callout', 'AREA CLEARED', 'PAYTON · 400 ROUNDS', this.paytonText, 1.2);
      }
      return true;
    });
  }
  private gatlingRound(from: THREE.Vector3, dir: THREE.Vector3) {
    let best: Health | null = null, bestAlong = 30;
    for (const h of this.hostileFighters()) { const to = flat(h.body.pos.clone().sub(from)); const along = to.dot(dir); if (along <= 0 || along >= bestAlong) continue; if (to.clone().addScaledVector(dir, -along).length() < 0.6) { best = h; bestAlong = along; } }
    if (best) this.sigHit(best, this.areaClearRoundDamage, 'area_clear_round', dir, 0.5, 0, 0);
  }
  private areaClearBoom(at: THREE.Vector3) {
    SignalBus.emit('camera_shake', 0.55, 0.3);
    this.fx.pulseRing(at.clone().add(new THREE.Vector3(0, 0.05, 0)), 1, 16, this.paytonColor, 0.5); this.fx.pulseRing(at.clone().add(new THREE.Vector3(0, 0.07, 0)), 0.6, 9, gcol(1, 1, 1), 0.35);
    this.fx.sphere(at.clone().add(new THREE.Vector3(0, 0.8, 0)), 3, gcol(0.85, 0.7, 1), 0.25, 3, true, null, 0.7);
    for (const h of this.hostileFighters()) { const to = flat(h.body.pos.clone().sub(at)); if (to.length() < this.areaClearBoomRadius) this.sigHit(h, this.areaClearBoomDamage, 'area_clear_boom', to.lengthSq() > 0.001 ? to : this.forward(), 10, 3, 0.9); }
  }
  /** Brianna: ride in at 15 m/s, three POWs (the third heavy), smirk, ride away */
  private chestBuster(target: Health) {
    this.busy = true; this.nextSignature = GameFlow.now + this.chestCooldown + Math.random() * this.chestJitter; this.stopAgent();
    this.finisher('CHEST BUSTER'); SignalBus.emit('ally_callout', 'BRIANNA — CHEST BUSTER', 'POW POW POW', this.briannaText, 3);
    SignalBus.emit('camera_amplify', -4, 1.6); SignalBus.emit('camera_shake', 0.2, 0.2);
    this.fx.pulseRing(this.pos.clone().add(new THREE.Vector3(0, 0.05, 0)), 0.6, 7, this.briannaColor, 0.45); SignalBus.emit('sfx', 'gauntlet', 0.8);
    let t = 0, frame = 0;
    const away = () => {
      const f = this.forward(), s = Math.random() < 0.5 ? -1 : 1; const dir = new THREE.Vector3(-f.z, 0, f.x).multiplyScalar(s).addScaledVector(f, 0.4).normalize(); let u = 0;
      Tasks.physics((dt) => { if (!(u < this.chestAway && this.inTree && this.health.isAlive())) { this.busy = false; return false; } u += dt; this.yaw = lerpAngle(this.yaw, yawFor(dir), Math.min(1, dt * 10)); this.agentMove(dir.clone().multiplyScalar(this.chestAwaySpeed * dt)); return true; });
    };
    const pows = (i: number) => {
      if (i >= 3 || !this.inTree || !this.health.isAlive()) {
        if (this.inTree && this.health.isAlive()) { if (this.animator?.hasState('Taunt')) this.animator.play('Taunt', this.chestSmirk); Timers.after(this.chestSmirk, away); } else away();
        return;
      }
      const heavy = i === 2;
      if (this.animator && !this.animator.hasState('Chest_Buster')) this.animator.play(i % 2 === 0 ? 'Attack_Punch_R' : 'Attack_Punch_L', this.chestPowInterval);
      SignalBus.emit('sfx_slot', 'brianna_pow', 1, heavy ? 0.85 : 1);
      if (target.isAlive()) {
        this.snapFace(target.body.pos); const at = target.body.pos.clone();
        this.sigHit(target, heavy ? this.chestFinalPow : this.chestPowDamage, 'chest_buster', this.forward(), heavy ? 8 : 1, heavy ? 3 : 0, heavy ? 1.2 : 0.6);
        this.fx.pulseRing(at.clone().add(new THREE.Vector3(0, 1.1, 0)), 0.4, heavy ? 3 : 1.8, this.briannaColor, 0.3);
        this.fx.sphere(at.clone().add(new THREE.Vector3(0, 1.1, 0)), heavy ? 1.4 : 0.8, gcol(0.75, 1, 0.88), 0.15, 3, true, null, 0.8);
        this.fx.text3d(at.clone().add(new THREE.Vector3(0, 2.4 + i * 0.25, 0)), 'POW', this.briannaText, 0.6, heavy ? 96 : 72);
      }
      GameFlow.requestHitStop(heavy ? 0.06 : 0.03); SignalBus.emit('camera_shake', heavy ? 0.45 : 0.25, 0.2);
      Timers.after(this.chestPowInterval, () => pows(i + 1));
    };
    Tasks.physics((dt) => {
      if (!(t < this.chestRideMax && this.inTree && this.health.isAlive() && target.isAlive())) { away(); return false; }
      t += dt; frame++;
      const to = flat(target.body.pos.clone().sub(this.pos)); const d = to.length();
      if (d < this.chestContact) {
        SignalBus.emit('sfx_slot', 'brianna_pow', 1, 1); this.sigHit(target, this.chestContactDamage, 'chest_buster', this.forward(), 0, 3.5, 3);
        Timers.after(this.chestOver, () => { if (this.animator?.hasState('Chest_Buster')) this.animator.play('Chest_Buster', this.chestPowInterval * 3 + 0.2); pows(0); });
        return false;
      }
      this.yaw = yawFor(to.clone().divideScalar(Math.max(d, 0.001))); this.agentMove(to.multiplyScalar(this.chestRideSpeed * dt / Math.max(d, 0.001)));
      if (frame % 3 === 0) this.fx.sphere(this.pos.clone().add(new THREE.Vector3(0, 0.3, 0)), 0.3, this.briannaColor, 0.4, 2, true, null, 0.7);
      return true;
    });
  }
  private slipAndSlide(target: Health) {
    this.busy = true; this.nextSlide = GameFlow.now + this.slideCooldown + (Math.random() * 2 - 1) * this.slideJitter;
    this.stopAgent(); this.snapFace(target.body.pos); this.finisher('SLIP AND SLIDE'); SignalBus.emit('special_banner', 'SLIP AND SLIDE', this.bladeCore); this.emitAttacked('blade');
    this.animator?.play('Slip_And_Slide', this.slideDuration + 0.1); SignalBus.emit('sfx', 'blade', 0.9);
    const dir = this.forward(); const baseY = this.visualRoot ? this.visualRoot.position.y : 0; let hits = 0, t = 0; const hitList: Health[] = [];
    Tasks.physics((dt) => {
      if (t >= this.slideDuration || !this.inTree) { if (this.visualRoot) this.visualRoot.position.y = baseY; this.busy = false; return false; }
      t += dt; this.agentMove(dir.clone().multiplyScalar(this.slideSpeed * dt));
      if (this.visualRoot) this.visualRoot.position.y = baseY + this.slideDuck * Math.sin(clamp(t / this.slideDuration, 0, 1) * Math.PI);
      if (hits === 0 && t >= this.slideHit1At) { hits = 1; this.slideHit(this.slideHit1, dir, false, hitList); }
      else if (hits === 1 && t >= this.slideHit2At) { hits = 2; hitList.length = 0; this.slideHit(this.slideHit2, dir, true, hitList); }
      return true;
    });
  }
  private slideHit(amount: number, dir: THREE.Vector3, up: boolean, hitList: Health[]) {
    const info = DamageInfo.make(amount * LoadoutCatalog.kaileeDamageMul(Loadout.level(UpgradeId.KAILEE_BLADE_HEAT)), this, 'slip_and_slide'); info.knockDir.copy(dir); info.knockForce = 5; info.knockUp = up ? 3 : 0.5; info.stun = 0.5; info.shove = up;
    if (CombatQuery.strike(this, Team.FAMILY, this.pos.clone().add(new THREE.Vector3(0, 0.6, 0)).addScaledVector(dir, 0.8), 1.3, info, hitList, []) > 0) {
      GameFlow.requestHitStop(this.slideHitstop); SignalBus.emit('camera_shake', 0.25, 0.15); this.fx.pulseRing(this.pos.clone().add(new THREE.Vector3(0, 0.4, 0)), 0.4, 2.2, this.bladeCore, 0.25); this.stub?.contributeSynergy(2);
    }
  }
}
/** Godot lerp_angle */
export const lerpAngle = (a: number, b: number, w: number) => a + wrapf(b - a, -Math.PI, Math.PI) * w;
export { smoothstep };
