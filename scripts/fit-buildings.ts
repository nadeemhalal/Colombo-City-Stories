// Keeps buildings off the streets. OpenStreetMap draws roads as lines without a real width, so with a
// guessed carriageway around them thousands of footprints stick out into the road. Walls are pulled back
// behind the kerb, a building a street runs right through is divided along it, and generated filler in
// the way is dropped. Running it again changes nothing.
// It also keeps trees off the roads and paths, and ends paths at the walls of buildings.
//   npm run data:fit      applies it to public/data/city.json (npm run data:build includes it)
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { RAW_FILE } from './config.ts';
import type { Building, CityData, Flat, Road } from '../src/types';
import { ROAD_TYPES } from '../src/types';

interface Seg { ax: number; az: number; dx: number; dz: number; len: number; r: number; street: boolean; road: number }
type Pt = [number, number];

/** these stand as hand-made models set out by hand (src/world/itc.ts, towers.ts) */
const MODELLED = /ratnadipa|altair|cinnamon life|one galle face/i;
/** clear ground wanted beyond the carriageway: room to walk on streets, a hand's breadth on service lanes */
const STREET = 0.9, LANE = 0.2;
const TRACK = 2.1; // half a train and a little air
const CELL = 24;
const SMALL = 9; // m2; anything less isn't worth keeping

