// Split-vector skate controller — 1:1 port of Godot `scripts/player/skate_pawn.gd::_physics_split_vector`
// + `scripts/skater_stats.gd` / `SkaterStats.tres` (branch skater-rules-1202, commit 5325e5a).
// Frame conversion: Godot forward = -Z / right = +X / yaw about +Y; web forward = (sin h, cos h) / right = (-cos h, sin h),
// heading h increases toward the left, so a Godot `rotate_y(-steer * turn * dt)` is `heading -= steer * turn * dt` here.

export interface SkaterStats {
  max_forward_speed: number; max_reverse_speed: number; acceleration: number; coast_deceleration: number; brake_deceleration: number;
  stop_snap_speed: number; brake_engage_speed: number; sprint_multiplier: number;
  turn_speed: number; brake_turn_bonus: number; lateral_grip: number; stick_deadzone: number;
  drift_min_speed: number; drift_lateral_grip: number; drift_turn_multiplier: number; drift_drag: number; drift_min_whip_time: number;
  drift_whip_boost: number; grip_recovery_rate: number; drift_throttle_speed_fraction: number; drift_sustain_fraction: number; drift_grip_transfer: number;
  max_lean_angle: number; drift_lean_multiplier: number;
  whip_slam_window: number; whip_slam_min_speed: number; whip_slam_hit_stop: number; whip_slam_shake_strength: number; whip_slam_shake_seconds: number;
  bounce_restitution: number; bounce_min_normal_speed: number; bounce_min_head_on: number; bounce_grip_seconds: number; bounce_lateral_grip: number;
  bounce_cooldown: number; bounce_shake_strength: number; bounce_shake_seconds: number;
  gravity: number; floor_snap: number; floor_max_angle_deg: number;
}

/** Values copied verbatim from scripts/SkaterStats.tres. */
export const SKATER_STATS: SkaterStats = {
  max_forward_speed: 15.0, max_reverse_speed: 6.5, acceleration: 16.0, coast_deceleration: 4.0, brake_deceleration: 44.0,
  stop_snap_speed: 0.45, brake_engage_speed: 0.5, sprint_multiplier: 1.2,
  turn_speed: 3.2, brake_turn_bonus: 1.25, lateral_grip: 20.0, stick_deadzone: 0.15,
  drift_min_speed: 6.5, drift_lateral_grip: 3.8, drift_turn_multiplier: 1.45, drift_drag: 5.5, drift_min_whip_time: 0.35,
  drift_whip_boost: 3.5, grip_recovery_rate: 45.0, drift_throttle_speed_fraction: 0.85, drift_sustain_fraction: 0.6, drift_grip_transfer: 0.85,
  max_lean_angle: 0.062, drift_lean_multiplier: 1.35,
  whip_slam_window: 2.5, whip_slam_min_speed: 10.0, whip_slam_hit_stop: 0.085, whip_slam_shake_strength: 0.6, whip_slam_shake_seconds: 0.25,
  bounce_restitution: 0.35, bounce_min_normal_speed: 6.0, bounce_min_head_on: 0.4, bounce_grip_seconds: 0.2, bounce_lateral_grip: 3.0,
  bounce_cooldown: 0.25, bounce_shake_strength: 0.3, bounce_shake_seconds: 0.15,
  gravity: 24.0, floor_snap: 0.25, floor_max_angle_deg: 45.0,
};

export interface SkateInput {
  /** -1..1, already deadzoned by the caller (use `deadzone()`); W = +1 */
  throttle: number;
  /** -1..1; D = +1 (right) */
  steer: number;
  brakeHeld: boolean;
  driftHeld: boolean;
  sprint: boolean;
}

export interface WallContact { nx: number; nz: number; }

export interface SkateEvents {
  driftStarted?: boolean;
  driftEnded?: { charged: boolean };
  whipFired?: number;
  bounced?: { normalSpeed: number; slam: boolean };
  slammed?: number;
}

/** Stick / trigger deadzone (SkaterStats.stick_deadzone). */
export function deadzone(v: number, dz = SKATER_STATS.stick_deadzone): number { return Math.abs(v) < dz ? 0 : v; }

function moveToward(a: number, b: number, d: number) { return Math.abs(b - a) <= d ? b : a + Math.sign(b - a) * d; }

export class SkateState {
  st: SkaterStats = { ...SKATER_STATS };
  isDrifting = false; driftCharged = false; driftTime = 0;
  grip = SKATER_STATS.lateral_grip;
  forwardSpeed = 0; lateralSpeed = 0;
  throttleInput = 0; steerInput = 0; braking = false;
  bounceCount = 0; slamCount = 0;
  whipSlamArmed = false;
  private bounceLeft = 0; private bounceCooldownLeft = 0; private slamLeft = 0;
  /** 1.0 = full; <1 slows top speed (stun / mist), mirrors Godot `speed_multiplier`. */
  speedMultiplier = 1;
  /** mirrors Godot `upgrade_speed_scale` (WHEELS PACE / web RAGE) */
  speedScale = 1;
  tractionMultiplier = 1;

