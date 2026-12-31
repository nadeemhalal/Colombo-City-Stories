import type { CityData, Flat, Road } from '../types';
import { RoadIndex } from './roads';
import { clearRamps, fitWidths } from './roadworks';

// Raised roads: the Golden Gate Kalyani (the new Kelani Bridge) and the ramps that lead to it. The map only
// gives their plan, so their heights are worked out here: ten metres up, a second storey where one ramp crosses
// over another, and a steady slope down to every place where they meet an ordinary street. The city's four long
// flyovers (Baseline Road, Orugodawatta, High Level Road and the one over Glenie Street) are raised in the same way.

/** how high the deck stands, and the storey above it */
const HIGH = 10, OVER = 16.2;
const GRADE = 0.052;
/** the flyovers: high enough for a bus to pass below */
const FLYOVER = 6.6, FLYOVER_GRADE = 0.075;
/** the deck is this much wider than its carriageway, on each side */
const SHOULDER = 0.6;
/** lower than this it stands on solid ground between two walls, with nothing passing underneath */
export const WALLED = 3.2;
/** thickness of the deck */
export const SLAB = 1.5;

export interface DeckLine {
  road: Road | null;
  half: number;
  x: number[]; z: number[]; y: number[];
  /** distance along the road at each point */
  s: number[];
}
interface Seg { l: DeckLine; i: number; ax: number; az: number; dx: number; dz: number; len: number; ay: number; by: number; half: number }

const CELL = 24;
const interp = (l: { s: number[]; y: number[] }, s: number) => {
  const n = l.s.length;
  if (s <= 0) return l.y[0];
  if (s >= l.s[n - 1]) return l.y[n - 1];
  let a = 0, b = n - 1;
  while (b - a > 1) { const m = (a + b) >> 1; if (l.s[m] <= s) a = m; else b = m; }
  return l.y[a] + ((l.y[b] - l.y[a]) * (s - l.s[a])) / (l.s[b] - l.s[a] || 1);
};
/** height of a raised road `s` metres from its start */
export const deckHeight = interp;

export class Decks {
  lines: DeckLine[] = [];
  private grid = new Map<number, Seg[]>();

  add(l: DeckLine) {
    this.lines.push(l);
    for (let i = 0; i + 1 < l.x.length; i++) {
      const dx = l.x[i + 1] - l.x[i], dz = l.z[i + 1] - l.z[i], len = Math.hypot(dx, dz);
      if (len < 1e-3) continue;
      const g: Seg = { l, i, ax: l.x[i], az: l.z[i], dx: dx / len, dz: dz / len, len, ay: l.y[i], by: l.y[i + 1], half: l.half };
      const m = l.half + 3;
      for (let cx = Math.floor((Math.min(l.x[i], l.x[i + 1]) - m) / CELL); cx <= Math.floor((Math.max(l.x[i], l.x[i + 1]) + m) / CELL); cx++)
        for (let cz = Math.floor((Math.min(l.z[i], l.z[i + 1]) - m) / CELL); cz <= Math.floor((Math.max(l.z[i], l.z[i + 1]) + m) / CELL); cz++) {
          const k = (cx + 5000) * 10000 + cz + 5000, c = this.grid.get(k);
          if (c) c.push(g); else this.grid.set(k, [g]);
        }
    }
  }

  private near(x: number, z: number) { return this.grid.get((Math.floor(x / CELL) + 5000) * 10000 + Math.floor(z / CELL) + 5000); }

  /** a deck may be within three metres */
  close(x: number, z: number) { return this.near(x, z) !== undefined; }

  /** the deck under (or over) a place whose height is closest to y, no more than `up` above it or `down` below; null if there is none */
  level(x: number, z: number, y: number, up = 0.6, down = 1.2, not?: DeckLine): number | null {
    const c = this.near(x, z);
    if (!c) return null;
    let best: number | null = null, bd = Infinity;
    for (const g of c) {
      if (g.l === not) continue;
      const a = (x - g.ax) * g.dx + (z - g.az) * g.dz, t = Math.max(0, Math.min(g.len, a)), off = Math.abs(a - t);
      if (Math.hypot(x - g.ax - g.dx * t, z - g.az - g.dz * t) > g.half) continue;
      const h = g.ay + ((g.by - g.ay) * t) / g.len;
      if (h > y + up || h < y - down) continue;
      // the piece it is really on comes before the round ends of its neighbours
      const d = Math.abs(h - y) + off * 10;
      if (d < bd) { bd = d; best = h; }
    }
    return best;
  }

