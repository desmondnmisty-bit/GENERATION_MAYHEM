/* ===== Oct 30 build: physics + fixes port (2026-12-07). Logic only — no look changes. =====
   GmSkate      = split-vector skate controller (Godot SkatePawn._physics_split_vector + SkaterStats.tres 5325e5a,
                  same as web/src/skate.ts on gm-wheelfix-1207): throttle/steer, wheel grip, power-slide drift -> derby whip,
                  wall bounce, whip slam.
   GmVLight     = stand-in for the per-enemy rim PointLights; GmLightPool drives a FIXED set of real PointLights from them so the
                  scene light count never changes (light-count change = every shader recompiles = multi-second freezes). Same colour,
                  intensity, range and decay as before, so the glow looks the same. */
const GM_SKATER_STATS = {
  max_forward_speed: 15.0, max_reverse_speed: 6.5, acceleration: 16.0, coast_deceleration: 4.0, brake_deceleration: 44.0,
  stop_snap_speed: 0.45, brake_engage_speed: 0.5, sprint_multiplier: 1.2,
  turn_speed: 3.2, brake_turn_bonus: 1.25, lateral_grip: 20.0, stick_deadzone: 0.15,
  drift_min_speed: 6.5, drift_lateral_grip: 3.8, drift_turn_multiplier: 1.45, drift_drag: 5.5, drift_min_whip_time: 0.35,
  drift_whip_boost: 3.5, grip_recovery_rate: 45.0, drift_throttle_speed_fraction: 0.85, drift_sustain_fraction: 0.6, drift_grip_transfer: 0.85,
  max_lean_angle: 0.062, drift_lean_multiplier: 1.3,
  whip_slam_window: 2.5, whip_slam_min_speed: 10.0, whip_slam_hit_stop: 0.085, whip_slam_shake_strength: 0.6, whip_slam_shake_seconds: 0.25,
  bounce_restitution: 0.35, bounce_min_normal_speed: 6.0, bounce_min_head_on: 0.4, bounce_grip_seconds: 0.2, bounce_lateral_grip: 3.0,
  bounce_cooldown: 0.25, bounce_shake_strength: 0.3, bounce_shake_seconds: 0.15
};
const gmDeadzone = (v, dz = GM_SKATER_STATS.stick_deadzone) => Math.abs(v) < dz ? 0 : v;
const gmMoveToward = (a, b, d) => Math.abs(b - a) <= d ? b : a + Math.sign(b - a) * d;
class GmSkate {
  constructor() {
    this.st = { ...GM_SKATER_STATS };
    this.isDrifting = false; this.driftCharged = false; this.driftTime = 0; this.grip = this.st.lateral_grip;
    this.forwardSpeed = 0; this.lateralSpeed = 0; this.throttleInput = 0; this.steerInput = 0; this.braking = false;
    this.bounceCount = 0; this.slamCount = 0; this.whipCount = 0; this.driftCount = 0; this.whipSlamArmed = false;
    this.bounceLeft = 0; this.bounceCooldownLeft = 0; this.slamLeft = 0; this.speedMultiplier = 1; this.speedScale = 1; this.tractionMultiplier = 1;
  }
  reset() {
    this.isDrifting = false; this.driftCharged = false; this.driftTime = 0; this.grip = this.st.lateral_grip;
    this.forwardSpeed = 0; this.lateralSpeed = 0; this.bounceLeft = 0; this.bounceCooldownLeft = 0; this.whipSlamArmed = false; this.slamLeft = 0;
  }
  endDrift(instantGrip, whipPaid, ev) {
    if (!this.isDrifting) return;
    this.isDrifting = false; this.driftCharged = false;
    if (instantGrip) this.grip = this.st.lateral_grip;
    ev.driftEnded = { charged: whipPaid };
  }
  preStep(dt, inp, h, grounded, external, ev) {
    const st = this.st, traction = Math.max(0.05, this.tractionMultiplier);
    this.throttleInput = inp.throttle; this.steerInput = inp.steer;
    this.bounceLeft = Math.max(this.bounceLeft - dt, 0); this.bounceCooldownLeft = Math.max(this.bounceCooldownLeft - dt, 0);
    const px = h.vel.x, pz = h.vel.z;
    let fwdx = Math.sin(h.heading), fwdz = Math.cos(h.heading), fs = px * fwdx + pz * fwdz;
    const reverseBrake = this.throttleInput < 0 && fs > st.brake_engage_speed, brakeCmd = inp.brakeHeld || reverseBrake;
    this.braking = brakeCmd;
    let releasedWhip = false;
    if (this.isDrifting) {
      if (brakeCmd) this.endDrift(true, false, ev);
      else if (!grounded || Math.hypot(px, pz) < st.drift_sustain_fraction * st.drift_min_speed) this.endDrift(false, false, ev);
      else if (!inp.driftHeld) { releasedWhip = this.driftCharged && this.throttleInput >= 0; this.endDrift(false, releasedWhip, ev); }
      else { this.driftTime += dt; this.driftCharged = this.driftTime >= st.drift_min_whip_time; }
    } else if (inp.driftHeld && !brakeCmd && grounded && Math.abs(this.steerInput) > 0 && fs >= st.drift_min_speed && !external) {
      this.isDrifting = true; this.driftCharged = false; this.driftTime = 0; this.grip = st.drift_lateral_grip; ev.driftStarted = true; this.driftCount++;
    }
    let turn = st.turn_speed * traction;
    if (brakeCmd) turn *= st.brake_turn_bonus;
    if (this.isDrifting) turn *= st.drift_turn_multiplier;
    h.heading -= this.steerInput * turn * dt;
    fwdx = Math.sin(h.heading); fwdz = Math.cos(h.heading);
    const rx = -Math.cos(h.heading), rz = Math.sin(h.heading);
    fs = px * fwdx + pz * fwdz;
    let ls = px * rx + pz * rz;
    const gear = inp.sprint ? st.sprint_multiplier : 1, top = st.max_forward_speed * gear * this.speedScale * this.speedMultiplier;
    if (this.isDrifting) fs = gmMoveToward(fs, this.throttleInput > 0 ? st.drift_throttle_speed_fraction * st.max_forward_speed : 0, st.drift_drag * dt);
    else if (releasedWhip) {
      fs = Math.min(fs + st.drift_whip_boost, st.max_forward_speed * this.speedScale + st.drift_whip_boost);
      ev.whipFired = st.drift_whip_boost; this.whipCount++; this.whipSlamArmed = true; this.slamLeft = st.whip_slam_window;
    } else if (brakeCmd) fs = gmMoveToward(fs, 0, st.brake_deceleration * traction * dt);
    else if (this.throttleInput > 0) { const target = top * this.throttleInput; fs = gmMoveToward(fs, target, (fs < target ? st.acceleration * traction : st.coast_deceleration) * dt); }
    else if (this.throttleInput < 0) fs = gmMoveToward(fs, st.max_reverse_speed * this.throttleInput, st.acceleration * traction * dt);
    else { fs = gmMoveToward(fs, 0, st.coast_deceleration * traction * dt); if (Math.abs(fs) < st.stop_snap_speed) fs = 0; }
    if (this.isDrifting) this.grip = st.drift_lateral_grip;
    else if (this.bounceLeft > 0) this.grip = st.bounce_lateral_grip;
    else this.grip = gmMoveToward(this.grip, st.lateral_grip, st.grip_recovery_rate * dt);
    const lsBefore = ls;
    ls = ls + (0 - ls) * (1 - Math.exp(-this.grip * traction * dt));
    if (this.isDrifting && st.drift_grip_transfer > 0) {
      const speedSq = fs * fs + lsBefore * lsBefore;
      fs += (Math.sqrt(Math.max(speedSq - ls * ls, 0)) - Math.sqrt(Math.max(speedSq - lsBefore * lsBefore, 0))) * st.drift_grip_transfer;
    }
    if (Math.abs(ls) < 0.01) ls = 0;
    if (this.throttleInput === 0 && !brakeCmd && !this.isDrifting && Math.abs(fs) < st.stop_snap_speed) ls = 0;
    this.forwardSpeed = fs; this.lateralSpeed = ls;
    h.vel.x = fwdx * fs + rx * ls; h.vel.z = fwdz * fs + rz * ls;
    return { x: h.vel.x, z: h.vel.z };
  }
  postStep(dt, pre, contacts, h, ev) {
    const st = this.st, impact = Math.hypot(pre.x, pre.z), onWall = contacts.length > 0;
    let slammed = false;
    if (this.whipSlamArmed) {
      this.slamLeft -= dt;
      if (this.slamLeft <= 0) this.whipSlamArmed = false;
      else if (onWall && impact >= st.whip_slam_min_speed) { slammed = true; this.whipSlamArmed = false; this.slamCount++; ev.slammed = impact; }
    }
    return this.tryWallBounce(pre, contacts, slammed, h, ev);
  }
  tryWallBounce(pre, contacts, slammed, h, ev) {
    const st = this.st, preLen = Math.hypot(pre.x, pre.z);
    if (this.bounceCooldownLeft > 0 || preLen * preLen < 1e-4) return false;
    let best = 0, bnx = 0, bnz = 0;
    for (const c of contacts) { const l = Math.hypot(c.nx, c.nz); if (l < 0.01) continue; const nx = c.nx / l, nz = c.nz / l, ns = -(pre.x * nx + pre.z * nz); if (ns > best) { best = ns; bnx = nx; bnz = nz; } }
    if (best < st.bounce_min_normal_speed || best / preLen < st.bounce_min_head_on) return false;
    const tx = pre.x + bnx * best, tz = pre.z + bnz * best, rx = tx + bnx * best * st.bounce_restitution, rz = tz + bnz * best * st.bounce_restitution;
    h.vel.x = rx; h.vel.z = rz;
    this.forwardSpeed = rx * Math.sin(h.heading) + rz * Math.cos(h.heading); this.lateralSpeed = rx * -Math.cos(h.heading) + rz * Math.sin(h.heading);
    this.bounceLeft = st.bounce_grip_seconds; this.bounceCooldownLeft = st.bounce_cooldown; this.grip = st.bounce_lateral_grip;
    this.endDrift(false, false, ev); this.bounceCount++; ev.bounced = { normalSpeed: best, slam: slammed };
    return true;
  }
}
/** Unity SmoothDamp (== Godot scripts/util/smooth.gd) */
function gmSmoothDamp(current, target, vel, smoothTime, dt) {
  const st = Math.max(1e-4, smoothTime), omega = 2 / st, x = omega * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = current - target, temp = (vel + omega * change) * dt;
  let nv = (vel - omega * temp) * e, out = target + (change + temp) * e;
  if (target - current > 0 === out > target) { out = target; nv = (out - target) / Math.max(dt, 1e-4); }
  return [out, nv];
}
function gmSmoothDampAngle(current, target, vel, smoothTime, dt) {
  let d = (target - current + Math.PI) % (Math.PI * 2); if (d < 0) d += Math.PI * 2; d -= Math.PI;
  return gmSmoothDamp(current, current + d, vel, smoothTime, dt);
}
class GmVLight extends eP {
  constructor(color, intensity = 1, distance = 0, decay = 2) {
    super(); this.isGmVLight = true; this.color = new rA(color); this.intensity = intensity; this.distance = distance; this.decay = decay;
  }
}
const GmLightPool = {
  lights: [], size: 10, _list: [], _p: null,
  init(scene) {
    if (this.lights.length) return;
    for (let i = 0; i < this.size; i++) { const l = new v9(16777215, 0, 1, 2); l.name = "gm_pool_light_" + i; scene.add(l); this.lights.push(l); }
  },
  sync(scene, camera) {
    if (!this.lights.length) return;
    const list = this._list; list.length = 0;
    scene.traverseVisible((o) => { if (o.isGmVLight) list.push(o); });
    const cp = camera.position;
    for (const o of list) { o.updateWorldMatrix(true, false); const e = o.matrixWorld.elements; o._wx = e[12]; o._wy = e[13]; o._wz = e[14]; o._d = (o._wx - cp.x) ** 2 + (o._wy - cp.y) ** 2 + (o._wz - cp.z) ** 2; }
    if (list.length > this.size) list.sort((a, b) => a._d - b._d);
    for (let i = 0; i < this.lights.length; i++) {
      const l = this.lights[i], o = list[i];
      if (o) { l.position.set(o._wx, o._wy, o._wz); l.color.copy(o.color); l.intensity = o.intensity; l.distance = o.distance; l.decay = o.decay; }
      else if (l.intensity !== 0) l.intensity = 0;
    }
  }
};
/* ===== Misty's wheel spin (2026-12-07 7:38 AM), used as written — only the name of the file it lives in is ours. ===== */
function spinWheelVerticesInPlace(geometry, wheelBoxMin, wheelBoxMax, angleDelta, axleAxis = 'x') {
  const pos = geometry.attributes.position;
  const norm = geometry.attributes.normal;
  const cx = (wheelBoxMin.x + wheelBoxMax.x) * 0.5;
  const cy = (wheelBoxMin.y + wheelBoxMax.y) * 0.5;
  const cz = (wheelBoxMin.z + wheelBoxMax.z) * 0.5;
  const cos = Math.cos(angleDelta);
  const sin = Math.sin(angleDelta);
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i); let y = pos.getY(i); let z = pos.getZ(i);
    const inside = x >= wheelBoxMin.x && x <= wheelBoxMax.x && y >= wheelBoxMin.y && y <= wheelBoxMax.y && z >= wheelBoxMin.z && z <= wheelBoxMax.z;
    if (!inside) continue;
    let dx = x - cx; let dy = y - cy; let dz = z - cz;
    if (axleAxis === 'x') { const ny = dy * cos - dz * sin; const nz = dy * sin + dz * cos; dy = ny; dz = nz; }
    else if (axleAxis === 'z') { const nx = dx * cos - dy * sin; const ny = dx * sin + dy * cos; dx = nx; dy = ny; }
    pos.setXYZ(i, cx + dx, cy + dy, cz + dz);
    if (norm) { let nx = norm.getX(i); let ny = norm.getY(i); let nz = norm.getZ(i);
      if (axleAxis === 'x') { norm.setXYZ(i, nx, ny * cos - nz * sin, ny * sin + nz * cos); }
      else if (axleAxis === 'z') { norm.setXYZ(i, nx * cos - ny * sin, nx * sin + ny * cos, nz); } }
  }
  pos.needsUpdate = true;
  if (norm) norm.needsUpdate = true;
}
/* SMALLEST CHANGE (needs Misty's OK): identical to spinWheelVerticesInPlace plus one line — `if (mask && !mask[i]) continue;` —
   so only vertices skinned to the wheel bone turn. Used ONLY for Kailee: her wheels are merged into her body mesh and 93 calf/boot
   vertices sit inside the wheel's box; without the mask those would spin with the wheel and tear her boot. */
