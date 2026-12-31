// Land / water raster. Shared by the build script (to keep filler buildings off water)
// and the game (ground rendering + collision). Pure TypeScript, no Three.js.
import type { CityData, Flat } from '../types';

/** how much wider than the road the pavements on both sides make it (see ground.ts) */
export const PAVEMENTS = 3.6;

export interface LandMask {
  res: number; // metres per cell
  w: number;
  h: number;
  minX: number;
  minZ: number;
  /** 255 = land, 0 = water */
  data: Uint8Array;
  /** the country around it, coarsely */
  far?: LandMask;
}

type Bounds = { minX: number; maxX: number; minZ: number; maxZ: number };

/** the same for rings that may overlap: where the ground they cover together begins and ends */
function addUnion(rows: number[][], rings: Flat[], minZ: number, res: number, h: number) {
  const marks: [number, number][][] = Array.from({ length: h }, () => []);
  for (const p of rings) {
    const n = p.length;
    let area = 0;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) area += p[j] * p[i + 1] - p[i] * p[j + 1];
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
      const up = p[i + 1] > p[j + 1], lo = Math.min(p[i + 1], p[j + 1]), hi = Math.max(p[i + 1], p[j + 1]);
      const r0 = Math.max(0, Math.ceil((lo - minZ) / res - 0.5)), r1 = Math.min(h - 1, Math.ceil((hi - minZ) / res - 0.5) - 1);
      for (let r = r0; r <= r1; r++) { const z = minZ + (r + 0.5) * res; marks[r].push([p[j] + ((z - p[j + 1]) * (p[i] - p[j])) / (p[i + 1] - p[j + 1]), up === area > 0 ? 1 : -1]); }
    }
  }
  marks.forEach((m, r) => {
    m.sort((a, b) => a[0] - b[0]);
    let n = 0;
    for (const [x, d] of m) { const was = n; n += d; if ((was === 0) !== (n === 0)) rows[r].push(x); }
  });
}

function addCrossings(rows: number[][], lines: Flat[], closed: boolean, minZ: number, res: number, h: number) {
  for (const p of lines) {
    const n = p.length / 2;
    const segs = closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % n;
      const x1 = p[i * 2], z1 = p[i * 2 + 1];
      const x2 = p[j * 2], z2 = p[j * 2 + 1];
      if (z1 === z2) continue;
      const zLo = Math.min(z1, z2), zHi = Math.max(z1, z2);
      // rows whose centre z is in [zLo, zHi)
      let r0 = Math.ceil((zLo - minZ) / res - 0.5);
      let r1 = Math.ceil((zHi - minZ) / res - 0.5) - 1;
      if (r0 < 0) r0 = 0;
      if (r1 > h - 1) r1 = h - 1;
      for (let r = r0; r <= r1; r++) {
        const zc = minZ + (r + 0.5) * res;
        rows[r].push(x1 + ((zc - z1) * (x2 - x1)) / (z2 - z1));
      }
    }
  }
}

/**
 * Coastline: scanning each row from the west edge (assumed open sea), every coastline
 * crossing toggles sea/land. Water rings and island rings use the even-odd rule.
 * Pier lines are then painted back as land so they are walkable.
 */
