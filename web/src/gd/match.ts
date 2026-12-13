// Dockyard match systems: FxUtil (scripts/match/fx_util.gd), ShatterSlingshot stub, MomsChaosMeter, TrickChaosGain,
// SlingshotFinisher gate, MedPickup, SharedFallRecovery and MatchDirector (brutes-only Dockyard mode).
import * as THREE from 'three';
import { GameFlow, SignalBus, Timers, Tasks, InputConfig, CombatQuery, DamageInfo, Team, Hooks, clamp, gcol, flat, yawFor, smoothstep, type Fighter, type Health } from './core';
import type { SkatePawn } from './pawn';
import type { AllyAI } from './ai';

// ---------------------------------------------------------------- FxUtil
export class Fx {
  sphereGeo = new THREE.SphereGeometry(0.5, 24, 12); cylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 32); boxGeo = new THREE.BoxGeometry(1, 1, 1);
  torusGeo = new THREE.TorusGeometry(0.46, 0.04, 16, 64); // Godot TorusMesh inner 0.42 / outer 0.5 (ring axis Y)
  private cache = new Map<string, THREE.Material>(); processList: ((dt: number) => boolean)[] = [];
  constructor(public scene: THREE.Object3D) { this.torusGeo.rotateX(Math.PI / 2); }
  /** StandardMaterial3D: albedo c, roughness 0.5, emission = c * energy; transparent = alpha, unshaded when emissive, cull off */
  mat(c: THREE.Color, emission = 0, transparent = false, alpha = 1): THREE.Material {
    const key = `${c.getHexString()}|${alpha}|${emission}|${transparent}`; const hit = this.cache.get(key); if (hit) return hit;
    let m: THREE.Material;
    if (transparent && emission > 0) { const b = new THREE.MeshBasicMaterial({ color: c.clone(), transparent: true, opacity: alpha, side: THREE.DoubleSide, depthWrite: false }); m = b; }
    else m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.5, metalness: 0, emissive: emission > 0 ? c : new THREE.Color(0), emissiveIntensity: emission, transparent, opacity: alpha, side: transparent ? THREE.DoubleSide : THREE.FrontSide, depthWrite: !transparent });
    this.cache.set(key, m); return m;
  }
  private add(geo: THREE.BufferGeometry, m: THREE.Material, seconds: number, parent: THREE.Object3D | null = null) {
    const mi = new THREE.Mesh(geo, m); mi.castShadow = false; (parent ?? this.scene).add(mi);
    if (seconds > 0) Timers.after(seconds, () => mi.removeFromParent());
    return mi;
  }
  ring(at: THREE.Vector3, d: number, c: THREE.Color, seconds: number) { const mi = this.add(this.cylGeo, this.mat(c, 1.5, true, 0.55), seconds); mi.position.copy(at).add(new THREE.Vector3(0, 0.03, 0)); mi.scale.set(d, 0.01, d); return mi; }
  sphere(at: THREE.Vector3, d: number, c: THREE.Color, seconds: number, emission = 1.5, transparent = false, follow: Fighter | null = null, alpha = 1) {
    const mi = this.add(this.sphereGeo, this.mat(c, emission, transparent, alpha), seconds); mi.position.copy(at); mi.scale.setScalar(d);
    if (follow) { const off = at.clone().sub(follow.pos); this.processList.push(() => { if (!mi.parent) return false; mi.position.copy(follow.pos).add(off); return true; }); }
    return mi;
  }
  strip(a: THREE.Vector3, b: THREE.Vector3, width: number, c: THREE.Color, seconds: number) {
    const mi = this.add(this.boxGeo, this.mat(c, 1.2, true, 0.6), seconds); const d = b.clone().sub(a); d.y = 0;
    mi.position.copy(a).add(b).multiplyScalar(0.5).add(new THREE.Vector3(0, 0.04, 0));
    if (d.lengthSq() > 0.0001) mi.rotation.y = Math.atan2(-d.x, -d.z); mi.scale.set(width, 0.02, Math.max(0.1, d.length())); return mi;
  }
  pulseRing(at: THREE.Vector3, from: number, to: number, c: THREE.Color, seconds: number) {
    const mi = this.add(this.torusGeo, this.mat(c, 3, true, 0.8), 0); mi.position.copy(at); mi.scale.setScalar(from); let t = 0;
    this.processList.push((dt) => { t += dt; const u = clamp(t / seconds, 0, 1); const e = 1 - Math.pow(1 - u, 3); mi.scale.setScalar(from + (to - from) * e); if (u >= 1) { mi.removeFromParent(); return false; } return true; });
  }
  /** FxUtil.beam: hidden unit box (emission 2) sized by setBeam */
  beam(c: THREE.Color, width: number) { const mi = this.add(this.boxGeo, this.mat(c, 2), 0); mi.userData.beamWidth = width; mi.visible = false; return mi; }
  setBeam(mi: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) {
    const w = mi.userData.beamWidth ?? 0.2; const d = b.clone().sub(a); if (d.lengthSq() < 0.0001) { mi.visible = false; return; }
    mi.visible = true; const z = d.clone().normalize(); const up = Math.abs(z.y) < 0.98 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const r = new THREE.Matrix4().lookAt(z, new THREE.Vector3(), up);
    // Basis.scaled() is a GLOBAL scale (rows * scale), exactly like FxUtil.set_beam
    const m = new THREE.Matrix4().makeScale(w, w, d.length()).multiply(r); const mid = a.clone().add(b).multiplyScalar(0.5); m.setPosition(mid);
    mi.matrixAutoUpdate = false; mi.matrix.copy(m); mi.matrixWorldNeedsUpdate = true;
  }

  /** FxUtil.tracer: beam a->b, auto freed */
  tracer(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Color, seconds: number, width = 0.05) { const mi = this.beam(c, width); this.setBeam(mi, a, b); Timers.after(seconds, () => mi.removeFromParent()); return mi; }
  /** FxUtil.text3d: billboard word (pixel_size 0.004, outline 12) that rises 0.9 m and fades after 40% of its life */
  text3d(at: THREE.Vector3, text: string, rgb: [number, number, number], seconds: number, fontSize = 72) {
    const pad = 12, cv = document.createElement('canvas'), g = cv.getContext('2d')!;
    const font = 'bold ' + fontSize + 'px sans-serif'; g.font = font; const w = Math.ceil(g.measureText(text).width) + pad * 2, h = Math.ceil(fontSize * 1.25) + pad * 2;
    cv.width = w; cv.height = h; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.lineWidth = 12; g.strokeStyle = 'rgba(0,0,0,0.85)'; g.strokeText(text, w / 2, h / 2);
    g.fillStyle = 'rgb(' + Math.round(rgb[0] * 255) + ',' + Math.round(rgb[1] * 255) + ',' + Math.round(rgb[2] * 255) + ')'; g.fillText(text, w / 2, h / 2);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false });
    const sp = new THREE.Sprite(mat); sp.scale.set(w * 0.004, h * 0.004, 1); sp.renderOrder = 999; sp.position.copy(at); this.scene.add(sp);
    let t = 0;
    this.processList.push((dt) => {
      t += dt; const u = clamp(t / seconds, 0, 1); const e = 1 - Math.pow(1 - u, 2);
      sp.position.set(at.x, at.y + 0.9 * e, at.z); mat.opacity = t < seconds * 0.4 ? 1 : 1 - clamp((t - seconds * 0.4) / seconds, 0, 1);
      if (t >= seconds * 1.4) { sp.removeFromParent(); tex.dispose(); mat.dispose(); return false; } return true;
    });
    return sp;
  }
  process(dt: number) { const cur = this.processList; this.processList = []; const keep = cur.filter((f) => f(dt)); this.processList = keep.concat(this.processList); }
  clear() { this.processList = []; }
}