  /** highest deck the feet are at or above */
  ground(x: number, z: number, feet: number, snap: number): number {
    return this.level(x, z, feet, snap, 1e3) ?? 0;
  }

  /** keep somebody on a deck inside its parapets, and somebody on the street out of the walls of a ramp */
  resolve(pos: { x: number; z: number }, r: number, feet: number): boolean {
    const c = this.near(pos.x, pos.z);
    if (!c) return false;
    let moved = false;
    // on a slope the road a few metres ahead stands higher than the feet: it is no wall to somebody who is on it
    const on = new Set<DeckLine>();
    for (const g of c) {
      const a = (pos.x - g.ax) * g.dx + (pos.z - g.az) * g.dz;
      if (a < -0.5 || a > g.len + 0.5 || Math.abs((pos.x - g.ax) * g.dz - (pos.z - g.az) * g.dx) > g.half) continue;
      const h = g.ay + ((g.by - g.ay) * Math.max(0, Math.min(g.len, a))) / g.len;
      if (feet > h - 0.3 && feet < h + 1.15) on.add(g.l);
    }
    for (let pass = 0; pass < 2; pass++) {
      // the parapet: the edge of all the decks at this height together
      let best = Infinity, bh = 0, bx = 0, bz = 0, half = 0, again = false;
      for (const g of c) {
        const a = (pos.x - g.ax) * g.dx + (pos.z - g.az) * g.dz, t = Math.max(0, Math.min(g.len, a));
        const px = g.ax + g.dx * t, pz = g.az + g.dz * t, d = Math.hypot(pos.x - px, pos.z - pz), h = g.ay + ((g.by - g.ay) * t) / g.len;
        if (feet > h - 0.3 && feet < h + 1.15) {
          if (d - g.half < best) { best = d - g.half; bh = h; bx = px; bz = pz; half = g.half; }
        } else if (!on.has(g.l) && h > 0.5 && h < WALLED && feet <= h - 0.3 && d < g.half + r && d > 1e-3) {
          // out through the side, or back out from under the high end, whichever is nearer
          const side = g.half + r - d, slope = (g.by - g.ay) / g.len, along = Math.abs(slope) > 1e-3 ? (WALLED - h) / Math.abs(slope) : Infinity;
          if (along < side) { pos.x += g.dx * Math.sign(slope) * (along + 0.02); pos.z += g.dz * Math.sign(slope) * (along + 0.02); }
          else { pos.x += ((pos.x - px) / d) * side; pos.z += ((pos.z - pz) / d) * side; }
          moved = again = true;
          break;
        }
      }
      if (again) continue;
      if (best > -r && best < 1.5 && bh > 0.5) {
        const d = Math.hypot(pos.x - bx, pos.z - bz) || 1, k = Math.max(0, half - r) / d;
        pos.x = bx + (pos.x - bx) * k; pos.z = bz + (pos.z - bz) * k;
        moved = true;
      }
      break;
    }
    return moved;
  }

  /** inside the concrete (for the camera) */
  blocked(x: number, y: number, z: number): boolean {
    const c = this.near(x, z);
    if (!c) return false;
    for (const g of c) {
      const t = Math.max(0, Math.min(g.len, (x - g.ax) * g.dx + (z - g.az) * g.dz));
      if (Math.hypot(x - g.ax - g.dx * t, z - g.az - g.dz * t) > g.half) continue;
      const h = g.ay + ((g.by - g.ay) * t) / g.len;
      if (y < h && h > 0.2 && (h < WALLED || y > h - SLAB)) return true;
    }
    return false;
  }

  /** height difference per metre along (dx, dz) */
  slope(x: number, z: number, y: number, dx: number, dz: number, d = 1.2): number {
    const a = this.level(x + dx * d, z + dz * d, y, 1, 1), b = this.level(x - dx * d, z - dz * d, y, 1, 1);
    return a === null || b === null ? 0 : (a - b) / (2 * d);
  }
}