export function buildLandMask(
  b: Bounds,
  res: number,
  coast: Flat[],
  water: Flat[],
  piers: { w: number; p: Flat }[] = [],
  landRings: Flat[] = [],
): LandMask {
  const w = Math.ceil((b.maxX - b.minX) / res);
  const h = Math.ceil((b.maxZ - b.minZ) / res);
  const data = new Uint8Array(w * h);
  const coastRows: number[][] = Array.from({ length: h }, () => []);
  const waterRows: number[][] = Array.from({ length: h }, () => []);
  const landRows: number[][] = Array.from({ length: h }, () => []);
  addCrossings(coastRows, coast, false, b.minZ, res, h);
  addCrossings(waterRows, water, true, b.minZ, res, h);
  addUnion(landRows, landRings, b.minZ, res, h);

  for (let r = 0; r < h; r++) {
    const cr = coastRows[r].sort((a, c) => a - c);
    const wr = waterRows[r].sort((a, c) => a - c);
    const lr = landRows[r].sort((a, c) => a - c);
    let ci = 0, wi = 0, li = 0;
    let land = false, inWater = false, forced = false;
    // If there is no coastline crossing in this row at all, the row is entirely land
    // (only happens if the map does not touch the sea on that row).
    if (cr.length === 0) land = true;
    // from one crossing to the next in one go
    for (let c = 0; c < w;) {
      const xc = b.minX + (c + 0.5) * res;
      while (ci < cr.length && cr[ci] < xc) { land = !land; ci++; }
      while (wi < wr.length && wr[wi] < xc) { inWater = !inWater; wi++; }
      while (li < lr.length && lr[li] < xc) { forced = !forced; li++; }
      const next = Math.min(cr[ci] ?? Infinity, wr[wi] ?? Infinity, lr[li] ?? Infinity);
      let e = next === Infinity ? w : Math.min(w, Math.max(c + 1, Math.floor((next - b.minX) / res - 0.5)));
      while (e < w && !(next < b.minX + (e + 0.5) * res)) e++;
      if (forced || (land && !inWater)) data.fill(255, r * w + c, r * w + e);
      c = e;
    }
  }

  const mask = { res, w, h, minX: b.minX, minZ: b.minZ, data };
  paintLines(mask, piers);
  return mask;
}

/** which blocks of 16 x 16 cells have water in them (2) or beside them (1); block (0, 0) is at (1, 1) */
export function waterBlocks(w: number, h: number, data: Uint8Array) {
  const bw = (w >> 4) + 3, near = new Uint8Array(bw * ((h >> 4) + 3));
  for (let r = 0; r < h; r++) {
    const row = data.subarray(r * w, (r + 1) * w), at = ((r >> 4) + 1) * bw + 1;
    // from one stretch of water to the next
    for (let c = row.indexOf(0); c >= 0;) {
      const e = row.indexOf(255, c), end = e < 0 ? w : e;
      for (let k = at + (c >> 4), last = at + ((end - 1) >> 4); k <= last; k++) if (near[k] !== 2) {
        for (let q = -bw; q <= bw; q += bw) for (let i = k + q - 1; i <= k + q + 1; i++) near[i] ||= 1;
        near[k] = 2;
      }
      c = e < 0 ? -1 : row.indexOf(0, e);
    }
  }
  return { bw, near };
}

/** paint piers / breakwaters / bridges as land */
export function paintLines({ res, w, h, minX, minZ, data }: LandMask, piers: { w: number; p: Flat }[]) {
  // blocks of 16 x 16 cells with water in or beside them: most roads are nowhere near any
  if (!piers.length) return;
  const { bw, near } = waterBlocks(w, h, data);
  for (const pier of piers) {
    const p = pier.p;
    const half = pier.w / 2, rad = Math.ceil(half / res);
    let lc = NaN, lr = NaN;
    for (let i = 0; i < p.length / 2 - 1; i++) {
      const x1 = p[i * 2], z1 = p[i * 2 + 1], x2 = p[i * 2 + 2], z2 = p[i * 2 + 3];
      const len = Math.hypot(x2 - x1, z2 - z1);
      const steps = Math.max(1, Math.ceil(len / (res * 0.5)));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const x = x1 + (x2 - x1) * t, z = z1 + (z2 - z1) * t;
        const cc = Math.floor((x - minX) / res), rr = Math.floor((z - minZ) / res);
        // the same cell as the step before: painted already
        if (cc === lc && rr === lr) continue;
        lc = cc; lr = rr;
        if (cc >= 0 && rr >= 0 && cc < w && rr < h && !near[((rr >> 4) + 1) * bw + (cc >> 4) + 1]) continue;
        for (let dr = -rad; dr <= rad; dr++)
          for (let dc = -rad; dc <= rad; dc++) {
            const c = cc + dc, r = rr + dr;
            if (c < 0 || r < 0 || c >= w || r >= h) continue;
            if (Math.sqrt(dc * res * dc * res + dr * res * dr * res) <= half) data[r * w + c] = 255;
          }
      }
    }
  }
}

