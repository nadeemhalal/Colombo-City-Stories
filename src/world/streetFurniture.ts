import * as THREE from 'three';
import { dropAfterUpload } from './geom';
import type { CityData, Flat } from '../types';
import type { Collision } from './collision';
import type { RoadIndex } from './roads';
import type { RoadGraph } from '../traffic/roadGraph';
import { partKit, vehicleMaterial } from '../traffic/models';

// Bus stops (shelters at the kerb), bus stations, traffic lights at signalled junctions (which the
// traffic obeys). Positions come from OpenStreetMap; everything static is merged into one mesh per region.
// Railway and bus stations are in stations.ts.

const { box, limb, merge } = partKit;
type Part = THREE.BufferGeometry;

const CONCRETE_DARK = 0x8f8a80, POLE = 0x5b5f63, SIGN_BLUE = 0x1d4f91, BENCH = 0x7d5a3c;
const SIGNAL_BODY = 0x1b1d1f;
const REGION = 400;

/** green / amber / red timings (s) for a junction with two groups of approaches */
const GREEN = 14, AMBER = 3, ALL_RED = 1.5;
const CYCLE2 = 2 * (GREEN + AMBER + ALL_RED);
/** a signalled crossing on a plain road: traffic green, then a pedestrian phase */
const X_GREEN = 20, X_RED = 9, CYCLE1 = X_GREEN + AMBER + X_RED;

export const Light = { Red: 0, Amber: 1, Green: 2 } as const;
export type Light = (typeof Light)[keyof typeof Light];

interface Junction { groups: number; offset: number; state: Light[] /* per group */ }
interface Approach { j: number; group: number; head: number }
/** where an edge's traffic must stop: distance along the edge of the stop line (may be past its end) */
export interface StopLine { s: number; approach: number }
export interface BusStopMark { s: number; id: number }

const rand = (() => {
  let seed = 90210;
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
})();

export class StreetFurniture {
  group = new THREE.Group();
  private junctions: Junction[] = [];
  private approaches: Approach[] = [];
  private stopLines = new Map<number, StopLine>();
  private busMarks = new Map<number, BusStopMark>();
  private lenses: THREE.InstancedMesh[] = [];
  private time = 0;
  /** zebra crossings: middle, direction of the road, and the approach whose light stops the cars */
  private zebras: { x: number; z: number; dx: number; dz: number; approach: number }[] = [];
  private lastNight = -1;
  /** for the debug overlay / tests */
  stats = { stops: 0, shelters: 0, junctions: 0, heads: 0 };

  constructor(city: CityData, private graph: RoadGraph, private collision: Collision, private tarmac: RoadIndex) {
    this.group.name = 'street-furniture';
    const regions = new Map<number, Part[]>();
    const put = (x: number, z: number, parts: Part[]) => {
      const k = (Math.floor(x / REGION) + 100) * 1000 + Math.floor(z / REGION) + 100;
      let r = regions.get(k);
      if (!r) regions.set(k, (r = []));
      r.push(...parts);
    };
    const heads: THREE.Matrix4[] = [];
    this.buildSignals(city.signals ?? [], put, heads);
    this.buildBusStops(city.busStops ?? [], put);

    const mat = vehicleMaterial();
    for (const parts of regions.values()) {
      const merged = merge(parts);
      const m = new THREE.Mesh(merged, mat);
      m.castShadow = true;
      m.receiveShadow = true;
      merged.computeBoundingSphere();
      dropAfterUpload(merged);
      this.group.add(m);
    }
    // signal lenses: red, amber, green, one instance per head; colours change with the light
    const lensGeo = new THREE.CylinderGeometry(0.095, 0.095, 0.03, 12).rotateX(Math.PI / 2);
    // in their own group so distance culling of the poles (by region) leaves them alone; they never cast shadows
    const lensGroup = new THREE.Group();
    this.group.add(lensGroup);
    [0.31, 0, -0.31].forEach((dy) => {
      const mesh = new THREE.InstancedMesh(lensGeo, new THREE.MeshBasicMaterial({ toneMapped: false }), Math.max(1, heads.length));
      const off = new THREE.Matrix4().makeTranslation(0, dy, 0.14);
      heads.forEach((h, i) => mesh.setMatrixAt(i, h.clone().multiply(off)));
      mesh.count = heads.length;
      mesh.setColorAt(0, new THREE.Color());
      this.lenses.push(mesh);
      lensGroup.add(mesh);
    });
    this.stats.heads = heads.length;
    this.stats.junctions = this.junctions.length;
    this.update(0, 0);
  }

