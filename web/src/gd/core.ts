// Core of the Godot Dockyard port: GameFlow clock + hit stop, SignalBus, InputConfig (Godot InputDefaults bindings),
// Smooth (Unity SmoothDamp), DamageInfo, Health, FighterBody and CombatQuery. Godot frame conventions throughout:
// Y up, forward = -Z, yaw = rotation.y (CombatQuery.yaw_for(dir) = atan2(-x, -z)).
import * as THREE from 'three';
import type { CollisionWorld, Capsule, SlideCollision } from './physics';
import { moveAndSlide, LAYER } from './physics';

export const TAU = Math.PI * 2;
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const moveToward = (a: number, b: number, d: number) => (Math.abs(b - a) <= d ? b : a + Math.sign(b - a) * d);
export const wrapf = (v: number, lo: number, hi: number) => { const r = hi - lo; return lo + ((((v - lo) % r) + r) % r); };
export const smoothstep = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const flat = (v: THREE.Vector3) => new THREE.Vector3(v.x, 0, v.z);
export const yawFor = (d: THREE.Vector3) => Math.atan2(-d.x, -d.z);
export const fwdOfYaw = (yaw: number) => new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
export const rightOfYaw = (yaw: number) => new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
export const linearToDb = (v: number) => 20 * Math.log10(Math.max(v, 1e-9));
export const dbToLinear = (db: number) => Math.pow(10, db / 20);
/** Godot Color -> THREE.Color (Godot colours are sRGB; three wants linear working space) */
export const gcol = (r: number, g: number, b: number) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);

// ---------------------------------------------------------------- GameFlow clock + hit stop
export const GameFlow = {
  now: 0, timeScale: 1, hitStopScale: 0.05, hitStopMax: 0.12, hitStopUntilMs: 0, hitStopActive: false, paused: false,
  requestHitStop(duration: number) {
    const d = clamp(duration, 0, this.hitStopMax);
    const until = performance.now() + d * 1000;
    this.hitStopUntilMs = Math.max(this.hitStopUntilMs, until); this.hitStopActive = true; this.timeScale = this.hitStopScale;
  },
  tickReal() { if (this.hitStopActive && performance.now() >= this.hitStopUntilMs) { this.hitStopActive = false; this.timeScale = 1; } },
  clearTimeEffects() { this.hitStopActive = false; this.timeScale = 1; },
};

// ---------------------------------------------------------------- SignalBus
type Fn = (...a: any[]) => void;
class Bus {
  private m = new Map<string, Fn[]>();
  on(sig: string, f: Fn) { const l = this.m.get(sig) ?? []; l.push(f); this.m.set(sig, l); return () => this.off(sig, f); }
  off(sig: string, f: Fn) { const l = this.m.get(sig); if (l) { const i = l.indexOf(f); if (i >= 0) l.splice(i, 1); } }
  emit(sig: string, ...a: any[]) { const l = this.m.get(sig); if (l) for (const f of [...l]) f(...a); }
  clear() { this.m.clear(); }
}
export const SignalBus = new Bus();

// ---------------------------------------------------------------- Timers (SceneTreeTimer on the scaled clock)
interface Timer { at: number; fn: () => void; }
export const Timers = {
  list: [] as Timer[],
  after(sec: number, fn: () => void) { this.list.push({ at: GameFlow.now + sec, fn }); },
  tick() { const due = this.list.filter((t) => GameFlow.now >= t.at); if (!due.length) return; this.list = this.list.filter((t) => GameFlow.now < t.at); for (const t of due) t.fn(); },
  clear() { this.list = []; },
};
/** Coroutine helper: a per-physics-frame task (await get_tree().physics_frame loops). Returns false to finish. */
export const Tasks = {
  phys: [] as ((dt: number) => boolean)[], proc: [] as ((dt: number) => boolean)[],
  physics(fn: (dt: number) => boolean) { this.phys.push(fn); }, process(fn: (dt: number) => boolean) { this.proc.push(fn); },
  // tasks started by a running task are kept (they first run on the next tick)
  tickPhysics(dt: number) { const cur = this.phys; this.phys = []; const keep = cur.filter((f) => f(dt)); this.phys = keep.concat(this.phys); },
  tickProcess(dt: number) { const cur = this.proc; this.proc = []; const keep = cur.filter((f) => f(dt)); this.proc = keep.concat(this.proc); },
  clear() { this.phys = []; this.proc = []; },
};

