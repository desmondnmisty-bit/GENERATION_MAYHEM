// AudioManager (scripts/autoload/audio_manager.gd) on WebAudio with the shipped Godot WAVs (public/gd/audio):
// three looped music beds per arena crossfaded on a 0.25 s poll (calm / combat / threat, -4 dB, 1.2 s), 12 SFX voices at
// 0.9, hit SFX throttled to 40 ms, rolling loop sfx_skate (weight = speed * 0.8 grounded, pitch 0.6 + 0.6 * speed),
// land / hop / brake. Godot's Master bus is a plain 0 dB bus, so this graph goes straight to the destination.
import { sfx } from '../audio';
import { GameFlow, SignalBus, InputConfig, CombatQuery, Team, Timers, clamp, moveToward, dbToLinear } from './core';
import type { SkatePawn } from './pawn';

const MUSIC = ['calm', 'combat', 'threat'];
/** Dock Contracts slots (assets/audio/sfx/dock_contracts) and the restored clip each falls back to (payton_gatling_spinup never shipped) */
const SLOT_NAMES = ['brianna_pow', 'muzzle_whirlwind', 'payton_gatling_loop', 'punch_hit', 'sling_snap'];
const SLOT_FALLBACK: Record<string, string> = { payton_gatling_spinup: 'gatling', payton_gatling_loop: 'gatling', brianna_pow: 'hit', sling_snap: 'heavy', muzzle_whirlwind: 'whiff', punch_hit: 'punch' };
const SFX_NAMES = ['bang', 'blade', 'brake', 'casing', 'clang', 'gatling', 'gauntlet', 'heavy', 'hit', 'hop', 'land', 'pistol', 'punch', 'skate', 'whiff'];

