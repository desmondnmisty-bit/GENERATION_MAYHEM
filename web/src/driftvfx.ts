// Port of Godot scripts/fx/drift_vfx_controller.gd + scenes/fx/drift_vfx_controller.tscn (power-slide / derby-whip feedback),
// incl. the skid SFX pass (21ed1ef): one slip-driven loop (gm_skid_loop) + hard-brake chirp (gm_skid_chirp), SFX bus, no stacked loops.
// Sparks: 2 x 48 / 0.25 s (=192/s per wheel at full intensity), cone 28 deg about (0,0.35,1)[Godot +Z = backward], 4.5..8.5 m/s, gravity -16.
import * as THREE from 'three';
import { sfx } from './audio';
import type { Particles } from './fx';
import type { SkateState } from './skate';

export const DRIFT_VFX = {
  contact_height: 0.03, default_half_track: 0.39, max_slip_speed: 12.0, spark_energy: 2.2, min_amount_ratio: 0.15,
  slip_threshold: 0.28, hard_brake_speed: 6.0,
  screech_db_min: -22.0, screech_db_max: -4.0, screech_pitch_min: 0.85, screech_pitch_max: 1.25, pitch_jitter: 0.05,
  screech_fade_in_seconds: 0.08, screech_fade_seconds: 0.12, skid_smooth: 8.0, chirp_db: -8.0,
  whip_pitch_jitter: 0.05, whip_fov_kick: 6.5, whip_fov_recover_rate: 12.0, whip_shake_meters: 0.14, whip_shake_seconds: 0.18,
  spark_amount: 48, spark_lifetime: 0.25, spark_vmin: 4.5, spark_vmax: 8.5, spark_gravity: -16, spark_spread_deg: 28, spark_size: 0.1,
};
const BUILDING = new THREE.Color(0xff2d92), CHARGED = new THREE.Color(0x3aedff);

function moveToward(a: number, b: number, d: number) { return Math.abs(b - a) <= d ? b : a + Math.sign(b - a) * d; }
/** |lateral| / planar speed in 0..1; zero when nearly stopped. */
export function slipRatio(lateral: number, planar: number) { const sp = Math.abs(planar); return sp < 0.05 ? 0 : Math.min(1, Math.max(0, Math.abs(lateral) / sp)); }
/** Target 0..1 skid intensity from slip and / or a hard brake (Godot DriftVFXController.skid_intensity). */
export function skidIntensity(slip: number, thr: number, braking: boolean, planar: number, hardBrake: number) {
  let fromSlip = 0; const span = Math.max(1 - thr, 0.001);
  if (slip > thr) fromSlip = Math.min(1, Math.max(0, (slip - thr) / span));
  let fromBrake = 0;
  if (braking && planar >= hardBrake) fromBrake = Math.min(1, Math.max(0.35, (planar - hardBrake) / 9.0));
  return Math.max(fromSlip, fromBrake);
}

export class DriftVfx {
  screechStartCount = 0; whipFxCount = 0; chirpCount = 0;
  fovKick = 0; shakeLeft = 0;
  sparkColor = BUILDING.clone();
  /** last skid target / smoothed intensity / applied dB (probes for the headless tests) */
  skidTarget = 0; smoothed = 0; skidDb = -60;
  private emitting = false; private jitter = 1; private acc = [0, 0];
  private fading = false; private fadeT = 0; private fadeFrom = 0; private wasHardBraking = false;
  private halfTrack = DRIFT_VFX.default_half_track; private trackZ = 0;
  private _d = DRIFT_VFX;
  constructor(private particles: Particles) {}

  /** DriftVFXController._on_rig_hung: spark emitters at the measured wheel contact patches (root-local, web +Z forward). */
  setTrack(halfTrack: number, z: number) { this.halfTrack = halfTrack; this.trackZ = z; }
  /** Sparks start with the drift; the loop is started from update() so slip / brake share one start path. */
  onDriftStarted(_camDist: number) { this.sparkColor.copy(BUILDING); this.emitting = true; }
  onDriftEnded() { this.emitting = false; }
  onWhip(camDist: number) {
    const d = this._d;
    this.whipFxCount++;
    sfx.whip(1 + (Math.random() * 2 - 1) * d.whip_pitch_jitter, camDist);
    this.fovKick = d.whip_fov_kick; this.shakeLeft = d.whip_shake_seconds;
  }
  reset() { this.emitting = false; this.fovKick = 0; this.shakeLeft = 0; this.fading = false; this.smoothed = 0; this.skidTarget = 0; this.wasHardBraking = false; sfx.screechStop(0); }

  /** h/v frustum jitter in meters (Camera3D.h_offset / v_offset), written into `out`. */
  shakeOffset(out: { x: number; y: number }) {
    if (this.shakeLeft > 0) { const amp = this._d.whip_shake_meters * (this.shakeLeft / this._d.whip_shake_seconds); out.x = (Math.random() * 2 - 1) * amp; out.y = (Math.random() * 2 - 1) * amp; }
    else { out.x = 0; out.y = 0; }
  }