function spinWheelVerticesInPlaceMasked(geometry, wheelBoxMin, wheelBoxMax, angleDelta, axleAxis = 'x', mask = null) {
  const pos = geometry.attributes.position;
  const norm = geometry.attributes.normal;
  const cx = (wheelBoxMin.x + wheelBoxMax.x) * 0.5;
  const cy = (wheelBoxMin.y + wheelBoxMax.y) * 0.5;
  const cz = (wheelBoxMin.z + wheelBoxMax.z) * 0.5;
  const cos = Math.cos(angleDelta);
  const sin = Math.sin(angleDelta);
  for (let i = 0; i < pos.count; i++) {
    if (mask && !mask[i]) continue;
    let x = pos.getX(i); let y = pos.getY(i); let z = pos.getZ(i);
    const inside = x >= wheelBoxMin.x && x <= wheelBoxMax.x && y >= wheelBoxMin.y && y <= wheelBoxMax.y && z >= wheelBoxMin.z && z <= wheelBoxMax.z;
    if (!inside) continue;
    let dx = x - cx; let dy = y - cy; let dz = z - cz;
    if (axleAxis === 'x') { const ny = dy * cos - dz * sin; const nz = dy * sin + dz * cos; dy = ny; dz = nz; }
    else if (axleAxis === 'z') { const nx = dx * cos - dy * sin; const ny = dx * sin + dy * cos; dx = nx; dy = ny; }
    pos.setXYZ(i, cx + dx, cy + dy, cz + dz);
    if (norm) { let nx = norm.getX(i); let ny = norm.getY(i); let nz = norm.getZ(i);
      if (axleAxis === 'x') { norm.setXYZ(i, nx, ny * cos - nz * sin, ny * sin + nz * cos); }
      else if (axleAxis === 'z') { norm.setXYZ(i, nx * cos - ny * sin, nx * sin + ny * cos, nz); } }
  }
  pos.needsUpdate = true;
  if (norm) norm.needsUpdate = true;
}
/** Finds each skate wheel's bind-pose box (left / right) from the vertices skinned to that wheel bone. */
function gmFindWheels(actor, meshFilter) {
  const out = [];
  actor.cm.model.traverse((o) => {
    if (!o.isSkinnedMesh || !meshFilter(o)) return;
    const geo = o.geometry, pos = geo.attributes.position, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight, bones = o.skeleton.bones;
    const per = {};
    for (let i = 0; i < pos.count; i++) {
      let bi = -1, bw = 0;
      for (let c = 0; c < 4; c++) { const w = sw.getComponent(i, c); if (w > bw) { bw = w; bi = si.getComponent(i, c); } }
      const bn = bones[bi] && bones[bi].name;
      if (!bn || !/^wheel_[lr]_0\d$/.test(bn)) continue;
      const W = per[bn] || (per[bn] = { bone: bn, min: new b(1e9, 1e9, 1e9), max: new b(-1e9, -1e9, -1e9), mask: new Uint8Array(pos.count) });
      W.mask[i] = 1; W.min.min(_P.set(pos.getX(i), pos.getY(i), pos.getZ(i))); W.max.max(_P);
    }
    for (const W of Object.values(per)) out.push({ mesh: o, geo, ...W, radius: Math.max(W.max.y - W.min.y, W.max.z - W.min.z) * 0.5 });
  });
  return out;
}