/**
 * The mask the game walks, drives and swims by: everything drawn as ground over water is solid, right to its
 * edge (bridges with their pavements, rail bridges, piers, parks), and so are the slits between the two
 * halves of a divided road. Anything left out would look like ground and drop you into the water.
 */
export function buildWalkMask(city: CityData, res: number): LandMask {
  const base = buildLandMask(city.bounds, res, city.coast, city.water, [], city.land);
  // a cell more on each side, so that every cell the edge touches counts
  const lines = (q: { w: number; p: Flat }[]) => q.map(({ w, p }) => ({ w: w + res * 2, p }));
  const roads = city.roads.filter((r) => !r.up).map((r) => ({ w: r.t === 7 || r.t === 6 ? r.w : r.w + PAVEMENTS, p: r.p }));
  const rails = [...city.rails, ...(city.trains?.routes ?? [])].map((p) => ({ w: 3.2, p }));
  const m: LandMask = { ...base, data: base.data.slice() };
  paintLines(m, lines([...city.piers, ...roads, ...rails]));
  const { w, h, data, minX, minZ } = m;
  for (const a of city.areas) {
    let lo = Infinity, hi = -Infinity;
    for (let i = 1; i < a.p.length; i += 2) { lo = Math.min(lo, a.p[i]); hi = Math.max(hi, a.p[i]); }
    const r0 = Math.max(0, Math.floor((lo - minZ) / res)), n = Math.min(h - 1, Math.floor((hi - minZ) / res)) - r0 + 1;
    if (n < 1) continue;
    const rows: number[][] = Array.from({ length: n }, () => []);
    addCrossings(rows, [a.p, ...(a.holes ?? [])], true, minZ + r0 * res, res, n);
    rows.forEach((row, r) => {
      row.sort((x, y) => x - y);
      for (let k = 0; k + 1 < row.length; k += 2)
        for (let c = Math.max(0, Math.ceil((row[k] - minX) / res - 0.5)); c < w && minX + (c + 0.5) * res < row[k + 1]; c++) data[(r + r0) * w + c] = 255;
    });
  }
  // slits up to three cells wide with a bridge on both sides
  const built: number[] = [];
  for (let i = 0; i < data.length; i++) if (data[i] !== base.data[i]) built.push(i);
  const wet = (i: number) => data[i] === 0, bridge = (i: number) => data[i] !== 0 && base.data[i] === 0, slits: number[] = [];
  for (const i of built) for (const d of [1, w, w + 1, w - 1]) {
    let n = 0;
    while (n < 3 && wet(i + d * (n + 1))) n++;
    if (n && bridge(i + d * (n + 1))) for (let k = 1; k <= n; k++) slits.push(i + d * k);
  }
  for (const i of slits) data[i] = 255;
  return m;
}

/** how far past the map the land is drawn */
export const AROUND = 12000;
/** The country round the map, with its real coast and the Kelani, from what the map data has beyond its edges. */
export function buildFarMask(city: CityData, res: number): LandMask {
  const B = city.bounds;
  // (narrow canals would only be blots)
  const wide = city.water.filter((p) => p.length > 2000);
  return buildLandMask({ minX: B.minX - 1500, maxX: B.maxX + AROUND, minZ: B.minZ - AROUND - 3000, maxZ: B.maxZ + AROUND }, res, city.coast, wide);
}

/** Nearest-cell lookup. Outside the mask, the country around it is looked at, or else the nearest edge cell. */
export function isLand(m: LandMask, x: number, z: number): boolean {
  let c = Math.floor((x - m.minX) / m.res);
  let r = Math.floor((z - m.minZ) / m.res);
  if (m.far && (c < 0 || r < 0 || c >= m.w || r >= m.h)) return isLand(m.far, x, z);
  if (c < 0) c = 0; else if (c >= m.w) c = m.w - 1;
  if (r < 0) r = 0; else if (r >= m.h) r = m.h - 1;
  return m.data[r * m.w + c] > 127;
}
