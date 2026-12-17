// TraversalCameraRig (scripts/camera/traversal_camera_rig.gd), 1:1: SmoothDamp yaw/dist/pitch/focus/side/position,
// combat framing (>= 3 hostiles or a boss within 10 m), grind side offset + yaw damping, wall-ride offset along the wall
// normal, wall-clip ray (mask WORLD|PROPS, dither containers ignored, min 1.1 m, relax 4 m/s), sphere-sweep occlusion
// fading ContainerDitherFade, shake (sin noise) and FOV amplify.
import * as THREE from 'three';
import { GameFlow, SignalBus, Smooth, CombatQuery, Role, clamp, flat, wrapf, yawFor, moveToward } from './core';
import { LAYER } from './physics';
import { TState, type SkaterTraversal } from './pawn';
import type { GdWorld, ContainerDitherFade } from './world';

export class TraversalCameraRig {
  cam: THREE.PerspectiveCamera;
  groundDistance = 4; groundHeight = 1.15; groundPitch = 12; airDistance = 5; airPitch = 16; airVerticalDelay = 0.3; airVerticalEase = 0.35;
  grindYawDamping = 0.4; grindSideOffset = 0.8; wallRideOffset = 1; combatRadius = 10; combatMinEnemies = 3; combatExtraPerM = 0.12; combatMaxDistance = 5.8;
  defaultYawDamping = 0.2; distanceDamping = 0.35; pitchDamping = 0.3; positionDamping = 0.08; occlusionRadius = 0.3; wallClipMask = LAYER.WORLD | LAYER.PROPS; wallClipPadding = 0.25; wallClipMin = 1.1;
  baseFov = 50; shakeFrequency = 28;
  combatLocked = false; externalFovKick = 0;
  yaw = 0; yawVel = 0; dist = 4; distVel = 0; pitch = 12; pitchVel = 0; focusY = 0; focusYVel = 0; side = new THREE.Vector3(); sideVel = new THREE.Vector3(); posVel = new THREE.Vector3(); smoothPos = new THREE.Vector3();
  clipDist = 99; airStart = -1; group: THREE.Vector3[] = []; fadedPrev: ContainerDitherFade[] = [];
  shakeStrength = 0; shakeUntil = 0; shakeTotal = 0.01; ampFov = 0; ampUntil = 0; ampTotal = 0.01; noiseT = 0;
  private offs: (() => void)[] = [];
  constructor(public target: SkaterTraversal, public world: GdWorld, aspect: number, v: Record<string, any> = {}) {
    for (const [k, gk] of Object.entries({ groundDistance: 'ground_distance', groundHeight: 'ground_height', groundPitch: 'ground_pitch', airDistance: 'air_distance', airPitch: 'air_pitch', airVerticalDelay: 'air_vertical_delay', airVerticalEase: 'air_vertical_ease', grindYawDamping: 'grind_yaw_damping', grindSideOffset: 'grind_side_offset', wallRideOffset: 'wall_ride_offset', combatRadius: 'combat_radius', combatMinEnemies: 'combat_min_enemies', combatExtraPerM: 'combat_extra_distance_per_meter', combatMaxDistance: 'combat_max_distance', defaultYawDamping: 'default_yaw_damping', distanceDamping: 'distance_damping', pitchDamping: 'pitch_damping', positionDamping: 'position_damping', occlusionRadius: 'occlusion_radius', wallClipMask: 'wall_clip_mask', wallClipPadding: 'wall_clip_padding', wallClipMin: 'wall_clip_min_distance', baseFov: 'base_fov', shakeFrequency: 'shake_frequency' }))
      if (typeof v[gk] === 'number') (this as any)[k] = v[gk];
    // Godot Camera3D: fov is the vertical FOV (keep_aspect = KEEP_HEIGHT), near 0.05, far 4000
    this.cam = new THREE.PerspectiveCamera(this.baseFov, aspect, 0.05, 4000);
    this.offs.push(SignalBus.on('camera_shake', (s: number, d: number) => this.onShake(s, d)), SignalBus.on('camera_amplify', (f: number, d: number) => { this.ampFov = f; this.ampTotal = Math.max(0.01, d); this.ampUntil = GameFlow.now + d; }));
    if (this.target) this.snapToTarget();
  }
  dispose() { for (const o of this.offs) o(); }
  private shakeLeft() { return clamp((this.shakeUntil - GameFlow.now) / this.shakeTotal, 0, 1); }
  private onShake(s: number, d: number) { if (s >= this.shakeStrength * this.shakeLeft()) { this.shakeStrength = s; this.shakeTotal = Math.max(0.01, d); this.shakeUntil = GameFlow.now + d; } }
  private basis() { return new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(THREE.MathUtils.degToRad(-this.pitch), this.yaw, 0, 'YXZ')); }
  snapToTarget() {
    const t = this.target.pawn;
    this.yaw = t.yaw; this.focusY = t.pos.y; this.dist = this.groundDistance; this.pitch = this.groundPitch;
    this.yawVel = this.focusYVel = this.distVel = this.pitchVel = 0; this.side.set(0, 0, 0); this.sideVel.set(0, 0, 0); this.posVel.set(0, 0, 0); this.airStart = -1; this.combatLocked = false;
    const b = this.basis(), bz = new THREE.Vector3().setFromMatrixColumn(b, 2);
    const look = t.pos.clone().add(new THREE.Vector3(0, this.groundHeight * 0.5, 0));
    this.cam.quaternion.setFromRotationMatrix(b); this.cam.position.copy(look).addScaledVector(bz, this.dist).add(new THREE.Vector3(0, this.groundHeight * 0.5, 0));
    this.smoothPos.copy(this.cam.position);
  }
  process(delta: number) {
    const dt = Math.max(delta, 0.0001), t = this.target.pawn, tp = t.pos.clone(), state = this.target.state;
    this.updateCombatGroup(tp);
    let wantDist = this.groundDistance, wantPitch = this.groundPitch, yawDamp = this.defaultYawDamping, wantYaw = t.yaw; let wantSide = new THREE.Vector3();
    const inAir = state === TState.AIR && this.target.airFromRamp;
    if (inAir) { if (this.airStart < 0) this.airStart = GameFlow.now; wantDist = this.airDistance; wantPitch = this.airPitch; } else this.airStart = -1;
    let fty = tp.y; if (inAir && GameFlow.now - this.airStart < this.airVerticalDelay) fty = this.focusY;
    [this.focusY, this.focusYVel] = Smooth.damp(this.focusY, fty, this.focusYVel, inAir ? this.airVerticalEase : 0.1, dt);
    if (this.combatLocked) {
      const c = new THREE.Vector3(); let spread = 0;
      for (const g of this.group) c.add(g); c.divideScalar(Math.max(1, this.group.length));
      for (const g of this.group) spread = Math.max(spread, c.distanceTo(g));
      const toC = flat(c.clone().sub(tp)); if (toC.lengthSq() > 0.25) wantYaw = yawFor(toC.normalize());
      wantDist = Math.min(this.combatMaxDistance, Math.max(wantDist, this.groundDistance + spread * this.combatExtraPerM * 2));
    } else if (state === TState.GRIND) {
      const tng = flat(this.target.railTangent); if (tng.lengthSq() > 0.0001) wantYaw = yawFor(tng.normalize());
      yawDamp = this.grindYawDamping; wantSide = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), wantYaw).multiplyScalar(this.grindSideOffset);
    } else if (state === TState.WALL_RIDE) wantSide = this.target.wallNormal.clone().multiplyScalar(this.wallRideOffset);
    let y; [y, this.yawVel] = Smooth.dampAngle(this.yaw, wantYaw, this.yawVel, yawDamp, dt); this.yaw = wrapf(y, -Math.PI, Math.PI);
    [this.dist, this.distVel] = Smooth.damp(this.dist, wantDist, this.distVel, this.distanceDamping, dt);
    [this.pitch, this.pitchVel] = Smooth.damp(this.pitch, wantPitch, this.pitchVel, this.pitchDamping, dt);
    [this.side, this.sideVel] = Smooth.dampV3(this.side, wantSide, this.sideVel, 0.25, dt);
    const focus = new THREE.Vector3(tp.x, this.focusY, tp.z).add(this.side);
    const rot = this.basis(), rz = new THREE.Vector3().setFromMatrixColumn(rot, 2);
    const look = focus.clone().add(new THREE.Vector3(0, this.groundHeight * 0.5, 0));
    const dist = this.wallClip(look, rz, this.dist, dt);
    const wantPos = look.clone().addScaledVector(rz, dist).add(new THREE.Vector3(0, this.groundHeight * 0.5, 0));
    [this.smoothPos, this.posVel] = Smooth.dampV3(this.smoothPos, wantPos, this.posVel, this.positionDamping, dt);
    let shake = new THREE.Vector3(); const left = this.shakeLeft();
    if (left > 0) { this.noiseT += dt * this.shakeFrequency; shake = new THREE.Vector3(Math.sin(this.noiseT * 1.3), Math.sin(this.noiseT * 1.7 + 1.1), 0).multiplyScalar(this.shakeStrength * left * 0.35); }
    this.cam.quaternion.setFromRotationMatrix(rot); this.cam.position.copy(this.smoothPos).add(shake.applyMatrix4(rot));
    const amp = clamp((this.ampUntil - GameFlow.now) / this.ampTotal, 0, 1);
    const fov = this.baseFov + this.ampFov * Math.sin(amp * Math.PI) + this.externalFovKick; if (fov !== this.cam.fov) { this.cam.fov = fov; this.cam.updateProjectionMatrix(); }
    this.cam.updateMatrixWorld();
    this.updateOcclusion(look);
  }
  private wallClip(look: THREE.Vector3, back: THREE.Vector3, want: number, dt: number) {
    const hit = this.world.col.raycast(look, look.clone().addScaledVector(back, want + this.wallClipPadding), this.wallClipMask);
    let allowed = want;
    if (hit && !this.world.ditherOfBody.has(hit.body.id)) allowed = Math.max(this.wallClipMin, look.distanceTo(hit.point) - this.wallClipPadding);
    if (allowed < this.clipDist) this.clipDist = allowed; else this.clipDist = moveToward(this.clipDist, allowed, dt * 4);
    return Math.min(want, this.clipDist);
  }
  private updateCombatGroup(p: THREE.Vector3) {
    this.group = []; let enemies = 0, boss = false;
    for (const h of CombatQuery.allHealth()) {
      const f = h.body; if (f.isFamily() || !h.isAlive()) continue;
      if (f.pos.distanceToSquared(p) > this.combatRadius * this.combatRadius) continue;
      enemies++; if (f.role === Role.BOSS) boss = true; this.group.push(f.pos.clone());
    }
    this.combatLocked = boss || enemies >= this.combatMinEnemies;
    if (this.combatLocked) this.group.push(this.target.pawn.pos.clone()); else this.group = [];
  }
  private updateOcclusion(look: THREE.Vector3) {
    const now: ContainerDitherFade[] = [];
    const dir = this.cam.position.clone().sub(look), len = dir.length();
    if (len > 0.01) {
      const steps = Math.max(1, Math.ceil(len / (this.occlusionRadius * 2)));
      for (let i = 0; i <= steps; i++) {
        for (const b of this.world.col.overlapSphere(look.clone().addScaledVector(dir, i / steps), this.occlusionRadius, LAYER.WORLD | LAYER.PROPS)) {
          const f = this.world.ditherOfBody.get(b.id); if (f && !now.includes(f)) { now.push(f); f.setOccluding(true); }
        }
      }
    }
    for (const f of this.fadedPrev) if (!now.includes(f)) f.setOccluding(false);
    this.fadedPrev = now;
  }
}
