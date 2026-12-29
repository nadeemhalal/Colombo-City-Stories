import type { Building, CityData, Flat } from '../types';
import { buildLandMask, isLand } from './landmask';

/** metres of dry ground between any wall and the water */
const BANK = 2.4;

/** a ring round a building, d metres outside its walls, always turning the same way */
function outset(p: Flat, d: number): Flat {
  const q: number[][] = [];
  for (let i = 0; i < p.length; i += 2) { const l = q[q.length - 1]; if (!l || Math.hypot(p[i] - l[0], p[i + 1] - l[1]) > 0.05) q.push([p[i], p[i + 1]]); }
  if (q.length > 1 && Math.hypot(q[0][0] - q[q.length - 1][0], q[0][1] - q[q.length - 1][1]) < 0.05) q.pop();
  let a = 0;
  q.forEach((v, i) => { const w = q[(i + 1) % q.length]; a += v[0] * w[1] - w[0] * v[1]; });
  if (a < 0) q.reverse();
  const out: Flat = [];
  q.forEach((v, i) => {
    const o = q[(i + q.length - 1) % q.length], n = q[(i + 1) % q.length];
    const l1 = Math.hypot(v[0] - o[0], v[1] - o[1]) || 1, l2 = Math.hypot(n[0] - v[0], n[1] - v[1]) || 1;
    const x1 = (v[1] - o[1]) / l1, z1 = -(v[0] - o[0]) / l1, x2 = (n[1] - v[1]) / l2, z2 = -(n[0] - v[0]) / l2;
    const k = d / Math.max(0.45, 1 + x1 * x2 + z1 * z2);
    out.push(v[0] + (x1 + x2) * k, v[1] + (z1 + z2) * k);
  });
  return out;
}

/**
 * Buildings and water kept apart. The outlines on the map do not always agree with each other: a house mapped in the
 * river is left out, and one whose wall stands in the water or right at its edge gets a strip of ground round it.
 * After the sites with buildings of their own are prepared, before the ground is made.
 */