// ---------------------------------------------------------------- MomsChaosMeter / ShatterSlingshot / TrickChaosGain
export class MomsChaosMeter {
  kaileeGain = 1 / 220; otherGain = 1 / 1500; current = 0;
  // Dock Contracts Surge: every point of damage Brianna or Payton takes adds 1.6 of 100; either going down adds 20 of 100. Kailee keeps her original 1/220 (Misty 12-13), no surge, no down bonus
  daughterHitGain = 1.6 / 100; daughterDownGain = 20 / 100;
  stub: ShatterSlingshot | null = null;
  /** set by the match: h.body instanceof AllyAI (Godot is_daughter) */
  isDaughter: (h: Health) => boolean = () => false;
  private offs: (() => void)[] = [];
  constructor() { this.offs.push(SignalBus.on('fighter_downed', (h: Health) => { if (this.isDaughter(h) && !h.body.isKailee) this.surge(this.daughterDownGain, h.body); })); }
  dispose() { for (const o of this.offs) o(); this.offs = []; }
  reportDamage(victim: Health, dmg: number) { if (dmg <= 0 || !victim) return; if (victim.body.isKailee) this.add(dmg * this.kaileeGain); else if (this.isDaughter(victim)) this.surge(dmg * this.daughterHitGain, victim.body); else this.add(dmg * this.otherGain); }
  /** Dock Contracts ignores chaos while the slingshot is being planted or the shatter window is open */
  surge(amount: number, who: Fighter) { if (amount <= 0 || (this.stub && (this.stub.isPlanting || this.stub.windowOpen))) return; this.add(amount); SignalBus.emit('chaos_surge', amount, who); }
  isFull() { return this.current >= 1 - 0.0001; }
  add(a: number) { if (a <= 0) return; const was = this.isFull(); this.current = clamp(this.current + a, 0, 1); SignalBus.emit('moms_chaos_changed', this.current); if (!was && this.isFull()) SignalBus.emit('moms_chaos_full'); }
  spend() { this.current = 0; SignalBus.emit('moms_chaos_changed', 0); }
}
export class ShatterSlingshot {
  synergyMax = 100; synergyOnHit = 5; current = 0; plantDuration = 0.45; windowSeconds = 0.8;
  plantGate: (() => boolean) | null = null; isPlanting = false; windowOpen = false; plantTimer = 0; windowTimer = 0;
  onWindowOpen: (() => void)[] = []; onPlantStarted: (() => void)[] = []; onLaunchAccepted: (() => void)[] = [];
  constructor(public chaos: MomsChaosMeter) {}
  synergyNormalized() { return this.synergyMax > 0 ? this.current / this.synergyMax : 0; }
  isSlingshotReady() { return this.chaos.isFull(); }
  canPlantNow() { return this.isSlingshotReady() && (!this.plantGate || this.plantGate()); }
  private pressed() { return InputConfig.pressed('shatter_slingshot') || (InputConfig.pressed('heavy_attack') && InputConfig.heldOnGamepad('block') && InputConfig.heldOnGamepad('heavy_attack')); }
  process(dt: number) {
    if (!this.isPlanting && !this.windowOpen && this.canPlantNow() && this.pressed()) this.beginPlant();
    if (this.isPlanting) { this.plantTimer -= dt; if (this.plantTimer <= 0) { this.isPlanting = false; this.windowOpen = true; this.windowTimer = this.windowSeconds; for (const f of this.onWindowOpen) f(); } }
    if (this.windowOpen) { this.windowTimer -= dt; if (this.windowTimer <= 0) this.close(); }
  }
  contributeSynergy(a: number) { this.current = clamp(this.current + a, 0, this.synergyMax); SignalBus.emit('synergy_changed', this.synergyNormalized()); }
  contributeSynergyOnHitOrAssist() { this.contributeSynergy(this.synergyOnHit); }
  beginPlant() { if (!this.canPlantNow() || this.isPlanting) return; this.isPlanting = true; this.plantTimer = this.plantDuration; for (const f of this.onPlantStarted) f(); }
  tryAcceptLaunch(_f: Fighter) { if (!this.windowOpen) return false; this.chaos.spend(); for (const f of this.onLaunchAccepted) f(); this.close(); return true; }
  trySpendSynergy(a: number) { if (this.current < a) return false; this.current -= a; SignalBus.emit('synergy_changed', this.synergyNormalized()); return true; }
  private close() { this.windowOpen = false; this.isPlanting = false; this.windowTimer = 0; }
}
export class TrickChaosGain {
  synPerTrick = 0.03; chaosPerTrick = 0.01; kaileeBonus = 0.01; synPerGrind = 0.01; chaosPerGrind = 0.003; cap = 0.15; window = 10;
  private synLog: [number, number][] = []; private chaosLog: [number, number][] = [];
  constructor(public stub: ShatterSlingshot, public chaos: MomsChaosMeter) {
    SignalBus.on('trick_landed', (f: Fighter) => { if (f && !f.isFamily()) return; this.pay(this.synPerTrick, this.chaosPerTrick + (f?.isKailee ? this.kaileeBonus : 0)); });
    SignalBus.on('grind_tick', (f: Fighter, dt: number) => { if (f && !f.isFamily()) return; this.pay(this.synPerGrind * dt, this.chaosPerGrind * dt); });
  }
  private pay(s: number, c: number) { const g = this.grant(this.synLog, s); if (g > 0) this.stub.contributeSynergy(g * this.stub.synergyMax); const h = this.grant(this.chaosLog, c); if (h > 0) this.chaos.add(h); }
  private grant(log: [number, number][], want: number) {
    if (want <= 0) return 0; const now = GameFlow.now;
    while (log.length && now - log[0][0] > this.window) log.shift();
    const used = log.reduce((a, e) => a + e[1], 0); const g = clamp(want, 0, Math.max(0, this.cap - used)); if (g > 0) log.push([now, g]); return g;
  }
}

