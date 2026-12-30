import type { CityData } from '../types';
import { ROAD_TYPES } from '../types';
import { inNorth } from '../world/airportSite';

export interface GNode { x: number; z: number; out: number[] }
export interface GEdge {
  a: number; b: number;
  len: number;
  dx: number; dz: number; // unit direction a -> b
  speed: number; // m/s target for this road class
  w: number; // carriageway width
  oneway: boolean;
  /** 0 motorway .. 5 residential */
  cls: number;
  /** on a raised road: its heights, and how far along it this edge starts */
  up?: { s: number[]; y: number[] };
  s0: number;
}

// typical Colombo traffic speeds (m/s)
const CLASS_SPEED = [16, 12, 11, 10, 8.5, 6.5];
const DRIVEABLE = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'residential'];

export interface GraphOptions {
  /** road classes to include (default: drivable roads) */
  classes?: readonly string[];
  /** treat every way as two-way (pedestrians) */
  ignoreOneway?: boolean;
}

/** past the city limits, a little inside the edge of the map */
export const beyond = (B: CityData['bounds'], x: number, z: number) => !inNorth(x, z) && (x < B.minX + LIMIT || x > B.maxX - LIMIT || z < B.minZ + LIMIT || z > B.maxZ - LIMIT);
export const LIMIT = 14;

/** Directed road graph built from the road polylines. Ways connect where they share a vertex. */
export class RoadGraph {
  nodes: GNode[] = [];
  edges: GEdge[] = [];
  /** edges that lead somewhere: down the others there is nothing but dead ends */
  live: Uint8Array;
  /** edges beyond the city limits, which are closed (see src/world/cityLimits.ts) */
  shut: Uint8Array;
  /** every edge that ends at each node */
  into: number[][];
  private grid = new Map<number, number[]>();
  private static CELL = 100;

  constructor(city: CityData, opts: GraphOptions = {}) {
    const allowed = new Set(opts.classes ?? DRIVEABLE);
    const ids = new Map<string, number>();
    const node = (x: number, z: number) => {
      const k = `${x},${z}`;
      let id = ids.get(k);
      if (id === undefined) {
        id = this.nodes.push({ x, z, out: [] }) - 1;
        ids.set(k, id);
      }
      return id;
    };
    for (const r of city.roads) {
      const cls = ROAD_TYPES[r.t];
      // (a raised footbridge is for the player: the crowd walks at street level)
      if (!allowed.has(cls) || (r.up && cls === 'footway')) continue;
      const o = opts.ignoreOneway ? 0 : r.o;
      const p = r.p;
      let along = 0;
      for (let i = 0; i < p.length / 2 - 1; i++) {
        const a = node(p[i * 2], p[i * 2 + 1]);
        const b = node(p[i * 2 + 2], p[i * 2 + 3]);
        if (a === b) continue;
        const dx = this.nodes[b].x - this.nodes[a].x, dz = this.nodes[b].z - this.nodes[a].z;
        const len = Math.hypot(dx, dz), s0 = along;
        along += len;
        if (len < 0.3) continue;
        const base = { len, speed: CLASS_SPEED[r.t] ?? 6.5, w: r.w, oneway: !!r.o, cls: r.t, up: r.up, s0 };
        if (o !== -1) this.addEdge({ ...base, a, b, dx: dx / len, dz: dz / len });
        if (o !== 1) this.addEdge({ ...base, a: b, b: a, dx: -dx / len, dz: -dz / len });
      }
    }
    const B = city.bounds;
    this.into = this.nodes.map(() => []);
    this.edges.forEach((e, id) => this.into[e.b].push(id));
    // take away whatever leads only to dead ends, from the ends backwards
    this.live = new Uint8Array(this.edges.length).fill(1);
    this.shut = Uint8Array.from(this.edges, (e) => ([e.a, e.b].some((n) => beyond(B, this.nodes[n].x, this.nodes[n].z)) ? 1 : 0));
    const goesOn = (id: number) => { const e = this.edges[id]; return this.nodes[e.b].out.some((o) => this.live[o] && this.edges[o].b !== e.a); };
    this.shut.forEach((s, id) => { if (s) this.live[id] = 0; });
    const look = this.edges.map((_, id) => id);
    while (look.length) {
      const id = look.pop()!;
      if (!this.live[id] || goesOn(id)) continue;
      this.live[id] = 0;
      look.push(...this.into[this.edges[id].a]);
    }
  }

  private addEdge(e: GEdge) {
    const id = this.edges.push(e) - 1;
    this.nodes[e.a].out.push(id);
    const n = this.nodes[e.a];
    const C = RoadGraph.CELL;
    const k = (Math.floor(n.x / C) + 1000) * 2000 + Math.floor(n.z / C) + 1000;
    let c = this.grid.get(k);
    if (!c) this.grid.set(k, (c = []));
    c.push(id);
  }

  /** Edges whose start node lies within `radius` of (x, z). */
  edgesNear(x: number, z: number, radius: number): number[] {
    const C = RoadGraph.CELL;
    const out: number[] = [];
    for (let cx = Math.floor((x - radius) / C); cx <= Math.floor((x + radius) / C); cx++)
      for (let cz = Math.floor((z - radius) / C); cz <= Math.floor((z + radius) / C); cz++) {
        const c = this.grid.get((cx + 1000) * 2000 + cz + 1000);
        if (!c) continue;
        for (const id of c) {
          const n = this.nodes[this.edges[id].a];
          if (Math.hypot(n.x - x, n.z - z) <= radius) out.push(id);
        }
      }
    return out;
  }

  /** Pick the next edge at the end of `from`; keeps out of dead ends, and only turns round at the end of one. -1 where the map ends. */
  next(from: number, rand: () => number, preferMajor = false): number {
    const e = this.edges[from];
    const every = this.nodes[e.b].out.filter((id) => this.edges[id].b !== e.a), on = every.filter((id) => this.live[id]), outs = on.length ? on : every;
    if (!outs.length) {
      const back = this.nodes[e.b].out;
      return back.length ? back[0] : -1;
    }
    // weight: keep going roughly straight, stay on bigger roads
    let total = 0;
    const w = outs.map((id) => {
      const o = this.edges[id];
      const straight = e.dx * o.dx + e.dz * o.dz; // -1..1
      let wt = 0.4 + Math.max(0, straight) * 1.6 + (o.cls <= e.cls ? 0.6 : 0);
      if (preferMajor && o.cls >= 5) wt *= 0.05;
      total += wt;
      return wt;
    });
    let r = rand() * total;
    for (let i = 0; i < outs.length; i++) { r -= w[i]; if (r <= 0) return outs[i]; }
    return outs[outs.length - 1];
  }

  /** more than one lane going this way */
  lanes(edge: number): boolean { const e = this.edges[edge]; return e.w >= (e.oneway ? 8 : 11); }

  /** Lateral offset from the centre line for left-hand traffic. */
  laneOffset(edge: number, laneIdx = 0): number {
    const e = this.edges[edge];
    if (e.oneway) return e.w >= 8 ? (laneIdx ? -e.w / 4 : e.w / 4) : 0;
    // two lanes each way on the widest streets, 0 the outer one
    if (e.w >= 11) return laneIdx ? e.w / 8 : (e.w * 3) / 8;
    return Math.max(1.4, e.w / 4);
  }
}
