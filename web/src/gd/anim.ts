// FighterAnimator (scripts/combat/fighter_animator.gd) on a three.js AnimationMixer.
// AnimationPlayer.play(name, blend) == crossfade; non-loop clips hold their last frame (AnimationPlayer default).
import * as THREE from 'three';
import { GameFlow } from './core';
import type { Health, DamageInfo } from './core';

export interface SkatePoseSource { steerInput: number; isDrifting: boolean }
const LOOP_STATES = ['Idle_Skate', 'Locomotion_Fwd', 'Locomotion_Back', 'Strafe_L', 'Strafe_R', 'Block', 'Lean_L', 'Lean_R', 'Drift_L', 'Drift_R'];

export class FighterAnimator {
  idleState = 'Idle_Skate'; moveState = 'Locomotion_Fwd'; hitLight = 'HitReact_Light'; hitHeavy = 'HitReact_Heavy';
  downState = 'Death'; recoverState = 'Knockdown_Recover'; moveThreshold = 1.2;
  useSkatePoses = true; leanSteerThreshold = 0.35; leanMinSpeed = 3.0;
  speed = 0; actionUntil = 0; loco = ''; held = false; driftSide = 1; lastPos = new THREE.Vector3();
  mixer: THREE.AnimationMixer | null = null; actions: Record<string, THREE.AnimationAction> = {}; current: THREE.AnimationAction | null = null; currentName = '';
  /** names played (tests) */
  log: string[] = [];
  constructor(public body: { pos: THREE.Vector3 }, health: Health | null, public pawn: SkatePoseSource | null = null) {
    this.lastPos.copy(body.pos);
    if (health) {
      health.onDamaged.push((d: DamageInfo, applied: number) => { if (applied > 0) this.play(d.knockForce >= 6 || d.stun >= 0.5 ? this.hitHeavy : this.hitLight, 0.35); });
      health.onDown.push(() => this.hold(this.downState)); health.onDied.push(() => this.hold(this.downState));
      health.onRevived.push(() => { this.unhold(); this.play(this.recoverState, 0.8); });
    }
  }
  configure(mixer: THREE.AnimationMixer, actions: Record<string, THREE.AnimationAction>) {
    this.mixer = mixer; this.actions = actions; this.loco = '';
    for (const [n, a] of Object.entries(actions)) {
      if (LOOP_STATES.includes(n)) a.setLoop(THREE.LoopRepeat, Infinity); else { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
    }
  }
  hasState(s: string) { return !!this.mixer && !!s && !!this.actions[s]; }
  private crossfade(name: string, blend: number) {
    const next = this.actions[name]; if (!next) return;
    const prev = this.current;
    next.reset(); next.enabled = true; next.setEffectiveTimeScale(1); next.setEffectiveWeight(1); next.play();
    if (prev && prev !== next) next.crossFadeFrom(prev, blend, false); else if (!prev) next.fadeIn(blend);
    this.current = next; this.currentName = name; this.log.push(name); if (this.log.length > 40) this.log.shift();
  }
  play(state: string, lockSeconds = 0.6) {
    if (this.held || !this.hasState(state)) return;
    this.crossfade(state, 0.08); this.loco = ''; this.actionUntil = GameFlow.now + lockSeconds;
  }
  hold(state: string) { if (!this.hasState(state)) return; this.crossfade(state, 0.1); this.held = true; this.loco = ''; }
  unhold() { this.held = false; this.actionUntil = 0; }
  process(dt0: number) {
    const dt = Math.max(dt0, 0.0001), p = this.body.pos;
    const dx = p.x - this.lastPos.x, dz = p.z - this.lastPos.z;
    this.speed = this.speed + (Math.hypot(dx, dz) / dt - this.speed) * (1 - Math.exp(-10 * dt));
    this.lastPos.copy(p);
    if (!this.mixer || this.held || GameFlow.now < this.actionUntil) return;
    let want = this.skatePose();
    if (!want) want = this.speed > this.moveThreshold ? this.moveState : this.idleState;
    if (want !== this.loco && this.hasState(want)) { this.crossfade(want, 0.2); this.loco = want; }
  }
  private skatePose(): string {
    const pw = this.pawn; if (!this.useSkatePoses || !pw) return '';
    if (Math.abs(pw.steerInput) > 0.01) this.driftSide = Math.sign(pw.steerInput);
    if (pw.isDrifting) { const d = this.driftSide > 0 ? 'Drift_R' : 'Drift_L'; return this.hasState(d) ? d : ''; }
    if (Math.abs(pw.steerInput) >= this.leanSteerThreshold && this.speed > this.leanMinSpeed) { const l = pw.steerInput > 0 ? 'Lean_R' : 'Lean_L'; return this.hasState(l) ? l : ''; }
    return '';
  }
}
