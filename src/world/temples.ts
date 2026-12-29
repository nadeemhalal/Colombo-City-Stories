import * as THREE from 'three';
import type { CityData } from '../types';
import type { Spot } from '../people/pedestrians';
import type { Collision } from './collision';
import { MeshBuilder } from './geom';
import { addLampLight } from './lamplight';
import { type Frame, frame, lettering, px, pz, rectOf } from './towerKit';

// Seema Malaka on Beira Lake (Geoffrey Bawa, 1970s): three platforms over the water with timber halls under blue tiled
// roofs, reached by a boardwalk. And Gangaramaya Temple, a short walk away: a white gatehouse beside a yellow shrine
// hall, an open image hall, the yard with its stupa and Bo tree, and rows of Buddhas on stone terraces.
// Both stand on their mapped outlines. Heights and most details are judged from photographs, as none are published;
// where the terraces and the Bo tree stand in the temple yard is a guess.

/** Seema Malaka: the middle of the main hall; u runs along the shore (south-east), d out over the lake */
const S = frame(1299.675, 1974.75, 0.635201, 0.772347, -0.772347, 0.635201);
/** Gangaramaya: the corner of the yellow hall by the road; u runs east along it, d inwards (south) */
const G = frame(1516, 1989, 1, 0, 0, 1);
/** boardwalk and platform floors, metres above the shore */
const DECK = 0.32, TOP = 1.35, BED = -6;
let here = false;

/** Call before the land, the buildings and the trees are built. */
export function prepareTemples(city: CityData) {
  const mid = (p: number[]) => { let x = 0, z = 0; for (let i = 0; i < p.length; i += 2) { x += p[i]; z += p[i + 1]; } return [(x * 2) / p.length, (z * 2) / p.length]; };
  const near = (x: number, z: number, r: number) => city.buildings.find((b) => { if (!b.p.length || Math.abs(b.p[0] - x) > 60 || Math.abs(b.p[1] - z) > 60) return false; const m = mid(b.p); return Math.hypot(m[0] - x, m[1] - z) < r; });
  const hall = near(S.ox, S.oz, 1.5), yellow = near(1524.5, 1996.5, 7), stupa = near(1535.3, 2014.3, 1.5);
  if (!hall || !yellow || !stupa) return;
  here = true;
  const local = (x: number, z: number) => { const a = x - S.ox, b = z - S.oz; return [a * S.ux + b * S.uz, a * S.dx + b * S.dz]; };
  for (const b of city.buildings) {
    if (!b.p.length || Math.hypot(b.p[0] - 1410, b.p[1] - 1995) > 175) continue;
    const m = mid(b.p), [u, d] = local(m[0], m[1]), gu = m[0] - G.ox, gd = m[1] - G.oz;
    if (u > -32 && u < 38 && d > -12 && d < 19) { b.model = true; if (b !== hall) b.p = []; }
    else if (b === yellow || b === stupa || (gu > -9 && gu < 6 && gd > 10 && gd < 34)) b.model = true;
    // the temple's own tall neighbours, in plain pale plaster
    else if ((gu > 15 && gu < 28 && gd > 40 && gd < 58) || (gu > -28 && gu < -10 && gd > 20 && gd < 55)) { b.s = 2; b.paint = gu > 0 ? 0xd9cdb4 : 0xd6d8cf; }
  }
  // the platforms stand in the water: no island of earth under them, and nobody walks there at street level
  const isle = (p: number[]) => { if (p.length > 80) return false; const m = mid(p), [u, d] = local(m[0], m[1]); return Math.abs(u) < 25 && Math.abs(d) < 15; };
  city.land = city.land?.filter((p) => !isle(p));
  city.water = city.water.filter((p) => !isle(p));
  city.roads = city.roads.filter((r) => { if (r.t !== 7) return true; for (let k = 0; k < r.p.length; k += 2) { const [u, d] = local(r.p[k], r.p[k + 1]); if (d > -35 && d < 20 && Math.abs(u) < 40) return false; } return true; });
  // (the map draws the outline of everything out there as one building)
  hall.p = [[-1.2, -37], [2, -37], [2, -26.8], [4.2, -26.8], [4.2, -19.8], [2, -19.8], [2, -9.5], [11, -9.5], [11, -6.5], [35.8, -6.5], [35.8, 16.5], [13.6, 16.5], [13.6, 4.4], [11, 4.4], [11, 11.5], [-10, 11.5], [-10, 0.6], [-17, 0.6], [-17, 3.7], [-28.3, 3.7], [-28.3, -6.4], [-17, -6.4], [-17, -1.7], [-10, -1.7], [-10, -9.5], [-1.2, -9.5], [-1.2, -19.8], [-2.8, -19.8], [-2.8, -26.8], [-1.2, -26.8]]
    .flatMap(([u, d]) => [px(S, u, d), pz(S, u, d)]);
  delete hall.holes;
  // the Bo trees: broad and old
  const t = city.trees, plant = (x: number, z: number, nx: number, nz: number, size: number) => { for (let i = 0; i < t.length; i += 4) if (Math.hypot(t[i] - x, t[i + 1] - z) < 2.5) { t[i] = nx; t[i + 1] = nz; t[i + 2] = 1; t[i + 3] = size; return; } };
  plant(1310, 1991, px(S, 19, 2), pz(S, 19, 2), 1.25);
  plant(1557, 2016, G.ox + 44, G.oz + 26, 1.7);
  plant(1526, 2020, G.ox + 28.5, G.oz + 22, 0.9);
  for (const [id, f, u, d] of [['seemamalaka', S, 0.4, -39.6], ['gangaramaya', G, -4.8, -0.6]] as const) { const l = city.landmarks.find((q) => q.id === id); if (l) { l.x = px(f, u, d); l.z = pz(f, u, d); } }
}

// finishes, drawn in the shader
export const PLAIN = 0, TILE = 1, LACE = 2, LATTICE = 3, PLANK = 4, PAVE = 5, PLASTER = 6, WOOD = 7, FLOOR = 8, GOLD = 9, MURAL = 10, GLOW = 11, STONE = 12;
export const C = (h: number) => new THREE.Color(h);
const WHITE = C(0xeceae3), BLUE = C(0x2f4c7c), RIDGE = C(0x4a6796), TIMBER = C(0x4b2c1e), DARK = C(0x2b1c15), DECKING = C(0x7a5a44), BLACK = C(0x25262a), OCHRE = C(0xe4ae45), CREAM = C(0xe9c46d), GILT = C(0xd9a02e), BRICK = C(0x9c7a5e), GREY = C(0x9b978e), RUST = C(0x8a5240), RED = C(0xb0202c), SKY = C(0x1f4fa0);
type V3 = [number, number, number];
const O4 = [0, 0, 0, 0];

/** a smooth lump: the statues are made of these */
export function blob(mb: MeshBuilder, c: V3, r: V3, col: THREE.Color, fin = PLAIN, su = 8, sv = 5) {
  const b = mb.count;
  for (let j = 0; j <= sv; j++) for (let i = 0; i <= su; i++) {
    const a = (i / su) * Math.PI * 2, t = (j / sv) * Math.PI, x = Math.sin(t) * Math.sin(a), y = -Math.cos(t), z = Math.sin(t) * Math.cos(a), l = Math.hypot(x / r[0], y / r[1], z / r[2]);
    mb.vert(c[0] + x * r[0], c[1] + y * r[1], c[2] + z * r[2], x / r[0] / l, y / r[1] / l, z / r[2] / l, col, { aFin: [0, 0, fin] });
  }
  for (let j = 0; j < sv; j++) for (let i = 0; i < su; i++) {
    const p = b + j * (su + 1) + i, a = ((i + 0.5) / su) * Math.PI * 2, t = ((j + 0.5) / sv) * Math.PI, n: V3 = [Math.sin(t) * Math.sin(a), -Math.cos(t), Math.sin(t) * Math.cos(a)];
    if (j) mb.triFacing(p, p + 1, p + su + 2, ...n);
    if (j < sv - 1) mb.triFacing(p, p + su + 2, p + su + 1, ...n);
  }
}
/** a round tapering limb from a to b */
export function limb(mb: MeshBuilder, a: V3, b: V3, r0: number, r1: number, col: THREE.Color, fin = PLAIN, seg = 6) {
  const v = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), s = new THREE.Vector3(0, 0, 1).cross(v);
  if (s.lengthSq() < 0.01) s.set(1, 0, 0).cross(v);
  s.normalize();
  const t = new THREE.Vector3().crossVectors(v, s), o = mb.count;
  for (let i = 0; i <= seg; i++) for (const [p, r] of [[a, r0], [b, r1]] as const) {
    const q = (i / seg) * Math.PI * 2, x = s.x * Math.cos(q) + t.x * Math.sin(q), y = s.y * Math.cos(q) + t.y * Math.sin(q), z = s.z * Math.cos(q) + t.z * Math.sin(q);
    mb.vert(p[0] + x * r, p[1] + y * r, p[2] + z * r, x, y, z, col, { aFin: [0, 0, fin] });
  }
  for (let i = 0; i < seg; i++) { const q = ((i + 0.5) / seg) * Math.PI * 2, n: V3 = [s.x * Math.cos(q) + t.x * Math.sin(q), s.y * Math.cos(q) + t.y * Math.sin(q), s.z * Math.cos(q) + t.z * Math.sin(q)], k = o + i * 2; mb.triFacing(k, k + 1, k + 3, ...n); mb.triFacing(k, k + 3, k + 2, ...n); }
}
/** something turned on a lathe, standing at (x, z): [radius, height] from the bottom up */
export function lathe(mb: MeshBuilder, x: number, z: number, line: [number, number][], seg: number, col: THREE.Color, fin = PLAIN, turn = 0) {
  for (let i = 0; i + 1 < line.length; i++) {
    const [r0, y0] = line[i], [r1, y1] = line[i + 1], len = Math.hypot(r1 - r0, y1 - y0) || 1, nr = (y1 - y0) / len, ny = (r0 - r1) / len;
    for (let s = 0; s < seg; s++) {
      const a = (s / seg) * Math.PI * 2 + turn, e = ((s + 1) / seg) * Math.PI * 2 + turn, b = mb.count, m = (a + e) / 2;
      for (const [q, r, y] of [[a, r0, y0], [e, r0, y0], [e, r1, y1], [a, r1, y1]]) { const k = seg > 6 ? q : m; mb.vert(x + Math.sin(q) * r, y, z + Math.cos(q) * r, Math.sin(k) * nr, ny, Math.cos(k) * nr, col, { aFin: [q * r, y, fin] }); }
      if (r0 > 0) mb.triFacing(b, b + 1, b + 2, Math.sin(m) * nr, ny, Math.cos(m) * nr);
      if (r1 > 0) mb.triFacing(b, b + 2, b + 3, Math.sin(m) * nr, ny, Math.cos(m) * nr);
    }
  }
}