  update(dt: number, sk: SkateState, pos: THREE.Vector3, y: number, heading: number, camDist: number, grounded = true, planar = Math.hypot(sk.forwardSpeed, sk.lateralSpeed)) {
    const d = this._d;
    if (this.shakeLeft > 0) this.shakeLeft = Math.max(0, this.shakeLeft - dt);
    this.fovKick = this.fovKick > 0 ? Math.max(0, this.fovKick - d.whip_fov_recover_rate * dt) : 0;
    // ---- skid target (Godot _process) ----
    let target = 0;
    if (grounded) {
      target = skidIntensity(slipRatio(sk.lateralSpeed, planar), d.slip_threshold, sk.braking, planar, d.hard_brake_speed);
      if (sk.isDrifting) target = Math.max(target, Math.min(1, Math.max(d.min_amount_ratio, Math.abs(sk.lateralSpeed) / Math.max(d.max_slip_speed, 0.01))));
      const hard = sk.braking && planar >= d.hard_brake_speed;
      if (hard && !this.wasHardBraking) { this.chirpCount++; sfx.skidChirp(1 + (Math.random() * 2 - 1) * d.pitch_jitter, d.chirp_db, camDist); }
      this.wasHardBraking = hard;
    } else this.wasHardBraking = false;
    this.skidTarget = target;
    this.tickSkid(dt, target, camDist);
    if (!(sk.isDrifting && this.emitting)) return;
    const intensity = Math.max(target, d.min_amount_ratio); // GPUParticles3D.amount_ratio
    this.sparkColor.copy(sk.driftCharged ? CHARGED : BUILDING);
    const fx = Math.sin(heading), fz = Math.cos(heading), rx = -fz, rz = fx; // forward / right (web frame)
    const rate = (d.spark_amount / d.spark_lifetime) * intensity;
    const col = new THREE.Color().copy(this.sparkColor).multiplyScalar(d.spark_energy);
    for (let w = 0; w < 2; w++) {
      this.acc[w] += rate * dt;
      const n = Math.floor(this.acc[w]); this.acc[w] -= n;
      const side = w === 0 ? -1 : 1; // Godot x = -half_track is the left wheel, +x the right
      for (let i = 0; i < n; i++) {
        const sp = d.spark_vmin + Math.random() * (d.spark_vmax - d.spark_vmin);
        // local direction (0, 0.35, 1) with 28 deg spread; local +Z is backward
        const ang = (Math.random() * 2 - 1) * THREE.MathUtils.degToRad(d.spark_spread_deg), az = Math.random() * Math.PI * 2;
        let dx = Math.sin(ang) * Math.cos(az), dy = 0.35 + Math.sin(ang) * Math.sin(az), dz = 1;
        const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
        // local (x right, y up, z back) -> world
        const wx = rx * dx - fx * dz, wz = rz * dx - fz * dz;
        const p = new THREE.Vector3(pos.x + rx * side * this.halfTrack + fx * this.trackZ, y + d.contact_height, pos.z + rz * side * this.halfTrack + fz * this.trackZ);
        const dt0 = Math.random() * dt; // spread spawns across the frame
        p.x += wx * sp * dt0; p.z += wz * sp * dt0;
        this.particles.emit(p, new THREE.Vector3(wx * sp, dy * sp, wz * sp), col, d.spark_size * (0.6 + Math.random() * 0.6), d.spark_lifetime * (0.9 + Math.random() * 0.2), d.spark_gravity, 0);
      }
    }
  }

  /** Godot _tick_skid: one loop, fade-in 0.08 s up / skid_smooth 8 down, -60 dB fade over 0.12 s when the target drops to 0. */
  private tickSkid(dt: number, target: number, camDist: number) {
    const d = this._d;
    if (target > 0) {
      this.startLoop(camDist);
      const rate = this.smoothed < target ? 1 / Math.max(d.screech_fade_in_seconds, 0.001) : Math.max(d.skid_smooth, 0.01);
      this.smoothed = moveToward(this.smoothed, target, rate * dt);
      const k = Math.min(1, Math.max(0, this.smoothed));
      this.skidDb = d.screech_db_min + (d.screech_db_max - d.screech_db_min) * k;
      sfx.screechSet(this.skidDb, (d.screech_pitch_min + (d.screech_pitch_max - d.screech_pitch_min) * k) * this.jitter, camDist);
      return;
    }
    this.smoothed = 0;
    if (sfx.screeching && !this.fading) { this.fading = true; this.fadeT = 0; this.fadeFrom = this.skidDb; }
    if (this.fading && sfx.screeching) {
      this.fadeT += dt;
      const k = Math.min(1, Math.max(0, this.fadeT / Math.max(d.screech_fade_seconds, 0.001)));
      this.skidDb = this.fadeFrom + (-60 - this.fadeFrom) * k;
      sfx.screechSet(this.skidDb, null, camDist);
      if (k >= 1) { sfx.screechStop(0); this.fading = false; }
    }
  }
  private startLoop(camDist: number) {
    const d = this._d;
    if (sfx.screeching) { if (this.fading) this.fading = false; return; }
    if (!sfx.screechReady) { sfx.preloadDrift(); return; }
    this.fading = false;
    this.jitter = 1 + (Math.random() * 2 - 1) * d.pitch_jitter;
    this.smoothed = 0; this.skidDb = d.screech_db_min;
    sfx.screechStart(d.screech_db_min, d.screech_pitch_min * this.jitter, camDist);
    this.screechStartCount++;
  }
}