// ---------------------------------------------------------------- InputConfig (Godot InputDefaults.build)
export type Bind = { k?: string; m?: number; b?: number; a?: [number, number] };
/** KeyboardEvent.code -> Godot physical keycode identity (KEY_SHIFT etc. match either side) */
export const normCode = (c: string) => c.replace(/^(Shift|Control|Alt|Meta)(Left|Right)$/, '$1');
const DEFAULTS: Record<string, Bind[]> = {
  move_forward: [{ k: 'KeyW' }, { a: [1, -1] }, { b: 12 }], move_back: [{ k: 'KeyS' }, { a: [1, 1] }, { b: 13 }],
  move_left: [{ k: 'KeyA' }, { a: [0, -1] }, { b: 14 }], move_right: [{ k: 'KeyD' }, { a: [0, 1] }, { b: 15 }],
  brake: [{ k: 'Space' }, { b: 0 }], drift: [{ k: 'KeyC' }, { b: 11 }],
  jump: [{ k: 'Shift' }, { b: 7 }], trick: [{ k: 'KeyJ' }, { b: 6 }],
  light_attack: [{ k: 'KeyK' }, { m: 0 }, { b: 2 }], heavy_attack: [{ k: 'KeyL' }, { m: 2 }, { b: 3 }],
  check: [{ k: 'KeyE' }, { b: 1 }], sonic_scream: [{ k: 'KeyG' }, { b: 10 }], block: [{ k: 'KeyQ' }, { b: 4 }], lock_on: [{ k: 'Tab' }, { m: 1 }, { b: 5 }],
  shatter_slingshot: [{ k: 'KeyF' }, { k: 'KeyY' }], pause: [{ k: 'Escape' }, { b: 9 }],
  reset_match: [{ k: 'KeyR' }], toggle_controls_help: [{ k: 'KeyH' }],
  menu_confirm: [{ k: 'Enter' }, { k: 'NumpadEnter' }, { k: 'Space' }, { b: 0 }], menu_back: [{ k: 'Escape' }, { k: 'Backspace' }, { b: 1 }],
};
const MOVE_ACTIONS = ['move_forward', 'move_back', 'move_left', 'move_right', 'brake'];
const deadzoneFor = (a: string) => (MOVE_ACTIONS.includes(a) ? 0.15 : 0.3);
/** InputDefaults.REBINDABLE: rebindable gameplay actions in remap-overlay order */
export const REBINDABLE: [string, string][] = [
  ['move_forward', 'MOVE UP'], ['move_back', 'MOVE DOWN'], ['move_left', 'MOVE LEFT'], ['move_right', 'MOVE RIGHT'],
  ['brake', 'BRAKE'], ['drift', 'POWER-SLIDE / DERBY WHIP'], ['jump', 'JUMP / FAST GEAR'], ['trick', 'TRICK'],
  ['light_attack', 'LIGHT ATTACK'], ['heavy_attack', 'HEAVY ATTACK'], ['check', 'CHECK'], ['sonic_scream', 'SONIC SCREAM'],
  ['block', 'BLOCK'], ['lock_on', 'LOCK ON'], ['shatter_slingshot', 'SHATTER-SLINGSHOT'], ['pause', 'PAUSE'],
];
export const isPadBind = (b: Bind) => b.b !== undefined || b.a !== undefined;
const KEY_NAMES: Record<string, string> = { Space: 'SPACE', Escape: 'ESCAPE', Tab: 'TAB', Enter: 'ENTER', NumpadEnter: 'KP ENTER', Backspace: 'BACKSPACE', Shift: 'SHIFT', Control: 'CTRL', Alt: 'ALT', Meta: 'META', ArrowUp: 'UP', ArrowDown: 'DOWN', ArrowLeft: 'LEFT', ArrowRight: 'RIGHT', Quote: 'APOSTROPHE', Backquote: 'QUOTELEFT', CapsLock: 'CAPSLOCK', Delete: 'DELETE', Insert: 'INSERT', Home: 'HOME', End: 'END', PageUp: 'PAGEUP', PageDown: 'PAGEDOWN', ContextMenu: 'MENU' };
// web standard-mapping button -> Godot JoyButton name (LT / RT are trigger axes in Godot, buttons 6 / 7 here)
const PAD_NAMES: Record<number, string> = { 0: 'A / CROSS', 1: 'B / CIRCLE', 2: 'X / SQUARE', 3: 'Y / TRIANGLE', 4: 'LB / L1', 5: 'RB / R1', 6: 'LT / L2', 7: 'RT / R2', 8: 'BACK', 9: 'START', 10: 'L3', 11: 'R3', 12: 'D-PAD UP', 13: 'D-PAD DOWN', 14: 'D-PAD LEFT', 15: 'D-PAD RIGHT' };
const GODOT_MOUSE: Record<number, number> = { 3: 8, 4: 9 };
/** InputDefaults.describe */
export function describeBind(b: Bind | undefined): string {
  if (!b) return '—';
  if (b.k) { const k = b.k; if (KEY_NAMES[k]) return KEY_NAMES[k]; let m = /^Key([A-Z])$/.exec(k); if (m) return m[1]; m = /^Digit(\d)$/.exec(k); if (m) return m[1]; m = /^Numpad(.+)$/.exec(k); if (m) return 'KP ' + m[1].toUpperCase(); return k.toUpperCase(); }
  if (b.m !== undefined) return b.m === 0 ? 'LEFT CLICK' : b.m === 2 ? 'RIGHT CLICK' : b.m === 1 ? 'MIDDLE CLICK' : `MOUSE ${GODOT_MOUSE[b.m] ?? b.m + 1}`;
  if (b.b !== undefined) return PAD_NAMES[b.b] ?? `PAD ${b.b}`;
  if (b.a) { const [ax, v] = b.a; if (ax === 0) return 'LEFT STICK ' + (v > 0 ? 'RIGHT' : 'LEFT'); if (ax === 1) return 'LEFT STICK ' + (v > 0 ? 'DOWN' : 'UP'); return `AXIS ${ax}`; }
  return '—';
}
const BIND_KEY = (p: number) => `gm_bindings_p${p}`;
const clone = (d: Record<string, Bind[]>) => JSON.parse(JSON.stringify(d)) as Record<string, Bind[]>;

