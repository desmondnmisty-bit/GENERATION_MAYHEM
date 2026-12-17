// The Godot Dockyard (scenes/world/dockyard.tscn) on three.js: world + nav + Match_Fighters + Systems + MainCamera + HUD + pause menu.
// Frame loop follows Godot's main loop: N fixed physics ticks of (1/60 * Engine.time_scale), then one process frame
// (GameFlow.now += scaled delta, timers, scene _process in tree order). GameFlow.reload_fight() -> reload().
import * as THREE from 'three';
import { GameFlow, InputConfig, SignalBus, Timers, Tasks, Registry, Team, gcol, type Fighter } from './core';
import { GdWorld, nodeRef, HyperdriveSmashable } from './world';
import { NavMesh } from './nav';
import { SkatePawn, SkaterTraversal, VixenCombat } from './pawn';
import { TraversalCameraRig } from './camera';
import { IronRoseBrute, AllyAI, AllyRole } from './ai';
import { Fx, MomsChaosMeter, ShatterSlingshot, TrickChaosGain, SlingshotFinisher, MedPickup, SharedFallRecovery, MatchDirector, MatchState, wireChaosHooks } from './match';
import { MatchHUD } from './hud';
import { DockContractsKit, DockContractsHUD } from './dockcontracts';
import { AudioManager } from './audio';
import { GodotLook } from './look';
import { Layer, Focus, setFont, full, panel, rect, label, button, vbox, PINK, CYAN, TOXIC } from './ui';
import { ControlsRemapOverlay } from './remap';
import { saveBonus, Stat } from './upgrade';
import { GMSave } from './ui';
import { FighterAnimator } from './anim';
import { hangWarRig, hangBrute, hangFitted, makeRoot, CharacterSpecials, type RigHandle } from './rig';
import { PinkViper, SlitherBoss, ViperKind, VIPER_MESHES, HyperdriveTrickScore, HyperdriveHUD, VictoryController, RoundUpgradeOverlay } from './hyperdrive';
import { UpgradeApplier, Loadout } from './loadout';
import { Projectile } from './ai';
import { Particles } from '../fx';
import { DriftVfx } from '../driftvfx';

const PHYS_HZ = 60, MAX_STEPS = 8;
export type LevelId = 'dockyard' | 'hyperdrive';
/** scene -> exported world, panorama and AudioManager arena (GMGameplayAudio.ConfigureScene) */
const LEVELS: Record<LevelId, { base: string; glb: string; sky: string; arena: string }> = {
  dockyard: { base: 'dockyard/', glb: 'gm_dockyard_world.glb', sky: 'sky/GM_Sky_DockNight_Equirect_PoleFade.png', arena: 'dock' },
  hyperdrive: { base: 'hyperdrive_gd/', glb: 'gm_hyperdrive_world.glb', sky: 'hyperdrive/sky.jpg', arena: 'hyperdrive' },
};
interface Visual { f: Fighter; root: THREE.Group; lean: THREE.Group; rig: RigHandle | null; anim: FighterAnimator | null; specials: CharacterSpecials | null }

export class GdGame {
  scene = new THREE.Scene(); world!: GdWorld; nav!: NavMesh; look!: GodotLook; rig!: TraversalCameraRig; fx!: Fx; particles!: Particles; drift!: DriftVfx;
  audio = new AudioManager();
  vixen!: SkatePawn; allies: AllyAI[] = []; brutes: IronRoseBrute[] = []; vipers: PinkViper[] = []; slither: SlitherBoss | null = null; visuals: Visual[] = [];
  level: LevelId = 'dockyard'; trickScore: HyperdriveTrickScore | null = null; hdHud: HyperdriveHUD | null = null; victory: VictoryController | null = null;
  overlay: RoundUpgradeOverlay | null = null; applier: UpgradeApplier | null = null; private lookDirty = true;
  dcKit: DockContractsKit | null = null; dcHud: DockContractsHUD | null = null;
  chaos!: MomsChaosMeter; stub!: ShatterSlingshot; trickGain!: TrickChaosGain; finisher!: SlingshotFinisher; director!: MatchDirector; recovery!: SharedFallRecovery; hud!: MatchHUD;
  meds: MedPickup[] = []; medMat = new THREE.MeshStandardMaterial({ color: gcol(0.1, 1, 0.3), roughness: 0.4, metalness: 0, emissive: gcol(0.1, 1, 0.3), emissiveIntensity: 1.5 });
  paused = false; private acc = 0; private pauseEl: HTMLDivElement | null = null; private pauseLayer: Layer | null = null; ready = false; frames = 0; physTicks = 0;
  camOverride: ((cam: THREE.PerspectiveCamera) => void) | null = null;
  onQuit: () => void = () => {}; onHyperdrive: () => void = () => { void this.reload('hyperdrive'); };
  private ctx: any;
  constructor(public renderer: THREE.WebGLRenderer, public container: HTMLElement, public opts: { ssao: boolean; level?: LevelId } = { ssao: true }) { this.level = opts.level ?? 'dockyard'; }