  // ---------------------------------------------------------------- traffic signals

  private buildSignals(sig: Flat, put: (x: number, z: number, p: Part[]) => void, heads: THREE.Matrix4[]) {
    const g = this.graph;
    if (!sig.length) return;
    // incoming edges per node, and how many roads meet there
    const incoming = new Map<number, number[]>();
    g.edges.forEach((e, id) => { let l = incoming.get(e.b); if (!l) incoming.set(e.b, (l = [])); l.push(id); });
    const degree = (n: number) => {
      const nb = new Set<number>();
      for (const id of g.nodes[n].out) nb.add(g.edges[id].b);
      for (const id of incoming.get(n) ?? []) nb.add(g.edges[id].a);
      return nb.size;
    };
    const nodesNear = (x: number, z: number, r: number) => {
      const out = new Set<number>();
      for (const id of g.edgesNear(x, z, r)) {
        const e = g.edges[id];
        for (const n of [e.a, e.b]) if (Math.hypot(g.nodes[n].x - x, g.nodes[n].z - z) <= r) out.add(n);
      }
      return [...out];
    };

    // each signal node -> the junction it controls (or a crossing on a plain road)
    const picked: { n: number; crossing: boolean }[] = [];
    for (let i = 0; i < sig.length; i += 2) {
      const x = sig[i], z = sig[i + 1];
      const near = nodesNear(x, z, 35).sort((a, b) => Math.hypot(g.nodes[a].x - x, g.nodes[a].z - z) - Math.hypot(g.nodes[b].x - x, g.nodes[b].z - z));
      const j = near.find((n) => degree(n) >= 3);
      if (j !== undefined) picked.push({ n: j, crossing: false });
      else if (near.length && Math.hypot(g.nodes[near[0]].x - x, g.nodes[near[0]].z - z) < 6) picked.push({ n: near[0], crossing: true });
    }
    // merge nodes of one junction (dual carriageways meet at several nodes)
    const clusters: { nodes: Set<number>; crossing: boolean }[] = [];
    for (const p of picked) {
      const P = g.nodes[p.n];
      const c = clusters.find((c) => c.crossing === p.crossing && [...c.nodes].some((n) => Math.hypot(g.nodes[n].x - P.x, g.nodes[n].z - P.z) < 25));
      if (c) c.nodes.add(p.n);
      else clusters.push({ nodes: new Set([p.n]), crossing: p.crossing });
    }

    for (const c of clusters) {
      const ji = this.junctions.length;
      const app = [...c.nodes].flatMap((n) => (incoming.get(n) ?? []).filter((id) => !c.nodes.has(g.edges[id].a)));
      if (app.length < 2 && !c.crossing) continue;
      if (!app.length) continue;
      // group approaches by axis: those within 45 degrees of the first approach (either way) go together
      const ax = g.edges[app[0]];
      let groups = 1;
      const groupOf = (id: number) => {
        if (c.crossing) return 0;
        const e = g.edges[id];
        const along = Math.abs(e.dx * ax.dx + e.dz * ax.dz);
        return along > Math.SQRT1_2 ? 0 : 1;
      };
      for (const id of app) if (groupOf(id) === 1) groups = 2;
      this.junctions.push({ groups, offset: rand() * 40, state: [Light.Green, Light.Red] });
      // the widest road here sets how far back cars stop
      const wide = Math.max(...app.map((id) => g.edges[id].w));
      for (const id of app) {
        const e = g.edges[id];
        const stopDist = c.crossing ? 3 : Math.min(14, wide / 2 + 2.5);
        const ai = this.approaches.length;
        const approach: Approach = { j: ji, group: groupOf(id), head: -1 };
        this.approaches.push(approach);
        // stop lines back along the approach, through plain road nodes, so cars see them in time
        let cur = id, ahead = 0, guard = 0;
        while (guard++ < 12) {
          const ce = g.edges[cur];
          const s = ce.len + ahead - stopDist;
          if (!this.stopLines.has(cur)) this.stopLines.set(cur, { s, approach: ai });
          ahead += ce.len;
          if (ahead > 60 || degree(ce.a) !== 2) break;
          const prev = (incoming.get(ce.a) ?? []).find((p) => g.edges[p].a !== ce.b);
          if (prev === undefined) break;
          cur = prev;
        }
        // zebra crossing between the stop line and the junction, across the whole road
        if (e.len > stopDist + 1) {
          const zx = g.nodes[e.b].x - e.dx * (stopDist - 1.7), zz = g.nodes[e.b].z - e.dz * (stopDist - 1.7);
          this.zebras.push({ x: zx, z: zz, dx: e.dx, dz: e.dz, approach: ai });
          const m = new THREE.Matrix4().compose(new THREE.Vector3(zx, 0, zz), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(e.dx, e.dz)), new THREE.Vector3(1, 1, 1));
          const bars = Math.max(3, Math.floor((e.w - 0.4) / 0.95));
          const paint: Part[] = [];
          for (let k = 0; k < bars; k++) paint.push(box(0.48, 0.02, 2.4, (k - (bars - 1) / 2) * 0.95, 0.075, 0, 0xd9d8d0).applyMatrix4(m));
          put(zx, zz, paint);
        }
        // the signal: on the left kerb at the stop line, facing the cars coming up to it
        const B = g.nodes[e.b];
        const lx = e.dz, lz = -e.dx;
        const kerb = e.w / 2 + 0.7;
        const px = B.x - e.dx * stopDist + lx * kerb, pz = B.z - e.dz * stopDist + lz * kerb;
        if (this.collision.pointBlocked(px, 0.5, pz) || this.onCarriageway(px, pz)) continue;
        const h = Math.atan2(-e.dx, -e.dz);
        const m = new THREE.Matrix4().compose(new THREE.Vector3(px, 0, pz), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), h), new THREE.Vector3(1, 1, 1));
        approach.head = heads.length;
        heads.push(m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 2.75, 0)));
        put(px, pz, signalPole().map((p) => p.applyMatrix4(m)));
        this.collision.addCircle(px, pz, 0.15, 3.5);
      }
    }
  }

  /** the light an edge's traffic faces, if it leads to a signal (and where the stop line is) */
  stopLine(edge: number): StopLine | undefined { return this.stopLines.get(edge); }
  light(st: StopLine): Light {
    const a = this.approaches[st.approach];
    return this.junctions[a.j].state[a.group];
  }
  approachLight(approach: number): Light {
    const a = this.approaches[approach];
    return this.junctions[a.j].state[a.group];
  }
  /** the approach whose zebra crossing lies across a road running (dx, dz), within r metres along it */
  crossingNear(x: number, z: number, dx: number, dz: number, r: number): number | undefined {
    for (const c of this.zebras) {
      if (Math.abs(c.x - x) > 14 || Math.abs(c.z - z) > 14) continue;
      if (Math.abs(c.dx * dx + c.dz * dz) > 0.95 && Math.abs((x - c.x) * dx + (z - c.z) * dz) < r && Math.abs((x - c.x) * dz - (z - c.z) * dx) < 11) return c.approach;
    }
    return undefined;
  }
  busStop(edge: number): BusStopMark | undefined { return this.busMarks.get(edge); }

  /** advance the signal cycles and recolour the lenses; night 0..1 makes them brighter (for bloom) */
  update(dt: number, night: number) {
    this.time += dt;
    let changed = false;
    for (const j of this.junctions) {
      const before0 = j.state[0], before1 = j.state[1];
      if (j.groups === 1) {
        const t = (this.time + j.offset) % CYCLE1;
        j.state[0] = t < X_GREEN ? Light.Green : t < X_GREEN + AMBER ? Light.Amber : Light.Red;
      } else {
        const t = (this.time + j.offset) % CYCLE2, half = GREEN + AMBER + ALL_RED;
        const phase = (u: number) => (u < GREEN ? Light.Green : u < GREEN + AMBER ? Light.Amber : Light.Red);
        j.state[0] = t < half ? phase(t) : Light.Red;
        j.state[1] = t >= half ? phase(t - half) : Light.Red;
      }
      if (j.state[0] !== before0 || j.state[1] !== before1) changed = true;
    }
    const n = Math.round(night * 10) / 10;
    if (!changed && n === this.lastNight) return;
    this.lastNight = n;
    const k = 1 + 2.2 * n;
    const on = [new THREE.Color(1.0 * k, 0.12 * k, 0.08 * k), new THREE.Color(1.0 * k, 0.62 * k, 0.05 * k), new THREE.Color(0.15 * k, 1.0 * k, 0.4 * k)];
    const off = [new THREE.Color(0.16, 0.03, 0.03), new THREE.Color(0.16, 0.11, 0.02), new THREE.Color(0.02, 0.13, 0.05)];
    const lensFor = [Light.Red, Light.Amber, Light.Green];
    for (const a of this.approaches) {
      if (a.head < 0) continue;
      const st = this.junctions[a.j].state[a.group];
      for (let li = 0; li < 3; li++) this.lenses[li].setColorAt(a.head, st === lensFor[li] ? on[li] : off[li]);
    }
    for (const l of this.lenses) if (l.instanceColor) l.instanceColor.needsUpdate = true;
  }

  // ---------------------------------------------------------------- bus stops

  /** nearest drivable road edge to (x, z): edge id, distance along it and how far off its centre line */
  private nearestEdge(x: number, z: number, r: number) {
    const g = this.graph;
    let best = -1, bs = 0, bd = r, side = 1;
    for (const id of g.edgesNear(x, z, r + 50)) {
      const e = g.edges[id], A = g.nodes[e.a];
      const s = THREE.MathUtils.clamp((x - A.x) * e.dx + (z - A.z) * e.dz, 0, e.len);
      const px = A.x + e.dx * s, pz = A.z + e.dz * s;
      const d = Math.hypot(x - px, z - pz);
      // prefer the direction whose left kerb (the bus's side) the stop is on
      const left = (x - px) * e.dz - (z - pz) * e.dx >= 0;
      const score = d - (left ? 0.5 : 0);
      if (score < bd) { bd = score; best = id; bs = s; side = left ? 1 : -1; }
    }
    return best < 0 ? null : { id: best, s: bs, side };
  }

  /** is this spot on a carriageway (say the other half of a divided road)? */
  private onCarriageway(x: number, z: number): boolean {
    if (this.tarmac.on(x, z, 0.1)) return true;
    const g = this.graph;
    return g.edgesNear(x, z, 80).some((id) => {
      const e = g.edges[id], A = g.nodes[e.a];
      const s = THREE.MathUtils.clamp((x - A.x) * e.dx + (z - A.z) * e.dz, 0, e.len);
      return Math.hypot(x - A.x - e.dx * s, z - A.z - e.dz * s) < e.w / 2 + 0.1;
    });
  }

  private buildBusStops(stops: Flat, put: (x: number, z: number, p: Part[]) => void) {
    const g = this.graph;
    let id = 0;
    for (let i = 0; i < stops.length; i += 3) {
      const x = stops[i], z = stops[i + 1], shelter = stops[i + 2] === 1;
      const ne = this.nearestEdge(x, z, 30);
      if (!ne) continue;
      const e = g.edges[ne.id], A = g.nodes[e.a];
      // always on the left kerb of the chosen direction, so buses going that way pull in to it
      const lx = e.dz, lz = -e.dx;
      const cx = A.x + e.dx * ne.s, cz = A.z + e.dz * ne.s;
      let placed = false;
      for (const off of shelter ? [e.w / 2 + 1.9, e.w / 2 + 1.3] : []) {
        const px = cx + lx * off, pz = cz + lz * off;
        if (this.blockedBox(px, pz, e.dx, e.dz, 2.2, 1.0)) continue;
        if ([-2, 0, 2].some((s) => [0, 0.85].some((o) => this.onCarriageway(px + e.dx * s + lx * o, pz + e.dz * s + lz * o)))) continue;
        const h = Math.atan2(-lx, -lz); // open side faces the road
        const m = new THREE.Matrix4().compose(new THREE.Vector3(px, 0, pz), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), h), new THREE.Vector3(1, 1, 1));
        put(px, pz, busShelter(rand()).map((p) => p.applyMatrix4(m)));
        // back wall and roof posts
        const bx = px + lx * 0.75, bz = pz + lz * 0.75;
        const wx = e.dx * 2.0, wz = e.dz * 2.0, tx = lx * 0.08, tz = lz * 0.08;
        this.collision.addPolygon([bx - wx - tx, bz - wz - tz, bx + wx - tx, bz + wz - tz, bx + wx + tx, bz + wz + tz, bx - wx + tx, bz - wz + tz], undefined, 2.4);
        for (const s of [1, -1]) this.collision.addCircle(px - lx * 0.75 + e.dx * 1.9 * s, pz - lz * 0.75 + e.dz * 1.9 * s, 0.08, 2.4);
        placed = true;
        this.stats.shelters++;
        break;
      }
      if (!placed) {
        // just the sign by the kerb
        const off = e.w / 2 + 0.6, px = cx + lx * off, pz = cz + lz * off;
        if (this.collision.pointBlocked(px, 0.5, pz) || this.onCarriageway(px, pz)) continue;
        const h = Math.atan2(-lx, -lz);
        const m = new THREE.Matrix4().compose(new THREE.Vector3(px, 0, pz), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), h), new THREE.Vector3(1, 1, 1));
        put(px, pz, busSign(0, 0).map((p) => p.applyMatrix4(m)));
        this.collision.addCircle(px, pz, 0.06, 2.6);
      }
      // buses pull up with their door by the stop
      if (!this.busMarks.has(ne.id)) this.busMarks.set(ne.id, { s: ne.s, id: id++ });
      this.stats.stops++;
    }
  }

  /** is a rectangle (half length hl along d, half depth hd across) blocked by a building */
  private blockedBox(x: number, z: number, dx: number, dz: number, hl: number, hd: number) {
    for (const a of [-1, 0, 1]) for (const b of [-1, 1]) {
      if (this.collision.pointBlocked(x + dx * hl * a + dz * hd * b, 0.5, z + dz * hl * a - dx * hd * b)) return true;
    }
    return false;
  }
}

