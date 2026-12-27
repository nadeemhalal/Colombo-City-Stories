import type { CityData, Flat, Road } from '../types';
import type { DeckLine } from './decks';
import { RoadIndex } from './roads';

// The map gives every street as a line and a guess at its width. Laid out as they are, the two halves of a divided
// road lie on top of each other, slip roads run into the walls of the ramps beside them, and roads pass through
// each other without a junction. These three put that right before anything is built along the streets.

const FOOTWAY = 7;
/** the strip left between two carriageways */
const STRIP = 0.9;
const length = (p: Flat) => { let l = 0; for (let i = 0; i + 3 < p.length; i += 2) l += Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]); return l; };

/** widths that fit: one-way streets no wider than two lanes, and the halves of a divided road clear of each other */
export function fitWidths(city: CityData): RoadIndex {
  // (the wider guesses are for streets with traffic both ways)
  const ONE = [9.9, 9.9, 9.9, 8.2, 6.6, 5, 4];
  for (const r of city.roads) if (r.o && r.t < FOOTWAY) r.w = Math.min(r.w, ONE[r.t]);
  const index = new RoadIndex(city.roads, (r) => r.t <= 5), fit = new Map<Road, number>();
  for (const r of city.roads) {
    if (r.t > 4) continue;
    const p = r.p, near: { d: number; w: number }[] = [], step = Math.max(5, length(p) / 30);
    let n = 0;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const ex = p[i + 2] - p[i], ez = p[i + 3] - p[i + 1], l = Math.hypot(ex, ez);
      if (l < 0.01) continue;
      const k = Math.max(1, Math.round(l / step));
      for (let a = 0; a < k; a++) {
        const u = (a + 0.5) / k;
        n++;
        const b = index.nearest(p[i] + ex * u, p[i + 1] + ez * u, 12, (s, d) => s.r !== r && d > 0.5 && Math.abs((ex / l) * s.dx + (ez / l) * s.dz) > 0.94);
        if (b && b.u > 0 && b.u < b.seg.len) near.push({ d: b.d, w: b.seg.r.w });
      }
    }
    if (near.length < 2 || near.length < n * 0.25) continue;
    near.sort((a, b) => a.d - b.d);
    // not the closest place: they meet at their ends
    const m = near[Math.floor(near.length * 0.4)], room = 2 * (m.d - STRIP);
    if (r.w + m.w > room) fit.set(r, Math.max(r.o ? 5 : 6, (room * r.w) / (r.w + m.w)));
  }
  for (const [r, w] of fit) if (w < r.w) r.w = Math.round(w * 10) / 10;
  return index;
}