export class AudioManager {
  crossfade = 1.2; effectsVolume = 0.9; musicDb = -4; poll = 0.25; threatHp = 0.35; familyThreat = 0.25; combatRadius = 15;
  ctx: AudioContext | null = null; out!: GainNode; buffers = new Map<string, AudioBuffer>();
  music: { src: AudioBufferSourceNode | null; gain: GainNode }[] = []; weights = [0, 0, 0]; musicState = -1; wanted = 0; nextPoll = 0;
  rolling: { src: AudioBufferSourceNode | null; gain: GainNode } | null = null; rollingWeight = 0; grounded = false; nextHitMs = 0; nextBrake = 0;
  arena = ''; pawn: SkatePawn | null = null; voices = 0; played: string[] = [];
  private offs: (() => void)[] = [];
  constructor(public base = 'gd/audio/') {}
  /** loads the SFX once and the three music beds of each arena (MUSIC_DIR + arena + "_" + state + ".wav") */
  async load(arenas: string[] = ['dock']) {
    if (!this.ctx) { sfx.init(); this.ctx = sfx.ctx; if (!this.ctx) return; this.out = this.ctx.createGain(); this.out.gain.value = sfx.muted ? 0 : 1; this.out.connect(this.ctx.destination); }
    const get = async (key: string, url: string) => { if (this.buffers.has(key)) return; try { const r = await fetch(url); if (!r.ok) throw new Error(String(r.status)); this.buffers.set(key, await this.ctx!.decodeAudioData(await r.arrayBuffer())); } catch (e) { console.error('[GM audio] Missing restored clip ' + url, e); } };
    await Promise.all([...arenas.flatMap((a) => MUSIC.map((m) => get(`music_${a}_${m}`, `${this.base}music/${a}_${m}.wav`))), ...SFX_NAMES.map((n) => get(n, `${this.base}sfx/sfx_${n}.wav`)), ...SLOT_NAMES.map((n) => get('slot_' + n, this.base + 'dock_contracts/' + n + '.mp3'))]);
  }
  setMuted(m: boolean) { if (this.out) this.out.gain.value = m ? 0 : 1; }
  private loop(key: string) {
    const c = this.ctx!; const gain = c.createGain(); gain.gain.value = 0; gain.connect(this.out);
    const b = this.buffers.get(key); if (!b) return { src: null, gain };
    const src = c.createBufferSource(); src.buffer = b; src.loop = true; src.connect(gain); src.start(); return { src, gain };
  }
  enterArena(name: string, pawn: SkatePawn) {
    this.exitArena(); if (!this.ctx) return;
    this.arena = name; this.pawn = pawn; this.grounded = pawn.isGrounded; this.musicState = -1; this.nextPoll = 0; this.weights = [0, 0, 0];
    this.music = MUSIC.map((m) => this.loop(`music_${name}_${m}`)); this.rolling = this.loop('skate'); this.rollingWeight = 0;
    this.offs.push(SignalBus.on('sfx', (n: string, v = 1) => this.playSfx(n, v)), SignalBus.on('sfx_slot', (n: string, v = 1, p = 1) => { this.playSlot(n, v, p); }), SignalBus.on('sfx_slot_loop', (n: string, s: number, v = 1) => this.playSlotLoop(n, s, v)), SignalBus.on('fighter_damaged', (_h: unknown, _d: unknown, applied: number) => { if (applied > 0 && performance.now() >= this.nextHitMs) { this.nextHitMs = performance.now() + 40; this.playSfx('hit'); } }));
  }
  exitArena() {
    for (const m of this.music) { try { m.src?.stop(); } catch {} m.gain.disconnect(); }
    if (this.rolling) { try { this.rolling.src?.stop(); } catch {} this.rolling.gain.disconnect(); }
    this.music = []; this.rolling = null; this.arena = ''; this.pawn = null; this.musicState = -1;
    for (const o of this.offs) o(); this.offs = [];
  }
  playSfx(name: string, volume = 1) {
    if (!this.arena || !this.ctx) return; const b = this.buffers.get(name); if (!b) return;
    const c = this.ctx, src = c.createBufferSource(), g = c.createGain(); src.buffer = b; g.gain.value = Math.max(0.0001, volume * this.effectsVolume);
    src.connect(g); g.connect(this.out); src.start(); this.voices = (this.voices + 1) % 12;
    this.played.push(name); if (this.played.length > 60) this.played.shift();
  }
  /** Dock Contracts slot clip (falls back to the restored clip) at pitch */
  playSlot(slot: string, volume = 1, pitch = 1, loop = false) {
    if (!this.arena || !this.ctx) return null;
    const b = this.buffers.get('slot_' + slot) ?? this.buffers.get(SLOT_FALLBACK[slot] ?? 'hit'); if (!b) return null;
    const c = this.ctx, src = c.createBufferSource(), g = c.createGain(); src.buffer = b; src.loop = loop; src.playbackRate.value = pitch; g.gain.value = Math.max(0.0001, volume * this.effectsVolume);
    src.connect(g); g.connect(this.out); src.start(); this.voices = (this.voices + 1) % 12;
    this.played.push('slot:' + slot); if (this.played.length > 60) this.played.shift(); return src;
  }
  /** loop slot (Payton's gatling): plays for exactly seconds of game time, then stops */
  playSlotLoop(slot: string, seconds: number, volume = 1) { const src = this.playSlot(slot, volume, 1, true); if (src) Timers.after(seconds, () => { try { src.stop(); } catch {} }); }
  private chooseState() {
    const p = this.pawn; if (!p) return 0;
    if (p.health.normalized() < this.threatHp) return 2;
    const all = CombatQuery.allHealth();
    for (const h of all) if (h.team === Team.FAMILY && (h.isDown || h.normalized() < this.familyThreat)) return 2;
    for (const h of all) if (h.team !== Team.FAMILY && h.isAlive() && h.body.pos.distanceToSquared(p.pos) < this.combatRadius * this.combatRadius) return 1;
    return 0;
  }
  /** delta = real (unscaled) frame time, like Godot's PROCESS_MODE_ALWAYS autoload */
  process(delta: number) {
    if (!this.arena) return;
    const now = performance.now() / 1000;
    if (now >= this.nextPoll) { this.nextPoll = now + this.poll; this.wanted = this.chooseState(); if (this.wanted !== this.musicState) this.musicState = this.wanted; }
    const step = delta / Math.max(0.01, this.crossfade);
    for (let i = 0; i < 3; i++) { this.weights[i] = moveToward(this.weights[i], i === this.wanted ? 1 : 0, step); if (this.music[i]) this.music[i].gain.gain.value = Math.max(0.0001, this.weights[i]) * dbToLinear(this.musicDb); }
    const p = this.pawn; if (!p || !this.rolling) return;
    const speed = clamp(p.planarSpeed() / Math.max(1, p.maxSpeed()), 0, 1);
    this.rollingWeight = moveToward(this.rollingWeight, p.isGrounded ? speed * 0.8 : 0, delta * 3);
    this.rolling.gain.gain.value = Math.max(0.0001, this.rollingWeight); if (this.rolling.src) this.rolling.src.playbackRate.value = 0.6 + speed * 0.6;
    if (p.isGrounded && !this.grounded) this.playSfx('land');
    if (!p.isGrounded && this.grounded && p.verticalSpeed() > 0) this.playSfx('hop');
    this.grounded = p.isGrounded;
    if (speed > 0.15 && InputConfig.held('brake') && GameFlow.now >= this.nextBrake) { this.nextBrake = GameFlow.now + 0.5; this.playSfx('brake'); }
  }
}
