import * as THREE from 'three';
import type { CityData } from '../types';
import type { Spot } from '../people/pedestrians';
import type { Collision } from './collision';
import { MeshBuilder } from './geom';
import { C, FLOOR, GLOW, IVORY, PAVE, PLAIN, PLASTER, STONE, WOOD, blob, lathe, limb, templeMaterial, tools } from './temples';
import { frame, lettering, px, pz, rectOf } from './towerKit';

// Independence Memorial Hall, Cinnamon Gardens (1953; Tom Neville Wynne-Jones): an open hall of carved stone pillars
// under a tiled roof, after the royal audience hall in Kandy. It stands on a high base with stone lions lying on the
// steps all round, and the statue of D. S. Senanayake rises from a fountain before its north-west end.
// The roof lies on the mapped outline; heights, and the size of the base and the fountain, are judged from photographs.

/** the middle of the roof's north-west edge; u runs down the length of the hall (south-east), d across it (south-west) */
const I = frame(2719.62, 3364.93, 0.58802, 0.80885, -0.80885, 0.58802);
/** the roof's outline, and the base under it */
const LEN = 51.2, HALF = 11.1, U0 = -3.5, U1 = 54.7, D = 14.6;
/** heights: the terrace of steps, the floor of the base, the hall's own floor, the top of its pillars, the eaves */
const TERRACE = 0.6, FLOOR_Y = 1.9, HALL = 2.05, TOP = 6.6, EAVES = 7.1;
/** the statue */
const SU = -21;
let here = false;
/** (tones in the carved figures, on top of each one's own colour) */
const SHADE = C(0xe0e0e0), DARKER = C(0x707070);

const local = (x: number, z: number) => { const a = x - I.ox, b = z - I.oz; return [a * I.ux + b * I.uz, a * I.dx + b * I.dz]; };

/** Call before the land, the buildings and the trees are built. */
export function prepareIndependenceHall(city: CityData) {
  const hall = city.buildings.find((b) => b.p.length === 12 && Math.hypot(b.p[0] - 2715.6, b.p[1] - 3363.7) < 2);
  if (!hall) return;
  here = true;
  hall.model = true;
  hall.p = rectOf({ ...I, ox: 0, oz: 0 }, U0, U1, -D, D, I.ox, I.oz);
  delete hall.holes;
  const inside = (u: number, d: number, m: number) => (u > U0 - 5 - m && u < U1 + 5 + m && Math.abs(d) < D + 5 + m) || (u > -52 && u <= U0 && Math.abs(d) < 16.5 + m);
  // no trees on the steps, nor between the fountain and the avenue
  const keep: number[] = [];
  for (let i = 0; i < city.trees.length; i += 4) { const [u, d] = local(city.trees[i], city.trees[i + 1]); if (!inside(u, d, 2)) keep.push(city.trees[i], city.trees[i + 1], city.trees[i + 2], city.trees[i + 3]); }
  city.trees = keep;
  for (const r of city.roads) {
    if (r.t !== 7 || Math.hypot(r.p[0] - I.ox, r.p[1] - I.oz) > 90) continue;
    const ends = [0, r.p.length - 2].map((k) => local(r.p[k], r.p[k + 1]));
    // the walk from the avenue leads straight up to the statue
    if (r.p.length === 4 && ends.every(([u, d]) => u < -20 && Math.abs(d) < 8)) { const out = ends[0][0] < ends[1][0] ? [-51, -35] : [-35, -51]; r.p = out.flatMap((u) => [px(I, u, 0), pz(I, u, 0)]); }
    // and the walks from the side end at the foot of the steps
    else for (let k = 0; k < r.p.length; k += 2) { const [u, d] = local(r.p[k], r.p[k + 1]); if (u > U0 - 5 && u < U1 + 5 && Math.abs(d) < D + 4.5) { const e = Math.sign(d || 1) * (D + 4.5); r.p[k] = px(I, u, e); r.p[k + 1] = pz(I, u, e); } }
  }
  const l = city.landmarks.find((q) => q.id === 'independencehall');
  if (l) { l.x = px(I, -37, 0); l.z = pz(I, -37, 0); }
}