export function mendBanks(city: CityData) {
  const m = buildLandMask(city.bounds, 1.25, city.coast, city.water, [], city.land), { w, h, data } = m;
  // squares of 16 cells with water in or beside them; hardly any building is in one
  const bw = (w >> 4) + 3, near = new Uint8Array(bw * ((h >> 4) + 3));
  for (let r = 0; r < h; r++) for (let row = data.subarray(r * w, (r + 1) * w), c = row.indexOf(0); c >= 0; c = row.indexOf(0, ((c >> 4) + 1) << 4)) {
    const k = ((r >> 4) + 1) * bw + (c >> 4) + 1;
    if (near[k] !== 2) { for (const q of [-bw, 0, bw]) for (const e of [-1, 0, 1]) near[k + q + e] ||= 1; near[k] = 2; }
  }
  const by = (x: number, z: number) => { const c = Math.floor((x - m.minX) / m.res), r = Math.floor((z - m.minZ) / m.res); return c >= 0 && r >= 0 && c < w && r < h && near[((r >> 4) + 1) * bw + (c >> 4) + 1] > 0; };
  const wet = (x: number, z: number) => !isLand(m, x, z), gone = new Set<Building>(), pads: Flat[] = [];
  for (const b of city.buildings) {
    if (b.model) continue;
    const p = b.p;
    let hit = false;
    for (let i = 0; i < p.length && !hit; i += 2) hit = by(p[i], p[i + 1]);
    if (!hit) continue;
    const ring = outset(p, BANK), n = p.length;
    let in_ = 0, all = 0, x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < n; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); }
    const step = Math.max(1, Math.min(4, (x1 - x0) / 6));
    for (let x = x0 + step / 2; x < x1; x += step) for (let z = z0 + step / 2; z < z1; z += step) {
      let inside = false;
      for (let i = 0, j = n - 2; i < n; j = i, i += 2) if (p[i + 1] > z !== p[j + 1] > z && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) inside = !inside;
      if (inside) { all++; if (wet(x, z)) in_++; }
    }
    if (!b.n && all && in_ / all > 0.3) { gone.add(b); continue; }
    let edge = in_ > 0;
    for (const q of [p, ring]) for (let i = 0; i < q.length && !edge; i += 2) {
      const j = (i + 2) % q.length, l = Math.hypot(q[j] - q[i], q[j + 1] - q[i + 1]);
      for (let s = 0; s <= l && !edge; s += 1.5) edge = wet(q[i] + ((q[j] - q[i]) * s) / (l || 1), q[i + 1] + ((q[j + 1] - q[i + 1]) * s) / (l || 1));
    }
    if (edge) pads.push(ring);
  }
  if (gone.size) {
    const real = city.buildings.length - city.fillerCount;
    city.buildings.forEach((b, i) => { if (i >= real && gone.has(b)) city.fillerCount--; });
    city.buildings = city.buildings.filter((b) => !gone.has(b));
  }
  // canals go underground where a house stands on them, as they do in the old parts of the city
  const cell = (x: number, z: number) => Math.floor(x / 32) * 100000 + Math.floor(z / 32), around = new Map<number, Building[]>();
  for (const q of city.waterways) for (let i = 0; i + 3 < q.p.length; i += 2) { const l = Math.hypot(q.p[i + 2] - q.p[i], q.p[i + 3] - q.p[i + 1]); for (let s = 0; s <= l; s += 8) for (const a of [-32, 0, 32]) for (const c of [-32, 0, 32]) around.set(cell(q.p[i] + ((q.p[i + 2] - q.p[i]) * s) / (l || 1) + a, q.p[i + 1] + ((q.p[i + 3] - q.p[i + 1]) * s) / (l || 1) + c), []); }
  for (const b of city.buildings) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < b.p.length; i += 2) { x0 = Math.min(x0, b.p[i]); x1 = Math.max(x1, b.p[i]); z0 = Math.min(z0, b.p[i + 1]); z1 = Math.max(z1, b.p[i + 1]); }
    for (let x = Math.floor(x0 / 32); x <= Math.floor(x1 / 32); x++) for (let z = Math.floor(z0 / 32); z <= Math.floor(z1 / 32); z++) around.get(x * 100000 + z)?.push(b);
  }
  const under = (x: number, z: number, r: number) => {
    for (const a of [-r, r]) for (const c of [-r, r]) for (const b of around.get(cell(x + a, z + c)) ?? []) {
      const p = b.p;
      let inside = false;
      for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
        const dx = p[i] - p[j], dz = p[i + 1] - p[j + 1], t = Math.max(0, Math.min(1, ((x - p[j]) * dx + (z - p[j + 1]) * dz) / (dx * dx + dz * dz || 1)));
        if (Math.hypot(x - p[j] - dx * t, z - p[j + 1] - dz * t) < r) return true;
        if (p[i + 1] > z !== p[j + 1] > z && x < (dx * (z - p[j + 1])) / dz + p[j]) inside = !inside;
      }
      if (inside) return true;
    }
    return false;
  };
  city.waterways = city.waterways.flatMap((q) => {
    const runs: Flat[] = [];
    let run: Flat = [], cut = false;
    const end = () => { if (run.length > 2) runs.push(run); run = []; };
    for (let i = 0; i + 3 < q.p.length; i += 2) {
      const dx = q.p[i + 2] - q.p[i], dz = q.p[i + 3] - q.p[i + 1], n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 3));
      for (let k = i ? 1 : 0; k <= n; k++) {
        const x = q.p[i] + (dx * k) / n, z = q.p[i + 1] + (dz * k) / n;
        if (under(x, z, q.w / 2 + 0.6)) { end(); cut = true; } else run.push(x, z);
      }
    }
    end();
    return cut ? runs.map((p) => ({ ...q, p })) : [q];
  });
  // islands on the map turn either way; all of these have to turn the same way, as they may overlap
  city.land = [...(city.land ?? []), ...pads];
}
