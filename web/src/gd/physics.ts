// Collision world for the Godot Dockyard port: every exported Godot CollisionShape3D becomes world-space triangles.
// Static bodies share one MeshBVH (triangle -> body map); dynamic bodies (breakables, barriers, mist walls) keep their own.
// Provides Godot-style ray / sphere queries and a CharacterBody3D-like capsule move_and_slide (floor snap, floor max angle).
import * as THREE from 'three';
import { MeshBVH, type ExtendedTriangle } from 'three-mesh-bvh';
const BVH_OPTS = { indirect: true } as any;

export const LAYER = { WORLD: 1, FIGHTERS: 2, TRIGGERS: 4, PROPS: 8, BREAKABLES: 16 } as const;

export interface Body {
  id: number; path: string; type: string; script?: string; groups: string[]; layer: number;
  active: boolean; dynamic: boolean; tris: Float32Array; bvh?: MeshBVH; box?: THREE.Box3; userData: Record<string, any>;
}
export interface Hit { point: THREE.Vector3; normal: THREE.Vector3; distance: number; body: Body }
export interface SlideCollision { normal: THREE.Vector3; point: THREE.Vector3; body: Body | null; fighter?: unknown }

const _seg = new THREE.Line3(), _p1 = new THREE.Vector3(), _p2 = new THREE.Vector3(), _v = new THREE.Vector3();
const _box = new THREE.Box3(), _ray = new THREE.Ray();

function triGeometry(tris: Float32Array) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(tris, 3));
  const n = tris.length / 3; const idx = new Uint32Array(n); for (let i = 0; i < n; i++) idx[i] = i; g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

export class CollisionWorld {
  bodies: Body[] = [];
  staticBvh: MeshBVH | null = null;
  private triBody: Int32Array = new Int32Array(0);
  dynamics: Body[] = [];
  /** BoxShape3D bodies (OBB): Godot recovers a capsule that starts inside a box along the shallowest axis */
  boxes: { body: Body; m: THREE.Matrix4; inv: THREE.Matrix4; half: THREE.Vector3; aabb: THREE.Box3 }[] = [];

  add(b: Omit<Body, 'id'>): Body { const body = { ...b, id: this.bodies.length } as Body; this.bodies.push(body); return body; }

  build() {
    const stat = this.bodies.filter((b) => !b.dynamic && b.tris.length);
    let n = 0; for (const b of stat) n += b.tris.length;
    const all = new Float32Array(n); const map = new Int32Array(n / 9); let o = 0, t = 0;
    for (const b of stat) { all.set(b.tris, o); o += b.tris.length; for (let i = 0; i < b.tris.length / 9; i++) map[t++] = b.id; }
    this.triBody = map;
    this.staticBvh = n ? new MeshBVH(triGeometry(all), BVH_OPTS) : null;
    this.dynamics = this.bodies.filter((b) => b.dynamic && b.tris.length);
    this.boxes = [];
    for (const b of this.bodies) { const src = b.userData?.src; if (!src || src.shape !== 'box' || src.type === 'Area3D' || !src.xf || !src.size || !b.tris.length) continue;
      const x = src.xf; const m = new THREE.Matrix4().set(x[0], x[3], x[6], x[9], x[1], x[4], x[7], x[10], x[2], x[5], x[8], x[11], 0, 0, 0, 1);
      this.boxes.push({ body: b, m, inv: m.clone().invert(), half: new THREE.Vector3(src.size[0] / 2, src.size[1] / 2, src.size[2] / 2), aabb: new THREE.Box3().setFromBufferAttribute(new THREE.BufferAttribute(b.tris, 3)) }); }
    for (const b of this.dynamics) { b.bvh = new MeshBVH(triGeometry(b.tris), BVH_OPTS); b.box = new THREE.Box3().setFromBufferAttribute(new THREE.BufferAttribute(b.tris, 3)); }
  }

  /** Visit every active triangle overlapping `box` that matches `mask`; cb gets (triangle, body) and may return true to stop. */
  eachTriangle(box: THREE.Box3, mask: number, cb: (tri: ExtendedTriangle, body: Body) => boolean | void) {
    if (this.staticBvh) {
      this.staticBvh.shapecast({
        intersectsBounds: (b) => b.intersectsBox(box),
        intersectsTriangle: (tri: ExtendedTriangle, ti: number) => { const body = this.bodies[this.triBody[ti]]; if (!body.active || !(body.layer & mask)) return false; return cb(tri, body) === true; },
      });
    }
    for (const body of this.dynamics) {
      if (!body.active || !(body.layer & mask) || !body.box!.intersectsBox(box)) continue;
      let stop = false;
      body.bvh!.shapecast({ intersectsBounds: (b) => b.intersectsBox(box), intersectsTriangle: (tri: ExtendedTriangle) => { if (cb(tri, body) === true) { stop = true; return true; } return false; } });
      if (stop) return;
    }
  }