const r1 = (v: number) => Math.round(v * 10) / 10;
function area(p: Pt[]) {
  let a = 0;
  for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; }
  return a / 2;
}
const toPts = (f: Flat): Pt[] => { const o: Pt[] = []; for (let i = 0; i < f.length; i += 2) o.push([f[i], f[i + 1]]); return o; };
function contains(p: Pt[], x: number, z: number) {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++)
    if (p[i][1] > z !== p[j][1] > z && x < ((p[j][0] - p[i][0]) * (z - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c;
  return c;
}
function crossesItself(p: Pt[]) {
  const side = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length];
    for (let j = i + 2; j < p.length; j++) {
      if (i === 0 && j === p.length - 1) continue;
      const c = p[j], d = p[(j + 1) % p.length];
      if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return true;
    }
  }
  return false;
}
/** drop points that lie (nearly) on the line between their neighbours */
function simplify(p: Pt[], tol: number): Pt[] {
  const out = p.filter((q, i) => { const o = p[(i + p.length - 1) % p.length]; return Math.hypot(q[0] - o[0], q[1] - o[1]) > 0.05; });
  // keep the two points furthest apart and thin out the chains between them
  if (out.length < 4) return out;
  let far = 0, fd = 0;
  out.forEach((q, i) => { const d = Math.hypot(q[0] - out[0][0], q[1] - out[0][1]); if (d > fd) { fd = d; far = i; } });
  const chain = (c: Pt[]): Pt[] => {
    const [a, b] = [c[0], c[c.length - 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9;
    let k = 0, kd = tol;
    for (let i = 1; i < c.length - 1; i++) {
      const u = Math.max(0, Math.min(1, ((c[i][0] - a[0]) * (b[0] - a[0]) + (c[i][1] - a[1]) * (b[1] - a[1])) / (L * L)));
      const d = Math.hypot(c[i][0] - a[0] - (b[0] - a[0]) * u, c[i][1] - a[1] - (b[1] - a[1]) * u);
      if (d > kd) { kd = d; k = i; }
    }
    return k ? [...chain(c.slice(0, k + 1)).slice(0, -1), ...chain(c.slice(k))] : [a, b];
  };
  const r = [...chain(out.slice(0, far + 1)).slice(0, -1), ...chain([...out.slice(far), out[0]]).slice(0, -1)];
  return r.length >= 3 ? r : out;
}
/** the parts of a polygon where nx*x + nz*z >= d; a U-shaped one can fall into several */
function halfPlane(p: Pt[], nx: number, nz: number, d: number): Pt[][] {
  const f = p.map(([x, z]) => { const v = nx * x + nz * z - d; return Math.abs(v) < 1e-7 ? 1e-7 : v; });
  if (f.every((v) => v > 0)) return [p];
  if (f.every((v) => v < 0)) return [];
  // walk the outline as chains of inside points between an entry and an exit on the line
  const chains: { pts: Pt[]; a: number; b: number }[] = [];
  const n = p.length, along = (q: Pt) => -nz * q[0] + nx * q[1];
  const cut = (i: number, j: number): Pt => { const t = f[i] / (f[i] - f[j]); return [p[i][0] + (p[j][0] - p[i][0]) * t, p[i][1] + (p[j][1] - p[i][1]) * t]; };
  const start = f.findIndex((v, i) => v > 0 && f[(i + n - 1) % n] < 0);
  for (let k = 0; k < n; k++) {
    const i = (start + k) % n, prev = (i + n - 1) % n, next = (i + 1) % n;
    if (f[i] < 0) continue;
    if (f[prev] < 0) { const e = cut(prev, i); chains.push({ pts: [e], a: along(e), b: 0 }); }
    const c = chains[chains.length - 1];
    c.pts.push(p[i]);
    if (f[next] < 0) { const e = cut(i, next); c.pts.push(e); c.b = along(e); }
  }
  // neighbours on the line belong together: from each exit go on at the entry it is paired with
  const ends = chains.flatMap((c, i) => [{ t: c.a, c: i, entry: true }, { t: c.b, c: i, entry: false }]).sort((x, y) => x.t - y.t);
  const mate = new Map<number, number>();
  for (let i = 0; i + 1 < ends.length; i += 2) {
    const [x, y] = [ends[i], ends[i + 1]];
    if (x.entry === y.entry) return chains.map((c) => c.pts); // touching corners; close each on its own
    mate.set(x.entry ? y.c : x.c, x.entry ? x.c : y.c);
  }
  const used = new Set<number>(), out: Pt[][] = [];
  for (let i = 0; i < chains.length; i++) {
    if (used.has(i)) continue;
    const ring: Pt[] = [];
    for (let c = i; !used.has(c); c = mate.get(c)!) { used.add(c); ring.push(...chains[c].pts); }
    out.push(ring);
  }
  return out;
}

/** roofs mapped over railway tracks (station halls, sheds, footbridges) stand on posts instead of down on the rails */
export function openOverTracks(buildings: Building[], rails: Flat[]) {
  let n = 0;
  const boxes = buildings.map((b) => { let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (let i = 0; i < b.p.length; i += 2) { x0 = Math.min(x0, b.p[i]); x1 = Math.max(x1, b.p[i]); z0 = Math.min(z0, b.p[i + 1]); z1 = Math.max(z1, b.p[i + 1]); } return { b, x0, x1, z0, z1, len: 0, pts: null as Pt[] | null }; });
  const cells = new Map<number, typeof boxes>(), key = (x: number, z: number) => (x + 5000) * 10000 + z + 5000;
  for (const q of boxes) for (let x = Math.floor(q.x0 / 50); x <= Math.floor(q.x1 / 50); x++) for (let z = Math.floor(q.z0 / 50); z <= Math.floor(q.z1 / 50); z++) { const k = key(x, z), l = cells.get(k); if (l) l.push(q); else cells.set(k, [q]); }
  for (const r of rails) for (let i = 0; i + 3 < r.length; i += 2) {
    const dx = r[i + 2] - r[i], dz = r[i + 3] - r[i + 1], L = Math.hypot(dx, dz), m = Math.max(1, Math.ceil(L));
    for (let k = 0; k < m; k++) {
      const x = r[i] + (dx * (k + 0.5)) / m, z = r[i + 1] + (dz * (k + 0.5)) / m;
      for (const q of cells.get(key(Math.floor(x / 50), Math.floor(z / 50))) ?? []) if (x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1 && contains((q.pts ??= toPts(q.b.p)), x, z)) q.len += L / m;
    }
  }
  for (const q of boxes) if (q.len > 4 && q.len * 3.5 > Math.abs(area(q.pts!)) * 0.1) {
    q.b.h = r1(Math.max(6.4, Math.min(q.b.h, 8.5)));
    if (!q.b.open) n++;
    q.b.open = true;
  }
  return n;
}

export function fitBuildings(buildings: Building[], fillerCount: number, roads: Road[], tracks: Flat[]) {
  const grid = new Map<number, Seg[]>();
  const key = (x: number, z: number) => (x + 5000) * 10000 + z + 5000;
  let roadId = 0;
  const lay = (p: Flat, r: number, street: boolean) => {
    roadId++;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], len = Math.hypot(dx, dz);
      if (len < 0.01) continue;
      const s: Seg = { ax: p[i], az: p[i + 1], dx: dx / len, dz: dz / len, len, r, street, road: roadId };
      const m = r + 1;
      for (let x = Math.floor((Math.min(p[i], p[i + 2]) - m) / CELL); x <= Math.floor((Math.max(p[i], p[i + 2]) + m) / CELL); x++)
        for (let z = Math.floor((Math.min(p[i + 1], p[i + 3]) - m) / CELL); z <= Math.floor((Math.max(p[i + 1], p[i + 3]) + m) / CELL); z++) {
          const c = grid.get(key(x, z));
          if (c) c.push(s); else grid.set(key(x, z), [s]);
        }
    }
  };
  for (const r of roads) {
    const cls = ROAD_TYPES[r.t];
    if (cls !== 'footway') lay(r.p, r.w / 2 + (cls === 'service' ? LANE : STREET), cls !== 'service');
  }
  for (const t of tracks) lay(t, TRACK, true);

  /** service lanes running under the building being worked on (a market hall, a hotel porch): left as they are */
  let under = new Set<number>();
  const near = (x: number, z: number) => {
    const c = grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? [];
    return under.size ? c.filter((s) => !under.has(s.road)) : c;
  };
  const around = (p: Pt[]) => {
    const xs = p.map((q) => q[0]), zs = p.map((q) => q[1]), out = new Set<Seg>();
    for (let x = Math.floor(Math.min(...xs) / CELL); x <= Math.floor(Math.max(...xs) / CELL); x++)
      for (let z = Math.floor(Math.min(...zs) / CELL); z <= Math.floor(Math.max(...zs) / CELL); z++)
        for (const s of grid.get(key(x, z)) ?? []) out.add(s);
    return out;
  };
  /** nearest point of a segment: distance to it, and the way out from there */
  const from = (s: Seg, x: number, z: number) => {
    const t = Math.max(0, Math.min(s.len, (x - s.ax) * s.dx + (z - s.az) * s.dz));
    const ox = x - s.ax - s.dx * t, oz = z - s.az - s.dz * t;
    return { d: Math.hypot(ox, oz), ox, oz };
  };
  const depth = (x: number, z: number) => { let m = 0; for (const s of near(x, z)) m = Math.max(m, s.r - from(s, x, z).d); return m; };
  const walk = (p: Pt[], step: number) => p.flatMap((a, i) => {
    const b = p[(i + 1) % p.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    return Array.from({ length: n }, (_, k): Pt => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  });
  const worst = (p: Pt[]) => walk(p, 0.8).reduce((m, q) => Math.max(m, depth(q[0], q[1])), 0);
  /** length of a street's middle line inside a polygon */
  const through = (s: Seg, p: Pt[], holes: Pt[][] = []) => {
    let l = 0;
    const n = Math.max(1, Math.ceil(s.len / 0.7));
    for (let k = 0; k < n; k++) {
      const t = ((k + 0.5) * s.len) / n, x = s.ax + s.dx * t, z = s.az + s.dz * t;
      if (contains(p, x, z) && !holes.some((h) => contains(h, x, z))) l += s.len / n; // a courtyard is open ground
    }
    return l;
  };

  /** move the bits of wall that stand in a road straight out of it */
  const pullBack = (p: Pt[]): Pt[] | null => {
    const q = walk(p, 1).map(([x, z]): Pt => {
      for (let k = 0; k < 12; k++) {
        let hit: { s: Seg; f: ReturnType<typeof from> } | null = null, m = 0.01;
        for (const s of near(x, z)) { const f = from(s, x, z); if (s.r - f.d > m) { m = s.r - f.d; hit = { s, f }; } }
        if (!hit || hit.f.d < 1e-3) break;
        const go = (hit.s.r + 0.02) / hit.f.d - 1;
        x += hit.f.ox * go; z += hit.f.oz * go;
      }
      return [x, z];
    });
    const out = simplify(q, 0.15);
    return out.length >= 3 && area(out) > SMALL && !crossesItself(out) && worst(out) < 0.35 ? out : null;
  };
  /** cut straight along a road, keeping both sides, or off its end, whichever leaves more standing */
  const cutBy = (p: Pt[], s: Seg): Pt[][] => {
    const nx = -s.dz, nz = s.dx, c = nx * s.ax + nz * s.az, a = s.dx * s.ax + s.dz * s.az, r = s.r + 0.05;
    const size = (l: Pt[][]) => l.reduce((m, q) => m + Math.abs(area(q)), 0);
    return [
      [...halfPlane(p, nx, nz, c + r), ...halfPlane(p, -nx, -nz, -c + r)],
      halfPlane(p, s.dx, s.dz, a + s.len + r),
      halfPlane(p, -s.dx, -s.dz, -a + r),
    ].sort((x, y) => size(y) - size(x))[0];
  };

  const stats = { pulledBack: 0, divided: 0, trimmed: 0, removed: 0, filler: 0, unchanged: 0 };
  const osm = buildings.length - fillerCount;
  const kept: Building[] = [], extra: Building[] = [], fill: Building[] = [];
  buildings.forEach((b, i) => {
    const p = toPts(b.p);
    if (b.open || MODELLED.test(b.n ?? '')) { kept.push(b); return; }
    const segs = [...around(p)], holes = (b.holes ?? []).map(toPts);
    const inside = segs.filter((s) => s.street && through(s, p, holes) > 0.6);
    under = new Set(i < osm ? segs.filter((s) => !s.street && through(s, p, holes) > 0.6).map((s) => s.road) : []);
    const bad = worst(p);
    if (i >= osm) {
      // stand well clear or not at all
      if (inside.length || bad > 0.4 || segs.some((s) => through(s, p) > 0.6)) stats.filler++; else fill.push(b);
      return;
    }
    if (bad <= 0.36 && !inside.length) { stats.unchanged++; kept.push(b); return; }

    let done: Pt[][] = [];
    if (!inside.length) { const q = pullBack(p); if (q) { done = [q]; stats.pulledBack++; } }
    if (!done.length) {
      let work = [p];
      for (let pass = 0; pass < 14 && work.length; pass++) {
        const next: Pt[][] = [];
        for (const w of work) {
          if (Math.abs(area(w)) < SMALL) continue;
          const mine = [...around(w)].filter((s) => s.street).map((s) => ({ s, l: through(s, w) })).sort((x, y) => y.l - x.l);
          if (mine.length && mine[0].l > 0.6) { next.push(...cutBy(w, mine[0].s)); continue; }
          if (worst(w) <= 0.36) { done.push(w); continue; }
          const q = pullBack(w);
          if (q) { done.push(q); continue; }
          // awkward corner: cut along whichever road reaches in furthest
          let far: Seg | null = null, fd = 0.05;
          for (const [x, z] of walk(w, 0.8)) for (const s of near(x, z)) { const d = s.r - from(s, x, z).d; if (d > fd) { fd = d; far = s; } }
          if (far) next.push(...cutBy(w, far)); else done.push(w);
        }
        work = next;
      }
      const all = Math.abs(area(p));
      done = done.map((q) => simplify(q, 0.1)).filter((q) => q.length >= 3 && Math.abs(area(q)) > Math.max(SMALL, all * 0.06));
      if (!done.length) { stats.removed++; return; }
      if (done.length > 1) stats.divided++; else stats.trimmed++;
      done.sort((x, y) => Math.abs(area(y)) - Math.abs(area(x)));
    }
    done.forEach((q, k) => {
      if (area(q) < 0) q.reverse();
      const n: Building = { ...b, p: q.flatMap(([x, z]) => [r1(x), r1(z)]) };
      if (b.holes) {
        n.holes = b.holes.filter((h) => toPts(h).every(([x, z]) => contains(q, x, z)));
        if (!n.holes.length) delete n.holes;
      }
      if (k) { delete n.n; extra.push(n); } else kept.push(n);
    });
  });
  return { buildings: [...kept, ...extra, ...fill], fillerCount: fill.length, stats };
}

/**
 * Trees off the roads, paths, rails and out of the buildings (each moves to the nearest free spot, or goes if
 * there is none), and no path or lane running through a building: it stops at the wall. Running it again
 * changes nothing.
 */
export function clearWays(city: Pick<CityData, 'roads' | 'buildings' | 'trees' | 'rails' | 'trains'>) {
  const C = 20, key = (x: number, z: number) => (Math.floor(x / C) + 5000) * 10000 + Math.floor(z / C) + 5000;
  const put = <T,>(m: Map<number, T[]>, o: T, x0: number, z0: number, x1: number, z1: number) => {
    for (let x = Math.floor(x0 / C) * C; x <= x1; x += C) for (let z = Math.floor(z0 / C) * C; z <= z1; z += C) { const k = key(x, z), l = m.get(k); if (l) l.push(o); else m.set(k, [o]); }
  };
  type Wall = { p: Pt[]; holes: Pt[][] };
  const walls = new Map<number, Wall[]>();
  for (const b of city.buildings) {
    if (b.open || MODELLED.test(b.n ?? '')) continue; // people walk under a roof
    const p = toPts(b.p), xs = p.map((q) => q[0]), zs = p.map((q) => q[1]);
    put(walls, { p, holes: (b.holes ?? []).map(toPts) }, Math.min(...xs) - 1.5, Math.min(...zs) - 1.5, Math.max(...xs) + 1.5, Math.max(...zs) + 1.5);
  }
  const toWall = (w: Wall, x: number, z: number) => {
    let d = Infinity;
    for (const r of [w.p, ...w.holes]) for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length], dx = b[0] - a[0], dz = b[1] - a[1], u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
      d = Math.min(d, Math.hypot(a[0] + dx * u - x, a[1] + dz * u - z));
    }
    return d;
  };
  /** inside a building, or closer to one than `room` */
  const walled = (x: number, z: number, room: number) => (walls.get(key(x, z)) ?? []).some((w) => (contains(w.p, x, z) && !w.holes.some((h) => contains(h, x, z))) || (room > 0 && toWall(w, x, z) < room));

  // ---- paths and lanes
  let cut = 0;
  const roads: Road[] = [];
  for (const r of city.roads) {
    const cls = ROAD_TYPES[r.t];
    if (cls !== 'footway' && cls !== 'service') { roads.push(r); continue; }
    const room = cls === 'footway' ? 0.6 : 0;
    const runs: Flat[] = [];
    let run: Flat = [], was = 0;
    const end = () => { if (run.length >= 4) runs.push(run); run = []; };
    const add = (x: number, z: number) => { const n = run.length; if (!n || run[n - 2] !== x || run[n - 1] !== z) run.push(x, z); };
    const before = cut;
    for (let i = 0; i + 3 < r.p.length; i += 2) {
      const [ax, az, bx, bz] = [r.p[i], r.p[i + 1], r.p[i + 2], r.p[i + 3]], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 0.5));
      for (let k = 0; k <= n; k++) {
        const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n;
        if (walled(x, z, room)) { if (run.length) { if (k) add(r1(ax + ((bx - ax) * (k - 1)) / n), r1(az + ((bz - az) * (k - 1)) / n)); end(); } cut += L / n; continue; }
        if (!run.length || k === n) add(k === n ? bx : k === 0 ? ax : r1(x), k === n ? bz : k === 0 ? az : r1(z));
      }
    }
    end();
    if (cut === before) { roads.push(r); continue; }
    for (const p of runs) { was = 0; for (let i = 0; i + 3 < p.length; i += 2) was += Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]); if (was > 3) roads.push({ ...r, p }); }
  }

  // ---- trees
  type Way = { ax: number; az: number; dx: number; dz: number; len: number; r: number };
  const ways = new Map<number, Way[]>();
  const lay = (p: Flat, r: number) => {
    for (let i = 0; i + 3 < p.length; i += 2) {
      const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], len = Math.hypot(dx, dz), m = r + 2;
      if (len > 0.01) put(ways, { ax: p[i], az: p[i + 1], dx: dx / len, dz: dz / len, len, r }, Math.min(p[i], p[i + 2]) - m, Math.min(p[i + 1], p[i + 3]) - m, Math.max(p[i], p[i + 2]) + m, Math.max(p[i + 1], p[i + 3]) + m);
    }
  };
  // streets have a pavement to stand on the outer half of; the foot of a trunk is about 0.7 m either way
  for (const r of roads) lay(r.p, r.w / 2 + (r.t < 6 ? 0.55 : 0.1));
  for (const t of [...city.rails, ...(city.trains?.routes ?? [])]) lay(t, TRACK);
  const foot = (kind: number, s: number) => (kind === 0 ? 0.4 : 0.75) * s;
  const hit = (x: number, z: number, f: number) => {
    let m = 0.005, best: { nx: number; nz: number; go: number } | null = null;
    for (const s of ways.get(key(x, z)) ?? []) {
      const t = Math.max(0, Math.min(s.len, (x - s.ax) * s.dx + (z - s.az) * s.dz)), ox = x - s.ax - s.dx * t, oz = z - s.az - s.dz * t, d = Math.hypot(ox, oz), over = s.r + f - d;
      if (over > m) { m = over; best = d > 1e-3 ? { nx: ox / d, nz: oz / d, go: over } : { nx: -s.dz, nz: s.dx, go: over }; }
    }
    return best;
  };
  const trees: Flat = [], stats = { pathsCut: Math.round(cut), treesMoved: 0, treesRemoved: 0 };
  for (let i = 0; i < city.trees.length; i += 4) {
    const [x0, z0, kind, s] = city.trees.slice(i, i + 4), f = foot(kind, s), free = (x: number, z: number) => !hit(x, z, f) && !walled(x, z, f * 0.7);
    let x = x0, z = z0;
    if (!free(x, z)) {
      for (let k = 0; k < 14; k++) { const h = hit(x, z, f); if (!h) break; x += h.nx * (h.go + 0.12); z += h.nz * (h.go + 0.12); }
      x = r1(x); z = r1(z);
      // elsewhere round about
      if (!free(x, z)) search: for (let d = 1; d <= 6; d++) for (let a = 0; a < 12; a++) { const q = r1(x0 + Math.cos(a * 0.5236) * d), w = r1(z0 + Math.sin(a * 0.5236) * d); if (free(q, w)) { x = q; z = w; break search; } }
      if (!free(x, z) || Math.hypot(x - x0, z - z0) > 9) { stats.treesRemoved++; continue; }
      stats.treesMoved++;
    }
    trees.push(x, z, kind, s);
  }
  return { roads, trees, stats };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.argv[2] ?? 'public/data/city.json';
  const city = JSON.parse(readFileSync(file, 'utf8')) as CityData;
  const before = city.buildings.length, tracks = [...city.rails, ...(city.trains?.routes ?? [])];
  // roofs without walls, from the raw map if it is there: the same outline, corner for corner
  if (existsSync(RAW_FILE)) {
    const { bbox: q, bounds: o } = city, at = (la: number, lo: number) => `${Math.round(o.minX + ((lo - q.west) / (q.east - q.west)) * (o.maxX - o.minX))},${Math.round(o.minZ + ((q.north - la) / (q.north - q.south)) * (o.maxZ - o.minZ))}`;
    const marks = new Map<string, number>();
    let id = 0;
    const sizes: number[] = [];
    for (const e of JSON.parse(readFileSync(RAW_FILE, 'utf8')).elements) if (/^(roof|carport)$/.test(e.tags?.building ?? '') && e.geometry) { for (const g of e.geometry) marks.set(at(g.lat, g.lon), id); sizes[id++] = e.geometry.length - 1; }
    for (const b of city.buildings.slice(0, before - city.fillerCount)) {
      const seen = new Map<number, number>();
      for (let i = 0; i < b.p.length; i += 2) { const m = marks.get(`${Math.round(b.p[i])},${Math.round(b.p[i + 1])}`); if (m !== undefined) seen.set(m, (seen.get(m) ?? 0) + 1); }
      for (const [, n] of seen) if (n >= 3 && n >= b.p.length / 4) b.open = true;
    }
  }
  console.log('open roofs over tracks:', openOverTracks(city.buildings, tracks), 'in all:', city.buildings.filter((b) => b.open).length);
  const r = fitBuildings(city.buildings, city.fillerCount, city.roads, tracks);
  city.buildings = r.buildings;
  city.fillerCount = r.fillerCount;
  const w = clearWays(city);
  city.roads = w.roads;
  city.trees = w.trees;
  writeFileSync(file, JSON.stringify(city));
  console.log(`${before} buildings -> ${r.buildings.length}`, r.stats, w.stats);
}
