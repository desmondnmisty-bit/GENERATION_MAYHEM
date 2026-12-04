// NavigationServer3D stand-in for the Dockyard NavRegion: the baked navmesh polygons (exported verbatim), edge-shared
// adjacency, NavigationLink3D connections (link_connection_radius 1.0, navigation layers per role), A* over polygons and
// a simple-stupid-funnel string pull. Returns a path whose link entries make the agent fire link_reached.
import * as THREE from 'three';

export enum LinkKind { RAMP, GAP, RAIL, SEAM }
export const NAV_LAYER = { WALKABLE: 1, RAMP: 2, GAP: 4, RAIL: 8 };
export interface NavLink { name: string; id: string; kind: LinkKind; start: THREE.Vector3; end: THREE.Vector3; bidirectional: boolean; layers: number; v: Record<string, any>; from: number[]; to: number[] }
export interface PathPoint { p: THREE.Vector3; link?: NavLink; exit?: THREE.Vector3 }

interface Poly { verts: number[]; center: THREE.Vector3; nbr: { poly: number; a: number; b: number }[]; links: { link: NavLink; to: number; start: THREE.Vector3; end: THREE.Vector3 }[] }

export class NavMesh {
  v: THREE.Vector3[]; polys: Poly[] = []; links: NavLink[] = [];
  constructor(data: { vertices: number[][]; polygons: number[][]; links?: { name: string; start: number[]; end: number[]; bidirectional: boolean }[] }, linkVars: Map<string, Record<string, any>>) {
    this.v = data.vertices.map((a) => new THREE.Vector3(a[0], a[1], a[2]));
    const edge = new Map<string, { poly: number; a: number; b: number }>();
    data.polygons.forEach((vs, i) => {
      const c = new THREE.Vector3(); for (const k of vs) c.add(this.v[k]); c.divideScalar(vs.length);
      this.polys.push({ verts: vs, center: c, nbr: [], links: [] });
    });
    // shared edges (same vertex indices) + coincident edges by position (edge_connection_margin)
    const key = (p: THREE.Vector3) => `${Math.round(p.x * 20)},${Math.round(p.y * 20)},${Math.round(p.z * 20)}`;
    data.polygons.forEach((vs, i) => {
      for (let e = 0; e < vs.length; e++) {
        const a = vs[e], b = vs[(e + 1) % vs.length]; const ka = key(this.v[a]), kb = key(this.v[b]);
        const k = ka < kb ? ka + '|' + kb : kb + '|' + ka; const o = edge.get(k);
        if (o && o.poly !== i) { this.polys[i].nbr.push({ poly: o.poly, a, b }); this.polys[o.poly].nbr.push({ poly: i, a: o.a, b: o.b }); } else edge.set(k, { poly: i, a, b });
      }
    });
    for (const l of data.links ?? []) {
      const lv = linkVars.get(l.name) ?? {}; const kind = (lv.kind ?? 3) as LinkKind;
      const layers = kind === LinkKind.RAMP ? NAV_LAYER.RAMP : kind === LinkKind.GAP ? NAV_LAYER.GAP : kind === LinkKind.RAIL ? NAV_LAYER.RAIL : NAV_LAYER.WALKABLE;
      const link: NavLink = { name: l.name, id: lv.link_id ?? l.name, kind, start: new THREE.Vector3(...l.start), end: new THREE.Vector3(...l.end), bidirectional: l.bidirectional, layers, v: lv, from: [], to: [] };
      const ps = this.closestPoly(link.start, 1.0), pe = this.closestPoly(link.end, 1.0);
      if (ps < 0 || pe < 0) continue;
      this.polys[ps].links.push({ link, to: pe, start: link.start, end: link.end });
      if (l.bidirectional) this.polys[pe].links.push({ link, to: ps, start: link.end, end: link.start });
      this.links.push(link);
    }
  }
  /** closest point on polygon i */
  private closestOn(i: number, p: THREE.Vector3, out: THREE.Vector3) {
    const vs = this.polys[i].verts; const tri = new THREE.Triangle(); let best = Infinity; const q = new THREE.Vector3();
    for (let k = 1; k < vs.length - 1; k++) { tri.set(this.v[vs[0]], this.v[vs[k]], this.v[vs[k + 1]]); tri.closestPointToPoint(p, q); const d = q.distanceToSquared(p); if (d < best) { best = d; out.copy(q); } }
    return best;
  }
  closestPoly(p: THREE.Vector3, maxDist = Infinity) {
    let bi = -1, bd = maxDist * maxDist; const q = new THREE.Vector3();
    for (let i = 0; i < this.polys.length; i++) { const d = this.closestOn(i, p, q); if (d < bd) { bd = d; bi = i; } }
    return bi;
  }
  closestPoint(p: THREE.Vector3) { const i = this.closestPoly(p); const q = p.clone(); if (i >= 0) this.closestOn(i, p, q); return q; }
  findPath(from: THREE.Vector3, to: THREE.Vector3, layers: number): PathPoint[] {
    const s = this.closestPoly(from), g = this.closestPoly(to); if (s < 0 || g < 0) return [];
    const end = to.clone(); this.closestOn(g, to, end);
    // A* (polygon centres; entering a link costs its length)
    const n = this.polys.length; const gS = new Float64Array(n).fill(Infinity); const came: ({ from: number; via?: { link: NavLink; start: THREE.Vector3; end: THREE.Vector3 }; a?: number; b?: number } | null)[] = new Array(n).fill(null);
    const open: number[] = [s]; gS[s] = 0; const fS = new Float64Array(n).fill(Infinity); fS[s] = from.distanceTo(end); const closed = new Uint8Array(n);
    while (open.length) {
      let bi = 0; for (let i = 1; i < open.length; i++) if (fS[open[i]] < fS[open[bi]]) bi = i;
      const cur = open.splice(bi, 1)[0]; if (cur === g) break; closed[cur] = 1;
      const pc = this.polys[cur];
      const relax = (to: number, cost: number, rec: any) => { if (closed[to]) return; const ng = gS[cur] + cost; if (ng < gS[to]) { gS[to] = ng; fS[to] = ng + this.polys[to].center.distanceTo(end); came[to] = rec; if (!open.includes(to)) open.push(to); } };
      if (layers & NAV_LAYER.WALKABLE) for (const nb of pc.nbr) relax(nb.poly, pc.center.distanceTo(this.polys[nb.poly].center), { from: cur, a: nb.a, b: nb.b });
      for (const l of pc.links) if (l.link.layers & layers) relax(l.to, pc.center.distanceTo(l.start) + l.start.distanceTo(l.end) + l.end.distanceTo(this.polys[l.to].center), { from: cur, via: l });
    }
    if (s !== g && !came[g]) return [];
    // walk back into segments split at links
    const chain: { poly: number; rec: any }[] = []; let c = g; while (c !== s) { const r = came[c]!; chain.push({ poly: c, rec: r }); c = r.from; } chain.reverse();
    const out: PathPoint[] = []; let segStart = from.clone(); let portals: [THREE.Vector3, THREE.Vector3][] = [];
    const flush = (goal: THREE.Vector3) => { for (const p of this.funnel(segStart, goal, portals)) out.push({ p }); portals = []; };
    for (const step of chain) {
      if (step.rec.via) { const l = step.rec.via; flush(l.start.clone()); out.push({ p: l.start.clone(), link: l.link, exit: l.end.clone() }); segStart = l.end.clone(); }
      else portals.push(this.portal(step.rec.from, step.rec.a, step.rec.b));
    }
    flush(end);
    return out;
  }
  /** portal (left, right) as seen moving out of polygon `from` */
  private portal(from: number, a: number, b: number): [THREE.Vector3, THREE.Vector3] {
    const pa = this.v[a], pb = this.v[b], c = this.polys[from].center;
    // polygons are wound so that, looking down, (a->b) has the polygon on one side; pick left/right by cross product
    const cr = (pb.x - pa.x) * (c.z - pa.z) - (pb.z - pa.z) * (c.x - pa.x);
    return cr > 0 ? [pa.clone(), pb.clone()] : [pb.clone(), pa.clone()];
  }
  private funnel(start: THREE.Vector3, goal: THREE.Vector3, portals: [THREE.Vector3, THREE.Vector3][]): THREE.Vector3[] {
    const pts = [...portals, [goal, goal] as [THREE.Vector3, THREE.Vector3]];
    const area = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z);
    const path: THREE.Vector3[] = []; let apex = start.clone(), left = start.clone(), right = start.clone(); let ai = -1, li = -1, ri = -1;
    for (let i = 0; i < pts.length; i++) {
      const [pl, pr] = pts[i];
      if (area(apex, right, pr) <= 0) { if (apex.equals(right) || area(apex, left, pr) > 0) { right = pr.clone(); ri = i; } else { path.push(left.clone()); apex = left.clone(); ai = li; left = apex.clone(); right = apex.clone(); li = ri = ai; i = ai; continue; } }
      if (area(apex, left, pl) >= 0) { if (apex.equals(left) || area(apex, right, pl) < 0) { left = pl.clone(); li = i; } else { path.push(right.clone()); apex = right.clone(); ai = ri; left = apex.clone(); right = apex.clone(); li = ri = ai; i = ai; continue; } }
    }
    path.push(goal.clone());
    return path;
  }
}