class InputConfigImpl {
  gameplayEnabled = true;
  keys = new Set<string>(); mouse = new Set<number>();
  private edges = new Map<string, number>(); // action -> press counter (keyboard / mouse events)
  private seen: Record<'phys' | 'proc', Map<string, number>> = { phys: new Map(), proc: new Map() };
  private justNow: Record<'phys' | 'proc', Set<string>> = { phys: new Set(), proc: new Set() };
  private padDown = new Set<string>(); padConnected = false;
  private bindsByKey = new Map<string, string[]>(); private bindsByMouse = new Map<number, string[]>();
  ctx: 'phys' | 'proc' = 'proc';
  attached = false; playerIndex = 0;
  binds: Record<string, Bind[]> = clone(DEFAULTS);
  private listeners: (() => void)[] = [];
  constructor() { this.loadOverrides(); this.reindex(); }
  private reindex() {
    this.bindsByKey.clear(); this.bindsByMouse.clear();
    for (const [a, list] of Object.entries(this.binds)) for (const b of list) {
      if (b.k) this.bindsByKey.set(b.k, [...(this.bindsByKey.get(b.k) ?? []), a]);
      if (b.m !== undefined) this.bindsByMouse.set(b.m, [...(this.bindsByMouse.get(b.m) ?? []), a]);
    }
    for (const f of this.listeners) f();
  }
  onBindingsChanged(f: () => void) { this.listeners.push(f); return () => { this.listeners = this.listeners.filter((x) => x !== f); }; }
  eventsFor(a: string): Bind[] { return this.binds[a] ?? []; }
  /** InputConfig.replace_event: index < 0 appends */
  replaceEvent(a: string, index: number, b: Bind) { const l = [...(this.binds[a] ?? [])]; if (index < 0 || index >= l.length) l.push(b); else l[index] = b; this.binds[a] = l; this.reindex(); }
  saveOverrides() { const o: Record<string, Bind[]> = {}; for (const [a] of REBINDABLE) o[a] = this.binds[a] ?? []; try { localStorage.setItem(BIND_KEY(this.playerIndex), JSON.stringify(o)); } catch { /* */ } }
  loadOverrides(): boolean {
    let o: Record<string, Bind[]> | null = null; try { o = JSON.parse(localStorage.getItem(BIND_KEY(this.playerIndex)) ?? 'null'); } catch { o = null; }
    if (!o) return false; for (const [a] of REBINDABLE) if (Array.isArray(o[a])) this.binds[a] = o[a]; this.reindex(); return true;
  }
  resetOverrides() { this.binds = clone(DEFAULTS); try { localStorage.removeItem(BIND_KEY(this.playerIndex)); } catch { /* */ } this.reindex(); }
  /** consume pending edges (scene change: presses made in the previous scene don't leak into this one) */
  flush() { this.snapshot('phys'); this.snapshot('proc'); }
  attach(canvas: HTMLElement) {
    if (this.attached) return; this.attached = true;
    window.addEventListener('keydown', (e) => {
      if (['Space', 'Tab', 'ShiftLeft', 'ArrowUp', 'ArrowDown'].includes(e.code) && (window as any).__gdActive) e.preventDefault();
      if (e.repeat) return; const c = normCode(e.code); this.keys.add(c); for (const a of this.bindsByKey.get(c) ?? []) this.bump(a);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(normCode(e.code)));
    window.addEventListener('blur', () => { this.keys.clear(); this.mouse.clear(); });
    canvas.addEventListener('mousedown', (e) => { this.mouse.add(e.button); for (const a of this.bindsByMouse.get(e.button) ?? []) this.bump(a); if (e.button === 1) e.preventDefault(); });
    window.addEventListener('mouseup', (e) => this.mouse.delete(e.button));
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  private bump(a: string) { this.edges.set(a, (this.edges.get(a) ?? 0) + 1); }
  /** Poll the pad and compute this tick's just-pressed set for one consumer (physics tick or process frame). */
  snapshot(which: 'phys' | 'proc') {
    this.pollPad();
    const js = this.justNow[which]; js.clear(); const seen = this.seen[which];
    for (const [a, n] of this.edges) { if ((seen.get(a) ?? 0) !== n) { js.add(a); seen.set(a, n); } }
  }
  private pollPad() {
    const pads = (navigator.getGamepads?.() ?? []).filter(Boolean) as Gamepad[];
    this.padConnected = pads.length > 0;
    const now = new Set<string>();
    for (const p of pads) for (const [a, list] of Object.entries(this.binds)) for (const b of list) {
      if (b.b !== undefined && p.buttons[b.b] && (p.buttons[b.b].pressed || p.buttons[b.b].value > deadzoneFor(a))) now.add(a);
      if (b.a && p.axes[b.a[0]] !== undefined && p.axes[b.a[0]] * b.a[1] > deadzoneFor(a)) now.add(a);
    }
    for (const a of now) if (!this.padDown.has(a)) this.bump(a);
    this.padDown = now; this.padState = pads;
  }
  private padState: Gamepad[] = [];
  /** raw strength 0..1 of an action (Input.get_action_strength with its deadzone) */
  strength(a: string): number {
    if (!this.gameplayEnabled) return 0;
    let s = this.virtual.has(a) ? 1 : 0;
    for (const b of this.binds[a] ?? []) {
      if (b.k && this.keys.has(b.k)) s = 1;
      if (b.m !== undefined && this.mouse.has(b.m)) s = 1;
      for (const p of this.padState) {
        if (b.b !== undefined && p.buttons[b.b]) { const v = p.buttons[b.b].pressed ? Math.max(p.buttons[b.b].value, 1) : p.buttons[b.b].value; if (v > deadzoneFor(a)) s = Math.max(s, Math.min(1, v)); }
        if (b.a && p.axes[b.a[0]] !== undefined) { const v = p.axes[b.a[0]] * b.a[1]; const dz = deadzoneFor(a); if (v > dz) s = Math.max(s, (v - dz) / (1 - dz)); }
      }
    }
    return s;
  }
  held(a: string) { return this.gameplayEnabled && this.strength(a) > 0; }
  pressed(a: string) { return this.gameplayEnabled && this.justNow[this.ctx].has(a); }
  /** pressed regardless of gameplay gating (menus) */
  pressedAny(a: string) { return this.justNow[this.ctx].has(a); }
  axis(neg: string, pos: string) { return this.strength(pos) - this.strength(neg); }
  /** Input.get_vector(move_left, move_right, move_back, move_forward).limit_length(1) */
  moveVector(): THREE.Vector2 { if (!this.gameplayEnabled) return new THREE.Vector2(); const v = new THREE.Vector2(this.axis('move_left', 'move_right'), this.axis('move_back', 'move_forward')); if (v.length() > 1) v.normalize(); return v; }
  heldOnGamepad(a: string) { for (const b of this.binds[a] ?? []) if (b.b !== undefined) for (const p of this.padState) if (p.buttons[b.b]?.pressed) return true; return false; }
  /** test hook: synthesize a press (counts as a key event) */
  tap(a: string) { this.bump(a); }
  /** Input.action_press / action_release (Dock Contracts touch buttons): held until released */
  private virtual = new Set<string>();
  actionPress(a: string) { if (!this.virtual.has(a)) { this.virtual.add(a); this.bump(a); } }
  actionRelease(a: string) { this.virtual.delete(a); }
}
export const InputConfig = new InputConfigImpl();

// ---------------------------------------------------------------- Smooth (scripts/util/smooth.gd)
export const Smooth = {
  damp(current: number, target: number, velocity: number, smoothTime: number, dt: number): [number, number] {
    const st = Math.max(0.0001, smoothTime), omega = 2 / st, x = omega * dt;
    const e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    const change = current - target, temp = (velocity + omega * change) * dt;
    let nv = (velocity - omega * temp) * e; let out = target + (change + temp) * e;
    if ((target - current > 0) === (out > target)) { out = target; nv = (out - target) / Math.max(dt, 0.0001); }
    return [out, nv];
  },
  dampAngle(current: number, target: number, velocity: number, st: number, dt: number): [number, number] { return Smooth.damp(current, current + wrapf(target - current, -Math.PI, Math.PI), velocity, st, dt); },
  dampV3(cur: THREE.Vector3, target: THREE.Vector3, vel: THREE.Vector3, st: number, dt: number) {
    const x = Smooth.damp(cur.x, target.x, vel.x, st, dt), y = Smooth.damp(cur.y, target.y, vel.y, st, dt), z = Smooth.damp(cur.z, target.z, vel.z, st, dt);
    return [new THREE.Vector3(x[0], y[0], z[0]), new THREE.Vector3(x[1], y[1], z[1])];
  },
};

// ---------------------------------------------------------------- DamageInfo / Health
export enum Team { FAMILY, HOSTILE }
export enum Role { HERO, ALLY, GRUNT, BOSS }
export class DamageInfo {
  amount = 0; source: Fighter | null = null; kind = ''; origin = new THREE.Vector3(); knockDir = new THREE.Vector3();
  knockForce = 0; knockUp = 0; stun = 0; shove = false; aiFinisher = false; unblockable = false;
  static make(amount: number, source: Fighter | null, kind: string) { const d = new DamageInfo(); d.amount = amount; d.source = source; d.kind = kind; if (source) d.origin.copy(source.pos); return d; }
}

/** Health.take_damage is the ONE reporter; amount is the HP actually removed (Godot MomsChaosMeter.report_damage) */
export interface MatchHooks { reportFamilyDamage(victim: Health, applied: number): void }
export const Hooks: MatchHooks = { reportFamilyDamage: () => {} };

export class Health {
  team = Team.HOSTILE; displayName = ''; maxHp = 100; downInsteadOfDie = false; downedRecoverSeconds = 8; recoverFraction = 0.25;
  minHpFraction = 0; deactivateAfterDeath = 1.5; invulnerable = false; incomingMultiplier = 1;
  modifier: ((d: DamageInfo) => number) | null = null;
  current = -1; isDown = false; isDead = false; lastHitAmount = 0; lastHitTime = -99; heatedUntil = 0; private downAt = 0;
  onDamaged: ((d: DamageInfo, applied: number) => void)[] = []; onDown: (() => void)[] = []; onRevived: (() => void)[] = []; onDied: (() => void)[] = [];
  constructor(public body: Fighter) {}
  ready() { if (this.current < 0) this.current = this.maxHp; }
  normalized() { return this.maxHp > 0 ? clamp(this.current / this.maxHp, 0, 1) : 0; }
  isAlive() { return !this.isDown && !this.isDead && this.body.inTree && this.body.visible; }
  isHeated() { return GameFlow.now < this.heatedUntil; }
  downedTimeLeft() { return this.isDown ? Math.max(0, this.downedRecoverSeconds - (GameFlow.now - this.downAt)) : 0; }
  takeDamage(d: DamageInfo): number {
    if (this.isDead || this.isDown || this.invulnerable || d.amount <= 0) return 0;
    let mult = this.incomingMultiplier * (this.isHeated() ? 1.5 : 1);
    if (this.modifier) mult *= this.modifier(d);
    const amount = d.amount * mult, floor = this.maxHp * this.minHpFraction, before = this.current;
    this.current = Math.max(floor, this.current - amount);
    const applied = before - this.current;
    this.lastHitAmount = amount; this.lastHitTime = GameFlow.now;
    if (this.team === Team.FAMILY && applied > 0) Hooks.reportFamilyDamage(this, applied);
    for (const f of this.onDamaged) f(d, applied);
    SignalBus.emit('fighter_damaged', this, d, applied);
    if (amount > 0) {
      const b = this.body;
      let dir = d.knockDir.lengthSq() > 0.0001 ? flat(d.knockDir).normalize() : flat(b.pos.clone().sub(d.origin)).normalize();
      if (dir.lengthSq() < 0.0001) dir = fwdOfYaw(b.yaw).negate(); // basis.z
      const kv = dir.clone().multiplyScalar(d.knockForce).add(new THREE.Vector3(0, d.knockUp, 0));
      b.flashHit();
      if (kv.lengthSq() > 0.01 || d.stun > 0) b.applyKnockback(kv, d.stun, d.shove);
      else if (d.shove) b.markShoved(dir, 0.8);
    }
    if (this.current <= 0) { if (this.downInsteadOfDie) this.goDown(); else this.die(); }
    return applied;
  }
  setMax(v: number) { this.maxHp = Math.max(1, v); this.current = this.maxHp; }
  heal(a: number) { if (this.isDead || this.isDown || a <= 0) return; this.current = Math.min(this.maxHp, this.current + a); }
  revive(fraction: number) { if (!this.isDown) return; this.isDown = false; this.current = Math.max(1, this.maxHp * fraction); for (const f of this.onRevived) f(); SignalBus.emit('fighter_revived', this); }
  removeFromMatch() { if (this.isDead) return; this.isDead = true; this.current = 0; for (const f of this.onDied) f(); SignalBus.emit('fighter_died', this); }
  private goDown() { if (this.isDown) return; this.isDown = true; this.current = 0; this.downAt = GameFlow.now; for (const f of this.onDown) f(); SignalBus.emit('fighter_downed', this); }
  private die() {
    if (this.isDead) return; this.isDead = true; this.current = 0; for (const f of this.onDied) f(); SignalBus.emit('fighter_died', this);
    if (this.deactivateAfterDeath >= 0) Timers.after(this.deactivateAfterDeath, () => { this.body.visible = false; this.body.processing = false; this.body.layer = 0; });
  }
  process() { if (this.isDown && GameFlow.now - this.downAt >= this.downedRecoverSeconds) this.revive(this.recoverFraction); }
  onHazard(amount: number, source: string) { const d = new DamageInfo(); d.amount = amount; d.kind = source; d.origin.copy(this.body.pos); this.takeDamage(d); }
  onFellInHarbor() { const d = new DamageInfo(); d.amount = this.maxHp * 0.1; d.kind = 'harbor_fall'; d.origin.copy(this.body.pos); d.unblockable = true; this.takeDamage(d); }
  onCheckedIntoBreakable(mult: number) {
    if (mult <= 1 || GameFlow.now - this.lastHitTime > 1.5 || this.lastHitAmount <= 0) return;
    const d = new DamageInfo(); d.amount = this.lastHitAmount * (mult - 1); d.kind = 'breakable_bonus'; d.origin.copy(this.body.pos); d.unblockable = true; this.takeDamage(d);
  }
}

// ---------------------------------------------------------------- FighterBody (CharacterBody3D + knockback / stun / shove / pin / flash)
export interface WorldLike {
  col: CollisionWorld;
  bodyScript(b: { userData: Record<string, any> } | null): any;
}
export abstract class Fighter {
  name = ''; role = Role.GRUNT; isKailee = false;
  pos = new THREE.Vector3(); yaw = 0; velocity = new THREE.Vector3();
  inTree = true; visible = true; processing = true; layer: number = LAYER.FIGHTERS; mask: number = LAYER.WORLD | LAYER.PROPS | LAYER.BREAKABLES;
  capsule: Capsule = { radius: 0.4, height: 1.8 };
  floorSnap = 0.25; floorMaxAngle = THREE.MathUtils.degToRad(45);
  onFloor = false; onWall = false; onCeiling = false; collisions: SlideCollision[] = [];
  health: Health;
  knockbackScale = 0.6; groundFriction = 22; stunChainGrace = 0.35; knockbackGravity = -25;
  hitFlashSeconds = 0.12; hitFlashColor = gcol(1, 0.92, 0.85);
  stunUntil = 0; inKnockback = false; pinned = false; pinnedBy: Fighter | null = null; shovedUntil = 0; shoveDir = new THREE.Vector3();
  kbVelocity = new THREE.Vector3(); kbTime = 0; kbOverWater = false; pinOffset = new THREE.Vector3();
  flashLeft = 0;
  /** visual hooks (set by the rig): flash amount 0..1 */
  setFlash: (v: number, c: THREE.Color) => void = () => {};
  animator: import('./anim').FighterAnimator | null = null;
  constructor(public world: WorldLike) { this.health = new Health(this); }
  isFamily() { return this.role === Role.HERO || this.role === Role.ALLY; }
  isStunned() { return GameFlow.now < this.stunUntil || this.pinned; }
  stunLeft() { return Math.max(0, this.stunUntil - GameFlow.now); }
  isShovedNow() { return GameFlow.now < this.shovedUntil; }
  markShoved(dir: THREE.Vector3, seconds = 0.8) { this.shoveDir.copy(flat(dir)); this.shovedUntil = GameFlow.now + seconds; }
  stun(seconds: number) { const now = GameFlow.now; if (now >= this.stunUntil && now - this.stunUntil < this.stunChainGrace) seconds *= 0.5; this.stunUntil = Math.max(this.stunUntil, now + seconds); }
  applyKnockback(v: THREE.Vector3, stunSeconds: number, shove: boolean) {
    if (stunSeconds > 0) this.stun(stunSeconds);
    const vel = v.clone().multiplyScalar(this.knockbackScale);
    if (shove) this.markShoved(vel, 0.8);
    if (this.pinned || vel.lengthSq() < 0.05) return;
    this.receiveKnockbackVelocity(vel);
  }
  receiveKnockbackVelocity(vel: THREE.Vector3) { this.launch(vel); }
  launch(vel: THREE.Vector3) { this.inKnockback = true; this.kbVelocity.copy(vel); this.kbTime = 0; this.kbOverWater = false; }
  forward() { return fwdOfYaw(this.yaw); }
  /** CharacterBody3D.move_and_slide with this.velocity */
  moveAndSlide(dt: number) {
    const was = this.onFloor;
    const r = moveAndSlide(this.world.col, this.pos, this.velocity, dt, this.capsule, { floorSnap: this.floorSnap, floorMaxAngle: this.floorMaxAngle, mask: this.mask }, was);
    this.onFloor = r.onFloor; this.onWall = r.onWall; this.onCeiling = r.onCeiling; this.collisions = r.collisions;
    return r;
  }
  colliderScript(c: SlideCollision) { return this.world.bodyScript(c.body); }
  tickKnockback(dt: number): boolean {
    if (!this.inKnockback) return false;
    this.kbTime += dt;
    let h = new THREE.Vector3(this.kbVelocity.x, 0, this.kbVelocity.z);
    this.kbVelocity.y += this.knockbackGravity * dt;
    this.velocity.set(h.x, this.kbVelocity.y, h.z);
    this.moveAndSlide(dt);
    for (const c of this.collisions) {
      const s = this.colliderScript(c);
      if (s && s.kind === 'breakable') { if (this.isShovedNow()) s.receiveCheckedFighter(this); else s.hit(); h.multiplyScalar(0.6); }
      else if (s && s.kind === 'jersey_barrier' && this.isShovedNow()) { s.reportWallSlam(this); this.stun(1.2); h.set(0, 0, 0); }
      else if (Math.abs(c.normal.y) < 0.5) { const n = flat(c.normal).normalize(); h = h.sub(n.clone().multiplyScalar(h.dot(n))).multiplyScalar(0.5); }
    }
    const grounded = this.onFloor && this.kbVelocity.y <= 0 && this.pos.y > -0.25;
    if (grounded) { this.kbVelocity.y = 0; const l = h.length(), nl = moveToward(l, 0, this.groundFriction * dt); h.setLength(l > 0 ? nl : 0); }
    this.kbVelocity.x = h.x; this.kbVelocity.z = h.z;
    if (this.pos.y < -0.5) this.kbOverWater = true;
    if (this.pos.y < -14 || (grounded && h.lengthSq() < 0.2 && this.kbTime > 0.12) || this.kbTime > 6) { this.inKnockback = false; this.velocity.set(0, 0, 0); }
    return true;
  }
  pin(holder: Fighter, off: THREE.Vector3) { this.inKnockback = false; this.pinned = true; this.pinnedBy = holder; this.pinOffset.copy(off); }
  release(v: THREE.Vector3) { if (!this.pinned) return; this.pinned = false; this.pinnedBy = null; if (v.lengthSq() > 0.05) this.applyKnockback(v, 0.4, false); }
  tickPin() {
    if (!this.pinned) return false; const h = this.pinnedBy; if (!h || !h.inTree) { this.release(new THREE.Vector3()); return false; }
    // pinned_by.global_transform * pin_offset, at the holder's height, facing the holder
    const o = this.pinOffset, c = Math.cos(h.yaw), s = Math.sin(h.yaw);
    this.pos.set(h.pos.x + c * o.x + s * o.z, h.pos.y, h.pos.z - s * o.x + c * o.z);
    const face = flat(h.pos.clone().sub(this.pos)); if (face.lengthSq() > 0.0001) this.yaw = yawFor(face.normalize());
    return true;
  }
  teleport(to: THREE.Vector3, yaw: number) { this.inKnockback = false; this.velocity.set(0, 0, 0); this.pos.copy(to); this.yaw = yaw; }
  flashHit() { this.flashLeft = this.hitFlashSeconds; this.setFlash(1, this.hitFlashColor); }
  tickFlash(dt: number) { if (this.flashLeft <= 0) return; this.flashLeft -= dt; this.setFlash(clamp(this.flashLeft / Math.max(0.001, this.hitFlashSeconds), 0, 1), this.hitFlashColor); if (this.flashLeft <= 0) this.setFlash(0, this.hitFlashColor); }
  abstract physics(dt: number): void;
  abstract process(dt: number): void;
}

// ---------------------------------------------------------------- CombatQuery
export interface StrikeTarget { kind: 'breakable'; hit(): void; overlapsSphere(c: THREE.Vector3, r: number): boolean }
export interface MistLike { pos: THREE.Vector3; radius: number; slow: number }
export const Registry = { fighters: [] as Fighter[], breakables: [] as StrikeTarget[], mists: [] as MistLike[] };
/** MistCloud.slow_factor_at: speed multiplier at p (1 = no mist). Hostiles ignore mist. */
export function mistSlowAt(p: THREE.Vector3, family: boolean) {
  if (!family) return 1;
  for (const c of Registry.mists) { const dx = p.x - c.pos.x, dz = p.z - c.pos.z; if (dx * dx + dz * dz <= c.radius * c.radius) return c.slow; }
  return 1;
}
/** distance from point to the fighter's capsule axis (origin at the feet) minus the capsule radius */
function capsuleSphere(f: Fighter, c: THREE.Vector3, r: number) {
  const half = Math.max(0, f.capsule.height / 2 - f.capsule.radius); const cy = f.pos.y + f.capsule.height / 2;
  const y = clamp(c.y, cy - half, cy + half); const dx = c.x - f.pos.x, dy = c.y - y, dz = c.z - f.pos.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) <= r + f.capsule.radius;
}
export const CombatQuery = {
  allHealth(): Health[] { return Registry.fighters.filter((f) => f.inTree).map((f) => f.health); },
  strike(attacker: Fighter | null, attackerTeam: Team, center: THREE.Vector3, radius: number, info: DamageInfo, hitsOut: Health[] = [], exclude: Health[] = [], hitBreakables = true, hitBothTeams = false): number {
    let count = 0;
    if (hitBreakables) for (const b of Registry.breakables) if (b.overlapsSphere(center, radius)) b.hit();
    for (const f of Registry.fighters) {
      if (!f.inTree || !(f.layer & LAYER.FIGHTERS) || !capsuleSphere(f, center, radius)) continue;
      const h = f.health; if (!h.isAlive()) continue;
      if (!hitBothTeams && h.team === attackerTeam) continue;
      if (info.source && f === info.source) continue;
      if (exclude.includes(h)) continue;
      h.takeDamage(info); count++; hitsOut.push(h); exclude.push(h);
    }
    void attacker; return count;
  },
  nearestEnemy(myTeam: Team, from: THREE.Vector3, maxRange: number): Health | null {
    let best: Health | null = null, bd = maxRange * maxRange;
    for (const h of CombatQuery.allHealth()) { if (h.team === myTeam || !h.isAlive()) continue; const d = h.body.pos.distanceToSquared(from); if (d < bd) { bd = d; best = h; } }
    return best;
  },
  countEnemies(myTeam: Team, from: THREE.Vector3, r: number) { let c = 0; for (const h of CombatQuery.allHealth()) if (h.team !== myTeam && h.isAlive() && h.body.pos.distanceToSquared(from) <= r * r) c++; return c; },
};