const KALYANI = /^Golden Gate Kalyani$/, WEST = /^New Elevated Kelani Bridge Road$/;

/** Finds the raised roads in the map and gives each of them its heights (road.up). Call before the ground is made. */
export function prepareDecks(city: CityData): Decks {
  const decks = new Decks();
  const streets = fitWidths(city);
  raiseBridge(city, decks, streets);
  raiseFlyovers(city, decks, streets);
  if (decks.lines.length) clearAway(city, decks, clearRamps(city, decks.lines));
  return decks;
}

const key = (p: Flat, i: number) => `${p[i]},${p[i + 1]}`;

/** long bridges that touch no street between their ends, and have one passing below */
function raiseFlyovers(city: CityData, decks: Decks, streets: RoadIndex) {
  const at = new Map<string, number>(), B = city.bounds;
  for (const r of city.roads) for (let i = 0; i < r.p.length; i += 2) at.set(key(r.p, i), (at.get(key(r.p, i)) ?? 0) + 1);
  const cand = city.roads.filter((r) => {
    if (r.up || r.t < 1 || r.t > 2 || /Kelani/.test(r.n ?? '')) return false;
    const p = r.p;
    let l = 0;
    for (let i = 0; i < p.length; i += 2) {
      if (p[i] < B.minX || p[i] > B.maxX || p[i + 1] < B.minZ || p[i + 1] > B.maxZ) return false;
      if (i) { l += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); if (i < p.length - 2 && at.get(key(p, i))! > 1) return false; }
    }
    return l > 250;
  });
  const under = (r: Road) => city.roads.some((o) => {
    if (o === r || o.t > 5 || cand.includes(o)) return false;
    for (let i = 0; i + 3 < r.p.length; i += 2) for (let j = 0; j + 3 < o.p.length; j += 2) {
      const ax = r.p[i], az = r.p[i + 1], rx = r.p[i + 2] - ax, rz = r.p[i + 3] - az, cx = o.p[j], cz = o.p[j + 1], sx = o.p[j + 2] - cx, sz = o.p[j + 3] - cz, D = rx * sz - rz * sx;
      if (Math.abs(D) < 1e-6) continue;
      const t = ((cx - ax) * sz - (cz - az) * sx) / D, u = ((cx - ax) * rz - (cz - az) * rx) / D;
      if (t > 0.02 && t < 0.98 && u > 0.02 && u < 0.98) return true;
    }
    return false;
  });
  const up = new Set(cand.filter(under));
  // both halves of one are as wide as each other
  for (const r of up) if (r.o) r.w = r.t === 1 ? 8.2 : 6.6;
  if (up.size) raise(city, decks, streets, up, FLYOVER, FLYOVER_GRADE);
}

/** the new Kelani Bridge, its ramps and the first stretch of the expressway */
function raiseBridge(city: CityData, decks: Decks, streets: RoadIndex) {
  const at = new Map<string, Road[]>();
  for (const r of city.roads) if (r.t === 0) for (let i = 0; i < r.p.length; i += 2) { const k = key(r.p, i), l = at.get(k); if (l) l.push(r); else at.set(k, [r]); }
  const up = new Set(city.roads.filter((r) => r.t === 0 && (KALYANI.test(r.n ?? '') || WEST.test(r.n ?? ''))));
  if (!up.size) return;
  // the nameless ramps between them, then the first stretch of the expressway to come down on
  const beside = (ok: (r: Road) => boolean) => {
    for (const r of [...up]) for (let i = 0; i < r.p.length; i += 2) for (const o of at.get(key(r.p, i))!) if (!up.has(o) && ok(o)) up.add(o);
  };
  for (let n = 0; n < 4; n++) beside((r) => !r.n);
  beside((r) => !!r.n);
  // the expressway goes on as wide as it comes off the bridge
  for (const r of city.roads) if (r.t === 0 && /Colombo\s*-\s*Katunayake Expressway/.test(r.n ?? '')) r.w = 9.9;
  // pieces so short that they never leave the ground are streets
  for (const r of raise(city, null, streets, up, HIGH, GRADE)) { up.delete(r); r.w = 8.2; }
  raise(city, decks, streets, up, HIGH, GRADE);
}