export const IVORY = C(0xffffff), SHADE = C(0xb9b9b9);
export type Figure = 'seated' | 'standing' | 'reclining' | 'lion' | 'dagoba' | 'guard' | 'pillar' | 'statesman';
/** statues in white, looking along +z, about life size; each copy brings its own colour */
function figure(kind: Figure): THREE.BufferGeometry {
  const mb = new MeshBuilder(true, { aFin: 3 }), W = IVORY, f = STONE;
  if (kind === 'seated') {
    lathe(mb, 0, 0, [[0.5, 0], [0.54, 0.05], [0.46, 0.1], [0.5, 0.15], [0, 0.15]], 10, SHADE, f);
    blob(mb, [0, 0.27, 0.06], [0.5, 0.13, 0.32], W, f, 10, 4);
    for (const s of [-1, 1]) {
      blob(mb, [s * 0.36, 0.26, 0.14], [0.19, 0.12, 0.2], W, f, 7, 4);
      limb(mb, [s * 0.27, 0.86, -0.03], [s * 0.37, 0.56, 0], 0.085, 0.07, W, f);
    }
    // one hand in the lap, the other reaching down over the knee
    limb(mb, [-0.37, 0.56, 0], [-0.06, 0.42, 0.24], 0.07, 0.05, W, f); limb(mb, [0.37, 0.56, 0], [0.34, 0.34, 0.31], 0.07, 0.045, W, f);
    blob(mb, [0, 0.64, -0.03], [0.24, 0.36, 0.16], W, f, 8, 5); blob(mb, [0, 0.86, -0.04], [0.32, 0.11, 0.14], W, f, 8, 4);
    lathe(mb, 0, -0.02, [[0.08, 0.92], [0.07, 1.05]], 7, W, f);
    blob(mb, [0, 1.15, 0], [0.13, 0.17, 0.145], W, f, 9, 6); blob(mb, [0, 1.21, -0.02], [0.145, 0.13, 0.15], SHADE, f, 9, 5);
    lathe(mb, 0, -0.02, [[0.08, 1.31], [0.075, 1.36], [0.05, 1.41], [0.02, 1.52], [0, 1.58]], 7, SHADE, f);
  } else if (kind === 'standing') {
    lathe(mb, 0, 0, [[0.42, 0], [0.44, 0.08], [0.34, 0.16], [0.36, 0.2], [0, 0.2]], 10, SHADE, f);
    limb(mb, [0.09, 0.2, 0], [0.1, 1.05, 0], 0.1, 0.15, W, f, 8); limb(mb, [-0.09, 0.2, 0], [-0.1, 1.05, 0], 0.1, 0.15, W, f, 8);
    blob(mb, [0, 0.9, -0.02], [0.3, 0.62, 0.15], W, f, 10, 5); blob(mb, [0, 1.35, 0], [0.24, 0.32, 0.15], W, f, 8, 5); blob(mb, [0, 1.56, -0.01], [0.3, 0.1, 0.13], W, f, 8, 4);
    limb(mb, [0.27, 1.55, 0], [0.33, 1.22, 0.04], 0.08, 0.065, W, f); limb(mb, [0.33, 1.22, 0.04], [0.28, 1.45, 0.26], 0.06, 0.05, W, f); blob(mb, [0.28, 1.52, 0.28], [0.045, 0.1, 0.03], W, f, 6, 4);
    limb(mb, [-0.27, 1.55, 0], [-0.35, 0.95, 0.04], 0.08, 0.05, W, f);
    lathe(mb, 0, 0, [[0.075, 1.6], [0.07, 1.74]], 7, W, f); blob(mb, [0, 1.84, 0.02], [0.12, 0.16, 0.135], W, f, 9, 6); blob(mb, [0, 1.9, 0], [0.135, 0.12, 0.14], SHADE, f, 9, 5);
    lathe(mb, 0, 0, [[0.07, 1.99], [0.06, 2.05], [0.02, 2.17], [0, 2.22]], 7, SHADE, f);
  } else if (kind === 'reclining') {
    // on his right side, his head on his hand
    blob(mb, [0, 0.05, 0], [1.45, 0.07, 0.42], SHADE, f, 12, 4); blob(mb, [-0.55, 0.22, 0], [0.75, 0.16, 0.2], W, f, 9, 5); blob(mb, [0.25, 0.28, 0], [0.45, 0.2, 0.23], W, f, 9, 5); blob(mb, [0.55, 0.32, 0], [0.16, 0.24, 0.2], W, f, 8, 5);
    limb(mb, [0.55, 0.5, 0], [-0.25, 0.42, 0.06], 0.07, 0.05, W, f); limb(mb, [0.62, 0.12, 0.1], [1.02, 0.28, 0.12], 0.07, 0.06, W, f);
    blob(mb, [1, 0.46, 0], [0.17, 0.14, 0.15], W, f, 9, 6); blob(mb, [1.06, 0.48, -0.02], [0.15, 0.15, 0.16], SHADE, f, 9, 5); blob(mb, [1.24, 0.5, -0.02], [0.08, 0.07, 0.07], SHADE, f, 7, 4);
  } else if (kind === 'lion') {
    lathe(mb, 0, 0, [[0.64, 0], [0.64, 0.1], [0.54, 0.14], [0.54, 0.38], [0.62, 0.42], [0.62, 0.48], [0, 0.48]], 4, SHADE, f, Math.PI / 4);
    blob(mb, [0, 0.72, -0.16], [0.27, 0.27, 0.32], W, f, 8, 5); blob(mb, [0, 0.98, 0.06], [0.25, 0.36, 0.23], W, f, 8, 5);
    for (const s of [-1, 1]) { limb(mb, [s * 0.16, 1, 0.16], [s * 0.17, 0.5, 0.3], 0.1, 0.085, W, f); blob(mb, [s * 0.17, 0.53, 0.35], [0.1, 0.06, 0.12], W, f, 6, 4); blob(mb, [s * 0.2, 0.6, -0.02], [0.13, 0.16, 0.24], W, f, 6, 4); }
    blob(mb, [0, 1.3, 0.08], [0.31, 0.3, 0.27], SHADE, f, 9, 5); blob(mb, [0, 1.33, 0.22], [0.2, 0.2, 0.19], W, f, 8, 5); blob(mb, [0, 1.25, 0.38], [0.14, 0.1, 0.1], W, f, 7, 4);
  } else {
    lathe(mb, 0, 0, [[0.36, 0], [0.36, 0.1], [0.31, 0.12], [0.31, 0.2], [0.27, 0.22], [0.26, 0.4], [0.2, 0.55], [0.1, 0.63], [0.1, 0.7], [0.05, 0.72], [0, 1.02]], 9, W, f);
  }
  return mb.build();
}