  async load(onProgress?: (f: number) => void) {
    InputConfig.attach(this.renderer.domElement);
    const L = LEVELS[this.level];
    this.world = await new GdWorld().load(L.base, (f) => onProgress?.(f * 0.8), L.glb);
    this.scene.add(this.world.scene);
    const d = this.world.data;
    const linkVars = new Map<string, Record<string, any>>(); for (const n of d.nodes) if (n.s === 'traversal_nav_link') linkVars.set(n.p.split('/').pop()!, n.v ?? {});
    this.nav = new NavMesh(d.nav as any, linkVars);
    this.rig = new TraversalCameraRig(null as any, this.world, innerWidth / innerHeight, this.world.node('MainCamera')?.v ?? {});
    this.look = new GodotLook(this.renderer, this.scene, this.rig.cam, d);
    await this.look.build(L.sky, this.opts);
    onProgress?.(0.85);
    await this.audio.load([L.arena]);
    onProgress?.(0.9);
    await this.buildMatch();
    onProgress?.(1);
    this.resize(innerWidth, innerHeight, Math.min(devicePixelRatio, 2));
    this.ready = true;
  }

  /** everything GameFlow.reload_fight() re-instances: fighters, match systems, HUD, camera target */
  private async buildMatch() {
    const w = this.world; GameFlow.clearTimeEffects(); GameFlow.paused = false; InputConfig.gameplayEnabled = true;
    this.ctx = { col: w.col, bodyScript: (b: any) => w.bodyScript(b), nav: this.nav, gd: w };
    this.fx = new Fx(this.scene); this.particles = new Particles(this.scene); this.drift = new DriftVfx(this.particles);
    HyperdriveSmashable.pulse = (at, r0, r1, c, s) => this.fx.pulseRing(at, r0, r1, c, s);
    const dir = { isOver: () => this.director?.isOver() ?? false };
    // Vixen (skate_pawn + SkaterTraversal + VixenCombat + CharacterSpecials + DriftVFX)
    const vn = w.node('Match_Fighters/Vixen')!;
    const v = new SkatePawn(this.ctx, vn.v ?? {}); this.vixen = v;
    v.traversal = new SkaterTraversal(v, w); v.combat = new VixenCombat(v, v.traversal, v.health);
    this.familyHealth(v, 'Vixen'); v.teleport(w.pos('Match_Fighters/Vixen'), w.yawOf('Match_Fighters/Vixen'));
    this.rig.target = v.traversal;
    const roles: [string, AllyRole][] = [['Kailee', AllyRole.KAILEE], ['Brianna', AllyRole.BRIANNA], ['Payton', AllyRole.PAYTON]];
    this.allies = roles.map(([name, role]) => { const a = new AllyAI(this.ctx, this.fx, dir, role, name); this.familyHealth(a, name); a.teleport(w.pos('Match_Fighters/' + name), w.yawOf('Match_Fighters/' + name)); const fo = w.data.nodes.find((n) => n.p === 'Match_Fighters/' + name)?.v?.follow_offset; if (Array.isArray(fo) && fo.length === 3) a.followOffset.set(Number(fo[0]), Number(fo[1]), Number(fo[2])); return a; });
    Registry.fighters.length = 0; Registry.fighters.push(v, ...this.allies);
    Registry.breakables.length = 0; Registry.breakables.push(...(w.breakables as any));
    // Systems/MatchSystems + Systems/Match
    this.chaos = new MomsChaosMeter(); wireChaosHooks(this.chaos);
    this.stub = new ShatterSlingshot(this.chaos); this.chaos.stub = this.stub; this.chaos.isDaughter = (h) => h.body instanceof AllyAI; this.trickGain = new TrickChaosGain(this.stub, this.chaos);
    v.combat.synergy = this.stub;
    for (const a of this.allies) a.resolveRefs(v, this.stub);
    this.director = new MatchDirector(v, this.allies[0], this.allies[1], this.allies[2]);
    const dv = w.node('Systems/Match/MatchDirector')?.v ?? {}; this.director.hyperdriveMode = !!dv.hyperdrive_mode; this.director.medBotDrops = dv.med_bot_drops ?? true;
    this.finisher = new SlingshotFinisher(this.director, v, this.allies[0], this.stub); this.director.finisher = this.finisher;
    this.finisher.fx = this.fx; this.finisher.nav = this.nav;
    const fv = w.node('Systems/MatchSystems/SlingshotFinisher')?.v ?? w.data.nodes.find((n) => n.s === 'slingshot_finisher')?.v ?? {};
    this.finisher.maxRange = fv.max_range ?? 22; this.finisher.flightSpeed = fv.flight_speed ?? 30; this.finisher.impactRadius = fv.impact_damage_radius ?? 2.5;
    // Pink Vipers + Slither (placed under PinkVipers in hyperdrive.tscn)
    this.vipers = []; this.slither = null;
    for (const n of w.data.nodes) {
      if (n.s === 'pink_viper') this.addViper(w.pos(n.p), w.yawOf(n.p), (n.v?.kind ?? ViperKind.FANG) as ViperKind, n.p.split('/').pop()!, false);
      else if (n.s === 'slither_boss') {
        const b = new SlitherBoss(this.ctx, this.fx, this.director); b.teleport(w.pos(n.p), w.yawOf(n.p)); b.finisher = this.finisher; this.slither = b;
        b.spawnViper = (at, k, name) => this.addViper(at, 0, k, name, true);
        this.finisher.boss = b; Registry.fighters.push(b);
      }
    }
    if (w.data.nodes.some((n) => n.s === 'victory_controller')) { this.victory = new VictoryController(); this.victory.onVictory.push(() => this.director.win()); } else this.victory = null;
    this.trickScore = w.data.nodes.some((n) => n.s === 'hyperdrive_trick_score') ? new HyperdriveTrickScore() : null;
    this.director.onRetry = () => { void this.reload(); };
    this.registerFight();
    this.director.spawnMed = (at) => { this.meds.push(new MedPickup(this.scene, this.nav.closestPoint(at), this.medMat)); };
    this.director.spawnBrutes = () => this.spawnBrutes();
    const fr = w.node('Systems/SharedFallRecovery')?.v ?? {};
    this.recovery = new SharedFallRecovery(v, fr.min_x ?? -90, fr.max_x ?? 72, fr.min_z ?? -60, fr.max_z ?? 42, () => this.rig.snapToTarget());
    // visuals (WarRigVisual.hang for each family member)
    this.visuals = [];
    const tr: Record<string, number[]> = { vixen: [1, 0.122, 0.812], kailee: [1, 0.31, 0.627], brianna: [0.122, 0.82, 0.541], payton: [0.604, 0.298, 1] };
    const fams: [Fighter, string][] = [[v, 'vixen'], [this.allies[0], 'kailee'], [this.allies[1], 'brianna'], [this.allies[2], 'payton']];
    await Promise.all(fams.map(async ([f, key]) => {
      const { root, lean } = makeRoot(f.name); this.scene.add(root);
      const anim = new FighterAnimator(f, f.health, f === v ? v : null); f.animator = anim;
      const h = await hangWarRig(key, f, root, lean, anim);
      const ringMesh = (await import('./rig')).teamRing(gcol(tr[key][0], tr[key][1], tr[key][2])); root.add(ringMesh);
      const sp = new CharacterSpecials(key, h, this.fx);
      if (f instanceof AllyAI) { f.visualRoot = lean; f.onAttacked.push((k) => sp.onAttacked(k)); }
      this.visuals.push({ f, root, lean, rig: h, anim, specials: sp });
    }));
    const vv = this.visuals.find((x) => x.f === v)!;
    v.combat.pulseRing = (at, r0, r1, c, s) => this.fx.pulseRing(at, r0, r1, c, s);
    v.combat.mouthSocket = () => vv.rig?.socket('Socket_Mouth_SonicScream')?.getWorldPosition(new THREE.Vector3()) ?? null;
    v.combat.onAttackStarted.push((n) => vv.specials?.onVixenAttack(n));
    if (vv.rig?.wheelTrack) this.drift.setTrack(vv.rig.wheelTrack.half, vv.rig.wheelTrack.z);
    const camDist = () => this.rig.cam.position.distanceTo(v.pos);
    v.onDriftStarted.push(() => this.drift.onDriftStarted(camDist())); v.onDriftEnded.push(() => this.drift.onDriftEnded()); v.onWhip.push(() => this.drift.onWhip(camDist()));
    this.visuals.sort((a, b) => Registry.fighters.indexOf(a.f) - Registry.fighters.indexOf(b.f));
    const hyper = !!(w.data.nodes.find((n) => n.s === 'match_hud')?.v?.hyperdrive ?? this.level === 'hyperdrive');
    this.hud = new MatchHUD(this.container, this.director, v, this.stub, this.finisher, this.chaos, this.allies, () => this.brutes.filter((b) => b.health.isAlive()).length, () => { void this.reload(); }, hyper);
    this.hud.vipersAlive = () => this.vipers.filter((x) => x.health.isAlive()).length;
    this.hud.layout(innerWidth, innerHeight);
    if (this.slither) { const b = this.slither; const { root, lean } = makeRoot(b.name); this.scene.add(root); const vis: Visual = { f: b, root, lean, rig: null, anim: null, specials: null }; this.visuals.push(vis); const h = await hangFitted('hyperdrive/vipers/GM_Slither_Parts.glb', b.modelHeight, b, lean); vis.rig = h; b.meshRoot = h.model; this.lookDirty = true; }
    await Promise.all(this.vipers.map((x) => this.viperVisual(x)));
    this.hdHud = this.trickScore ? new HyperdriveHUD(this.container, this.slither, this.trickScore, this.chaos) : null;
    // Systems/DockContractsKit + Systems/DockContractsHUD (Oct 30 Dock Contracts additions)
    this.dcKit = new DockContractsKit(this.scene, this.fx, v, this.chaos, this.stub, this.director, this.allies); this.dcKit.cam = this.rig.cam;
    this.dcHud = new DockContractsHUD(this.container, this.dcKit, v, this.chaos, this.allies, this.hud, (m) => this.audio.setMuted(m)); this.dcHud.hyperdriveHud = this.hdHud; this.dcHud.layout();
    this.applier = new UpgradeApplier(v, this.allies);
    this.overlay = new RoundUpgradeOverlay(this.container, this.director, MatchState.WON, (p) => this.setTreePaused(p));
    this.audio.enterArena(LEVELS[this.level].arena, v);
    for (const f of Registry.fighters) f.health.ready();
    this.rig.snapToTarget();
    this.director.start();
  }
  /** PinkViper.spawn: closest navmesh point within 6 m (scene-placed Vipers keep their authored spot) */
  private addViper(at: THREE.Vector3, yaw: number, k: ViperKind, name: string, spawned: boolean) {
    if (spawned) { const np = this.nav.closestPoint(at); if (np.lengthSq() > 0 && np.distanceTo(at) < 6) at = np; }
    const x = new PinkViper(this.ctx, this.fx, this.director, k, name); x.teleport(at, yaw);
    x.fireProjectile = (from, to, speed, apex, c, size, onImpact) => { new Projectile(this.fx, from, to, null, speed, apex, c, size, onImpact, true); };
    this.vipers.push(x); Registry.fighters.push(x);
    if (spawned) { x.health.ready(); void this.viperVisual(x); }
    return x;
  }
  private async viperVisual(x: PinkViper) {
    const { root, lean } = makeRoot(x.name); this.scene.add(root); const vis: Visual = { f: x, root, lean, rig: null, anim: null, specials: null }; this.visuals.push(vis);
    const h = await hangFitted(VIPER_MESHES[x.kind], x.modelHeight, x, lean); vis.rig = h; x.meshRoot = h.model; this.lookDirty = true;
    if (!x.health.isAlive() && x.health.isDead) h.model!.rotation.set(THREE.MathUtils.degToRad(-80), Math.PI, 0, 'YXZ');
  }
  /** get_tree().paused without the pause menu (RoundUpgradeOverlay) */
  setTreePaused(p: boolean) { this.paused = p; GameFlow.paused = p; InputConfig.gameplayEnabled = !p; }
  private familyHealth(f: Fighter, name: string) { const h = f.health; h.team = Team.FAMILY; h.displayName = name; h.setMax(300); h.downInsteadOfDie = true; h.downedRecoverSeconds = 8; h.recoverFraction = 0.25; h.deactivateAfterDeath = 1.5; }