/** streets beside a ramp are moved over until they clear its walls */
export function clearRamps(city: CityData, lines: DeckLine[]): Set<Road> {
  const changed = new Set<Road>();
  /** the height below which nothing can pass underneath, and where a ramp is still part of the street */
  const UNDER = 5, FLAT = 0.12, MARGIN = 0.55, REACH = 24;
  interface S { ax: number; az: number; dx: number; dz: number; l: number; half: number }
  const walls: S[] = [];
  const fixed = new Set<string>(), key = (x: number, z: number) => `${x},${z}`;
  for (const l of lines) for (let i = 0; i < l.x.length; i++) {
    if (l.y[i] <= FLAT) fixed.add(key(l.x[i], l.z[i]));
    if (i + 1 >= l.x.length || Math.max(l.y[i], l.y[i + 1]) <= FLAT || Math.min(l.y[i], l.y[i + 1]) >= UNDER) continue;
    const dx = l.x[i + 1] - l.x[i], dz = l.z[i + 1] - l.z[i], d = Math.hypot(dx, dz) || 1;
    walls.push({ ax: l.x[i], az: l.z[i], dx: dx / d, dz: dz / d, l: d, half: l.half });
  }
  if (!walls.length) return changed;
  // by squares of 16 m, with room for the widest street beside them
  const cells = new Map<number, S[]>(), cell = (x: number, z: number) => (Math.floor(x / 16) + 5000) * 10000 + Math.floor(z / 16) + 5000;
  for (const w of walls) {
    const ex = w.ax + w.dx * w.l, ez = w.az + w.dz * w.l, m = 18;
    for (let i = Math.floor((Math.min(w.ax, ex) - m) / 16); i <= Math.floor((Math.max(w.ax, ex) + m) / 16); i++) for (let j = Math.floor((Math.min(w.az, ez) - m) / 16); j <= Math.floor((Math.max(w.az, ez) + m) / 16); j++) {
      const k = (i + 5000) * 10000 + j + 5000, c = cells.get(k);
      if (c) c.push(w); else cells.set(k, [w]);
    }
  }
  /** how far a place has to move for a street `half` wide running (ux, uz) */
  const push = (x: number, z: number, half: number, ux: number, uz: number) => {
    let mx = 0, mz = 0;
    const by = cells.get(cell(x, z));
    if (by) for (let pass = 0; pass < 3; pass++) for (const w of by) {
      const px = x + mx, pz = z + mz, t = (px - w.ax) * w.dx + (pz - w.az) * w.dz;
      if (t < -2 || t > w.l + 2 || Math.abs(ux * w.dx + uz * w.dz) < 0.6) continue;
      const off = (px - w.ax) * w.dz - (pz - w.az) * w.dx, need = w.half + half + MARGIN - Math.abs(off);
      if (need <= 0 || need > 6) continue;
      const k = Math.sign(off) || 1;
      mx += w.dz * k * need; mz -= w.dx * k * need;
    }
    return [mx, mz];
  };
  const moved = new Map<string, [number, number]>();
  for (const r of city.roads) {
    if (r.up || r.t >= FOOTWAY) continue;
    let near = false;
    for (let i = 0; i + 3 < r.p.length && !near; i += 2) {
      const ex = r.p[i + 2] - r.p[i], ez = r.p[i + 3] - r.p[i + 1], k = Math.ceil(Math.hypot(ex, ez) / 8) || 1;
      for (let a = 0; a <= k && !near; a++) near = cells.has(cell(r.p[i] + (ex * a) / k, r.p[i + 1] + (ez * a) / k));
    }
    if (!near) continue;
    const touches = (half: number) => {
      const out: Flat = [], mv: [number, number][] = [], s: number[] = [];
      let any = false, at = 0;
      for (let i = 0; i < r.p.length; i += 2) {
        const last = i + 3 >= r.p.length, j = last ? i - 2 : i, ex = r.p[j + 2] - r.p[j], ez = r.p[j + 3] - r.p[j + 1], l = Math.hypot(ex, ez) || 1, k = last ? 1 : Math.max(1, Math.ceil(l / 6));
        for (let a = 0; a < k; a++) {
          const x = r.p[i] + (last ? 0 : (ex * a) / k), z = r.p[i + 1] + (last ? 0 : (ez * a) / k), m = fixed.has(key(x, z)) ? [0, 0] : push(x, z, half, ex / l, ez / l);
          if (Math.hypot(m[0], m[1]) > 0.02) any = true;
          if (out.length) at += Math.hypot(x - out[out.length - 2], z - out[out.length - 1]);
          out.push(x, z); mv.push([m[0], m[1]]); s.push(at);
        }
      }
      return any ? { out, mv, s } : null;
    };
    let t = touches(r.w / 2);
    if (!t) continue;
    // a side street gives up a little of its width first
    if (r.t >= 5 && r.o) { r.w = Math.min(r.w, 5); t = touches(r.w / 2); }
    if (!t) continue;
    const { out, mv, s } = t, p: Flat = [], was = new Set<string>();
    for (let i = 0; i < r.p.length; i += 2) was.add(key(r.p[i], r.p[i + 1]));
    for (let i = 0; i < s.length; i++) {
      const x = out[i * 2], z = out[i * 2 + 1], corner = was.has(key(x, z));
      // the move dies away gently on either side
      let bx = 0, bz = 0;
      if (!fixed.has(key(x, z))) for (let j = 0; j < s.length; j++) {
        const k = 1 - Math.abs(s[j] - s[i]) / REACH, f = k > 0 ? k * k * (3 - 2 * k) : 0;
        if (Math.hypot(mv[j][0], mv[j][1]) * f > Math.hypot(bx, bz)) { bx = mv[j][0] * f; bz = mv[j][1] * f; }
      }
      if (!corner && Math.hypot(bx, bz) < 0.02) continue;
      const q: [number, number] = [Math.round((x + bx) * 10) / 10, Math.round((z + bz) * 10) / 10];
      if (corner) { const k = key(x, z), o = moved.get(k); if (!o || Math.hypot(o[0] - x, o[1] - z) < Math.hypot(bx, bz)) moved.set(k, q); p.push(x, z); }
      else p.push(q[0], q[1]);
    }
    r.p = p;
    changed.add(r);
  }
  // whatever else meets at a point that moved goes along with it
  for (const r of city.roads) if (!r.up) for (let i = 0; i < r.p.length; i += 2) { const q = moved.get(key(r.p[i], r.p[i + 1])); if (q) { r.p[i] = q[0]; r.p[i + 1] = q[1]; changed.add(r); } }
  return changed;
}