function signalPole(): Part[] {
  return [
    limb([0, 0, 0], [0, 2.3, 0], 0.07, POLE),
    box(0.36, 1.0, 0.26, 0, 2.75, 0, SIGNAL_BODY), // housing
    box(0.5, 1.12, 0.03, 0, 2.75, -0.14, 0x111111), // backboard
    ...[0.31, 0, -0.31].map((dy) => box(0.26, 0.04, 0.14, 0, 2.75 + dy + 0.12, 0.2, SIGNAL_BODY)), // visors
    box(0.25, 0.08, 0.25, 0, 0.04, 0, CONCRETE_DARK),
  ];
}

function bench(): Part[] {
  return [
    box(1.8, 0.06, 0.42, 0, 0.46, 0, BENCH), box(1.8, 0.35, 0.05, 0, 0.7, -0.2, BENCH),
    box(0.06, 0.45, 0.4, 0.8, 0.22, 0, POLE), box(0.06, 0.45, 0.4, -0.8, 0.22, 0, POLE),
  ];
}

/** the blue bus stop sign on a pole, at local (x, z) */
function busSign(x: number, z: number): Part[] {
  return [
    limb([x, 0, z], [x, 2.6, z], 0.035, POLE),
    box(0.55, 0.38, 0.04, x, 2.45, z + 0.04, SIGN_BLUE),
    box(0.34, 0.16, 0.01, x, 2.47, z + 0.065, 0xf2f2f2), // bus pictogram plate
    box(0.22, 0.07, 0.012, x, 2.48, z + 0.072, SIGN_BLUE),
  ];
}

/** concrete bus shelter, open towards local +Z (the road) */
function busShelter(r: number): Part[] {
  const wall = r < 0.4 ? 0xd9d1bf : r < 0.7 ? 0xc9d6dc : 0xe1d5b8;
  const roof = r < 0.5 ? 0x7c2d24 : 0x3d5568;
  return [
    box(4.4, 0.15, 1.9, 0, 0.075, 0, CONCRETE_DARK),
    box(4.0, 2.1, 0.14, 0, 1.2, -0.75, wall),
    box(0.14, 2.1, 1.0, 1.95, 1.2, -0.3, wall), box(0.14, 2.1, 1.0, -1.95, 1.2, -0.3, wall),
    box(4.5, 0.12, 2.3, 0, 2.4, 0.05, roof, 0.07),
    limb([1.9, 0.15, 0.75], [1.9, 2.35, 0.75], 0.06, POLE), limb([-1.9, 0.15, 0.75], [-1.9, 2.35, 0.75], 0.06, POLE),
    ...bench().map((g) => g.translate(0, 0.15, -0.42)),
    ...busSign(2.55, 0.85),
    box(1.6, 0.6, 0.03, -0.6, 1.5, -0.67, 0x2f6d9e), // poster panel
  ];
}