  /** MatchDirector._spawn_dock_brutes -> IronRoseBrute.spawn (closest navmesh point within 6 m) */
  private spawnBrutes() {
    if (this.brutes.some((b) => b.health.isAlive())) return;
    const spawns: string[] = (this.world.node('Systems/Match/MatchDirector')?.v?.fodder_spawns ?? []).map((s: string) => nodeRef(s) ?? s);
    spawns.forEach((p, i) => {
      let at = this.world.pos(p); const np = this.nav.closestPoint(at); if (np.lengthSq() > 0 && np.distanceTo(at) < 6) at = np;
      const b = new IronRoseBrute(this.ctx, this.fx, this.director, i); b.teleport(at, 0); b.health.ready();
      this.brutes.push(b); Registry.fighters.push(b);
      const { root, lean } = makeRoot(b.name); this.scene.add(root);
      const vis: Visual = { f: b, root, lean, rig: null, anim: null, specials: null }; this.visuals.push(vis);
      void hangBrute(b, lean).then((h) => { vis.rig = h; b.meshRoot = h.model; });
    });
  }

  // ---------------------------------------------------------------- GameFlow.register_fight / _on_match_over
  scrapPerWin = 250; scrapPerLoss = 100; delayAfterRound = 5; private fightToken = 0; private overTimer = 0;
  onUpgrade: () => void = () => {};
  private registerFight() {
    const token = ++this.fightToken;
    const mul = 1 + saveBonus('Vixen', Stat.DAMAGE); this.vixen.combat.damageMultiplier = mul; // apply_save_bonuses
    SignalBus.emit('match_started', GMSave.round());
    let fired = false;
    this.director.onOver.push((won) => {
      if (fired || token !== this.fightToken) return; fired = true; (window as any).__gmOverAt = performance.now();
      GMSave.setScrap(GMSave.scrap() + (won ? this.scrapPerWin : this.scrapPerLoss));
      SignalBus.emit('round_ended', GMSave.round(), won);
      if (won) GMSave.setRound(GMSave.round() + 1);
      if (this.level === 'hyperdrive') return; // GameFlow._on_match_over: Hyperdrive stays (RoundUpgradeOverlay / Retry)
      // create_timer(delay_after_round, process_always, ..., ignore_time_scale): real seconds, runs while paused
      clearTimeout(this.overTimer);
      this.overTimer = window.setTimeout(() => { if (token !== this.fightToken || !this.ready) return; if (won) this.onHyperdrive(); else this.onUpgrade(); }, this.delayAfterRound * 1000);
    });
  }

