import type { CityData } from '../src/types';
import { buildLandMask, type LandMask } from '../src/world/landmask';

// The shoreline worked out the plain way, over every cell of the map. The game's own is quicker and must give the same.
const RES = 5, REACH = 127, INLAND = 17;

export function slowShore(city: CityData, full: LandMask) {
  const b = { minX: full.minX, minZ: full.minZ, maxX: full.minX + full.w * full.res, maxZ: full.minZ + full.h * full.res };
  // the natural shore: swells run on past the piers
  const m = buildLandMask(b, RES, city.coast, city.water, [], city.land), { w, h } = m, N = w * h, k = RES / full.res;
  const solid = new Uint8Array(N), col = Int32Array.from({ length: w }, (_, c) => Math.min(full.w - 1, Math.floor((c + 0.5) * k)));
  for (let r = 0, i = 0; r < h; r++) for (let c = 0, from = Math.min(full.h - 1, Math.floor((r + 0.5) * k)) * full.w; c < w; c++, i++) solid[i] = full.data[from + col[c]] >> 7;

  // chamfer distances, to land and to water
  const far = 200, dist = (land: boolean) => {
    const d = new Float32Array(N);
    for (let i = 0; i < N; i++) d[i] = m.data[i] > 127 === land ? 0 : far;
    const D = RES * 1.4142;
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
      const i = r * w + c;
      let v = d[i];
      if (!v) continue;
      let q: number;
      if (c && (q = d[i - 1] + RES) < v) v = q;
      if (r) { if ((q = d[i - w] + RES) < v) v = q; if (c && (q = d[i - w - 1] + D) < v) v = q; if (c < w - 1 && (q = d[i - w + 1] + D) < v) v = q; }
      d[i] = v;
    }
    for (let r = h - 1; r >= 0; r--) for (let c = w - 1; c >= 0; c--) {
      const i = r * w + c;
      let v = d[i];
      if (!v) continue;
      let q: number;
      if (c < w - 1 && (q = d[i + 1] + RES) < v) v = q;
      if (r < h - 1) { if ((q = d[i + w] + RES) < v) v = q; if (c < w - 1 && (q = d[i + w + 1] + D) < v) v = q; if (c && (q = d[i + w - 1] + D) < v) v = q; }
      d[i] = v;
    }
    return d;
  };
  const toLand = dist(true), toWater = dist(false);
  let sd = new Float32Array(N);
  for (let i = 0; i < N; i++) sd[i] = toLand[i] ? toLand[i] - RES / 2 : -(toWater[i] - RES / 2);
  // only the cells near a shore are worked on below: further inland nothing can reach, further out nothing is kept
  const some = new Int32Array(N);
  let found = 0;
  for (let r = 1; r < h - 1; r++) for (let i = r * w + 1, e = i + w - 2; i < e; i++) { const v = sd[i]; if (v <= REACH + 10 && v >= -INLAND - 45) some[found++] = i; }
  const strip = some.subarray(0, found);
  // round off the steps of the cells
  for (let pass = 0; pass < 2; pass++) {
    const o = sd.slice();
    for (const i of strip) {
      if (sd[i] > REACH + 10 || sd[i] < -INLAND - 10) continue;
      o[i] = (sd[i] * 4 + (sd[i - 1] + sd[i + 1] + sd[i - w] + sd[i + w]) * 2 + sd[i - w - 1] + sd[i - w + 1] + sd[i + w - 1] + sd[i + w + 1]) / 16;
    }
    sd = o;
  }

  // open to the ocean: nothing in the way to the west, south-west or north-west, as far as the map goes
  const walls = buildLandMask(b, RES, city.coast, city.water, city.piers.filter((q) => !q.open).concat(city.roads.filter((r) => !r.up)).map((q) => ({ w: Math.max(12, q.w), p: q.p })), city.land).data;
  const ways = new Uint8Array(N), sweep = (dr: number) => {
    const f = new Uint8Array(N);
    // row by row, the one each looks at first
    for (let n = 0; n < h; n++) {
      const r = dr > 0 ? h - 1 - n : n, i0 = r * w, q = r + dr, edge = q < 0 || q >= h, by = dr * w - 1;
      for (let i = i0; i < i0 + w; i++) if (walls[i] < 128 && (edge || i === i0 || f[i + by])) { f[i] = 1; ways[i]++; }
    }
  };
  sweep(0); sweep(1); sweep(-1);
  let ex = new Float32Array(N);
  const open = [0, 1 / 1.5, 1, 1];
  for (let i = 0; i < N; i++) ex[i] = open[ways[i]];
  // carry it a few steps inland and no further (lake banks stay quiet), for the wash up the beach, and soften it
  for (let pass = 0; pass < 5; pass++) {
    const o = ex.slice();
    for (const i of strip) {
      if (sd[i] > REACH) continue;
      const v = ex[i], a = ex[i - 1], e = ex[i + 1], n = ex[i - w], s = ex[i + w];
      if (m.data[i] > 127 || solid[i]) { let t = v > a ? v : a; if (e > t) t = e; if (n > t) t = n; o[i] = s > t ? s : t; }
      else o[i] = (v * 2 + a + e + n + s) / 6;
    }
    ex = o;
  }
  const data = new Uint8Array(N * 4);
  for (let i = 0; i < N; i++) {
    const v = sd[i];
    data[i * 4] = v >= REACH ? 255 : v <= -INLAND ? 0 : Math.min(255, Math.round(((v + INLAND) / REACH) * 255));
    data[i * 4 + 1] = Math.round(ex[i] * 255);
    data[i * 4 + 2] = solid[i] && m.data[i] < 128 && sd[i] > 6 ? 255 : 0;
    data[i * 4 + 3] = 255;
  }
  return data;
}