const PALE = C(0xc4bcaa), WALL = C(0xb3aa97), CAP = C(0xa0978a), DEEP = C(0x7b7468), TREAD = C(0xaaa292), LION = C(0x9c9585), CARVED = C(0xb5a688), WHITE = C(0xe9e6de), CLAY = C(0xb4552f), CLAY_RIDGE = C(0x8e4026), BROWN = C(0x7a5238), PIER = C(0xc9c5ba), GRANITE = C(0xa8946e), DARK = C(0x2a2c30), BRONZE = C(0x2f3438), WATER = C(0x4f9c95), MARBLE = C(0xe2ded3);

/** a lion lying down with its head up, looking along +z, about 1.5 m long */
function guard() {
  const mb = new MeshBuilder(true, { aFin: 3 }), W = IVORY, f = STONE;
  blob(mb, [0, 0.3, -0.25], [0.29, 0.3, 0.55], W, f, 9, 5); blob(mb, [0, 0.36, -0.6], [0.31, 0.3, 0.27], W, f, 8, 5);
  for (const s of [-1, 1]) {
    limb(mb, [s * 0.2, 0.16, 0.05], [s * 0.2, 0.1, 0.62], 0.1, 0.085, W, f); blob(mb, [s * 0.2, 0.09, 0.7], [0.11, 0.09, 0.14], W, f, 7, 4);
    blob(mb, [s * 0.3, 0.2, -0.55], [0.13, 0.2, 0.28], W, f, 7, 4); limb(mb, [s * 0.34, 0.1, -0.45], [s * 0.34, 0.07, -0.1], 0.08, 0.07, W, f);
  }
  // the mane: a deep collar of curls right round a broad flat face
  blob(mb, [0, 0.5, 0.14], [0.31, 0.4, 0.28], SHADE, f, 10, 6); blob(mb, [0, 0.84, 0.14], [0.36, 0.36, 0.24], SHADE, f, 10, 6);
  for (let i = 0; i < 11; i++) { const a = -0.62 + (i / 10) * (Math.PI + 1.24); blob(mb, [Math.cos(a) * 0.32, 0.85 + Math.sin(a) * 0.31, 0.25], [0.11, 0.11, 0.1], i % 2 ? W : SHADE, f, 6, 4); }
  for (const [x, y] of [[-0.18, 0.56], [0, 0.5], [0.18, 0.56], [-0.1, 0.36], [0.1, 0.36]]) blob(mb, [x, y, 0.36], [0.11, 0.12, 0.08], W, f, 6, 4);
  blob(mb, [0, 0.86, 0.32], [0.23, 0.24, 0.17], W, f, 9, 5);
  for (const s of [-1, 1]) { blob(mb, [s * 0.1, 0.96, 0.45], [0.085, 0.045, 0.05], SHADE, f, 7, 4); blob(mb, [s * 0.1, 0.9, 0.465], [0.045, 0.035, 0.035], DARKER, f, 6, 4); blob(mb, [s * 0.08, 0.78, 0.49], [0.1, 0.075, 0.09], W, f, 7, 4); }
  limb(mb, [0, 0.95, 0.44], [0, 0.84, 0.56], 0.045, 0.065, W, f); blob(mb, [0, 0.69, 0.47], [0.12, 0.045, 0.08], SHADE, f, 7, 4); blob(mb, [0, 0.725, 0.5], [0.13, 0.018, 0.08], DARKER, f, 7, 4);
  limb(mb, [0.1, 0.35, -0.8], [0.32, 0.12, -0.6], 0.05, 0.05, W, f);
  return mb.build();
}
/** a carved Kandyan pillar: square and eight-sided by turns, with four brackets that end in lotus buds; 4.55 m high */
function pillar() {
  const mb = new MeshBuilder(true, { aFin: 3 }), W = IVORY, q = Math.SQRT1_2 * 2, f = STONE;
  const square = (r: number, y0: number, y1: number, e = 0.03) => lathe(mb, 0, 0, [[(r - e) * q, y0], [r * q, y0 + e], [r * q, y1 - e], [(r - e) * q, y1]], 4, W, f, Math.PI / 4);
  const eight = (r: number, y0: number, y1: number) => lathe(mb, 0, 0, [[r, y0], [r * 0.94, y1]], 8, SHADE, f, Math.PI / 8);
  square(0.33, 0, 1.15); eight(0.35, 1.15, 1.85); square(0.315, 1.85, 2.4); eight(0.335, 2.4, 3.1); square(0.3, 3.1, 3.5);
  lathe(mb, 0, 0, [[0.31, 3.5], [0.38, 3.6], [0.3, 3.72], [0.38, 3.86], [0.38, 3.95]], 8, SHADE, f, Math.PI / 8);
  square(0.24, 3.95, 4.55);
  for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    limb(mb, [x * 0.15, 4.02, z * 0.15], [x * 0.62, 4.2, z * 0.62], 0.13, 0.15, W, f, 5); limb(mb, [x * 0.15, 4.38, z * 0.15], [x * 0.92, 4.44, z * 0.92], 0.17, 0.14, SHADE, f, 5);
    blob(mb, [x * 0.68, 4.17, z * 0.68], [0.17, 0.13, 0.17], W, f, 7, 4); blob(mb, [x * 0.98, 4.38, z * 0.98], [0.17, 0.15, 0.17], W, f, 7, 4);
  }
  return mb.build();
}
/** the statue: a tall man in a suit, one hand on his lapel; 1.85 m, looking along +z */
function statesman() {
  const mb = new MeshBuilder(true, { aFin: 3 }), W = IVORY, f = STONE;
  lathe(mb, 0, 0, [[0.46, -0.1], [0.46, 0.04], [0, 0.04]], 4, SHADE, f, Math.PI / 4);
  for (const s of [-1, 1]) { limb(mb, [s * 0.11, 0.06, 0], [s * 0.1, 0.92, 0], 0.085, 0.115, W, f, 8); blob(mb, [s * 0.12, 0.08, 0.07], [0.065, 0.055, 0.15], SHADE, f, 7, 4); }
  lathe(mb, 0, 0, [[0.23, 0.74], [0.215, 1.05], [0.22, 1.3], [0.2, 1.46], [0.09, 1.55]], 10, W, f); blob(mb, [0, 1.42, 0], [0.27, 0.1, 0.14], W, f, 9, 4);
  limb(mb, [-0.25, 1.43, 0], [-0.31, 1.1, -0.02], 0.075, 0.06, W, f); limb(mb, [-0.31, 1.1, -0.02], [-0.29, 0.82, 0.05], 0.06, 0.05, W, f); blob(mb, [-0.29, 0.77, 0.06], [0.045, 0.07, 0.05], W, f, 6, 4);
  limb(mb, [0.25, 1.43, 0], [0.33, 1.14, 0.03], 0.075, 0.06, W, f); limb(mb, [0.33, 1.14, 0.03], [0.12, 1.25, 0.23], 0.06, 0.05, W, f); blob(mb, [0.1, 1.27, 0.24], [0.05, 0.05, 0.04], W, f, 6, 4);
  limb(mb, [0, 1.5, 0], [0, 1.62, 0.01], 0.065, 0.06, W, f); blob(mb, [0, 1.72, 0.02], [0.095, 0.13, 0.115], W, f, 9, 6); blob(mb, [0, 1.77, -0.01], [0.103, 0.095, 0.115], SHADE, f, 9, 5);
  return mb.build();
}