// ---------------------------------------------------------------- SlingshotFinisher (scripts/match/slingshot_finisher.gd)
/** Mom's Chaos full -> F / Y -> Vixen plants, Kailee skates onto the tether, Kailee is fired at the boss.
 *  The Dockyard has no boss, so the gate reads NO TARGET there. */
export interface SlingshotBoss extends Fighter { applySlingshot(dir: THREE.Vector3): void }
export class SlingshotFinisher {
  busy = false; gateReason = ''; maxRange = 22; flightSpeed = 30; impactRadius = 2.5; boss: SlingshotBoss | null = null; fx: Fx | null = null;
  nav: { closestPoint(p: THREE.Vector3): THREE.Vector3 } | null = null;
  private flying = false; private token = 0;
  constructor(public director: MatchDirector, public vixen: SkatePawn, public kailee: AllyAI, stub: ShatterSlingshot) {
    stub.plantGate = () => this.gate(); stub.onPlantStarted.push(() => this.onPlantStarted()); stub.onLaunchAccepted.push(() => this.onLaunchAccepted());
  }
  gate() {
    let r = '';
    if (this.director.state !== MatchState.FIGHTING) r = 'WAIT FOR THE BELL';
    else if (this.busy) r = '…';
    else if (!this.kailee.health.isAlive()) r = 'KAILEE IS DOWN';
    else if (this.kailee.pinned) r = 'KAILEE IS LOCKED';
    else if (!this.vixen.health.isAlive()) r = 'VIXEN IS DOWN';
    else if (!this.boss || !this.boss.health.isAlive()) r = 'NO TARGET';
    else if (flat(this.boss.pos.clone().sub(this.vixen.pos)).length() > this.maxRange) r = 'GET CLOSER';
    this.gateReason = r; return r === '';
  }
  process() { this.gate(); }
  private onPlantStarted() {
    this.busy = true; SignalBus.emit('say', 'Vixen', 'Kailee. Tether. NOW.');
    this.vixen.combat.combatLocked = true;
    if (this.boss) { const d = flat(this.boss.pos.clone().sub(this.vixen.pos)); if (d.lengthSq() > 0.01) this.vixen.yaw = yawFor(d.normalize()); }
    this.vixen.animator?.play('Shatter_Plant', 0.6);
    this.kaileeToTether(++this.token);
  }
  private kaileeToTether(token: number) {
    const k = this.kailee, v = this.vixen; k.scripted = true; k.agentEnabled = false;
    const from = k.pos.clone(); let t = 0; const dur = 0.4;
    Tasks.process((dt) => {
      if (!(t < dur && token === this.token)) {
        Timers.after(1.2, () => { if (token === this.token && this.busy && !this.flying) this.finish(); });
        return false;
      }
      t += dt; const to = v.pos.clone().addScaledVector(v.forward(), 1.1);
      k.pos.copy(from).lerp(to, smoothstep(0, 1, t / dur)); k.yaw = v.yaw; return true;
    });
  }
  private onLaunchAccepted() { this.flight(++this.token); }
  private flight(token: number) {
    this.flying = true; const k = this.kailee, boss = this.boss;
    if (!boss) { this.finish(); return; }
    k.scripted = true; k.agentEnabled = false; const wasInv = k.health.invulnerable; k.health.invulnerable = true;
    SignalBus.emit('say', 'Kailee', boss.health.normalized() <= 0.1001 ? 'Say bye!' : 'SHATTER-SLINGSHOT!');
    const trail = this.fx?.beam(gcol(0.25, 0.55, 1), 0.5) ?? null; const start = k.pos.clone().add(new THREE.Vector3(0, 0.5, 0)); let t = 0;
    const impact = () => {
      trail?.removeFromParent();
      let dir = flat(boss.pos.clone().sub(start)).normalize(); if (dir.lengthSq() < 0.01) dir = this.vixen.forward();
      this.fx?.sphere(boss.pos.clone().add(new THREE.Vector3(0, 1, 0)), 3.5, gcol(0.3, 0.6, 1), 0.35, 3, true, null, 0.6);
      boss.applySlingshot(dir);
      const info = DamageInfo.make(50, k, 'slingshot_splash'); info.origin.copy(boss.pos).sub(dir); info.knockForce = 10; info.knockUp = 2; info.stun = 0.6; info.shove = true;
      CombatQuery.strike(boss, Team.FAMILY, boss.pos.clone(), this.impactRadius, info, [], [boss.health], false);
      let land = k.pos.clone().addScaledVector(dir, -2.5); const np = this.nav?.closestPoint(land); if (np && np.distanceTo(land) < 6) land = np;
      const from = k.pos.clone(); let u = 0;
      Tasks.process((dt) => {
        if (u >= 0.45) { k.pos.copy(land); k.health.invulnerable = wasInv; k.stun(0.2); this.finish(); return false; }
        u += dt; const kk = clamp(u / 0.45, 0, 1); const q = from.clone().lerp(land, kk); q.y += 8 * kk * (1 - kk); k.pos.copy(q); return true;
      });
    };
    Tasks.process((dt) => {
      if (!(t < 1.5 && token === this.token)) { impact(); return false; }
      t += dt; const target = boss.pos.clone().add(new THREE.Vector3(0, 1, 0));
      const p = k.pos.clone(); const d = target.clone().sub(p); const step = this.flightSpeed * dt; if (d.length() <= step) p.copy(target); else p.addScaledVector(d.normalize(), step);
      k.snapFace(target); k.pos.copy(p); if (trail) this.fx!.setBeam(trail, start, p);
      if (p.distanceToSquared(target) < 1.4 * 1.4) { impact(); return false; }
      return true;
    });
  }
  private finish() { this.flying = false; this.busy = false; this.kailee.scripted = false; this.kailee.agentEnabled = true; this.vixen.combat.combatLocked = false; }
}