/** Works out the heights of a set of roads that belong together, and adds them to the decks. Without decks it only
 *  tries them out, and gives back the short ones that would stay on the ground. */
function raise(city: CityData, decks: Decks | null, streets: RoadIndex, up: Set<Road>, top0: number, grade: number): Road[] {
  const HIGH = top0, GRADE = grade;
  const street = new Set<string>();
  // (only points that may be on one of these roads: writing out all the others takes longer than the rest together)
  const xs = new Set<number>();
  for (const r of up) for (let i = 0; i < r.p.length; i += 2) xs.add(r.p[i]);
  for (const r of city.roads) if (!up.has(r)) for (let i = 0; i < r.p.length; i += 2) if (xs.has(r.p[i])) street.add(key(r.p, i));

  interface N { x: number; z: number; y: number; low: boolean; to: [number, number][] }
  const nodes: N[] = [], byKey = new Map<string, number>();
  const lines = [...up].map((road) => {
    // two real lanes each way, and three on the bridge itself
    if (KALYANI.test(road.n ?? '') || WEST.test(road.n ?? '')) road.w = Math.max(road.w, 8.2);
    const l: DeckLine & { ids: number[] } = { road, half: 0, x: [], z: [], y: [], s: [], ids: [] };
    let s = 0;
    const put = (x: number, z: number, k: string | null) => {
      let id = k === null ? undefined : byKey.get(k);
      if (id === undefined) { id = nodes.push({ x, z, y: 0, low: k !== null && street.has(k), to: [] }) - 1; if (k !== null) byKey.set(k, id); }
      const n = l.x.length;
      if (n) {
        const d = Math.hypot(x - l.x[n - 1], z - l.z[n - 1]), was = l.ids[n - 1];
        s += d;
        nodes[id].to.push([was, d]); nodes[was].to.push([id, d]);
      }
      l.x.push(x); l.z.push(z); l.s.push(s); l.ids.push(id);
    };
    const p = road.p;
    put(p[0], p[1], key(p, 0));
    for (let i = 2; i < p.length; i += 2) {
      const n = Math.ceil(Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]) / 6);
      for (let k = 1; k < n; k++) put(p[i - 2] + ((p[i] - p[i - 2]) * k) / n, p[i - 1] + ((p[i + 1] - p[i - 1]) * k) / n, null);
      put(p[i], p[i + 1], key(p, i));
    }
    return l;
  });
  const long = lines.filter((l) => KALYANI.test(l.road!.n ?? '') && l.s[l.s.length - 1] > 900);
  for (const l of long) l.road!.w = 9.9;
  for (const l of lines) l.half = l.road!.w / 2 + SHOULDER;

  // side by side and touching: the same height. crossing: one goes over the other
  const over: { id: number; w: number }[] = [];
  const dir = (l: DeckLine, i: number): [number, number] => {
    const a = Math.max(0, i - 1), b = Math.min(l.x.length - 1, i + 1), d = Math.hypot(l.x[b] - l.x[a], l.z[b] - l.z[a]) || 1;
    return [(l.x[b] - l.x[a]) / d, (l.z[b] - l.z[a]) / d];
  };
  // (most pieces of two roads are nowhere near each other: whole stretches of the second are passed over at once)
  const PART = 16, parts = new Map(lines.map((l) => {
    const b: number[] = [];
    for (let i = 0; i < l.x.length; i += PART) { const x = l.x.slice(i, i + PART), z = l.z.slice(i, i + PART); b.push(Math.min(...x), Math.max(...x), Math.min(...z), Math.max(...z)); }
    return [l, b] as const;
  }));
  const apart = (b: number[], j: number, x: number, z: number, m: number) => { const k = (j / PART) * 4; return b[k] - x > m || x - b[k + 1] > m || b[k + 2] - z > m || z - b[k + 3] > m; };
  const cross = (a: typeof lines[0], b: typeof lines[0]): number[] => {
    const out: number[] = [], far = parts.get(b)!;
    for (let i = 0; i + 1 < a.x.length; i++) for (let j = 0; j + 1 < b.x.length; j++) {
      if (!(j % PART) && apart(far, j, a.x[i], a.z[i], 14)) { j += PART - 1; continue; }
      if (a.ids[i] === b.ids[j] || a.ids[i + 1] === b.ids[j] || a.ids[i] === b.ids[j + 1] || a.ids[i + 1] === b.ids[j + 1]) continue;
      if (Math.abs(a.x[i] - b.x[j]) > 14 || Math.abs(a.z[i] - b.z[j]) > 14) continue;
      const rx = a.x[i + 1] - a.x[i], rz = a.z[i + 1] - a.z[i], sx = b.x[j + 1] - b.x[j], sz = b.z[j + 1] - b.z[j], D = rx * sz - rz * sx;
      if (Math.abs(D) < 1e-6) continue;
      const t = ((b.x[j] - a.x[i]) * sz - (b.z[j] - a.z[i]) * sx) / D, u = ((b.x[j] - a.x[i]) * rz - (b.z[j] - a.z[i]) * rx) / D;
      if (t >= 0 && t < 1 && u >= 0 && u < 1) out.push(i);
    }
    return out;
  };
  const named = lines.filter((l) => l.road!.n), plain = lines.filter((l) => !l.road!.n);
  // the ramps that cross the bridge road go over everything they meet
  const top = plain.filter((l) => named.some((q) => cross(l, q).length));
  for (const l of top) for (const q of lines) if (!top.includes(q)) for (const i of cross(l, q)) over.push({ id: l.ids[i], w: q.half + 3 });
  for (let a = 0; a < lines.length; a++) for (let b = a + 1; b < lines.length; b++) {
    const A = lines[a], B = lines[b], reach = A.half + B.half, far = parts.get(B)!;
    for (let i = 0; i < A.x.length; i++) for (let j = 0; j < B.x.length; j++) {
      if (!(j % PART) && apart(far, j, A.x[i], A.z[i], reach)) { j += PART - 1; continue; }
      if (A.ids[i] === B.ids[j] || Math.abs(A.x[i] - B.x[j]) > reach || Math.abs(A.z[i] - B.z[j]) > reach) continue;
      if (Math.hypot(A.x[i] - B.x[j], A.z[i] - B.z[j]) > reach) continue;
      const [ux, uz] = dir(A, i), [vx, vz] = dir(B, j);
      if (Math.abs(ux * vx + uz * vz) < 0.88) continue;
      nodes[A.ids[i]].to.push([B.ids[j], 0]); nodes[B.ids[j]].to.push([A.ids[i], 0]);
    }
  }
  /** shortest way along the decks from any of the starting places */
  const reach = (from: { id: number; d: number }[]) => {
    const D = nodes.map(() => Infinity), q = from.slice();
    for (const f of from) D[f.id] = Math.min(D[f.id], f.d);
    while (q.length) {
      const f = q.shift()!;
      if (f.d > D[f.id]) continue;
      for (const [t, d] of nodes[f.id].to) if (f.d + d < D[t] - 1e-6) { D[t] = f.d + d; q.push({ id: t, d: D[t] }); }
    }
    return D;
  };
  // where a ramp leaves the street it is still part of it: it only starts to climb once the two have parted
  for (const l of lines) for (const way of [1, -1]) {
    const n = l.x.length, a = way > 0 ? 0 : n - 1;
    if (!nodes[l.ids[a]].low) continue;
    for (let i = a + way, d = 0; i >= 0 && i < n && d < 60; i += way) {
      d = Math.abs(l.s[i] - l.s[a]);
      const [ux, uz] = dir(l, i), k = `${l.x[a]},${l.z[a]}`;
      const b = streets.nearest(l.x[i], l.z[i], 14, (s, q) => !up.has(s.r) && q < l.half + s.r.w / 2 - 0.4 && Math.abs(ux * s.dx + uz * s.dz) > 0.7 && (key(s.r.p, 0) === k || key(s.r.p, s.r.p.length - 2) === k || s.r.p.some((_, j) => j % 2 === 0 && key(s.r.p, j) === k)));
      if (!b) break;
      nodes[l.ids[i]].low = true;
    }
  }
  const low = reach(nodes.flatMap((n, id) => (n.low ? [{ id, d: 0 }] : [])));
  const hi = reach(over.map((o) => ({ id: o.id, d: -o.w })));
  nodes.forEach((n, i) => { n.y = Math.min(low[i] * GRADE, Math.max(HIGH, OVER - Math.max(0, hi[i]) * GRADE)); });
  // round off the tops and bottoms of the slopes
  for (let k = 0; k < 14; k++) {
    const y = nodes.map((n) => {
      if (n.low || !n.to.length) return n.y;
      let s = n.y, w = 1;
      for (const [t] of n.to) { s += nodes[t].y; w++; }
      return s / w;
    });
    nodes.forEach((n, i) => { n.y = y[i]; });
  }
  if (!decks) return lines.filter((l) => l.s[l.s.length - 1] < 60 && l.ids.every((i) => nodes[i].y < 0.9)).map((l) => l.road!);
  for (const l of lines) {
    l.y = l.ids.map((i) => nodes[i].y);
    l.road!.up = { s: l.s, y: l.y };
    decks.add(l);
  }
  return [];
}

