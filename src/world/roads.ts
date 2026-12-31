import type { CityData, Flat, Road } from '../types';
import { joinCrossings } from './roadworks';

// The carriageways as one searchable surface, and a tidy-up of the mapped streets: ones that stop just short of
// another are joined up, short stubs that lead nowhere are taken away, and the rest of the dead ends are noted
// so that they can be finished with a turning place.

const CELL = 30;
const RESIDENTIAL = 5, SERVICE = 6, FOOTWAY = 7;
interface Seg { r: Road; i: number; ax: number; az: number; dx: number; dz: number; len: number }

/** every road segment, by place */
export class RoadIndex {
  private grid = new Map<number, Seg[]>();
  constructor(roads: Road[], ok: (r: Road) => boolean = (r) => !r.up && r.t !== FOOTWAY) {
    for (const r of roads) if (ok(r)) for (let i = 0; i + 3 < r.p.length; i += 2) {
      const ax = r.p[i], az = r.p[i + 1], ex = r.p[i + 2] - ax, ez = r.p[i + 3] - az, len = Math.hypot(ex, ez);
      if (len < 0.01) continue;
      const s: Seg = { r, i, ax, az, dx: ex / len, dz: ez / len, len }, m = r.w / 2 + 2;
      for (let cx = Math.floor((Math.min(ax, ax + ex) - m) / CELL); cx <= Math.floor((Math.max(ax, ax + ex) + m) / CELL); cx++)
        for (let cz = Math.floor((Math.min(az, az + ez) - m) / CELL); cz <= Math.floor((Math.max(az, az + ez) + m) / CELL); cz++) {
          const k = (cx + 5000) * 10000 + cz + 5000, c = this.grid.get(k);
          if (c) c.push(s); else this.grid.set(k, [s]);
        }
    }
  }
  private at(cx: number, cz: number) { return this.grid.get((cx + 5000) * 10000 + cz + 5000) ?? []; }
  /** on the asphalt of any road, or within `margin` metres of it (up to 2) */
  on(x: number, z: number, margin = 0): boolean {
    for (const s of this.at(Math.floor(x / CELL), Math.floor(z / CELL))) {
      const u = Math.max(0, Math.min(s.len, (x - s.ax) * s.dx + (z - s.az) * s.dz));
      const ex = x - s.ax - s.dx * u, ez = z - s.az - s.dz * u;
      if (Math.sqrt(ex * ex + ez * ez) < s.r.w / 2 + margin) return true;
    }
    return false;
  }
  /** the nearest road the caller will have: the place on its middle line */
  nearest(x: number, z: number, max: number, ok: (s: Seg, d: number, px: number, pz: number) => boolean) {
    let best: { seg: Seg; u: number; d: number; x: number; z: number } | null = null, bd = max;
    const n = Math.ceil(max / CELL), cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) for (const s of this.at(cx + i, cz + j)) {
      const u = Math.max(0, Math.min(s.len, (x - s.ax) * s.dx + (z - s.az) * s.dz)), px = s.ax + s.dx * u, pz = s.az + s.dz * u, d = Math.sqrt((x - px) * (x - px) + (z - pz) * (z - pz));
      if (d < bd && ok(s, d, px, pz)) { bd = d; best = { seg: s, u, d, x: px, z: pz }; }
    }
    return best;
  }
}

const crosses = (ax: number, az: number, bx: number, bz: number, p: Flat, closed: boolean) => {
  const n = p.length / 2;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const j = (i + 1) % n, cx = p[i * 2], cz = p[i * 2 + 1], ex = p[j * 2] - cx, ez = p[j * 2 + 1] - cz, rx = bx - ax, rz = bz - az, D = rx * ez - rz * ex;
    if (Math.abs(D) < 1e-9) continue;
    const t = ((cx - ax) * ez - (cz - az) * ex) / D, u = ((cx - ax) * rz - (cz - az) * rx) / D;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return true;
  }
  return false;
};
const long = (p: Flat) => { let l = 0; for (let i = 0; i + 3 < p.length; i += 2) l += Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]); return l; };