// ---------------------------------------------------------------- MedPickup
export class MedPickup {
  heal = 35; radius = 2.2; dieAt: number; group = new THREE.Group(); cube: THREE.Mesh; done = false;
  constructor(scene: THREE.Object3D, at: THREE.Vector3, mat: THREE.Material) {
    this.dieAt = GameFlow.now + 20; this.cube = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.6), mat); this.cube.position.y = 0.6; this.cube.castShadow = true;
    this.group.add(this.cube); this.group.position.copy(at); scene.add(this.group);
  }
  process(dt: number) {
    if (this.done) return false;
    this.cube.rotation.y += THREE.MathUtils.degToRad(120) * dt;
    if (GameFlow.now >= this.dieAt) { this.free(); return false; }
    for (const h of CombatQuery.allHealth()) {
      if (h.team !== Team.FAMILY || !h.isAlive()) continue;
      if (h.body.pos.distanceToSquared(this.group.position) <= this.radius * this.radius) { h.heal(this.heal); SignalBus.emit('say', h.displayName, 'Better.'); SignalBus.emit('sfx', 'hop', 0.6); this.free(); return false; }
    }
    return true;
  }
  free() { this.done = true; this.group.removeFromParent(); }
}

// ---------------------------------------------------------------- SharedFallRecovery
export class SharedFallRecovery {
  spawn: THREE.Vector3; yaw: number;
  constructor(public pawn: SkatePawn, public minX: number, public maxX: number, public minZ: number, public maxZ: number, public onRespawn: () => void) { this.spawn = pawn.pos.clone(); this.yaw = pawn.yaw; }
  physics() { const p = this.pawn.pos; if (p.y < -8 || p.x < this.minX || p.x > this.maxX || p.z < this.minZ || p.z > this.maxZ) this.respawn(); }
  respawn() { this.pawn.traversal.resetTraversal(); this.pawn.setSkateVelocity(new THREE.Vector3()); this.pawn.teleport(this.spawn, this.yaw); this.onRespawn(); }
}