function clearAway(city: CityData, decks: Decks, changed: Set<Road>) {
  // (nor on the streets that made way for them, or on the wider expressway)
  const streets = new RoadIndex(city.roads, (r) => !r.up && (changed.has(r) || r.t === 0));
  const nodes = decks.lines.flatMap((l) => l.x.map((x, i) => ({ x, z: l.z[i] })));
  // nothing grows or stands through them
  const hit = (x: number, z: number, m: number, h: number) => {
    if (!decks.close(x, z)) return false;
    for (const [ox, oz] of m ? [[0, 0], [m, 0], [-m, 0], [0, m], [0, -m]] : [[0, 0]]) { const y = decks.level(x + ox, z + oz, 0, 40, 0); if (y !== null && y - SLAB < h) return true; }
    return false;
  };
  const xs = nodes.map((n) => n.x), zs = nodes.map((n) => n.z), x0 = Math.min(...xs) - 60, x1 = Math.max(...xs) + 60, z0 = Math.min(...zs) - 60, z1 = Math.max(...zs) + 60;
  const far = (x: number, z: number) => x < x0 || x > x1 || z < z0 || z > z1;
  // the squares of 128 m these streets pass through or close by: hardly any building is in one
  const by = new Set<number>(), square = (i: number, j: number) => (i + 5000) * 10000 + j + 5000;
  for (const r of city.roads) if (!r.up && (changed.has(r) || r.t === 0)) for (let i = 0; i + 3 < r.p.length; i += 2) {
    const m = r.w + 5, x0 = Math.min(r.p[i], r.p[i + 2]) - m, x1 = Math.max(r.p[i], r.p[i + 2]) + m, z0 = Math.min(r.p[i + 1], r.p[i + 3]) - m, z1 = Math.max(r.p[i + 1], r.p[i + 3]) + m;
    for (let a = x0 >> 7; a <= x1 >> 7; a++) for (let c = z0 >> 7; c <= z1 >> 7; c++) by.add(square(a, c));
  }
  city.buildings = city.buildings.filter((b) => {
    const p = b.p;
    if (far(p[0], p[1])) { for (let i = 0; i < p.length; i += 2) if (by.has(square(p[i] >> 7, p[i + 1] >> 7)) && streets.on(p[i], p[i + 1], 0.3)) return false; return true; }
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
      const n = Math.ceil(Math.hypot(p[i] - p[j], p[i + 1] - p[j + 1]) / 3) || 1;
      for (let k = 0; k < n; k++) {
        const x = p[j] + ((p[i] - p[j]) * k) / n, z = p[j + 1] + ((p[i + 1] - p[j + 1]) * k) / n;
        if (hit(x, z, 1, b.h) || streets.on(x, z, 0.3)) return false;
      }
    }
    return true;
  });
  const T: number[] = [];
  for (let i = 0; i < city.trees.length; i += 4) if (far(city.trees[i], city.trees[i + 1]) || !hit(city.trees[i], city.trees[i + 1], 3, 14)) T.push(city.trees[i], city.trees[i + 1], city.trees[i + 2], city.trees[i + 3]);
  city.trees = T;
}
