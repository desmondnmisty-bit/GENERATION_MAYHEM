// Port of Godot scripts/fx/drift_vfx_controller.gd + scenes/fx/drift_vfx_controller.tscn (power-slide / derby-whip feedback).
// Sparks: 2 x 48 / 0.25 s (=192/s per wheel at full intensity), cone 28 deg about (0,0.35,1)[Godot +Z = backward], 4.5..8.5 m/s, gravity -16.
import * as THREE from 'three';
import { sfx } from './audio';
import type { Particles } from './fx';
import type { SkateState } from './skate';

export const DRIFT_VFX = {
  contact_height: 0.03, default_half_track: 0.39, max_slip_speed: 12.0, spark_energy: 2.2, min_amount_ratio: 0.15,
  screech_db_min: -22.0, screech_db_max: -4.0, screech_pitch_min: 0.85, screech_pitch_max: 1.25, pitch_jitter: 0.05, screech_fade_seconds: 0.12,
  whip_pitch_jitter: 0.05, whip_fov_kick: 6.5, whip_fov_recover_rate: 12.0, whip_shake_meters: 0.14, whip_shake_seconds: 0.18,
  spark_amount: 48, spark_lifetime: 0.25, spark_vmin: 4.5, spark_vmax: 8.5, spark_gravity: -16, spark_spread_deg: 28, spark_size: 0.1,
};
const BUILDING = new THREE.Color(0xff2d92), CHARGED = new THREE.Color(0x3aedff);

export class DriftVfx {
  screechStartCount = 0; whipFxCount = 0;
  fovKick = 0; shakeLeft = 0;
  sparkColor = BUILDING.clone();
  private emitting = false; private jitter = 1; private acc = [0, 0];
  private _d = DRIFT_VFX;
  constructor(private particles: Particles) {}

  onDriftStarted(camDist: number) {
    const d = this._d;
    this.jitter = 1 + (Math.random() * 2 - 1) * d.pitch_jitter;
    this.screechStartCount++;
    sfx.screechStart(d.screech_db_min, d.screech_pitch_min * this.jitter, camDist);
    this.sparkColor.copy(BUILDING); this.emitting = true;
  }
  onDriftEnded() { this.emitting = false; sfx.screechStop(this._d.screech_fade_seconds); }
  onWhip(camDist: number) {
    const d = this._d;
    this.whipFxCount++;
    sfx.whip(1 + (Math.random() * 2 - 1) * d.whip_pitch_jitter, camDist);
    this.fovKick = d.whip_fov_kick; this.shakeLeft = d.whip_shake_seconds;
  }
  reset() { this.emitting = false; this.fovKick = 0; this.shakeLeft = 0; sfx.screechStop(0); }

  /** h/v frustum jitter in meters (Camera3D.h_offset / v_offset), written into `out`. */
  shakeOffset(out: { x: number; y: number }) {
    if (this.shakeLeft > 0) { const amp = this._d.whip_shake_meters * (this.shakeLeft / this._d.whip_shake_seconds); out.x = (Math.random() * 2 - 1) * amp; out.y = (Math.random() * 2 - 1) * amp; }
    else { out.x = 0; out.y = 0; }
  }

  update(dt: number, sk: SkateState, pos: THREE.Vector3, y: number, heading: number, camDist: number) {
    const d = this._d;
    if (this.shakeLeft > 0) this.shakeLeft = Math.max(0, this.shakeLeft - dt);
    this.fovKick = this.fovKick > 0 ? Math.max(0, this.fovKick - d.whip_fov_recover_rate * dt) : 0;
    if (!(sk.isDrifting && this.emitting)) return;
    const intensity = Math.min(1, Math.max(d.min_amount_ratio, Math.abs(sk.lateralSpeed) / Math.max(d.max_slip_speed, 0.01)));
    this.sparkColor.copy(sk.driftCharged ? CHARGED : BUILDING);
    sfx.screechSet(d.screech_db_min + (d.screech_db_max - d.screech_db_min) * intensity, (d.screech_pitch_min + (d.screech_pitch_max - d.screech_pitch_min) * intensity) * this.jitter, camDist);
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
        const p = new THREE.Vector3(pos.x + rx * side * d.default_half_track, y + d.contact_height, pos.z + rz * side * d.default_half_track);
        const dt0 = Math.random() * dt; // spread spawns across the frame
        p.x += wx * sp * dt0; p.z += wz * sp * dt0;
        this.particles.emit(p, new THREE.Vector3(wx * sp, dy * sp, wz * sp), col, d.spark_size * (0.6 + Math.random() * 0.6), d.spark_lifetime * (0.9 + Math.random() * 0.2), d.spark_gravity, 0);
      }
    }
    void camDist;
  }
}