  async reload(level: LevelId = this.level) {
    const sameLevel = level === this.level; this.level = level;
    this.fightToken++; clearTimeout(this.overTimer); this.ready = false;
    this.audio.exitArena(); this.dcHud?.dispose(); this.dcHud = null; this.dcKit?.dispose(); this.dcKit = null; this.chaos?.dispose(); Projectile.live.clear(); this.hud?.dispose(); this.hdHud?.dispose(); this.hdHud = null; this.overlay?.dispose(); this.overlay = null; this.applier?.dispose(); this.applier = null; this.director?.dispose(); this.rig?.dispose?.();
    for (const m of Registry.mists.slice()) (m as any).free?.(); Registry.mists.length = 0;
    this.vipers = []; this.slither = null; this.setTreePaused(false);
    for (const vis of this.visuals) vis.root.removeFromParent();
    for (const m of this.meds) m.free(); this.meds = []; this.brutes = []; this.fx?.clear(); this.particles?.points.removeFromParent();
    SignalBus.clear(); Timers.clear(); Tasks.clear(); Registry.fighters.length = 0;
    this.drift?.reset();
    // world state (breakables, dither fades, toxic oil) is part of the reloaded scene
    this.scene.remove(this.world.scene); this.look.dispose();
    for (const l of this.look.lights) l.removeFromParent();
    const L = LEVELS[this.level];
    this.world = await new GdWorld().load(L.base, undefined, L.glb); this.scene.add(this.world.scene);
    this.rig = new TraversalCameraRig(null as any, this.world, innerWidth / innerHeight, this.world.node('MainCamera')?.v ?? {});
    if (!sameLevel) { const nav = this.world.data.nav; const linkVars = new Map<string, Record<string, any>>(); for (const n of this.world.data.nodes) if (n.s === 'traversal_nav_link') linkVars.set(n.p.split('/').pop()!, n.v ?? {}); this.nav = new NavMesh(nav as any, linkVars); }
    this.look = new GodotLook(this.renderer, this.scene, this.rig.cam, this.world.data); await this.look.build(L.sky, this.opts);
    await this.audio.load([L.arena]);
    await this.buildMatch(); this.resize(innerWidth, innerHeight, Math.min(devicePixelRatio, 2)); this.ready = true; this.lookDirty = true;
  }