  reset() {
    this.isDrifting = false; this.driftCharged = false; this.driftTime = 0; this.grip = this.st.lateral_grip;
    this.forwardSpeed = 0; this.lateralSpeed = 0; this.bounceLeft = 0; this.bounceCooldownLeft = 0; this.whipSlamArmed = false; this.slamLeft = 0;
  }

  endDrift(instantGrip: boolean, whipPaid: boolean, ev: SkateEvents) {
    if (!this.isDrifting) return;
    this.isDrifting = false; this.driftCharged = false;
    if (instantGrip) this.grip = this.st.lateral_grip;
    ev.driftEnded = { charged: whipPaid };
  }

  /**
   * Phase 1 of one physics tick (before collision). Mutates `h.heading` and `h.vel` (planar). `fs0/ls0` are decomposed from `h.vel`.
   * Returns the pre-collision planar velocity (for bounce / slam).
   */
  preStep(dt: number, inp: SkateInput, h: { heading: number; vel: { x: number; z: number } }, grounded: boolean, external: boolean, ev: SkateEvents) {
    const st = this.st;
    const traction = Math.max(0.05, this.tractionMultiplier);
    this.throttleInput = inp.throttle; this.steerInput = inp.steer;
    this.bounceLeft = Math.max(this.bounceLeft - dt, 0);
    this.bounceCooldownLeft = Math.max(this.bounceCooldownLeft - dt, 0);
    let px = h.vel.x, pz = h.vel.z;
    let fwdx = Math.sin(h.heading), fwdz = Math.cos(h.heading);
    let fs = px * fwdx + pz * fwdz;
    const reverseBrake = this.throttleInput < 0 && fs > st.brake_engage_speed;
    const brakeCmd = inp.brakeHeld || reverseBrake;
    this.braking = brakeCmd;
    let releasedWhip = false;
    // --- drift state machine (needs the floor) ---
    if (this.isDrifting) {
      if (brakeCmd) this.endDrift(true, false, ev);
      else if (!grounded || Math.hypot(px, pz) < st.drift_sustain_fraction * st.drift_min_speed) this.endDrift(false, false, ev);
      else if (!inp.driftHeld) { releasedWhip = this.driftCharged && this.throttleInput >= 0; this.endDrift(false, releasedWhip, ev); }
      else { this.driftTime += dt; this.driftCharged = this.driftTime >= st.drift_min_whip_time; }
    } else if (inp.driftHeld && !brakeCmd && grounded && Math.abs(this.steerInput) > 0 && fs >= st.drift_min_speed && !external) {
      this.isDrifting = true; this.driftCharged = false; this.driftTime = 0; this.grip = st.drift_lateral_grip; ev.driftStarted = true;
    }
    // --- turning (rotate, then re-decompose) ---
    let turn = st.turn_speed * traction;
    if (brakeCmd) turn *= st.brake_turn_bonus;
    if (this.isDrifting) turn *= st.drift_turn_multiplier;
    h.heading -= this.steerInput * turn * dt;
    fwdx = Math.sin(h.heading); fwdz = Math.cos(h.heading);
    const rx = -Math.cos(h.heading), rz = Math.sin(h.heading);
    fs = px * fwdx + pz * fwdz;
    let ls = px * rx + pz * rz;
    const gear = inp.sprint ? st.sprint_multiplier : 1;
    const top = st.max_forward_speed * gear * this.speedScale * this.speedMultiplier;
    if (this.isDrifting) {
      const driftTarget = this.throttleInput > 0 ? st.drift_throttle_speed_fraction * st.max_forward_speed : 0;
      fs = moveToward(fs, driftTarget, st.drift_drag * dt);
    } else if (releasedWhip) {
      fs = Math.min(fs + st.drift_whip_boost, st.max_forward_speed * this.speedScale + st.drift_whip_boost);
      ev.whipFired = st.drift_whip_boost;
      this.whipSlamArmed = true; this.slamLeft = st.whip_slam_window;
    } else if (brakeCmd) {
      fs = moveToward(fs, 0, st.brake_deceleration * traction * dt);
    } else if (this.throttleInput > 0) {
      const target = top * this.throttleInput;
      const rate = fs < target ? st.acceleration * traction : st.coast_deceleration;
      fs = moveToward(fs, target, rate * dt);
    } else if (this.throttleInput < 0) {
      fs = moveToward(fs, st.max_reverse_speed * this.throttleInput, st.acceleration * traction * dt);
    } else {
      fs = moveToward(fs, 0, st.coast_deceleration * traction * dt);
      if (Math.abs(fs) < st.stop_snap_speed) fs = 0;
    }
    // --- wheel grip kills lateral velocity (frame-rate independent) ---
    if (this.isDrifting) this.grip = st.drift_lateral_grip;
    else if (this.bounceLeft > 0) this.grip = st.bounce_lateral_grip;
    else this.grip = moveToward(this.grip, st.lateral_grip, st.grip_recovery_rate * dt);
    const lsBefore = ls;
    ls = ls + (0 - ls) * (1 - Math.exp(-this.grip * traction * dt));
    if (this.isDrifting && st.drift_grip_transfer > 0) {
      const speedSq = fs * fs + lsBefore * lsBefore;
      const fwdBefore = Math.sqrt(Math.max(speedSq - lsBefore * lsBefore, 0));
      const fwdAfter = Math.sqrt(Math.max(speedSq - ls * ls, 0));
      fs += (fwdAfter - fwdBefore) * st.drift_grip_transfer;
    }
    if (Math.abs(ls) < 0.01) ls = 0;
    if (this.throttleInput === 0 && !brakeCmd && !this.isDrifting && Math.abs(fs) < st.stop_snap_speed) ls = 0;
    this.forwardSpeed = fs; this.lateralSpeed = ls;
    h.vel.x = fwdx * fs + rx * ls; h.vel.z = fwdz * fs + rz * ls;
    return { x: h.vel.x, z: h.vel.z };
  }