  raycast(from: THREE.Vector3, to: THREE.Vector3, mask: number, filter?: (b: Body) => boolean): Hit | null {
    const dir = _v.subVectors(to, from); const len = dir.length(); if (len < 1e-6) return null; dir.divideScalar(len);
    _ray.set(from, dir); let best: Hit | null = null;
    const consider = (h: THREE.Intersection | null | undefined, body: Body) => {
      if (!h || h.distance > len || (best && h.distance >= best.distance)) return;
      const nrm = h.face ? h.face.normal.clone() : new THREE.Vector3(0, 1, 0); if (nrm.dot(dir) > 0) nrm.negate();
      best = { point: h.point.clone(), normal: nrm, distance: h.distance, body };
    };
    if (this.staticBvh) {
      const hits = this.staticBvh.raycast(_ray, THREE.DoubleSide, 0, len) as THREE.Intersection[];
      for (const h of hits) { const body = this.bodies[this.triBody[h.faceIndex!]]; if (body.active && (body.layer & mask) && (!filter || filter(body))) consider(h, body); }
    }
    for (const body of this.dynamics) {
      if (!body.active || !(body.layer & mask) || (filter && !filter(body))) continue;
      if (!_ray.intersectsBox(body.box!)) continue;
      consider(body.bvh!.raycastFirst(_ray, THREE.DoubleSide, 0, len) as THREE.Intersection, body);
    }
    return best;
  }

  /** Bodies whose triangles come within `r` of `c` (Godot intersect_shape with a SphereShape3D). */
  overlapSphere(c: THREE.Vector3, r: number, mask: number): Body[] {
    const out = new Set<Body>(); _box.min.set(c.x - r, c.y - r, c.z - r); _box.max.set(c.x + r, c.y + r, c.z + r);
    this.eachTriangle(_box, mask, (tri, body) => { if (out.has(body)) return; tri.closestPointToPoint(c, _p1); if (_p1.distanceToSquared(c) <= r * r || pointInsideClosed(body, c)) out.add(body); });
    return [...out];
  }
}

/** A body's sphere centre inside its (closed) box volume also counts as an overlap. */
function pointInsideClosed(body: Body, c: THREE.Vector3) { return !!body.box && body.userData.closed && body.box.containsPoint(c); }

// ---------------- CharacterBody3D-style capsule mover ----------------
export interface Capsule { radius: number; height: number } // Godot CapsuleShape3D: height includes both caps
export interface MoveOpts { floorSnap: number; floorMaxAngle: number; mask: number; maxSlides?: number }
export interface MoveResult { onFloor: boolean; onWall: boolean; onCeiling: boolean; floorNormal: THREE.Vector3; collisions: SlideCollision[] }

/** Segment of the capsule axis in world space for a body origin at its feet (capsule centred at height/2). */
function capsuleSegment(pos: THREE.Vector3, cap: Capsule, out: THREE.Line3, yOff = 0) {
  const half = Math.max(0, cap.height / 2 - cap.radius);
  out.start.set(pos.x, pos.y + cap.height / 2 - half + yOff, pos.z); out.end.set(pos.x, pos.y + cap.height / 2 + half + yOff, pos.z);
  return out;
}