  // ---------------------------------------------------------------- frame
  frame(realDt: number) {
    if (!this.ready) return;
    realDt = Math.min(realDt, MAX_STEPS / PHYS_HZ);
    if (InputConfig.pressedAny('pause') && !this.director.isOver()) { /* consumed in process */ }
    if (!this.paused) {
      this.acc += realDt; let n = 0;
      while (this.acc >= 1 / PHYS_HZ && n < MAX_STEPS) { this.acc -= 1 / PHYS_HZ; n++; this.physics((1 / PHYS_HZ) * GameFlow.timeScale); }
      if (n === MAX_STEPS) this.acc = 0;
    }
    this.process(realDt);
  }
  step(n: number, renderLast = true) { for (let i = 0; i < n; i++) { this.physics((1 / PHYS_HZ) * GameFlow.timeScale); this.process(1 / PHYS_HZ, renderLast && i === n - 1); } }

  private physics(dt: number) {
    this.physTicks++;
    InputConfig.ctx = 'phys'; InputConfig.snapshot('phys');
    this.world.physics(dt);
    const v = this.vixen;
    if (v.processing) { v.physics(dt); v.traversal.physics(dt); v.combat.physics(); }
    for (const a of this.allies) if (a.processing) a.physics(dt);
    this.dcKit?.physics(dt);
    for (const b of this.brutes) if (b.processing) b.physics(dt);
    for (const x of this.vipers) if (x.processing) x.physics(dt);
    if (this.slither?.processing) this.slither.physics(dt);
    for (const vis of this.visuals) vis.rig?.driver?.physics(dt);
    Tasks.tickPhysics(dt);
    this.recovery.physics();
    InputConfig.ctx = 'proc';
  }