/** drawing and solid-making tools for one site */
export function tools(F: Frame, collision: Collision) {
  const L: Frame = { ...F, ox: 0, oz: 0 }, main = new MeshBuilder(true, { aFin: 3 }), thin = new MeshBuilder(true, { aFin: 3 });
  const P = (u: number, y: number, d: number): V3 => [px(L, u, d), y, pz(L, u, d)];
  const quad = (c: V3[], n: V3, fin: number, col: THREE.Color, us = O4, vs = O4, mb = main) => {
    const b = mb.count;
    c.forEach((v, i) => mb.vert(...v, ...n, col, { aFin: [us[i], vs[i], fin] }));
    for (let i = 1; i + 1 < c.length; i++) mb.triFacing(b, b + i, b + i + 1, ...n);
  };
  const N = frame(0, 0, L.ux, L.uz, -L.dx, -L.dz), Z = frame(0, 0, L.ux, L.uz, L.dx, L.dz), W = frame(0, 0, L.dx, L.dz, -L.ux, -L.uz), E = frame(0, 0, L.dx, L.dz, L.ux, L.uz);
  const at = (f: Frame, a: number, y: number, o: number): V3 => [px(f, a, o), y, pz(f, a, o)];
  const panel = (f: Frame, a0: number, a1: number, y0: number, y1: number, o: number, fin: number, col: THREE.Color, mb = main) =>
    quad([at(f, a0, y0, o), at(f, a1, y0, o), at(f, a1, y1, o), at(f, a0, y1, o)], [f.dx, 0, f.dz], fin, col, [a0, a1, a1, a0], [y0, y0, y1, y1], mb);
  const flat = (u0: number, u1: number, d0: number, d1: number, y: number, fin: number, col: THREE.Color, up = 1, mb = main) => quad([P(u0, y, d0), P(u1, y, d0), P(u1, y, d1), P(u0, y, d1)], [0, up, 0], fin, col, [u0, u1, u1, u0], [d0, d0, d1, d1], mb);
  const box = (u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, fin: number, col: THREE.Color, top = fin, topCol = col, mb = main) => {
    panel(N, u0, u1, y0, y1, -d0, fin, col, mb); panel(Z, u0, u1, y0, y1, d1, fin, col, mb); panel(W, d0, d1, y0, y1, -u0, fin, col, mb); panel(E, d0, d1, y0, y1, u1, fin, col, mb);
    flat(u0, u1, d0, d1, y1, top, topCol, 1, mb); if (y0 > 0.2) flat(u0, u1, d0, d1, y0, PLAIN, col, -1, mb);
  };
  const solid = (u0: number, u1: number, d0: number, d1: number, h: number, y0 = 0) => collision.addPolygon(rectOf(L, u0, u1, d0, d1, F.ox, F.oz), undefined, h, y0);
  const post = (u: number, d: number, r: number, h: number) => collision.addCircle(px(F, u, d), pz(F, u, d), r, h);
  const turned = (u: number, d: number, line: [number, number][], seg: number, col: THREE.Color, fin = PLAIN, turn = 0) => lathe(main, px(L, u, d), pz(L, u, d), line, seg, col, fin, turn + Math.atan2(L.dx, L.dz));
  const bar = (a: V3, b: V3, r: number, col: THREE.Color, fin = PLAIN, seg = 4) => limb(thin, P(...a), P(...b), r, r, col, fin, seg);
  /** a hipped roof, a little flatter towards its eaves: tiles over, rafters under, ribs along the hips, lace below the edge */
  const hip = (u0: number, u1: number, d0: number, d1: number, y: number, rise: number, lace: number, col = BLUE, crown = true, ridge = RIDGE) => {
    const half = Math.min(u1 - u0, d1 - d0) / 2, ring = ([[0, 0], [0.3, 0.2], [1, 1]] as const).map(([t, f]) => { const s = half * t; return { a: u0 + s, b: u1 - s, c: d0 + s, e: d1 - s, y: y + rise * f }; });
    let v = 0;
    for (let i = 0; i < 2; i++) {
      const p = ring[i], q = ring[i + 1], w = q.a - p.a, l = Math.hypot(w, q.y - p.y), ny = w / l, no = (q.y - p.y) / l;
      for (const [f, a0, a1, b0, b1, o0, o1] of [[N, p.a, p.b, q.a, q.b, -p.c, -q.c], [Z, p.a, p.b, q.a, q.b, p.e, q.e], [W, p.c, p.e, q.c, q.e, -p.a, -q.a], [E, p.c, p.e, q.c, q.e, p.b, q.b]] as const) {
        quad([at(f, a0, p.y, o0), at(f, a1, p.y, o0), at(f, b1, q.y, o1), at(f, b0, q.y, o1)], [f.dx * no, ny, f.dz * no], TILE, col, [a0, a1, b1, b0], [v, v, v + l, v + l]);
        quad([at(f, a0, p.y - 0.14, o0), at(f, a1, p.y - 0.14, o0), at(f, b1, q.y - 0.14, o1), at(f, b0, q.y - 0.14, o1)], [-f.dx * no, -ny, -f.dz * no], WOOD, TIMBER, [a0, a1, b1, b0], [v, v, v + l, v + l]);
      }
      for (const [s, t] of [['a', 'c'], ['a', 'e'], ['b', 'c'], ['b', 'e']] as const) bar([p[s], p.y + 0.03, p[t]], [q[s], q.y + 0.03, q[t]], 0.12, ridge, PLAIN, 6);
      // (solid in steps, for whoever lands on it and for the camera)
      for (const k of i ? [0, 0.34, 0.67] : [0]) { const g = w * k; solid(p.a + g, p.b - g, p.c + g, p.e - g, p.y + (q.y - p.y) * (k + (i ? 0.17 : 0.5)), p.y + (q.y - p.y) * k - 0.15); }
      v += l;
    }
    const top = ring[2], um = [top.a, top.b], dm = [top.c, top.e];
    if (um[1] - um[0] > 0.3 || dm[1] - dm[0] > 0.3) bar([um[0], top.y + 0.05, dm[0]], [um[1], top.y + 0.05, dm[1]], 0.16, ridge, PLAIN, 6);
    if (crown) turned((um[0] + um[1]) / 2, (dm[0] + dm[1]) / 2, [[0.3, top.y - 0.1], [0.3, top.y + 0.15], [0.14, top.y + 0.25], [0.24, top.y + 0.5], [0.12, top.y + 0.72], [0.05, top.y + 0.8], [0.12, top.y + 1], [0, top.y + 1.35]], 8, ridge);
    if (lace) for (const [f, a0, a1, o] of [[N, u0, u1, -d0], [Z, u0, u1, d1], [W, d0, d1, -u0], [E, d0, d1, u1]] as const) panel(f, a0, a1, y - lace, y + 0.06, o, LACE, WHITE, thin);
  };
  /** a tiled roof with a ridge along u (or along d), open or closed at its ends */
  const gable = (u0: number, u1: number, d0: number, d1: number, y: number, rise: number, along: 'u' | 'd', col: THREE.Color) => {
    const [a0, a1, b0, b1] = along === 'u' ? [u0, u1, d0, d1] : [d0, d1, u0, u1], m = (b0 + b1) / 2, w = m - b0, l = Math.hypot(w, rise), pt = (a: number, h: number, b: number) => (along === 'u' ? P(a, h, b) : P(b, h, a));
    for (const s of [-1, 1]) {
      const e = m + s * w, o = along === 'u' ? [L.dx * s, L.dz * s] : [L.ux * s, L.uz * s], n: V3 = [(o[0] * rise) / l, w / l, (o[1] * rise) / l];
      quad([pt(a0, y, e), pt(a1, y, e), pt(a1, y + rise, m), pt(a0, y + rise, m)], n, TILE, col, [a0, a1, a1, a0], [0, 0, l, l]);
      quad([pt(a0, y - 0.14, e), pt(a1, y - 0.14, e), pt(a1, y + rise - 0.14, m), pt(a0, y + rise - 0.14, m)], [-n[0], -n[1], -n[2]], WOOD, TIMBER, [a0, a1, a1, a0], [0, 0, l, l]);
    }
    for (const k of [0, 0.34, 0.67]) { const g = w * k, h = y + rise * (k + 0.17), z = y + rise * k - 0.15; if (along === 'u') solid(a0, a1, b0 + g, b1 - g, h, z); else solid(b0 + g, b1 - g, a0, a1, h, z); }
    const r = [pt(a0, 0, m), pt(a1, 0, m)].map((q): V3 => [q[0], y + rise + 0.03, q[2]]);
    limb(thin, r[0], r[1], 0.13, 0.13, col === BLUE ? RIDGE : col, PLAIN, 6);
  };
  /** a bell-shaped stupa of white plaster, r metres at the foot and about 3 r high */
  const stupa = (u: number, d: number, y: number, r: number, hit = true) => {
    const k = (a: number, b: number): [number, number] => [a * r, y + b * r];
    turned(u, d, [k(1, 0), k(1, 0.16), k(0.94, 0.2), k(0.94, 0.42), k(1, 0.46), k(1, 0.52), k(0.9, 0.56), k(0.9, 0.68), k(0.84, 0.7), k(0.84, 0.8), k(0.78, 0.82)], 28, WHITE, PLASTER);
    turned(u, d, [k(0.78, 0.82), k(0.76, 0.98), k(0.72, 1.16), k(0.64, 1.36), k(0.52, 1.54), k(0.36, 1.67), k(0.2, 1.73)], 28, WHITE, PLASTER);
    const h = 0.24 * r;
    box(u - h, u + h, y + 1.68 * r, y + 1.72 * r, d - h, d + h, PLASTER, WHITE); box(u - h * 0.85, u + h * 0.85, y + 1.72 * r, y + 1.96 * r, d - h * 0.85, d + h * 0.85, PLASTER, WHITE); box(u - h, u + h, y + 1.96 * r, y + 2.02 * r, d - h, d + h, PLASTER, WHITE);
    const spire: [number, number][] = [k(0.13, 2.02)];
    for (let i = 0; i < 9; i++) { const q = 0.15 - i * 0.013; spire.push(k(q, 2.06 + i * 0.09), k(q, 2.1 + i * 0.09), k(q - 0.02, 2.12 + i * 0.09)); }
    turned(u, d, [...spire, k(0.02, 3)], 12, WHITE, PLASTER); turned(u, d, [k(0.02, 3), k(0.05, 3.04), k(0.03, 3.12), k(0, 3.24)], 8, GILT, GOLD);
    if (hit) { post(u, d, r, y + 0.7 * r); post(u, d, r * 0.75, y + 1.5 * r); post(u, d, r * 0.25, y + 3 * r); }
  };
  const marks: Record<Figure, { m: THREE.Matrix4; c: THREE.Color }[]> = { seated: [], standing: [], reclining: [], lion: [], dagoba: [], guard: [], pillar: [], statesman: [] };
  /** a statue at (u, d) with its foot at y, looking towards (du, dd) */
  const put = (kind: Figure, u: number, d: number, y: number, du: number, dd: number, size: number, col: THREE.Color) =>
    marks[kind].push({ m: new THREE.Matrix4().compose(new THREE.Vector3(...P(u, y, d)), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(L.ux * du + L.dx * dd, L.uz * du + L.dz * dd)), new THREE.Vector3(size, size, size)), c: col });
  const spots: Spot[] = [], stand = (u: number, d: number, y: number, du: number, dd: number) => spots.push({ x: px(F, u, d), z: pz(F, u, d), y, h: Math.atan2(F.ux * du + F.dx * dd, F.uz * du + F.dz * dd) });
  const finish = (name: string, mat: THREE.Material, shapes: Partial<Record<Figure, THREE.BufferGeometry>>) => {
    const g = new THREE.Group();
    g.name = name;
    for (const b of [main, thin]) { if (!b.count) continue; const m = new THREE.Mesh(b.build(), mat); m.castShadow = b === main; m.receiveShadow = true; g.add(m); }
    for (const k of Object.keys(marks) as Figure[]) {
      const l = marks[k];
      if (!l.length) continue;
      const m = new THREE.InstancedMesh(shapes[k]!, mat, l.length);
      l.forEach((q, i) => { m.setMatrixAt(i, q.m); m.setColorAt(i, q.c); });
      m.computeBoundingSphere();
      m.castShadow = m.receiveShadow = true;
      g.add(m);
    }
    g.position.set(F.ox, 0, F.oz);
    return g;
  };
  return { L, N, Z, W, E, P, at, quad, panel, flat, box, solid, post, turned, bar, hip, gable, stupa, put, spots, stand, finish, thin, main };
}

const BRONZE = C(0x5d756c), GOLDEN = C(0xc98f2c), MARBLE = C(0xdedbd2), OLD = C(0x6f6a5f), PATINA = C(0x4f5f58);