export function buildIndependenceHall(collision: Collision) {
  const group = new THREE.Group(), uNight = { value: 0 };
  group.name = 'independence-hall';
  if (!here) return { group, spots: [] as Spot[], update(_night: number) {} };
  const T = tools(I, collision), { L, N, Z, W, E, at, quad, panel, flat, box, solid, post, turned, bar, hip, put, stand } = T;
  const slab = (u0: number, u1: number, d0: number, d1: number, y: number, fin: number, col: THREE.Color, y0 = 0) => { box(u0, u1, y0, y, d0, d1, fin, col); solid(u0, u1, d0, d1, y); };
  const disc = (f: typeof N, a: number, y: number, o: number, r: number, col: THREE.Color, fin = STONE) => { const n = 16, z = Array(n).fill(0); quad(Array.from({ length: n }, (_, i) => at(f, a + Math.cos((i / n) * Math.PI * 2) * r, y + Math.sin((i / n) * Math.PI * 2) * r, o)), [f.dx, 0, f.dz], fin, col, z, z); };

  // ---------- the terrace of broad steps, with lions lying on them ----------
  for (let i = 0; i < 4; i++) { const e = 4.4 - i * 0.9; slab(U0 - e, U1 + e, -D - e, D + e, 0.15 * (i + 1), PAVE, TREAD, 0.15 * i); }
  const lion = (u: number, d: number, a: number, b: number) => {
    const w = a ? 0.95 : 0.48, l = a ? 0.48 : 0.95; box(u - w, u + w, 0, 0.5, d - l, d + l, STONE, TREAD); solid(u - w, u + w, d - l, d + l, 1.45);
    put('guard', u - a * 0.05, d - b * 0.05, 0.5, a, b, 1, LION);
  };
  for (const s of [-1, 1]) {
    for (let i = 0; i < 13; i++) lion(25.6 + (i - 6) * 4.7, s * (D + 2.6), 0, s);
    for (const d of [-12.6, -8.4, -4.2, 4.2, 8.4, 12.6]) lion(s < 0 ? U0 - 2.6 : U1 + 2.6, d, s, 0);
  }

  // ---------- the base: a floor with a parapet round it, open where the stairs come up ----------
  const RIM = 1.05, SIDE = [13, 41.2], half = 1.7;
  slab(U0 + RIM, U1 - RIM, -D + RIM, D - RIM, FLOOR_Y, FLOOR, PALE, 0.5);
  // one side at a time: a runs along it, o straight out of it
  for (const [f, a0, a1, o, gaps] of [[N, U0, U1, D, SIDE], [Z, U0, U1, D, SIDE], [W, -D, D, -U0, [0]], [E, -D, D, U1, [0]]] as const) {
    const long = f === N || f === Z, sg = f === N || f === W ? -1 : 1;
    const slabIn = (b0: number, b1: number, y0: number, y1: number, o0: number, o1: number, fin: number, col: THREE.Color, hit = true) => {
      const p = sg * o0, q = sg * o1, r: [number, number] = [Math.min(p, q), Math.max(p, q)];
      if (long) { box(b0, b1, y0, y1, ...r, fin, col); if (hit) solid(b0, b1, ...r, y1); } else { box(...r, y0, y1, b0, b1, fin, col); if (hit) solid(...r, b0, b1, y1); }
    };
    const edges = [a0, ...gaps.flatMap((g) => [g - half, g + half]), a1];
    for (let k = 0; k < edges.length; k += 2) {
      const b0 = edges[k], b1 = edges[k + 1];
      slabIn(b0, b1, 0.5, FLOOR_Y, o - RIM, o - 0.6, FLOOR, PALE); slabIn(b0, b1, 0.5, 2.62, o - 0.6, o, STONE, WALL);
      // mouldings: a plinth, a sunk panel between flat strips, a dark band and a broad cap
      slabIn(b0, b1, 0.55, 0.86, o, o + 0.16, STONE, PALE, false); slabIn(b0, b1, 0.86, 0.98, o, o + 0.09, STONE, CAP, false);
      slabIn(b0, b1, 2.3, 2.42, o, o + 0.07, STONE, DEEP, false); slabIn(b0 - 0.05, b1 + 0.05, 2.62, 2.8, o - 0.7, o + 0.16, STONE, CAP, false);
      const n = Math.max(1, Math.round((b1 - b0) / 4.4)), w = (b1 - b0) / n;
      for (let i = 0; i < n; i++) { const c = b0 + w * (i + 0.5), h = w / 2 - 0.55; panel(f, c - h, c + h, 1.25, 2.02, o + 0.006, STONE, CAP); for (const y of [1.2, 2.02]) slabIn(c - h, c + h, y, y + 0.07, o, o + 0.05, STONE, PALE, false); }
      for (let i = 1; i < n; i++) disc(f, b0 + w * i, 1.64, o + 0.02, 0.2, DEEP);
    }
    for (const g of gaps) {
      // six steps up, between curled balustrades
      for (let i = 0; i < 6; i++) slabIn(g - half, g + half, TERRACE - 0.05, TERRACE + ((i + 1) * (FLOOR_Y - TERRACE)) / 6, i === 5 ? o - RIM : o + 0.9 - (i + 1) * 0.325, o + 0.9 - i * 0.325, STONE, PALE);
      for (const s of [-1, 1]) {
        const c = g + s * (half + 0.2);
        slabIn(c - 0.2, c + 0.2, TERRACE - 0.05, 1.45, o, o + 0.62, STONE, WALL); slabIn(c - 0.2, c + 0.2, TERRACE - 0.05, 1.1, o + 0.62, o + 1.05, STONE, WALL);
        for (const [y, q, r] of [[1.05, 0.98, 0.42], [1.5, 0.45, 0.34]]) { const A = at(f, c - 0.24, y, o + q), B = at(f, c + 0.24, y, o + q); limb(T.main, A, B, r, r, LION, STONE, 12); disc2(A, f, -1, r); disc2(B, f, 1, r); }
      }
    }
  }
  function disc2(c: [number, number, number], f: typeof N, s: number, r: number) { const n = 12, z = Array(n).fill(0), nn: [number, number, number] = [f.ux * s, 0, f.uz * s]; quad(Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return [c[0] + f.dx * Math.cos(a) * r, c[1] + Math.sin(a) * r, c[2] + f.dz * Math.cos(a) * r] as [number, number, number]; }), nn, STONE, PALE, z, z); }
  // the corners: square blocks that carry great stone urns
  for (const u of [U0 + 0.75, U1 - 0.75]) for (const d of [-D + 0.75, D - 0.75]) {
    box(u - 1, u + 1, 0.5, 2.7, d - 1, d + 1, STONE, PALE); box(u - 1.14, u + 1.14, 2.7, 2.95, d - 1.14, d + 1.14, STONE, CAP); solid(u - 1, u + 1, d - 1, d + 1, 4.4);
    turned(u, d, [[0.55, 2.95], [0.6, 3.05], [0.42, 3.15], [0.72, 3.35], [0.85, 3.65], [0.78, 3.95], [0.5, 4.15], [0.42, 4.25], [0.55, 4.38], [0.5, 4.46], [0, 4.46]], 16, LION, STONE);
    for (const [f, a, o] of [[N, u, 1 - d], [Z, u, d + 1], [W, d, 1 - u], [E, d, u + 1]] as const) disc(f, a, 1.75, o + 0.02, 0.26, DEEP);
  }

  // ---------- the hall ----------
  slab(0.7, LEN - 0.7, -10.2, 10.2, HALL, FLOOR, PALE, FLOOR_Y - 0.05);
  const us = Array.from({ length: 12 }, (_, i) => 25.6 + (i - 5.5) * 3.62), col = (u: number, d: number) => { put('pillar', u, d, HALL, 1, 0, 1, CARVED); post(u, d, 0.36, TOP); };
  for (const u of us) for (const d of [-9.1, -4.3, 4.3, 9.1]) col(u, d);
  for (const u of [2.1, LEN - 2.1]) for (const d of [-4.3, -1.7, 1.7, 4.3]) col(u, d);
  for (const u of [2.5, LEN - 2.5]) for (const s of [-1, 1]) {
    const d = s * 8.5, o = u < 9 ? W : E, side = s < 0 ? N : Z, f0 = u < 9 ? -(u - 1.4) : u + 1.4;
    box(u - 1.4, u + 1.4, HALL, TOP + 0.4, d - 1.4, d + 1.4, PLASTER, PIER); box(u - 1.5, u + 1.5, HALL, HALL + 0.4, d - 1.5, d + 1.5, STONE, PALE); solid(u - 1.4, u + 1.4, d - 1.4, d + 1.4, TOP);
    for (const [f, a, q] of [[o, d, f0], [side, u, 9.9]] as const) for (const [r, c] of [[0.55, DEEP], [0.42, CARVED], [0.2, DEEP]] as const) disc(f, a, 4.9, q + 0.02 + (0.55 - r) * 0.06, r, c);
  }
  // white ceiling, white beams along the rows, painted beams across
  const CEIL = TOP + 0.33;
  flat(0.15, LEN - 0.15, -HALF + 0.15, HALF - 0.15, CEIL, PLAIN, WHITE, -1);
  for (const d of [-9.1, -4.3, 4.3, 9.1]) box(1.2, LEN - 1.2, TOP, CEIL, d - 0.2, d + 0.2, PLASTER, WHITE);
  for (const u of [2.1, ...us, LEN - 2.1]) box(u - 0.15, u + 0.15, TOP + 0.02, CEIL, -9.1, 9.1, WOOD, BROWN);
  for (const u of us.slice(1)) for (const d of [-6.7, 0, 6.7]) box(u - 2, u - 1.62, CEIL - 0.08, CEIL, d - 1.6, d + 1.6, WOOD, BROWN);
  for (const u of [us[1] + 1.81, 25.6, us[9] + 1.81]) for (const d of [-6.7, 0, 6.7]) box(u - 0.35, u + 0.35, CEIL - 0.12, CEIL - 0.02, d - 0.35, d + 0.35, GLOW, C(0xffe0ae));
  hip(0, LEN, -HALF, HALF, EAVES, 6.1, 0.34, CLAY, false, CLAY_RIDGE);
  for (const u of [HALF, LEN - HALF]) { turned(u, 0, [[0.22, EAVES + 5.9], [0.24, EAVES + 6.25], [0.1, EAVES + 6.4], [0.17, EAVES + 6.6], [0.05, EAVES + 6.8], [0.09, EAVES + 6.95], [0, EAVES + 7.5]], 8, BRONZE); }

  // the museum's door in the base, on the avenue side, with its name beside it
  { const m = 27, o = D + 0.17, dark = C(0x17181a);
    panel(N, m - 0.55, m + 0.55, 0.6, 2.05, o, PLAIN, dark); disc(N, m, 2.05, o, 0.55, dark, PLAIN);
    for (const s of [-1, 1]) { box(m + s * 0.72 - 0.16, m + s * 0.72 + 0.16, 0.55, 2.05, -o - 0.12, -D, STONE, LION); box(m + s * 0.72 - 0.22, m + s * 0.72 + 0.22, 1.95, 2.1, -o - 0.18, -D, STONE, CAP); }
    for (let i = 0; i < 8; i++) { const c = (k: number) => at(N, m + Math.cos((k / 8) * Math.PI) * 0.7, 2.08 + Math.sin((k / 8) * Math.PI) * 0.7, o + 0.03); limb(T.main, c(i), c(i + 1), 0.15, 0.15, LION, STONE, 6); }
    { const c = at(N, m, 2.95, o + 0.06); blob(T.main, c, [0.2, 0.3, 0.16], LION, STONE, 8, 5); }
    box(m + 1.6, m + 5.4, 1.3, 2.1, -o - 0.02, -D, PLAIN, DARK); }
  const signs = new THREE.Group();
  signs.position.set(I.ox, 0, I.oz);
  signs.add(lettering('INDEPENDENCE MEMORIAL MUSEUM', 0.17, 0xd9d2c0, frame(0, 0, -L.ux, -L.uz, -L.dx, -L.dz), -30.5, 1.7, D + 0.21));

  // ---------- the statue in its fountain ----------
  flat(-35, U0 - 4.3, -16, 16, 0.05, PAVE, C(0x9b9384)); solid(-35, U0 - 4.3, -16, 16, 0.05);
  flat(-49, -35, -3.2, 3.2, 0.05, PAVE, C(0x9b9384)); solid(-49, -35, -3.2, 3.2, 0.05); // the walk from the avenue
  flat(-49, -31, -1.6, 1.6, 0.065, STONE, MARBLE);
  // an eight-sided pool with a stone rim, open in front for the steps
  const R = 9.4, corner = (i: number, r: number): [number, number] => [SU + (Math.cos(((i + 0.5) / 8) * Math.PI * 2) * r) / Math.cos(Math.PI / 8), (Math.sin(((i + 0.5) / 8) * Math.PI * 2) * r) / Math.cos(Math.PI / 8)];
  const abs = (p: [number, number][]) => p.flatMap(([u, d]) => [px(I, u, d), pz(I, u, d)]), eight = Array.from({ length: 8 }, (_, i) => corner(i, R - 0.6));
  quad(eight.map(([u, d]) => T.P(u, 0.36, d)), [0, 1, 0], STONE, WATER, eight.map((q) => q[0]), eight.map((q) => q[1]));
  collision.addPolygon(abs(eight), undefined, 0.3);
  const rim = (a: [number, number], b: [number, number], c: [number, number], e: [number, number]) => {
    const p = [a, b, c, e], y = 0.62; quad(p.map(([u, d]) => T.P(u, y, d)), [0, 1, 0], STONE, CAP, p.map((q) => q[0]), p.map((q) => q[1]));
    for (const [m, n, s] of [[a, b, 1], [e, c, -1]] as const) { const mu = (m[0] + n[0]) / 2 - SU, md = (m[1] + n[1]) / 2, l = Math.hypot(mu, md), k = Math.hypot(n[0] - m[0], n[1] - m[1]); quad([T.P(m[0], 0, m[1]), T.P(n[0], 0, n[1]), T.P(n[0], y, n[1]), T.P(m[0], y, m[1])], [((L.ux * mu + L.dx * md) / l) * s, 0, ((L.uz * mu + L.dz * md) / l) * s], STONE, WALL, [0, k, k, 0], [0, 0, y, y]); }
    collision.addPolygon(abs(p), undefined, y);
  };
  for (let i = 0; i < 8; i++) {
    if (i !== 3) { rim(corner(i, R), corner(i + 1, R), corner(i + 1, R - 0.65), corner(i, R - 0.65)); continue; }
    for (const s of [-1, 1]) { const o = corner(s > 0 ? 3 : 4, R), n = corner(s > 0 ? 3 : 4, R - 0.65); rim(o, [SU - R, s * 2], [SU - R + 0.65, s * 2], n); }
  }
  // steps and a walk over the water to the foot of the pedestal
  for (let i = 0; i < 4; i++) slab(SU - R - 1 + i * 0.36, -23.6, -1.6, 1.6, 0.19 * (i + 1), STONE, MARBLE);
  for (const s of [-1, 1]) {
    slab(SU - R + 0.1, -23.6, s > 0 ? 1.6 : -2, s > 0 ? 2 : -1.6, 0.98, STONE, WALL);
    // the carved guard stones, and a great lion on either side
    const u = SU - R - 0.65, d = s * 1.95; box(u - 0.22, u + 0.22, 0, 1.15, d - 0.42, d + 0.42, STONE, DARK); disc(W, d, 1.15, 0.22 - u, 0.42, DARK); disc(E, d, 1.15, u + 0.22, 0.42, DARK); disc(W, d, 1.05, 0.24 - u, 0.3, C(0x7d7146)); solid(u - 0.22, u + 0.22, d - 0.42, d + 0.42, 1.55);
    slab(-27.4, -22.6, s > 0 ? 2.9 : -5.3, s > 0 ? 5.3 : -2.9, 0.85, STONE, WALL); box(-27.5, -22.5, 0.85, 0.97, s * 4.1 - 1.3, s * 4.1 + 1.3, STONE, CAP); solid(-26.6, -23.2, s * 4.1 - 0.8, s * 4.1 + 0.8, 3);
    put('guard', -24.9, s * 4.1, 0.97, -1, 0, 2, C(0xa39a87));
  }
  slab(-23.6, SU + 2.8, -2.8, 2.8, 0.76, STONE, PALE);
  box(SU - 1.9, SU + 1.9, 0.76, 1.1, -1.9, 1.9, STONE, CAP); box(SU - 1.6, SU + 1.6, 1.1, 1.5, -1.6, 1.6, STONE, GRANITE);
  box(SU - 1.25, SU + 1.25, 1.5, 2.95, -1.25, 1.25, STONE, GRANITE); box(SU - 1.42, SU + 1.42, 2.95, 3.15, -1.42, 1.42, STONE, CAP);
  for (const f of [N, Z, W, E]) { const o = (f === W ? -SU : f === E ? SU : 0) + 1.27, a = f === W || f === E ? 0 : SU; panel(f, a - 1, a + 1, 1.7, 2.75, o, PLAIN, DARK); }
  turned(SU, 0, [[1.42, 3.15], [1.05, 7.35], [1.12, 7.4], [1.12, 7.5], [0, 7.5]], 4, GRANITE, STONE, Math.PI / 4);
  solid(SU - 1.9, SU + 1.9, -1.9, 1.9, 3.15, 0.7); solid(SU - 0.9, SU + 0.9, -0.9, 0.9, 7.5, 3);
  put('statesman', SU, 0, 7.6, -1, 0, 1.5, BRONZE);
  signs.add(lettering('D. S. SENANAYAKE', 0.2, 0xd8cfae, frame(0, 0, L.dx, L.dz, -L.ux, -L.uz), 0, 2.45, 1.29 - SU));
  signs.add(lettering('FATHER OF THE NATION', 0.13, 0xd8cfae, frame(0, 0, L.dx, L.dz, -L.ux, -L.uz), 0, 2.1, 1.29 - SU));

  // flagpoles between the fountain and the hall, the national flag on one of them
  const POLE = C(0xd8d8d4), FU = -9.3;
  for (const s of [-1, 1]) for (const d of [4.5, 7.5, 10.5, 13.5]) { bar([FU, 0, s * d], [FU, 9.5, s * d], 0.045, POLE, PLAIN, 5); turned(FU, s * d, [[0.22, 0.05], [0.2, 0.25], [0, 0.25]], 8, CAP, STONE); post(FU, s * d, 0.12, 9.5); }
  { const f = W, o = -FU + 0.02, a = -4.5, y = 8.1, h = 1.25, w = 2.4, gold = C(0xe8b21e), q = (x0: number, x1: number, y0: number, y1: number, k: number, c: THREE.Color) => panel(f, a - x1 * w, a - x0 * w, y + y0 * h, y + y1 * h, o + k, PLAIN, c, T.thin);
    q(0, 1, 0, 1, 0, gold); for (const k of [-0.012, 0.012]) { q(0.05, 0.18, 0.09, 0.91, k, C(0x0b6b4f)); q(0.18, 0.31, 0.09, 0.91, k, C(0xe07a1f)); q(0.37, 0.95, 0.09, 0.91, k, C(0x7c1a33)); q(0.52, 0.8, 0.28, 0.66, k * 1.8, gold); } }

  // visitors
  for (const [u, d, a, b] of [[8, 0.6, 1, 0.2], [14, -2, 0.3, 1], [15.2, -0.8, -0.6, -1], [22, 6.6, 0, 1], [30, -6.4, 0.2, -1], [31, 1.4, 1, 0], [38, -1.2, -1, 0.3], [44, 6.2, 0.4, 1], [47, 0, -1, 0]]) stand(u, d, HALL, a, b);
  for (const [u, d, a, b] of [[-1.5, 6, -1, 0.1], [20, 12.4, 0.1, 1], [34, -12.4, 0, -1], [52.6, -5, 1, 0]]) stand(u, d, FLOOR_Y, a, b);
  for (const [u, d, a, b] of [[-33.6, 3.8, 1, -0.2], [-33, 5, 1, -0.3], [-32.8, -4.6, 1, 0.3], [-10.8, -12, -1, 0.4]]) stand(u, d, 0.05, a, b);

  group.add(T.finish('hall', templeMaterial(uNight), { guard: guard(), pillar: pillar(), statesman: statesman() }), signs);
  return { group, spots: T.spots, update(night: number) { uNight.value = night; } };
}