  private process(realDt: number, render = true) {
    this.frames++;
    InputConfig.ctx = 'proc'; InputConfig.snapshot('proc');
    // PauseMenu._unhandled_input (process_mode ALWAYS)
    if (InputConfig.pressedAny('pause') && !ControlsRemapOverlay.anyOpen && !this.director.isOver()) { if (this.paused) this.resume(); else this.pause(); }
    const dt = this.paused ? 0 : realDt * GameFlow.timeScale;
    if (!this.paused) GameFlow.now += dt;
    GameFlow.tickReal();
    if (!this.paused) {
      Timers.tick(); Tasks.tickProcess(dt);
      this.world.process(dt);
      for (const f of Registry.fighters) { if (f.processing) (f as any).process(dt); f.health.process(); }
      this.stub.process(dt); this.finisher.process(); this.director.process(dt);
      for (const m of this.meds) m.process(dt); this.meds = this.meds.filter((m) => !(m as any).done);
      this.fx.process(dt);
    }
    // visuals: transforms, animation, wheel ground lock, gear
    for (const vis of this.visuals) {
      const f = vis.f; vis.root.visible = f.visible && f.inTree; vis.root.position.copy(f.pos); vis.root.rotation.y = f.yaw + Math.PI;
      if (!this.paused) { vis.anim?.process(dt); vis.rig?.mixer?.update(dt); vis.rig?.driver?.process(dt); vis.specials?.process(dt); }
    }
    const v = this.vixen;
    if (!this.paused) {
      const camDist = this.rig.cam.position.distanceTo(v.pos);
      this.drift.update(dt, v.sk, v.pos, v.pos.y, v.heading, camDist, v.isGrounded, v.planarSpeed());
      this.particles.update(dt);
      (this.rig as any).externalFovKick = this.drift.fovKick;
      this.rig.process(dt);
      const s = { x: 0, y: 0 }; this.drift.shakeOffset(s);
      if (s.x || s.y) { const c = this.rig.cam; c.position.add(new THREE.Vector3(s.x, s.y, 0).applyQuaternion(c.quaternion)); c.updateMatrixWorld(); }
      this.audio.process(dt);
    }
    if (this.camOverride) { this.camOverride(this.rig.cam); this.rig.cam.updateMatrixWorld(); }
    this.hud.process(realDt, this.rig.cam, innerWidth, innerHeight);
    this.dcHud?.process(this.rig.cam, this.paused ? 0 : realDt);
    if (!this.paused) this.hdHud?.process();
    this.overlay?.process();
    if (this.lookDirty) { this.lookDirty = false; this.look.prep(this.scene); }
    this.look.follow(v.pos);
    if (render) this.look.render(realDt);
  }