function seemaMalaka(collision: Collision) {
  const T = tools(S, collision), { N, Z, W, E, box, flat, panel, solid, post, bar, hip, gable, put, stand } = T;
  // ---------- the boardwalk ----------
  flat(-6.5, 7.5, -44, -37, 0.07, PAVE, BRICK); solid(-6.5, 7.5, -44, -37, 0.07); // the paved place on the shore, between two stone planters
  for (const u of [-3.6, 4.4]) { box(u - 1.1, u + 1.1, 0, 0.75, -39.2, -37.2, STONE, GREY); solid(u - 1.1, u + 1.1, -39.2, -37.2, 0.75); T.turned(u, -38.2, [[0.7, 0.7], [0.85, 1.05], [0.6, 1.45], [0, 1.6]], 9, C(0x3f6a2c)); }
  const planks = (u0: number, u1: number, d0: number, d1: number, y: number, posts: [number, number][]) => {
    box(u0, u1, y - 0.3, y, d0, d1, WOOD, BLACK, PLANK, DECKING); solid(u0, u1, d0, d1, y, y - 0.35);
    for (const [u, d] of posts) box(u - 0.2, u + 0.2, BED, y - 0.3, d - 0.2, d + 0.2, WOOD, RUST);
  };
  planks(-1.2, 2, -37.6, -26.8, DECK, [[-0.9, -34], [1.7, -34], [-0.9, -30], [1.7, -30]]);
  planks(-2.8, 4.2, -26.8, -19.8, DECK, [[-2.4, -26.3], [3.8, -26.3], [-2.4, -20.3], [3.8, -20.3]]);
  planks(-1.2, 2, -19.8, -9.5, DECK, [[-0.9, -16], [1.7, -16], [-0.9, -12.6], [1.7, -12.6]]);
  // the reclining Buddha in its gilt rail
  box(-0.9, 2.3, DECK, DECK + 0.3, -24.4, -22.2, PLASTER, WHITE); solid(-0.9, 2.3, -24.4, -22.2, DECK + 0.95, DECK);
  for (const [a, b] of [[[-0.8, -24.3], [2.2, -24.3]], [[2.2, -24.3], [2.2, -22.3]], [[2.2, -22.3], [-0.8, -22.3]], [[-0.8, -22.3], [-0.8, -24.3]]]) { for (const y of [0.55, 0.85]) bar([a[0], DECK + y, a[1]], [b[0], DECK + y, b[1]], 0.03, GILT, GOLD); bar([a[0], DECK + 0.3, a[1]], [a[0], DECK + 0.95, a[1]], 0.05, GILT, GOLD); }
  put('reclining', 0.7, -23.3, DECK + 0.3, 0, -1, 1, GOLDEN);
  // steps up to the main platform between two lions
  for (let i = 0; i < 3; i++) { const d = -9.6 - (3 - i) * 0.48; box(-0.9, 1.7, DECK, DECK + (i + 1) * 0.257, d, d + 0.5, STONE, GREY); solid(-0.9, 1.7, d, d + 0.5, DECK + (i + 1) * 0.257, DECK - 0.3); }
  for (const u of [-1.55, 2.35]) { box(u - 0.45, u + 0.45, -1.2, TOP + 0.35, -11, -9.5, PLASTER, WHITE); solid(u - 0.45, u + 0.45, -11, -9.5, TOP + 1.4, BED); put('lion', u, -10.4, TOP + 0.3, 0, -1, 0.72, MARBLE); }

  // ---------- the two walled platforms ----------
  const slab = (u0: number, u1: number, d0: number, d1: number) => { flat(u0, u1, d0, d1, TOP, PAVE, BRICK); solid(u0, u1, d0, d1, TOP, BED); };
  slab(-10, 11, -9.5, 11.5); slab(11, 13.6, -6.5, 4.4); slab(13.6, 35.8, -6.5, 16.5);
  /** a stretch of white wall standing in the lake: along u or d from a to b, outside at o, facing s */
  const wall = (along: 'u' | 'd', a: number, b: number, o: number, s: number, statues?: [number, THREE.Color, number]) => {
    const H = TOP + 0.5, q = (p0: number, p1: number, y0: number, y1: number, o0: number, o1: number, fin: number, col: THREE.Color, mb = T.main) => {
      const [x0, x1] = s < 0 ? [o + o0 * -1, o + o1 * -1].sort((m, n) => m - n) : [o + o0, o + o1].sort((m, n) => m - n);
      if (along === 'u') box(p0, p1, y0, y1, x0, x1, fin, col, fin, col, mb); else box(x0, x1, y0, y1, p0, p1, fin, col, fin, col, mb);
    };
    q(a, b, -1.6, H, -0.45, 0, PLASTER, WHITE); q(a - 0.06, b + 0.06, H, H + 0.1, -0.53, 0.1, PLASTER, WHITE);
    // the dark ledge at the water line, with its row of little white stones
    q(a, b, -1, -0.12, 0, 0.55, WOOD, BLACK);
    const n = Math.max(1, Math.round((b - a) / 0.62));
    for (let i = 0; i <= n; i++) { const p = a + 0.12 + ((b - a - 0.24) * i) / n; q(p - 0.07, p + 0.07, -0.12, 0.12, 0.36, 0.5, PLAIN, WHITE, T.thin); }
    const lo = Math.min(o, o - s * 0.45), hi = Math.max(o, o - s * 0.45);
    if (along === 'u') solid(a, b, lo, hi, statues ? TOP + 1.6 : H + 0.1, BED); else solid(lo, hi, a, b, statues ? TOP + 1.6 : H + 0.1, BED);
    if (!statues) return;
    const [gap, col, face] = statues, k = Math.floor((b - a - 0.9) / gap);
    for (let i = 0; i <= k; i++) { const p = (a + b) / 2 + (i - k / 2) * gap, c = o - s * 0.22; if (along === 'u') put('seated', p, c, H + 0.1, 0, s * face, 0.82, col); else put('seated', c, p, H + 0.1, s * face, 0, 0.82, col); }
  };
  wall('u', -10, -2, -9.5, -1, [1.45, GOLDEN, 1]); wall('u', 2.8, 11, -9.5, -1, [1.45, GOLDEN, 1]);
  wall('d', -9.5, -1.7, -10, -1, [2, BRONZE, -1]); wall('d', 0.6, 11.5, -10, -1, [1.75, BRONZE, -1]);
  wall('u', -10, 11, 11.5, 1, [1.75, BRONZE, -1]); wall('d', 4.4, 11.5, 11, 1, [2, BRONZE, -1]); wall('d', -9.5, -6.5, 11, 1);
  wall('u', 11, 13.6, 4.4, 1); wall('u', 11, 35.8, -6.5, -1, [2.4, BRONZE, -1]); wall('d', -6.5, 16.5, 35.8, 1); wall('u', 13.6, 35.8, 16.5, 1, [2.2, BRONZE, -1]); wall('d', 4.4, 16.5, 13.6, -1, [2.2, BRONZE, -1]);

  // ---------- the main hall ----------
  const Y = TOP + 0.3, R = 5.3;
  box(-R - 0.35, R + 0.35, TOP, Y, -R - 0.35, R + 0.35, WOOD, TIMBER, PLANK, DECKING); solid(-R - 0.35, R + 0.35, -R - 0.35, R + 0.35, Y, TOP);
  for (const i of [0, 1, 3, 4]) for (const s of [-1, 1]) {
    const a = -R + (i * R) / 2;
    for (const [u, d] of i === 0 || i === 4 ? [[a, s * R]] : [[a, s * R], [s * R, a]]) { box(u - 0.14, u + 0.14, Y, 4.75, d - 0.14, d + 0.14, WOOD, TIMBER); }
  }
  // screens of turned wood all round, open towards the shore, the lake and the other two platforms
  for (const [f, along] of [[N, 'u'], [Z, 'u'], [W, 'd'], [E, 'd']] as const) for (const [a, b] of [[-R, -1.3], [1.3, R]]) {
    panel(f, a, b, Y, Y + 0.55, R, WOOD, TIMBER); panel(f, a, b, Y + 0.55, Y + 2.15, R, LATTICE, TIMBER, T.thin); panel(f, a, b, Y + 2.15, 4.75, R, WOOD, TIMBER);
    const s = f === N || f === W ? -1 : 1, lo = s * R - 0.1, hi = s * R + 0.1;
    if (along === 'u') solid(a, b, lo, hi, 4.6, Y); else solid(lo, hi, a, b, 4.6, Y);
    panel(f, -1.3, 1.3, Y + 2.35, 4.75, R, WOOD, DARK);
  }
  hip(-7.2, 7.2, -7.2, 7.2, 4.2, 3.9, 0.22);
  // inside: a gilt shrine under its canopy, facing the shore
  box(-1.5, 1.5, Y, Y + 0.75, 1.6, 3.6, GOLD, GILT); solid(-1.5, 1.5, 1.6, 3.6, Y + 2.6, Y); put('seated', 0, 2.6, Y + 0.75, 0, -1, 1.25, GOLDEN);
  for (const u of [-1.35, 1.35]) for (const d of [1.75, 3.45]) bar([u, Y + 0.75, d], [u, Y + 3, d], 0.07, GILT, GOLD, 6);
  box(-1.6, 1.6, Y + 2.95, Y + 3.15, 1.5, 3.7, GOLD, GILT); box(-1.2, 1.2, Y, Y + 0.72, 0.7, 1.35, WOOD, C(0x7c1e22)); solid(-1.2, 1.2, 0.7, 1.35, Y + 0.72, Y);
  for (let i = 0; i < 5; i++) T.turned(-0.9 + i * 0.45, 1, [[0.05, Y + 0.72], [0.09, Y + 0.82], [0, Y + 0.9]], 6, C(0xffc66a), GLOW);
  box(-0.9, 0.9, 4.02, 4.1, -0.9, 0.9, GLOW, C(0xffd9a0));

  // ---------- the library, on posts to the north-west ----------
  planks(-17.2, -9.9, -1.7, 0.6, TOP, [[-15, -1.4], [-15, 0.3], [-12.4, -1.4], [-12.4, 0.3]]);
  planks(-28.1, -17.2, -6.2, 3.5, TOP, [-27.2, -24.2, -21.1, -18.1].flatMap((u): [number, number][] => [[u, -5.3], [u, -1.4], [u, 2.6]]));
  for (const d of [-1.62, 0.52]) { for (const y of [0.5, 0.95]) bar([-17.2, TOP + y, d], [-10.3, TOP + y, d], 0.035, TIMBER); solid(-17.2, -10.3, d - 0.05, d + 0.05, TOP + 0.95, TOP - 0.3); for (let u = -17.2; u < -10; u += 1.72) bar([u, TOP, d], [u, TOP + 1, d], 0.05, TIMBER); }
  {
    const u0 = -26.3, u1 = -19, d0 = -4.7, d1 = 2;
    box(u0, u1, TOP, TOP + 0.85, d0, d1, PLASTER, WHITE); solid(u0, u1, d0, d1, 4.6, TOP);
    for (const [f, a0, a1, o] of [[N, u0, u1, -d0], [Z, u0, u1, d1], [W, d0, d1, -u0], [E, d0, d1, u1]] as const) {
      panel(f, a0, a1, TOP + 0.85, 4.7, o - 0.12, GLOW, C(0x7d5a33)); panel(f, a0, a1, TOP + 0.85, TOP + 1.55, o - 0.04, LATTICE, TIMBER, T.thin); panel(f, a0, a1, 3.75, 4.7, o - 0.02, WOOD, TIMBER);
      const n = 6;
      for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n, r = i % 3 ? 0.06 : 0.13; panel(f, a - r, a + r, TOP + 0.85, 4.7, o + 0.02, WOOD, TIMBER); }
    }
    box(u1, u1 + 0.12, TOP, TOP + 2.3, -1.15, 0.05, WOOD, C(0x74452a));
    hip(-28.3, -17, -6.4, 3.7, 4.15, 3.1, 0.22);
    for (const [a, b, c, e] of [[-28, -28, -6.1, 3.4], [-28, -17.3, -6.1, -6.1], [-28, -17.3, 3.4, 3.4]]) solid(Math.min(a, b) - 0.05, Math.max(a, b) + 0.05, Math.min(c, e) - 0.05, Math.max(c, e) + 0.05, TOP + 0.8, TOP);
    for (let i = 0; i < 16; i++) { const c = C(0xc03048); T.turned(-27.8 + i * 0.68, 3.3, [[0.05, TOP], [0.09, TOP + 0.08], [0, TOP + 0.14]], 5, c); T.turned(-27.8 + i * 0.68, -6, [[0.05, TOP], [0.09, TOP + 0.08], [0, TOP + 0.14]], 5, c); }
  }

  // ---------- the Bo tree, the stupa and the gallery round them ----------
  box(16.8, 21.2, TOP, TOP + 0.75, -0.2, 4.2, STONE, GREY, PLAIN, C(0x5a4632)); solid(16.8, 21.2, -0.2, 4.2, TOP + 0.75, TOP);
  for (const [u, d, a, b] of [[19, -0.75, 0, -1], [16.3, 2, -1, 0], [21.75, 2, 1, 0]]) { box(u - 0.55, u + 0.55, TOP, TOP + 0.6, d - 0.55, d + 0.55, STONE, GREY); solid(u - 0.55, u + 0.55, d - 0.55, d + 0.55, TOP + 1.9, TOP); put('seated', u, d, TOP + 0.6, a, b, 1.05, b ? PATINA : OLD); }
  T.stupa(19.1, 10, TOP, 1.95);
  for (const s of [-1, 1]) put('standing', 19.1 + s * 2.9, 8, TOP, 0, -1, 0.9, s < 0 ? GOLDEN : PATINA);
  gable(23.1, 35.3, -6, -2.3, 3.9, 1.3, 'u', BLUE); gable(26, 35.3, -3.4, 7.8, 4, 1.9, 'd', BLUE); gable(21.4, 35.3, 6.8, 13.6, 3.9, 1.7, 'u', BLUE);
  for (const [u, d] of [[23.4, -5.7], [23.4, -2.6], [27, -5.7], [31, -5.7], [35, -5.7], [26.3, -2.6], [26.3, 2.2], [26.3, 6.6], [21.7, 7.1], [21.7, 13.3], [26.3, 13.3], [30.7, 13.3], [35, 13.3], [35, 0], [35, 7]]) { box(u - 0.11, u + 0.11, TOP, 4.4, d - 0.11, d + 0.11, WOOD, TIMBER); post(u, d, 0.15, 4.4); }
  box(27.7, 31.6, TOP, 3.9, 2.2, 5.7, PLASTER, WHITE); solid(27.7, 31.6, 2.2, 5.7, 3.9, TOP); panel(W, 2.7, 5.2, TOP + 0.3, 3.5, -27.68, MURAL, CREAM); put('seated', 27.1, 3.95, TOP, -1, 0, 1, GOLDEN);
  for (let i = 0; i < 6; i++) put('seated', 34.6, -4.6 + i * 2.9, TOP + 0.05, -1, 0, 0.85, i % 3 ? BRONZE : GOLDEN);
  // bowls of water with lotus, and people come to pray
  for (const [u, d] of [[-7.6, -7.4], [7.8, -7.4], [15.2, -4.8]]) { T.turned(u, d, [[0.3, TOP], [0.55, TOP + 0.3], [0.6, TOP + 0.5], [0.5, TOP + 0.48], [0, TOP + 0.44]], 12, OLD, STONE); post(u, d, 0.6, TOP + 0.5); }
  for (const [u, d, a, b] of [[-0.6, -0.8, 0, 1], [0.9, -1.4, 0, 1], [17.6, 6.9, 0.3, 1], [20.2, 6.6, -0.2, 1], [19.6, -2.2, 0, 1], [14.8, 1.2, 1, 0.1], [-7.8, 5, -1, 0.2], [5.6, 8.8, 0, 1], [24, 2.4, -1, 0]]) stand(u, d, u * u + d * d < 9 ? Y : TOP, a, b);
  stand(1.4, -30, DECK, 1, 0.3); stand(-2.2, -21.2, DECK, 0.8, -0.6);
  return T;
}