/** Push the capsule out of every triangle; returns contact normals. */
function depenetrate(world: CollisionWorld, pos: THREE.Vector3, cap: Capsule, mask: number, contacts: SlideCollision[], floorCos: number) {
  for (let iter = 0; iter < 4; iter++) {
    capsuleSegment(pos, cap, _seg);
    _box.makeEmpty(); _box.expandByPoint(_seg.start); _box.expandByPoint(_seg.end); _box.expandByScalar(cap.radius);
    let moved = false;
    world.eachTriangle(_box, mask, (tri, body) => {
      tri.closestPointToSegment(_seg, _p1, _p2); // _p1 on triangle, _p2 on segment
      const d = _p1.distanceTo(_p2);
      if (d >= cap.radius - 1e-5) return;
      const n = d > 1e-6 ? _v.subVectors(_p2, _p1).divideScalar(d) : tri.getNormal(_v);
      const depth = cap.radius - d;
      if (n.y > floorCos) pos.y += depth / n.y; // floors push straight up (Godot floor_stop_on_slope: no slope creep)
      else pos.addScaledVector(n, depth);
      contacts.push({ normal: n.clone(), point: _p1.clone(), body });
      moved = true;
    });
    // capsule axis fully inside a BoxShape3D: no triangle is within radius, so push out along the shallowest box axis
    for (const bx of world.boxes) {
      if (!bx.body.active || !(bx.body.layer & mask)) continue;
      const mid = _p2.copy(_seg.start).add(_seg.end).multiplyScalar(0.5);
      if (!bx.aabb.containsPoint(mid)) continue;
      const l = _p1.copy(mid).applyMatrix4(bx.inv);
      if (Math.abs(l.x) >= bx.half.x || Math.abs(l.y) >= bx.half.y || Math.abs(l.z) >= bx.half.z) continue;
      const px = bx.half.x - Math.abs(l.x) + cap.radius, pz = bx.half.z - Math.abs(l.z) + cap.radius, py = bx.half.y - l.y;
      const ln = new THREE.Vector3(); let depth: number;
      if (py <= px && py <= pz) { ln.set(0, 1, 0); depth = py + 1e-3; } else if (px <= pz) { ln.set(Math.sign(l.x) || 1, 0, 0); depth = px; } else { ln.set(0, 0, Math.sign(l.z) || 1); depth = pz; }
      const n = ln.transformDirection(bx.m);
      pos.addScaledVector(n, depth); contacts.push({ normal: n.clone(), point: pos.clone(), body: bx.body }); moved = true;
    }
    if (!moved) break;
  }
}

/** Godot CharacterBody3D.move_and_slide equivalent. Mutates pos/vel. */
export function moveAndSlide(world: CollisionWorld, pos: THREE.Vector3, vel: THREE.Vector3, dt: number, cap: Capsule, o: MoveOpts, wasOnFloor: boolean): MoveResult {
  const floorCos = Math.cos(o.floorMaxAngle);
  const res: MoveResult = { onFloor: false, onWall: false, onCeiling: false, floorNormal: new THREE.Vector3(0, 1, 0), collisions: [] };
  const motion = vel.clone().multiplyScalar(dt);
  const steps = Math.max(1, Math.ceil(motion.length() / (cap.radius * 0.5)));
  motion.divideScalar(steps);
  for (let s = 0; s < steps; s++) {
    pos.add(motion);
    const contacts: SlideCollision[] = [];
    depenetrate(world, pos, cap, o.mask, contacts, floorCos);
    for (const c of contacts) {
      res.collisions.push(c);
      const vn = vel.dot(c.normal);
      if (c.normal.y > floorCos) { res.onFloor = true; res.floorNormal.copy(c.normal); if (vel.y < 0) vel.y = 0; if (motion.y < 0) motion.y = 0; }
      else if (c.normal.y < -0.7) { res.onCeiling = true; if (vel.y > 0) vel.y = 0; if (motion.y > 0) motion.y = 0; }
      else {
        res.onWall = true;
        const wn = _v.set(c.normal.x, 0, c.normal.z).normalize(); // floor_block_on_wall: walls never lift the body
        const d = vel.x * wn.x + vel.z * wn.z; if (d < 0) { vel.x -= wn.x * d; vel.z -= wn.z * d; }
        const dm = motion.x * wn.x + motion.z * wn.z; if (dm < 0) { motion.x -= wn.x * dm; motion.z -= wn.z * dm; }
      }
      void vn;
    }
  }
  // floor snap: keep contact on the way down slopes / small steps (only when we were grounded and are not rising)
  if (!res.onFloor && wasOnFloor && vel.y <= 0 && o.floorSnap > 0) {
    capsuleSegment(pos, cap, _seg);
    const from = new THREE.Vector3(pos.x, pos.y + cap.radius, pos.z), to = new THREE.Vector3(pos.x, pos.y - o.floorSnap, pos.z);
    const h = world.raycast(from, to, o.mask);
    if (h && h.normal.y > floorCos) { pos.y = h.point.y; res.onFloor = true; res.floorNormal.copy(h.normal); vel.y = 0; }
  }
  return res;
}