  // ---------------------------------------------------------------- PauseMenu (scripts/ui/pause_menu.gd)
  pause() {
    if (this.paused) return;
    this.paused = true; GameFlow.paused = true; InputConfig.gameplayEnabled = false; void this.audio.ctx?.suspend();
    const layer = new Layer(this.container, 300, 'PauseMenu'); this.pauseLayer = layer;
    const o = full(layer.root, 'PauseOverlay'); o.classList.add('stop'); this.pauseEl = o as HTMLDivElement; Focus.push(o);
    panel(o, 'Dim', [0, 0, 0, 0.8], [0, 0], [1, 1]);
    panel(o, 'Bolt', PINK, [0.3, 0.72], [0.7, 0.727]);
    const t = label(rect(o, 'Title', [0, 0.74], [1, 0.86]), 'PAUSED', 84, PINK); setFont(t, 'GMCinzel');
    const col = rect(o, 'Buttons', [0.5, 0.08], [0.5, 0.7], [-260, 0], [260, 0]);
    const v = vbox(col, 'List', 22);
    const resume = button(v, 'RESUME', CYAN, () => this.resume(), 72, 36);
    button(v, 'CONTROLS', PINK, () => { const ov = ControlsRemapOverlay.open(o); ov.closed = () => resume.isConnected && resume.focus(); }, 72, 36);
    button(v, 'LEVEL: DOCKYARD', CYAN, () => { this.resume(); void this.reload('dockyard'); }, 72, 36);
    button(v, 'LEVEL: HYPERDRIVE', PINK, () => { this.resume(); void this.reload('hyperdrive'); }, 72, 36);
    button(v, 'QUIT TO MENU', TOXIC, () => { this.resume(); this.onQuit(); }, 72, 36);
    resume.focus();
  }
  resume() { this.paused = false; GameFlow.paused = false; InputConfig.gameplayEnabled = true; void this.audio.ctx?.resume(); if (this.pauseEl) Focus.pop(this.pauseEl); this.pauseLayer?.dispose(); this.pauseLayer = null; this.pauseEl = null; }
  flushInput() { InputConfig.flush(); }

  resize(w: number, h: number, pr: number) {
    if (!this.ready && !this.look) return;
    this.rig.cam.aspect = w / h; this.rig.cam.updateProjectionMatrix();
    this.look.setSize(w, h, pr); this.hud?.layout(w, h);
  }
  dispose() {
    this.fightToken++; clearTimeout(this.overTimer);
    this.ready = false; this.audio.exitArena(); this.dcHud?.dispose(); this.dcKit?.dispose(); this.hud?.dispose(); this.hdHud?.dispose(); this.overlay?.dispose(); this.applier?.dispose(); this.director?.dispose(); Registry.mists.length = 0; if (this.pauseEl) Focus.pop(this.pauseEl); this.pauseLayer?.dispose();
    SignalBus.clear(); Timers.clear(); Tasks.clear(); Registry.fighters.length = 0; this.look?.dispose();
  }