  /**
   * Phase 2 (after collision). `contacts` are the wall normals `Actor.integrate` reported (pointing away from the wall).
   * Returns true when a bounce replaced the slide.
   */
  postStep(dt: number, pre: { x: number; z: number }, contacts: WallContact[], h: { heading: number; vel: { x: number; z: number } }, ev: SkateEvents): boolean {
    const st = this.st;
    const impact = Math.hypot(pre.x, pre.z);
    const onWall = contacts.length > 0;
    let slammed = false;
    if (this.whipSlamArmed) {
      this.slamLeft -= dt;
      if (this.slamLeft <= 0) this.whipSlamArmed = false;
      else if (onWall && impact >= st.whip_slam_min_speed) { slammed = true; this.whipSlamArmed = false; this.slamCount++; ev.slammed = impact; }
    }
    return this.tryWallBounce(pre, contacts, slammed, h, ev);
  }

  private tryWallBounce(pre: { x: number; z: number }, contacts: WallContact[], slammed: boolean, h: { heading: number; vel: { x: number; z: number } }, ev: SkateEvents): boolean {
    const st = this.st;
    const preLen = Math.hypot(pre.x, pre.z);
    if (this.bounceCooldownLeft > 0 || preLen * preLen < 0.0001) return false;
    let bestSpeed = 0, bnx = 0, bnz = 0;
    for (const c of contacts) {
      const l = Math.hypot(c.nx, c.nz); if (l < 0.01) continue;
      const nx = c.nx / l, nz = c.nz / l;
      const ns = -(pre.x * nx + pre.z * nz);
      if (ns > bestSpeed) { bestSpeed = ns; bnx = nx; bnz = nz; }
    }
    if (bestSpeed < st.bounce_min_normal_speed || bestSpeed / preLen < st.bounce_min_head_on) return false;
    const tx = pre.x + bnx * bestSpeed, tz = pre.z + bnz * bestSpeed;
    const rx = tx + bnx * bestSpeed * st.bounce_restitution, rz = tz + bnz * bestSpeed * st.bounce_restitution;
    h.vel.x = rx; h.vel.z = rz;
    this.forwardSpeed = rx * Math.sin(h.heading) + rz * Math.cos(h.heading);
    this.lateralSpeed = rx * -Math.cos(h.heading) + rz * Math.sin(h.heading);
    this.bounceLeft = st.bounce_grip_seconds; this.bounceCooldownLeft = st.bounce_cooldown; this.grip = st.bounce_lateral_grip;
    this.endDrift(false, false, ev);
    this.bounceCount++;
    ev.bounced = { normalSpeed: bestSpeed, slam: slammed };
    return true;
  }
}

/** Unity SmoothDamp (== scripts/util/smooth.gd). */
export function smoothDamp(current: number, target: number, vel: number, smoothTime: number, dt: number): [number, number] {
  const st = Math.max(0.0001, smoothTime), omega = 2 / st, x = omega * dt;
  const e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = current - target, temp = (vel + omega * change) * dt;
  let nv = (vel - omega * temp) * e, out = target + (change + temp) * e;
  if ((target - current > 0) === (out > target)) { out = target; nv = (out - target) / Math.max(dt, 0.0001); }
  return [out, nv];
}
export function smoothDampAngle(current: number, target: number, vel: number, smoothTime: number, dt: number): [number, number] {
  let d = ((target - current + Math.PI) % (Math.PI * 2)); if (d < 0) d += Math.PI * 2; d -= Math.PI;
  return smoothDamp(current, current + d, vel, smoothTime, dt);
}