function gangaramaya(collision: Collision) {
  const T = tools(G, collision), { L, N, Z, W, E, box, flat, panel, solid, post, bar, hip, put, stand, at, quad } = T;
  const signs = new THREE.Group();
  // ---------- the yellow shrine hall ----------
  const U1 = 20, D0 = -0.6, D1 = 14, EAVE = 7.5;
  box(0, U1, 0, EAVE + 0.4, D0, D1, PLASTER, OCHRE); solid(0, U1, D0, D1, EAVE);
  box(-0.16, U1 + 0.16, 0, 0.75, D0 - 0.16, D1, PLASTER, C(0xb9762a)); box(-0.12, U1 + 0.12, 0.75, 0.95, D0 - 0.12, D1, PLASTER, CREAM);
  for (const [f, a0, a1, o, n] of [[N, 0, U1, -D0, 6], [W, D0, D1 - 3, 0, 4], [E, D0, D1, U1, 4]] as const) {
    // bands under a long row of windows, and a deep moulding above it
    for (const [y0, y1, out, col] of [[4.35, 4.55, 0.22, CREAM], [4.55, 4.75, 0.36, OCHRE], [4.75, 4.9, 0.5, CREAM], [6.55, 6.75, 0.3, CREAM], [6.75, 7, 0.55, OCHRE], [7, 7.15, 0.75, CREAM]] as const) { panel(f, a0 - out, a1 + out, y0, y1, o + out, PLASTER, col); for (const [y, s] of [[y1, 1], [y0, -1]]) quad([at(f, a0 - out, y, o), at(f, a1 + out, y, o), at(f, a1 + out, y, o + out), at(f, a0 - out, y, o + out)], [0, s, 0], PLASTER, col); }
    const step = (a1 - a0) / n;
    for (let i = 0; i <= n; i++) {
      const a = a0 + i * step, c = Math.min(a1 - 0.32, Math.max(a0 + 0.32, a));
      panel(f, c - 0.32, c + 0.32, 0.95, 4.35, o + 0.14, PLASTER, CREAM); for (const s of [-1, 1]) quad([at(f, c + s * 0.32, 0.95, o), at(f, c + s * 0.32, 0.95, o + 0.14), at(f, c + s * 0.32, 4.35, o + 0.14), at(f, c + s * 0.32, 4.35, o)], [f.ux * s, 0, f.uz * s], PLASTER, OCHRE);
      for (const y of [3.3, 3.6, 3.9]) panel(f, c - 0.42, c + 0.42, y, y + 0.16, o + 0.24, GOLD, GILT);
      if (i === n) continue;
      // upstairs: three dark windows between gilt frames
      for (let k = 0; k < 3; k++) { const p = a + ((k + 0.5) * step) / 3, w = step / 6 - 0.13; panel(f, p - w - 0.07, p + w + 0.07, 5.02, 6.45, o + 0.03, GOLD, GILT); panel(f, p - w, p + w, 5.1, 6.36, o + 0.05, GLOW, C(0x5e4424)); panel(f, p - 0.03, p + 0.03, 5.1, 6.36, o + 0.07, PLAIN, DARK, T.thin); panel(f, p - w, p + w, 5.9, 5.96, o + 0.07, PLAIN, DARK, T.thin); }
      const m = a + step / 2;
      if (f === W && (i === 1 || i === 2)) {
        // the way in: blue frames under a tiled hood
        panel(f, m - 1, m + 1, 0.12, 2.95, o + 0.03, PLAIN, SKY); panel(f, m - 0.72, m + 0.72, 0.12, 2.7, o + 0.05, GLOW, C(0x4a3320));
        quad([at(f, m - 1.3, 3.0, o + 1), at(f, m + 1.3, 3.0, o + 1), at(f, m + 1.3, 3.45, o), at(f, m - 1.3, 3.45, o)], [f.dx * 0.4, 0.9, f.dz * 0.4], PLASTER, WHITE); panel(f, m - 1.3, m + 1.3, 2.86, 3.02, o + 1, PLASTER, WHITE);
      } else {
        // painted panels with gilt borders
        const w = step / 2 - 0.75; panel(f, m - w, m + w, 1.25, 3.95, o + 0.03, GOLD, GILT); panel(f, m - w + 0.14, m + w - 0.14, 1.39, 3.81, o + 0.05, MURAL, CREAM);
      }
    }
  }
  hip(-1.7, U1 + 1.7, D0 - 1.7, D1 + 0.9, EAVE, 5.4, 0.3);

  // ---------- the forecourt ----------
  flat(-9.4, 0, -1.4, 11.4, 0.09, FLOOR, C(0x9da09c)); solid(-9.4, 0, -1.4, 13.8, 0.09); flat(-6.2, -3.4, -1.3, 11.4, 0.105, PLAIN, RED); flat(-3.4, 0, 4.2, 5.6, 0.104, PLAIN, RED); flat(-3.4, -0.1, 1.2, 2.4, 0.104, PLAIN, C(0x6d5340));
  // a low carved wall along the pavement, with white urns, statues and gilt lamps
  const urn = (u: number, d: number, y: number) => T.turned(u, d, [[0.32, y], [0.32, y + 0.12], [0.14, y + 0.24], [0.3, y + 0.42], [0.42, y + 0.68], [0.34, y + 0.92], [0.16, y + 1], [0.2, y + 1.08], [0, y + 1.35]], 12, WHITE, PLASTER);
  for (const [a, b] of [[-9.4, -7.2], [-2.6, -0.1]]) { box(a, b, 0, 1, -1.5, -1.05, STONE, C(0x7c6a55)); panel(N, a + 0.12, b - 0.12, 0.2, 0.85, 1.53, GOLD, C(0x8d6a35)); solid(a, b, -1.5, -1.05, 1); }
  for (const u of [-6.85, -2.95]) { box(u - 0.38, u + 0.38, 0, 1.45, -1.65, -0.9, PLASTER, WHITE); solid(u - 0.38, u + 0.38, -1.65, -0.9, 1.45); urn(u, -1.27, 1.45); }
  for (const [u, k] of [[-8.7, 0.95], [-1.9, 0.95], [-0.8, 0.95]]) put('standing', u, -1.27, 1, 0, -1, k, PATINA);
  for (const u of [-9.2, -0.1]) { T.turned(u, -2, [[0.14, 0], [0.14, 0.3], [0.06, 0.4], [0.05, 3.9]], 8, GILT, GOLD); for (const s of [-1, 1]) { bar([u, 3.6, -2], [u + s * 0.4, 3.95, -2], 0.03, GILT, GOLD); T.turned(u + s * 0.4, -2, [[0.02, 3.95], [0.14, 3.72], [0.11, 3.62], [0, 3.6]], 8, C(0xffe2b0), GLOW); } post(u, -2, 0.16, 4); }
  for (const [d, k] of [[1.1, 1.25], [3.5, 0.75], [6.3, 0.75], [8.4, 1.25]]) { put('lion', -1, d, 0.09, -1, 0, k, MARBLE); post(-1, d, 0.62 * k, 1.5 * k); }
  for (const u of [-6.9, -2.7]) { box(u - 0.42, u + 0.42, 0.09, 0.75, 9.7, 10.5, STONE, GREY); solid(u - 0.42, u + 0.42, 9.7, 10.5, 2.8); put('standing', u, 10.1, 0.75, 0, -1, 0.98, C(0xe0a01f)); }
  T.turned(-7.9, 7, [[0.4, 0.09], [0.66, 0.5], [0.7, 0.85], [0.52, 1.25], [0.58, 1.35], [0.45, 1.33], [0, 1.2]], 14, C(0x6a1620)); post(-7.9, 7, 0.7, 1.35);

  // ---------- the white gatehouse ----------
  const GD = 11.4, A = -4.8, HW = 3.5, HI = 7.6, R = 1.25, SP = 2.5;
  {
    const k = 14, arc = (r: number, o: number) => Array.from({ length: k + 1 }, (_, i) => at(N, A - Math.cos((i / k) * Math.PI) * r, SP + Math.sin((i / k) * Math.PI) * r, o)), o = -GD;
    for (const [q, face, deep] of [[o, N, 1], [-(GD + 2.4), Z, 1]] as const) {
      const f = face, oo = f === N ? q : GD + 2.4; void deep;
      panel(f, A - HW, A - R, 0, HI, oo, PLASTER, WHITE); panel(f, A + R, A + HW, 0, HI, oo, PLASTER, WHITE);
      for (let i = 0; i < k; i++) { const x = (j: number) => A - Math.cos((j / k) * Math.PI) * R, y = (j: number) => SP + Math.sin((j / k) * Math.PI) * R; quad([at(f, x(i), y(i), oo), at(f, x(i + 1), y(i + 1), oo), at(f, x(i + 1), HI, oo), at(f, x(i), HI, oo)], [f.dx, 0, f.dz], PLASTER, WHITE, [x(i), x(i + 1), x(i + 1), x(i)], [y(i), y(i + 1), HI, HI]); }
    }
    const p = arc(R, o), q = arc(R, o - 2.4), r1 = arc(R, o + 0.12), r2 = arc(R + 0.28, o + 0.12);
    for (let i = 0; i < k; i++) { const t = ((i + 0.5) / k) * Math.PI; quad([p[i], p[i + 1], q[i + 1], q[i]], [Math.cos(t) * L.ux, -Math.sin(t), Math.cos(t) * L.uz], PLASTER, WHITE); quad([r1[i], r1[i + 1], r2[i + 1], r2[i]], [0, 0, -1], PLASTER, C(0xffffff)); }
    for (const s of [-1, 1]) {
      panel(s < 0 ? E : W, GD, GD + 2.4, 0, SP, s < 0 ? A - R : -(A + R), PLASTER, WHITE);
      solid(...([A + s * R, A + s * HW].sort((a, b) => a - b) as [number, number]), GD, GD + 2.4, HI); panel(s < 0 ? W : E, GD, GD + 2.4, 0, HI, s < 0 ? -(A - HW) : A + HW, PLASTER, WHITE);
      // corner pilasters, stone by stone, each with a finial
      const c = A + s * (HW - 0.32); for (let i = 0; i < 9; i++) panel(N, c - 0.32, c + 0.32, 0.15 + i * 0.82, 0.88 + i * 0.82, o + 0.1, PLASTER, C(0xf6f4ee));
      box(c - 0.42, c + 0.42, HI, HI + 0.3, GD - 0.2, GD + 0.5, PLASTER, WHITE); urn(c, GD + 0.15, HI + 0.3);
      // two latticed windows with round heads
      const w = A + s * 0.82; panel(N, w - 0.5, w + 0.5, 4.95, 6.35, o + 0.06, PLASTER, C(0xffffff)); quad(Array.from({ length: 9 }, (_, i) => at(N, w + Math.cos((i / 8) * Math.PI) * 0.5, 6.35 + Math.sin((i / 8) * Math.PI) * 0.5, o + 0.06)), [0, 0, -1], PLASTER, C(0xffffff), Array(9).fill(0), Array(9).fill(5));
      panel(N, w - 0.33, w + 0.33, 5.05, 6.35, o + 0.08, GLOW, C(0x4b3722)); quad(Array.from({ length: 9 }, (_, i) => at(N, w + Math.cos((i / 8) * Math.PI) * 0.33, 6.35 + Math.sin((i / 8) * Math.PI) * 0.33, o + 0.08)), [0, 0, -1], GLOW, C(0x4b3722), Array(9).fill(0), Array(9).fill(0));
      for (let i = -2; i <= 2; i++) panel(N, w + i * 0.13 - 0.02, w + i * 0.13 + 0.02, 5.05, 6.6, o + 0.1, PLAIN, WHITE, T.thin);
    }
    solid(A - R, A + R, GD, GD + 2.4, HI, 3.4);
    for (const [y, out] of [[4.4, 0.2], [HI - 0.2, 0.28]]) box(A - HW - 0.05, A + HW + 0.05, y, y + 0.2, GD - out, GD, PLASTER, WHITE);
    flat(A - HW, A + HW, GD, GD + 2.4, HI, PLAIN, GREY);
    // the curved top, with a moulding over the windows
    const top: [number, number][] = [[-2.7, 0], [-2.6, 0.5], [-2.05, 0.62], [-1.75, 1.15], [-1.05, 1.35], [-0.6, 1.75], [0, 1.9], [0.6, 1.75], [1.05, 1.35], [1.75, 1.15], [2.05, 0.62], [2.6, 0.5], [2.7, 0]];
    for (let i = 0; i + 1 < top.length; i++) { const [a, y0] = top[i], [b, y1] = top[i + 1]; for (const [f, oo] of [[N, o + 0.02], [Z, GD + 0.35]] as const) quad([at(f, A + a, HI, oo), at(f, A + b, HI, oo), at(f, A + b, HI + y1, oo), at(f, A + a, HI + y0, oo)], [f.dx, 0, f.dz], PLASTER, WHITE, O4, [5, 5, 5, 5]); bar([A + a, HI + y0, GD + 0.1], [A + b, HI + y1, GD + 0.1], 0.13, WHITE, PLASTER, 6); }
    urn(A, GD + 0.15, HI + 1.9);
    signs.add(lettering('ගංගාරාම විහාරය', 0.5, 0x7a4a12, frame(0, 0, -1, 0, 0, -1), -A, 4.78, o + 0.14));
    const s2 = lettering('GANGARAMAYA TEMPLE', 0.27, 0xffdf95, frame(0, 0, -1, 0, 0, -1), 1.35, 0.55, 1.56); signs.add(s2);
  }

  // ---------- the image hall behind it ----------
  const FL = 0.18, HE = 6.6, X0 = -7.7, X1 = 9, B1 = 43.5;
  flat(X0, X1, 13.8, 32, FL, FLOOR, C(0xa8a49a)); solid(X0, X1, GD + 2.4, 32, FL); flat(X0, 4.5, 32, B1, FL, FLOOR, C(0xa8a49a)); solid(X0, 4.5, 32, B1, FL);
  // walls: the street side beside the gatehouse, the west, the south, and the narrow part's east
  const inner = (f: Frame, a0: number, a1: number, o: number) => { panel(f, a0, a1, FL, 1.1, o, WOOD, C(0x6a3a22)); panel(f, a0, a1, 1.1, 3.9, o, MURAL, CREAM); panel(f, a0, a1, 3.9, HE, o, PLASTER, CREAM); };
  box(-9.6, A - HW, 0, HE, 12.6, 12.9, PLASTER, C(0xd8cdb8)); solid(-9.6, A - HW, 12.6, 12.9, HE); box(A + HW, 0, 0, HE, 12.6, 12.9, PLASTER, C(0xd8cdb8)); solid(A + HW, 0.1, 12.6, 12.9, HE);
  box(X0 - 0.3, X0, 0, HE, GD + 2.4, B1, PLASTER, C(0xd8cdb8)); solid(X0 - 0.3, X0, GD + 2.4, B1, HE); inner(E, GD + 2.4, B1, X0 + 0.02);
  box(X0, 4.8, 0, HE, B1, B1 + 0.3, PLASTER, C(0xd8cdb8)); solid(X0, 4.8, B1, B1 + 0.3, HE); inner(N, X0, 4.5, -(B1 - 0.02));
  box(4.5, 4.8, 0, HE, 32, B1, PLASTER, C(0xd8cdb8)); solid(4.5, 4.8, 32, B1, HE); inner(W, 32, B1, -4.48);
  box(4.5, X1, 0, HE, 32, 32.3, PLASTER, C(0xd8cdb8)); solid(4.5, X1, 32, 32.3, HE); inner(N, 4.5, X1, -31.98);
  panel(Z, 0, X1, FL, HE, D1 + 0.02, MURAL, CREAM);
  for (const u of [-6.2, 1, 4.9, 8.6]) for (const d of [16, 20, 24, 28, 31.4, 36, 40]) {
    if ((d > 32 && u > 2) || (u === 8.6 && d > 31)) continue;
    T.turned(u, d, [[0.34, FL], [0.34, FL + 0.4], [0.22, FL + 0.5], [0.2, 5.2], [0.36, 5.6], [0.4, 5.75]], 10, d > 32 ? GILT : C(0x8c2f22), d > 32 ? GOLD : PLAIN); T.turned(u, d, [[0.24, 4.7], [0.27, 4.8], [0.24, 4.9]], 10, GILT, GOLD); box(u - 0.4, u + 0.4, 5.75, HE + 0.3, d - 0.4, d + 0.4, WOOD, TIMBER); post(u, d, 0.34, 6);
  }
  T.gable(X0 - 0.8, X1 + 1.2, 13.4, 33, HE + 0.2, 4.4, 'd', RUST); T.gable(X0 - 0.8, 5.6, 32.6, B1 + 0.8, HE + 0.2, 3.6, 'd', RUST);
  // the gable over the street, boarded, edged with gilt flames
  {
    const a = X0 - 0.8, b = X1 + 1.2, m = (a + b) / 2, y = HE + 0.2, top = y + 4.4;
    for (const [f, o] of [[N, -13.5], [Z, 32.9]] as const) quad([at(f, a, y, o), at(f, b, y, o), at(f, m, top, o)], [f.dx, 0, f.dz], WOOD, TIMBER, [a, b, m], [0, 0, 4.4]);
    for (const s of [-1, 1]) for (let i = 0; i < 22; i++) {
      const t = i / 22, e = s < 0 ? a : b, u = e + (m - e) * t, h = y + 4.4 * t, u2 = e + (m - e) * (t + 1 / 22), h2 = y + 4.4 * (t + 1 / 22);
      quad([at(N, u, h, -13.36), at(N, u2, h2, -13.36), at(N, (u + u2) / 2 + s * 0.12, h2 + 0.5, -13.36)], [0, 0, -1], GOLD, GILT, O4, O4, T.thin); quad([at(N, u, h - 0.3, -13.35), at(N, u2, h2 - 0.3, -13.35), at(N, u2, h2 + 0.02, -13.35), at(N, u, h + 0.02, -13.35)], [0, 0, -1], GOLD, GILT, O4, O4, T.thin);
    }
  }
  quad([at(N, X0 - 0.8, HE + 0.1, -B1), at(N, 5.6, HE + 0.1, -B1), at(N, (X0 + 4.8) / 2, HE + 3.7, -B1)], [0, 0, -1], WOOD, TIMBER, [0, 13, 6], [0, 0, 3.6]);
  // the great image, among its attendants, with flowers and lamps before it
  box(-6.4, 1.6, FL, FL + 1, 39.6, B1 - 0.1, GOLD, C(0xa5712a)); solid(-6.4, 1.6, 39.6, B1, 6, FL); put('seated', -2.4, 41.6, FL + 1, 0, -1, 2.5, C(0xe3a62c));
  for (const [u, k] of [[-5.4, 1.35], [0.6, 1.35]]) put('standing', u, 41.2, FL + 1, 0, -1, k, C(0xe3a62c));
  { const c = (r: number, o: number) => Array.from({ length: 25 }, (_, i) => at(N, -2.4 + Math.cos((i / 24) * Math.PI * 2) * r, FL + 3.9 + Math.sin((i / 24) * Math.PI * 2) * r, o)), z = Array(25).fill(0); quad(c(1.25, -42.6), [0, 0, -1], GLOW, C(0xb5491c), z, z); quad(c(1.05, -42.55), [0, 0, -1], GLOW, C(0xd9a13a), z, z); }
  box(-4.6, -0.2, FL, FL + 0.85, 37.9, 38.7, WOOD, C(0x7c1e22)); solid(-4.6, -0.2, 37.9, 38.7, FL + 0.85); for (let i = 0; i < 10; i++) T.turned(-4.3 + i * 0.42, 38.3, [[0.05, FL + 0.85], [0.12, FL + 0.97], [0, FL + 1.06]], 6, C([0xffc66a, 0xd86a92, 0xf2efe6][i % 3]), i % 3 ? PLAIN : GLOW);
  for (let i = 0; i < 5; i++) { const d = 18 + i * 4; box(X0 + 0.05, X0 + 0.95, FL, FL + 0.7, d - 0.6, d + 0.6, STONE, GREY); solid(X0 + 0.05, X0 + 0.95, d - 0.6, d + 0.6, 2.4); put(i % 2 ? 'standing' : 'seated', X0 + 0.5, d, FL + 0.7, 1, 0, i % 2 ? 0.75 : 0.95, [GOLDEN, MARBLE, PATINA][i % 3]); }
  for (const [u, d] of [[-2.4, 19], [-2.4, 27], [6.5, 23], [-2.4, 35]]) box(u - 0.6, u + 0.6, HE - 0.25, HE - 0.15, d - 0.6, d + 0.6, GLOW, C(0xffd9a0));

  // ---------- the yard ----------
  for (const [a, b, c, e] of [[9, 25, 14, 32], [25, 50, 20.2, 32], [42.2, 50, 7.4, 20.2], [37, 50, 32, 37]]) { flat(a, b, c, e, 0.08, FLOOR, C(0xb3a48c)); solid(a, b, c, e, 0.08); }
  T.stupa(19.3, 25.3, 0.08, 3.45);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + 0.2, u = 19.3 + Math.sin(a) * 4.3, d = 25.3 + Math.cos(a) * 4.3; if (d > 29.4) continue; if (i % 2) { put('standing', u, d, 0.08, Math.sin(a), Math.cos(a), 0.95, i === 3 ? GOLDEN : PATINA); post(u, d, 0.4, 2.1); } else { T.turned(u, d, [[0.34, 0.08], [0.3, 0.16], [0.22, 0.2], [0.46, 0.34], [0.52, 0.55], [0.42, 0.52], [0, 0.46]], 12, C(0x7a5a2c), GOLD); post(u, d, 0.5, 0.55); } }
  // stone terraces, each row of Buddhas behind and above the last, small stupas between them
  for (let r = 0; r < 6; r++) {
    const d0 = 24.6 + r * 1.05, h = 0.75 + r * 0.62; box(25.6, 37, 0, h, d0, d0 + 1.05, STONE, C(0x8d897f)); box(25.5, 37.1, h - 0.16, h, d0 - 0.09, d0 + 0.05, STONE, C(0xa5a094)); solid(25.6, 37, d0, d0 + 1.05, h + 1);
    for (let i = 0; i < 9; i++) { const u = 26.3 + i * 1.25; if ((i + r) % 3 === 2) put('dagoba', u, d0 + 0.5, h, 0, -1, 1, C(0x9a968a)); else put('seated', u, d0 + 0.5, h, 0, -1, 0.74, C([0x767b72, 0x827e72, 0x69726b][(i * 5 + r) % 3])); }
  }
  // the Bo tree in its gilt railing, with strings of flags
  box(41.2, 46.8, 0, 0.9, 23.2, 28.8, STONE, C(0x8a7a62), PLAIN, C(0x5a4632)); solid(41.2, 46.8, 23.2, 28.8, 1.9);
  for (const [f, a0, a1, o] of [[N, 41.2, 46.8, -23.2], [Z, 41.2, 46.8, 28.8], [W, 23.2, 28.8, -41.2], [E, 23.2, 28.8, 46.8]] as const) { panel(f, a0, a1, 0.9, 1.75, o, LATTICE, GILT, T.thin); for (const a of [a0, (a0 + a1) / 2, a1]) { const p = at(f, a, 0.9, o); lathe(T.thin, p[0], p[2], [[0.09, 0.9], [0.09, 1.9], [0.14, 1.95], [0, 2.15]], 6, GILT, GOLD); } }
  for (const [d, u, a, b] of [[22.5, 44, 0, -1], [26, 40.5, -1, 0]]) { box(u - 0.5, u + 0.5, 0, 0.75, d - 0.5, d + 0.5, STONE, GREY); solid(u - 0.5, u + 0.5, d - 0.5, d + 0.5, 2.1); put('seated', u, d, 0.75, a, b, 1, b ? C(0xe3a62c) : MARBLE); }
  const FLAG = [0x1d4fa0, 0xe8b81c, 0xc4232b, 0xeeeeea, 0xd9691e].map(C);
  for (const [a, b] of [[[9.6, 5.6, 22], [40.8, 3.6, 24.5]], [[9.6, 5.6, 29], [25.4, 5, 23.2]], [[20.2, 6.5, 13], [41, 3.8, 23.4]], [[47, 3.8, 23.4], [49.8, 5, 9]]] as [V3, V3][]) {
    const n = Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.55), q = (t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI) * 0.9, a[2] + (b[2] - a[2]) * t], w = Math.hypot(b[0] - a[0], b[2] - a[2]), nn: V3 = [-(b[2] - a[2]) / w, 0, (b[0] - a[0]) / w];
    for (let i = 0; i < n; i++) { const p = q(i / n), r = q((i + 0.72) / n); quad([[p[0], p[1], p[2]], [r[0], r[1], r[2]], [r[0], r[1] - 0.28, r[2]], [p[0], p[1] - 0.28, p[2]]], nn, PLAIN, FLAG[i % 5], O4, O4, T.thin); }
  }
  // walls round it where no building stands
  const fence = (u0: number, u1: number, d0: number, d1: number) => { box(u0, u1, 0, 2.3, d0, d1, PLASTER, C(0xe2d3ac)); box(u0 - 0.08, u1 + 0.08, 2.3, 2.48, d0 - 0.08, d1 + 0.08, PLASTER, RUST); solid(u0, u1, d0, d1, 2.48); };
  fence(20, 25.2, 0.4, 0.7); fence(50, 50.3, 7.2, 36.3); fence(42.2, 50, 7.2, 7.5); fence(37, 50, 36.9, 37.2);
  panel(N, 21.4, 23.8, 0.1, 2.2, -0.37, GOLD, C(0x8d6a35));
  // people: praying at the stupa, the tree and the image, and coming through the gate
  for (const [u, d, a, b] of [[14.2, 24, 1, 0.2], [14, 26.4, 1, 0], [18.6, 19.6, 0.1, 1], [24.4, 21.8, -0.8, 0.6], [44.9, 21.2, 0, 1], [42.6, 21, 0.2, 1], [39.2, 25.2, 1, 0], [39, 27.4, 1, -0.2], [30.6, 22.9, 0, 1], [33.4, 23, 0, 1], [47.9, 14, -1, 0.3], [-3.4, 36.6, 0, 1], [-1.4, 36.9, 0, 1], [-2.6, 23, 0, 1], [6.4, 18, 1, 0.4]]) stand(u, d, u < 9 ? FL : 0.08, a, b);
  for (const [u, d, a, b] of [[-5.6, 6.8, 0.2, 1], [-4, 3.6, 1, 0.1], [-6.9, 2, 0.4, 0.8]]) stand(u, d, 0.09, a, b);
  return { T, signs };
}