  debugApi() {
    const g = this;
    return {
      gd: true,
      /** test hook: an enemy shot (hostile flag, no follow target = a Viper grenade) at a flat offset from Vixen */
      spawnEnemyShot: (dx: number, dz: number) => { const p = g.vixen.pos; const a = new THREE.Vector3(p.x + dx, p.y + 1.4, p.z + dz); const b = new THREE.Vector3(p.x + dx * 2, p.y, p.z + dz * 2); return new Projectile(g.fx, a, b, null, 0.5, 1, new THREE.Color(1, 0.3, 0.8), 0.3, () => {}, true).hostile; },
      state: () => ({ match: MatchState[g.director.state], banner: GameFlow.now < g.director.bannerUntil ? g.director.bannerText : '', now: GameFlow.now, frames: g.frames, phys: g.physTicks, paused: g.paused,
        vixen: { pos: g.vixen.pos.toArray(), yaw: g.vixen.yaw, speed: g.vixen.planarSpeed(), grounded: g.vixen.isGrounded, tstate: g.vixen.traversal.state, hp: g.vixen.health.current, blocking: g.vixen.combat.isBlocking, lock: g.vixen.combat.lockTarget?.displayName ?? '', attack: g.vixen.combat.lastAttackName },
        allies: g.allies.map((a) => ({ name: a.name, pos: a.pos.toArray(), hp: a.health.current, status: a.status })),
        brutes: g.brutes.map((b) => ({ name: b.name, pos: b.pos.toArray(), hp: b.health.current, alive: b.health.isAlive() })),
        level: g.level, vipers: g.vipers.map((x) => ({ name: x.name, kind: x.kind, pos: x.pos.toArray(), hp: x.health.current, alive: x.health.isAlive() })),
        slither: g.slither ? { pos: g.slither.pos.toArray(), hp: g.slither.health.current, phase: g.slither.phase, move: g.slither.currentMove, window: g.slither.windowLeft, visible: g.slither.visible } : null,
        tricks: g.trickScore?.total ?? 0, overlay: g.overlay?.isOpen() ?? false, picks: Loadout.totalPicks,
        cam: { pos: g.rig.cam.position.toArray(), fov: g.rig.cam.fov, clip: g.rig.clipDist }, chaos: g.chaos.current, synergy: g.stub.synergyNormalized(), gate: g.finisher.gateReason,
        dc: g.dcKit ? { score: g.dcKit.score, combo: g.dcKit.combo, maxCombo: g.dcKit.maxCombo, screams: g.dcKit.screams, swatted: g.dcKit.shotsSwatted, screamCd: g.dcKit.screamCd, aura: g.dcKit.auraK, log: g.dcKit.log.slice() } : null,
        faded: g.world.dithers.filter((d: any) => d.amount > 0.01).length, music: g.audio.musicState, sfx: g.audio.played.slice(-20) }),
      step: (n: number, render = true) => g.step(n, render),
      park: () => { for (const f of [...g.allies, ...g.brutes]) { f.processing = false; f.pos.set(200, -50, 200); } },
      tap: (a: string) => InputConfig.tap(a),
      /** test hook: fire a SignalBus event (e.g. fighter_downed) */
      emit: (n: string, ...args: unknown[]) => SignalBus.emit(n, ...args),
      parkAllies: () => { for (const f of g.allies) { f.processing = false; f.pos.set(200, -50, 200); } },
      /** hd_spots.gd: hostiles frozen on their authored marks */
      freezeHostiles: () => { for (const f of [...g.vipers, ...(g.slither ? [g.slither] : [])]) { f.processing = false; const n = g.world.data.nodes.find((x) => x.p.endsWith('/' + f.name)); if (n) f.teleport(g.world.pos(n.p), g.world.yawOf(n.p)); } },
      navPoint: (x: number, y: number, z: number) => g.nav.closestPoint(new THREE.Vector3(x, y, z)).toArray(),
      teleport: (x: number, y: number, z: number, yaw: number) => { g.vixen.traversal.resetTraversal(); g.vixen.teleport(new THREE.Vector3(x, y, z), yaw); g.rig.snapToTarget(); },
      camAt: (px: number, py: number, pz: number, tx: number, ty: number, tz: number, fov = 50) => { g.rig.cam.position.set(px, py, pz); g.rig.cam.lookAt(tx, ty, tz); g.rig.cam.fov = fov; g.rig.cam.updateProjectionMatrix(); g.rig.cam.updateMatrixWorld(); g.look.render(0); },
      render: () => g.look.render(0),
      tune: (o: { env?: number; sun?: number; ao?: boolean; exposure?: number; hud?: boolean }) => { if (o.env !== undefined) g.scene.environmentIntensity = o.env; if (o.sun !== undefined && g.look.sun) g.look.sun.intensity = o.sun; if (o.ao !== undefined && g.look.gtao) g.look.gtao.enabled = o.ao; if (o.exposure !== undefined) g.world.data.env.tonemap_exposure = o.exposure; if (o.hud !== undefined) g.hud.root.style.display = o.hud ? '' : 'none'; return { env: g.scene.environmentIntensity, sun: g.look.sun?.intensity }; },
      reload: (level?: LevelId) => g.reload(level),
      sideCam: (dist = 3.2, h = 1.0, fwd = 0) => { g.camOverride = dist ? (c) => { const v = g.vixen, f = v.forward(), r = new THREE.Vector3(-f.z, 0, f.x); const tgt = v.pos.clone().add(new THREE.Vector3(0, h, 0)).addScaledVector(f, fwd); c.position.copy(tgt).addScaledVector(r, dist); c.lookAt(tgt); } : null; },
      pause: () => g.pause(), resume: () => g.resume(),
      game: g,
    };
  }
}