// ---------------------------------------------------------------- MatchDirector
export enum MatchState { PRE_MATCH, FIGHTING, WON, LOST }
export class MatchDirector {
  state = MatchState.PRE_MATCH; family: import('./core').Health[] = []; matchTime = 0; bannerText = ''; bannerUntil = 0;
  currentSpeaker = ''; currentText = ''; lineUntil = 0; lines: [string, string][] = []; nextMed = 0; medInterval = 30;
  finisher: SlingshotFinisher | null = null; onRetry: () => void = () => {}; onOver: ((won: boolean) => void)[] = [];
  spawnBrutes: () => void = () => {}; spawnMed: (at: THREE.Vector3) => void = () => {};
  hyperdriveMode = false; medBotDrops = true; private onceKeys = new Set<string>();
  private offs: (() => void)[] = [];
  constructor(public vixen: SkatePawn, public kailee: AllyAI, public brianna: AllyAI, public payton: AllyAI) {
    for (const f of [vixen, kailee, brianna, payton]) this.family.push(f.health);
    this.offs.push(SignalBus.on('say', (s: string, t: string) => this.enqueue(s, t)), SignalBus.on('banner', (t: string, s: number) => this.setBanner(t, s)), SignalBus.on('fighter_downed', (h: any) => this.onDowned(h)));
  }
  /** One-shot barks: false the first time a key is used, true after. */
  saidOnce(key: string) { if (this.onceKeys.has(key)) return true; this.onceKeys.add(key); return false; }
  start() {
    this.nextMed = GameFlow.now + this.medInterval;
    if (this.hyperdriveMode) {
      this.setState(MatchState.FIGHTING); this.setBanner('HYPERDRIVE', 2);
      SignalBus.emit('say', 'Payton', 'Hyperdrive. Pink Vipers all the way to the Apex.'); SignalBus.emit('say', 'Vixen', 'Stay on my wheels, girls.');
      return;
    }
    // dock_brutes_only: FIGHTING at once, brutes spawned deferred, banner 2 s
    this.setState(MatchState.FIGHTING); Timers.after(0, () => this.spawnBrutes()); this.setBanner('IRON ROSE SYNDICATE', 2);
  }
  dispose() { for (const o of this.offs) o(); }
  isOver() { return this.state === MatchState.WON || this.state === MatchState.LOST; }
  hasLine() { return GameFlow.now < this.lineUntil; }
  private setState(s: MatchState) { this.state = s; SignalBus.emit('match_state_changed', s); }
  process(dt: number) {
    if (!this.hasLine() && this.lines.length) { const l = this.lines.shift()!; this.currentSpeaker = l[0]; this.currentText = l[1]; this.lineUntil = GameFlow.now + clamp(1.2 + l[1].length * 0.045, 1.6, 3.6); }
    this.vixen.combat.combatLocked = this.state !== MatchState.FIGHTING || !!this.finisher?.busy;
    if (InputConfig.pressed('reset_match')) { this.onRetry(); return; }
    if (this.isOver()) { if (InputConfig.pressed('menu_confirm') || InputConfig.pressed('pause')) this.onRetry(); return; }
    if (this.state !== MatchState.FIGHTING) return;
    this.matchTime += dt;
    if (this.family.every((h) => !h.isAlive())) this.lose();
    if (this.medBotDrops && GameFlow.now >= this.nextMed) {
      this.nextMed = GameFlow.now + this.medInterval;
      const a = Math.random() * Math.PI * 2, r = 2 + Math.random() * 4;
      this.spawnMed(this.vixen.pos.clone().add(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r))); SignalBus.emit('say', 'Med Bot', 'Patch kit down!');
    }
  }
  private onDowned(h: import('./core').Health) {
    if (!h || h.team !== Team.FAMILY || this.state !== MatchState.FIGHTING) return;
    const up = this.family.filter((f) => f.isAlive()).length;
    if (h === this.kailee.health) SignalBus.emit('say', 'Vixen', 'KAILEE! Stay with me!');
    else if (h === this.vixen.health) SignalBus.emit('say', 'Kailee', "Mom's down! Covering her!");
    else SignalBus.emit('say', h.displayName, "I'm down! Check me up!");
    if (up === 1) SignalBus.emit('say', 'Ref Bot', 'One fighter left standing!');
  }
  /** VictoryController.victory (boss KO) -> the family wins. */
  retry() { this.onRetry(); } // GameFlow.reload_fight()
  win() { if (this.isOver()) return; this.setState(MatchState.WON); this.setBanner('KNOCKOUT!', 4); for (const f of this.onOver) f(true); }
  private lose() { this.setState(MatchState.LOST); this.setBanner('THE FAMILY IS DOWN', 4); for (const f of this.onOver) f(false); }
  setBanner(t: string, s: number) { this.bannerText = t; this.bannerUntil = GameFlow.now + s; }
  private enqueue(s: string, t: string) {
    if (this.hasLine() && this.currentText === t) return; if (this.lines.some((l) => l[1] === t)) return;
    while (this.lines.length >= 8) this.lines.shift(); this.lines.push([s, t]);
  }
}
export function wireChaosHooks(chaos: MomsChaosMeter) { Hooks.reportFamilyDamage = (h, a) => chaos.reportDamage(h, a); }
export { gcol };