/** every finish above in one material */
export function templeMaterial(uNight: { value: number }) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = uNight;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aFin; varying vec3 vFin;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFin = aFin;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vFin; uniform float uNight; vec3 gGlow; float gShine;
      float fh(vec2 q) { return fract(sin(dot(q, vec2(41.3, 289.1))) * 43758.5453); }
      float fn(vec2 q) { vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f); return mix(mix(fh(i), fh(i + vec2(1.0, 0.0)), f.x), mix(fh(i + vec2(0.0, 1.0)), fh(i + 1.0), f.x), f.y); }
      float run1(float x, float P, float h) { x += h; float n = floor(x / P); return n * 2.0 * h + min(x - n * P, 2.0 * h); }
      float ln(float x, float P, float h, float w) { return clamp((run1(x + w * 0.5, P, h) - run1(x - w * 0.5, P, h)) / w, 0.0, 1.0); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        // every line is averaged over what the dot covers, so that nothing shimmers from far away
        vec2 p = vFin.xy, w = max(fwidth(p), vec2(0.0015));
        int fin = int(vFin.z + 0.5);
        float e = max(w.x, w.y), near = 1.0 - smoothstep(0.04, 0.25, e);
        vec3 c = diffuseColor.rgb, lit = c * vec3(1.0, 0.8, 0.55);
        gGlow = lit * 0.07 * uNight; gShine = 0.0;
        if (fin == ${TILE}) {
          // round glazed tiles, in rows that lap over each other
          float rib = abs(fract(p.x / 0.26) - 0.5) * 2.0, row = fract(p.y / 0.34), one = fh(floor(p / vec2(0.26, 0.34)));
          c *= (0.8 + 0.35 * fn(p * vec2(0.5, 0.35))) * (1.0 + near * (0.4 * (one - 0.5) + 0.5 * (0.45 - rib) - 0.35 * smoothstep(0.8, 1.0, row))) * (1.0 - 0.12 * (1.0 - near));
          gGlow *= 0.3; gShine = 0.55;
        } else if (fin == ${LACE}) {
          // a white board cut into scallops, with holes
          float x = abs(fract(p.x / 0.16) - 0.5) * 2.0;
          if (near > 0.3) { float y = fract(p.x / 0.16) - 0.5; float up = p.y; c *= 0.92 + 0.08 * x; if (length(vec2(y * 0.16, fract(up / 0.14) * 0.14 - 0.07)) < 0.032 * near) discard; }
        } else if (fin == ${LATTICE}) {
          // turned balusters with daylight between them; far off, only their shade
          float x = abs(fract(p.x / 0.13) - 0.5) * 0.26, r = 0.036 + 0.018 * sin(p.y * 21.0) * step(0.3, fract(p.y / 0.8));
          float rail = ln(p.y, 0.8, 0.035, w.y);
          if (near > 0.45 && x > r && rail < 0.5) discard;
          c *= mix(0.75, 1.15 - 6.0 * x, near); gGlow = c * vec3(1.0, 0.7, 0.4) * 0.5 * uNight;
        } else if (fin == ${PLANK}) {
          c *= (0.8 + 0.35 * fh(vec2(floor(p.y / 0.18), 3.0)) * near + 0.2 * (1.0 - near)) * (0.88 + 0.22 * fn(p * vec2(1.6, 9.0))) * (1.0 - 0.6 * ln(p.y, 0.18, 0.008, w.y)); gGlow = lit * 0.16 * uNight;
        } else if (fin == ${PAVE}) {
          vec2 q = vec2(p.x + 0.13 * mod(floor(p.y / 0.13), 2.0), p.y);
          c *= (0.82 + 0.3 * fn(p * 0.6)) * (1.0 + 0.3 * near * (fh(floor(q / vec2(0.26, 0.13))) - 0.5)) * (1.0 - 0.35 * near * max(ln(q.x, 0.26, 0.007, w.x), ln(p.y, 0.13, 0.007, w.y))); gGlow = lit * 0.18 * uNight;
        } else if (fin == ${PLASTER}) {
          c *= 1.0 - 0.1 * smoothstep(0.45, 0.95, fn(vec2(p.x * 2.4, p.y * 0.4))) - 0.07 * fn(p * 0.8) - 0.16 * (1.0 - smoothstep(-0.4, 0.5, p.y)); gGlow = lit * 0.2 * uNight;
        } else if (fin == ${WOOD}) {
          c *= (0.75 + 0.45 * fn(p * vec2(9.0, 1.2))) * (1.0 - 0.45 * ln(p.x, 0.42, 0.03, w.x)); gGlow = lit * 0.26 * uNight;
        } else if (fin == ${FLOOR}) {
          float seam = max(ln(p.x, 0.75, 0.008, w.x), ln(p.y, 0.75, 0.008, w.y));
          c *= (0.86 + 0.22 * fn(p * 0.7)) * (1.0 + 0.1 * near * (fh(floor(p / 0.75)) - 0.5)) * (1.0 - 0.3 * seam); gGlow = lit * 0.24 * uNight;
        } else if (fin == ${GOLD}) { c *= 0.85 + 0.3 * fn(p * 5.0); gGlow = lit * (0.05 + 0.28 * uNight); gShine = 0.6; }
        else if (fin == ${MURAL}) {
          // temple painting: rows of figures in red, ochre and white with haloes, between bands of lotus
          float R = 1.3, row = floor(p.y / R), y = fract(p.y / R) * R, x = fract(p.x / 0.7 + row * 0.5) * 0.7 - 0.35; vec2 id = vec2(floor(p.x / 0.7 + row * 0.5), row);
          vec3 ground = mix(vec3(0.42, 0.07, 0.05), vec3(0.08, 0.16, 0.26), step(0.62, fh(vec2(row, 4.0)))), robe = mix(vec3(0.75, 0.33, 0.06), mix(vec3(0.78, 0.7, 0.52), vec3(0.62, 0.12, 0.06), step(0.6, fh(id + 3.0))), step(0.45, fh(id)));
          float body = smoothstep(0.02, 0.0, abs(x) - (0.2 - 0.1 * y) ) * step(0.2, y) * step(y, 0.82), head = smoothstep(0.02, 0.0, length(vec2(x, y - 0.93)) - 0.085), halo = smoothstep(0.02, 0.0, length(vec2(x, y - 0.93)) - 0.17);
          vec3 art = mix(ground, vec3(0.8, 0.56, 0.16), halo); art = mix(art, robe, body); art = mix(art, vec3(0.62, 0.4, 0.22), head);
          float petal = step(y, 0.16); art = mix(art, mix(vec3(0.75, 0.62, 0.35), vec3(0.55, 0.15, 0.1), step(0.5, fract(p.x / 0.18))), petal);
          c = mix(vec3(0.42, 0.24, 0.11), art, clamp(1.0 - e * 3.0, 0.0, 1.0)); gGlow = c * vec3(1.0, 0.8, 0.55) * 0.3 * uNight;
        } else if (fin == ${GLOW}) gGlow = c * mix(0.06, 0.9, uNight);
        else if (fin == ${STONE}) { c *= 0.86 + 0.24 * fn(p * 3.0); gGlow = lit * 0.14 * uNight; gShine = 0.18; }
        diffuseColor.rgb = c;
      }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.3, gShine);')
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\nif (int(vFin.z + 0.5) == ${GOLD}) metalnessFactor = 0.45;`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += gGlow;');
  };
  mat.customProgramCacheKey = () => 'temples';
  addLampLight(mat);
  return mat;
}

export function buildTemples(collision: Collision) {
  const group = new THREE.Group(), uNight = { value: 0 };
  group.name = 'temples';
  if (!here) return { group, spots: [] as Spot[], update(_night: number) {} };
  const mat = templeMaterial(uNight);
  const shapes = { seated: figure('seated'), standing: figure('standing'), reclining: figure('reclining'), lion: figure('lion'), dagoba: figure('dagoba') };
  const lake = seemaMalaka(collision), { T: town, signs } = gangaramaya(collision);
  const b = town.finish('gangaramaya', mat, shapes);
  b.add(signs);
  group.add(lake.finish('seema-malaka', mat, shapes), b);
  return { group, spots: [...lake.spots, ...town.spots], update(night: number) { uNight.value = night; } };
}