/** streets that cross on the level without a junction get one */
export function joinCrossings(city: CityData): number {
  const CELL = 60, B = city.bounds, grid = new Map<number, { r: Road; i: number }[]>(), key = (x: number, z: number) => `${x},${z}`;
  for (const r of city.roads) if (!r.up && r.t < FOOTWAY) for (let i = 0; i + 3 < r.p.length; i += 2) {
    const [ax, az, bx, bz] = [r.p[i], r.p[i + 1], r.p[i + 2], r.p[i + 3]];
    for (let x = Math.floor(Math.min(ax, bx) / CELL); x <= Math.floor(Math.max(ax, bx) / CELL); x++) for (let z = Math.floor(Math.min(az, bz) / CELL); z <= Math.floor(Math.max(az, bz) / CELL); z++) {
      const k = (x + 500) * 1000 + z + 500, c = grid.get(k);
      if (c) c.push({ r, i }); else grid.set(k, [{ r, i }]);
    }
  }
  const add = new Map<Road, Map<string, { i: number; u: number; x: number; z: number }>>();
  const put = (r: Road, i: number, u: number, x: number, z: number) => { let m = add.get(r); if (!m) add.set(r, (m = new Map())); m.set(key(x, z), { i, u, x, z }); };
  let n = 0;
  const done = new Set<string>();
  for (const c of grid.values()) for (let a = 0; a < c.length; a++) for (let b = a + 1; b < c.length; b++) {
    const s = c[a], q = c[b];
    if (s.r === q.r) continue;
    const p = s.r.p, o = q.r.p, ax = p[s.i], az = p[s.i + 1], rx = p[s.i + 2] - ax, rz = p[s.i + 3] - az, cx = o[q.i], cz = o[q.i + 1], sx = o[q.i + 2] - cx, sz = o[q.i + 3] - cz, D = rx * sz - rz * sx;
    if (Math.abs(D) < 1e-6) continue;
    const t = ((cx - ax) * sz - (cz - az) * sx) / D, u = ((cx - ax) * rz - (cz - az) * rx) / D, lt = Math.hypot(rx, rz), lu = Math.hypot(sx, sz);
    if (t * lt < 0.3 || (1 - t) * lt < 0.3 || u * lu < 0.3 || (1 - u) * lu < 0.3) continue;
    const x = Math.round((ax + rx * t) * 10) / 10, z = Math.round((az + rz * t) * 10) / 10, k = key(x, z);
    if (done.has(k) || x < B.minX || x > B.maxX || z < B.minZ || z > B.maxZ) continue;
    done.add(k);
    put(s.r, s.i, t, x, z); put(q.r, q.i, u, x, z);
    n++;
  }
  for (const [r, m] of add) for (const j of [...m.values()].sort((a, b) => b.i - a.i || b.u - a.u)) r.p.splice(j.i + 2, 0, j.x, j.z);
  return n;
}