/** Call once every site has been claimed, before the ground is made. */
export function mendRoads(city: CityData) {
  const key = (p: Flat, i: number) => `${p[i]},${p[i + 1]}`, b = city.bounds, stats = { joined: 0, removed: 0, unused: 0, ends: 0, crossed: joinCrossings(city) };
  const outside = (x: number, z: number) => x < b.minX + 25 || x > b.maxX - 25 || z < b.minZ + 25 || z > b.maxZ - 25;
  /** how many road ends and middles meet at each point (ok: which roads count) */
  const meet = (ok: (r: Road) => boolean) => {
    const m = new Map<string, number>();
    for (const r of city.roads) if (ok(r)) for (let i = 0; i < r.p.length; i += 2) { const k = key(r.p, i); m.set(k, (m.get(k) ?? 0) + (i === 0 || i === r.p.length - 2 ? 1 : 2)); }
    return m;
  };
  const drivable = (r: Road) => r.t <= RESIDENTIAL && !r.up;
  const boxes = city.buildings.filter((q) => q.p.length > 5).map((q) => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < q.p.length; i += 2) { x0 = Math.min(x0, q.p[i]); x1 = Math.max(x1, q.p[i]); z0 = Math.min(z0, q.p[i + 1]); z1 = Math.max(z1, q.p[i + 1]); }
    return { p: q.p, x0, x1, z0, z1 };
  });
  // by squares of 64 m, and the lines with the ground they cover: this is asked thousands of times
  const cells = new Map<number, typeof boxes>();
  for (const q of boxes) for (let i = q.x0 >> 6; i <= q.x1 >> 6; i++) for (let j = q.z0 >> 6; j <= q.z1 >> 6; j++) { const k = i * 100000 + j, l = cells.get(k); if (l) l.push(q); else cells.set(k, [q]); }
  const lines: { p: Flat; closed: boolean; x0: number; x1: number; z0: number; z1: number }[] = [];
  const line = (p: Flat, closed: boolean) => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); }
    lines.push({ p, closed, x0, x1, z0, z1 });
  };
  for (const p of city.rails) line(p, false);
  for (const p of city.coast) line(p, false);
  for (const q of city.waterways) line(q.p, false);
  for (const p of city.water) line(p, true);
  /** nothing built, no water and no railway on the way, for a street w wide */
  const free = (ax: number, az: number, bx: number, bz: number, w: number) => {
    const l = Math.hypot(bx - ax, bz - az) || 1, sx = ((bz - az) / l) * (w / 2 + 0.3), sz = (-(bx - ax) / l) * (w / 2 + 0.3);
    const x0 = Math.min(ax, bx) - w, x1 = Math.max(ax, bx) + w, z0 = Math.min(az, bz) - w, z1 = Math.max(az, bz) + w;
    for (let i = x0 >> 6; i <= x1 >> 6; i++) for (let j = z0 >> 6; j <= z1 >> 6; j++) for (const q of cells.get(i * 100000 + j) ?? []) if (q.x1 > x0 && q.x0 < x1 && q.z1 > z0 && q.z0 < z1) for (const k of [-1, 0, 1]) if (crosses(ax + sx * k, az + sz * k, bx + sx * k, bz + sz * k, q.p, true)) return false;
    for (const q of lines) if (q.x1 > x0 && q.x0 < x1 && q.z1 > z0 && q.z0 < z1 && crosses(ax, az, bx, bz, q.p, q.closed)) return false;
    return true;
  };

  // ---- streets that stop just short of another one are joined to it
  const m = meet(drivable);
  const index = new RoadIndex(city.roads, drivable);
  const joints = new Map<Road, { i: number; u: number; x: number; z: number }[]>();
  for (const r of city.roads) {
    if (!drivable(r)) continue;
    for (const end of [0, 1]) {
      const n = r.p.length, e = end ? n - 2 : 0, q = end ? n - 4 : 2, x = r.p[e], z = r.p[e + 1];
      if (m.get(key(r.p, e)) !== 1 || outside(x, z)) continue;
      const l = Math.hypot(x - r.p[q], z - r.p[q + 1]) || 1, dx = (x - r.p[q]) / l, dz = (z - r.p[q + 1]) / l;
      const to = index.nearest(x, z, 26, (s, d, px, pz) => s.r !== r && d > 0.05 && (d < 4 || ((px - x) * dx + (pz - z) * dz) / d > 0.55) && free(x, z, px, pz, r.w));
      if (!to) continue;
      let jx = Math.round(to.x * 10) / 10, jz = Math.round(to.z * 10) / 10;
      // close to a corner that is there already: use it
      const s = to.seg, ends = [[s.ax, s.az], [s.r.p[s.i + 2], s.r.p[s.i + 3]]].find(([a, c]) => Math.hypot(a - jx, c - jz) < 1.5);
      if (ends) [jx, jz] = ends;
      else { const j = joints.get(s.r); const at = { i: s.i, u: to.u, x: jx, z: jz }; if (j) j.push(at); else joints.set(s.r, [at]); }
      if (end) r.p.push(jx, jz); else { r.p.unshift(jx, jz); for (const j of joints.get(r) ?? []) j.i += 2; }
      stats.joined++;
    }
  }
  for (const [r, l] of joints) for (const j of l.sort((p, q) => q.i - p.i || q.u - p.u)) r.p.splice(j.i + 2, 0, j.x, j.z);

  // (from here on no street changes its course: each point gets a number, and they are only counted again)
  const number = new Map<string, number>(), points = new Map<Road, Int32Array>();
  for (const r of city.roads) points.set(r, Int32Array.from({ length: r.p.length / 2 }, (_, i) => { const k = key(r.p, i * 2); let n = number.get(k); if (n === undefined) number.set(k, (n = number.size)); return n; }));
  const count = new Int32Array(number.size), recount = (ok: (r: Road) => boolean) => {
    count.fill(0);
    for (const r of city.roads) if (ok(r)) { const l = points.get(r)!, e = l.length - 1; for (let i = 0; i <= e; i++) count[l[i]] += i === 0 || i === e ? 1 : 2; }
  };
  /** nothing else meets the first (or the last) point of a street */
  const alone = (r: Road, last: boolean) => { const l = points.get(r)!; return count[l[last ? l.length - 1 : 0]] === 1; };

  // ---- short stubs into nowhere
  for (let pass = 0; pass < 2; pass++) {
    recount((r) => !r.up);
    const before = city.roads.length;
    city.roads = city.roads.filter((r) => {
      if (r.up || r.t < RESIDENTIAL) return true;
      const p = r.p, a = alone(r, false), c = alone(r, true);
      if (!a && !c) return true;
      if (outside(p[0], p[1]) || outside(p[p.length - 2], p[p.length - 1])) return true;
      return long(p) > (r.t === RESIDENTIAL ? (r.n ? 0 : 32) : r.t === SERVICE ? 55 : 30);
    });
    stats.removed += before - city.roads.length;
  }

  // ---- lanes that nobody uses: they lead off a street, serve nothing with a name, and stop
  const kept: [number, number, number][] = [...city.landmarks.map((l): [number, number, number] => [l.x, l.z, 110]), ...(city.busStations ?? []).map((q): [number, number, number] => [q.x, q.z, 90])];
  for (let pass = 0; pass < 4; pass++) {
    recount((r) => !r.up && r.t !== FOOTWAY);
    const before = city.roads.length;
    city.roads = city.roads.filter((r) => {
      if (r.up || r.n || r.t !== SERVICE) return true;
      const p = r.p, e = p.length - 2;
      if (!alone(r, false) && !alone(r, true)) return true;
      return outside(p[0], p[1]) || outside(p[e], p[e + 1]) || kept.some(([x, z, d]) => Math.hypot(p[0] - x, p[1] - z) < d || Math.hypot(p[e] - x, p[e + 1] - z) < d);
    });
    stats.unused += before - city.roads.length;
    if (before === city.roads.length) break;
  }
  // and footpaths left hanging where such a lane was
  recount((r) => !r.up);
  city.roads = city.roads.filter((r) => r.up || r.n || r.t !== FOOTWAY || !alone(r, false) || !alone(r, true) || long(r.p) > 60);

  // ---- what is left: lanes that really do end
  recount((r) => !r.up && r.t !== FOOTWAY);
  const ends: Flat = [];
  for (const r of city.roads) if (r.t === RESIDENTIAL) for (const e of [0, r.p.length - 2]) if (alone(r, e > 0) && !outside(r.p[e], r.p[e + 1])) ends.push(r.p[e], r.p[e + 1], r.w);
  city.ends = ends;
  stats.ends = ends.length / 3;
  // no trees on the new pieces
  const all = new RoadIndex(city.roads), T: Flat = [];
  const turning = new Map<number, number[]>(), cell = (x: number, z: number) => Math.round(x / 12) * 100000 + Math.round(z / 12);
  for (let i = 0; i < ends.length; i += 3) turning.set(cell(ends[i], ends[i + 1]), [ends[i], ends[i + 1], ends[i + 2] / 2 + 1.4]);
  for (let i = 0; i < city.trees.length; i += 4) {
    const x = city.trees[i], z = city.trees[i + 1];
    let hit = all.on(x, z, 0.2);
    for (let a = -1; a <= 1 && !hit; a++) for (let c = -1; c <= 1 && !hit; c++) { const e = turning.get(cell(x + a * 12, z + c * 12)); hit = !!e && Math.hypot(e[0] - x, e[1] - z) < e[2]; }
    if (!hit) T.push(x, z, city.trees[i + 2], city.trees[i + 3]);
  }
  city.trees = T;
  return stats;
}
