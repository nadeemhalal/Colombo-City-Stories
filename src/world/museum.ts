import * as THREE from 'three';
import type { CityData } from '../types';
import { carver, onSite } from './carve';
import type { Collision } from './collision';
import { addLampLight } from './lamplight';
import { placeStatue } from './statues';
import { frame, lettering, px, pz, rectOf, solidBuilder } from './towerKit';

// The National Museum on Sir Marcus Fernando Mawatha (1877): the mapped building in white, with the two floors of arches
// along its front, the porch for carriages and the balustrade that the map doesn't have. Heights are judged by eye.

export const MUSEUM = 'National Museum';
/** the front runs dead straight from corner to corner; u goes west along it, d inwards */
const A = [1967.3, 2736.4], B = [2021.3, 2746], L = Math.hypot(B[0] - A[0], B[1] - A[1]), EX = (B[0] - A[0]) / L, EZ = (B[1] - A[1]) / L, WEST = 29.4, EAST = WEST - L;
export const MUSEUM_DOOR = frame(A[0] + EX * WEST, A[1] + EZ * WEST, -EX, -EZ, EZ, -EX);
let here = false;
export const hasMuseum = () => here;
/** the porch and the walk under the arches: no grass there */
export const onMuseum = (x: number, z: number) => { const a = x - MUSEUM_DOOR.ox, b = z - MUSEUM_DOOR.oz, u = a * MUSEUM_DOOR.ux + b * MUSEUM_DOOR.uz, d = a * MUSEUM_DOOR.dx + b * MUSEUM_DOOR.dz; return here && d < 1 && ((Math.abs(u) < 6 && d > -8) || (u > EAST && u < WEST && d > -1.6)); };

/** Call before the buildings are built. */
export function prepareMuseum(city: CityData) {
  const near = (p: number[], i: number, x: number, z: number) => Math.hypot(p[i] - x, p[i + 1] - z) < 1;
  const b = city.buildings.find((q) => q.p.length > 40 && q.p.some((_, i) => i % 2 === 0 && near(q.p, i, A[0], A[1])));
  if (!b) return;
  // the porch is built by hand: the points of it leave the outline
  const out: number[] = [];
  for (let i = 0; i < b.p.length; i += 2) { const d = (b.p[i] - A[0]) * -EZ + (b.p[i + 1] - A[1]) * EX, s = (b.p[i] - A[0]) * EX + (b.p[i + 1] - A[1]) * EZ; if (!(s > 5 && s < L - 5 && d > -2)) out.push(b.p[i], b.p[i + 1]); }
  b.p = out; b.n = 'National Museum of Colombo'; b.hotel = true; b.s = 2; b.h = 10.2; b.paint = 0xf3f0e7;
  here = true;
  const l = city.landmarks.find((q) => q.id === 'museum');
  if (l) { l.x = px(MUSEUM_DOOR, 0, -9); l.z = pz(MUSEUM_DOOR, 0, -9); }
}

export function buildMuseum(collision: Collision) {
  const group = new THREE.Group();
  group.name = 'museum';
  if (!here) return { group, update(_night: number) {} };
  const F = MUSEUM_DOOR, S = { ...F, ox: 0, oz: 0 }, mb = solidBuilder(), c = carver(onSite(mb, S)), C = (h: number) => new THREE.Color(h);
  const white = C(0xf4f1e9), trim = C(0xe3ded1), stone = C(0xb9b3a6), stones: [THREE.Color, THREE.Color] = [C(0xe6e1d4), C(0xf0ece1)];
  const O = -1.25, I = -0.85;
  const rail = (u0: number, u1: number, y: number, d0: number, d1: number, along = true) => {
    c.box(u0, u1, y, y + 0.16, d0, d1, trim); c.box(u0 - 0.04, u1 + 0.04, y + 0.86, y + 1.02, d0 - 0.04, d1 + 0.04, trim);
    const n = Math.round((along ? u1 - u0 : d1 - d0) / 0.42), mid = along ? (d0 + d1) / 2 : (u0 + u1) / 2;
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; c.round(along ? u0 + (u1 - u0) * t : mid, along ? mid : d0 + (d1 - d0) * t, [[0.06, y + 0.16], [0.11, y + 0.4], [0.05, y + 0.7], [0.08, y + 0.86]], 6, white); }
  };
  // ---------- two floors of arches either side ----------
  for (const [a, b, n] of [[5.6, WEST, 5], [EAST, -5.6, 4]] as const) {
    const h = (b - a) / n / 2;
    c.box(a, b, 0, 0.3, O - 0.15, 0, stone); c.box(a, b, 5, 5.5, O - 0.12, 0, trim); c.box(a - 0.1, b + 0.1, 9.75, 10.3, O - 0.35, 0.3, trim);
    for (let i = 0; i < n; i++) {
      const u = a + h + i * h * 2;
      c.arch(u, h, 1.65, 2.8, 5, O, I, white, stones, 0.26); c.arch(u, h, 1.6, 7.4, 9.75, O, I, white, stones, 0.26);
      for (const s of [-1, 1]) for (const [y0, y1, r] of [[0.3, 2.8, 1.65], [5.5, 7.4, 1.6]]) c.box(Math.min(u + s * r, u + s * h), Math.max(u + s * r, u + s * h), y0, y1, O, I, white);
      rail(u - 1.6, u + 1.6, 5.5, -1.15, -0.95);
    }
    for (let i = 0; i <= n; i++) { const u = Math.min(b - 0.25, Math.max(a + 0.25, a + i * h * 2)); c.box(u - 0.25, u + 0.25, 0.3, 9.75, O - 0.12, O, trim); c.box(u - 0.35, u + 0.35, 10.3, 11.5, O - 0.2, O + 0.45, white); c.round(u, O + 0.12, [[0.16, 11.5], [0.3, 11.75], [0.26, 12], [0.1, 12.15], [0, 12.35]], 10, trim); }
    rail(a, b, 10.3, O, O + 0.25);
    collision.addPolygon(rectOf(S, a, b, O - 0.15, 0.1, F.ox, F.oz), undefined, 11.4);
  }
  // ---------- the middle block, with its pediment ----------
  for (const s of [-1, 1]) c.box(Math.min(s * 2.35, s * 5.6), Math.max(s * 2.35, s * 5.6), 0, 5, O, 0, white);
  c.box(-2.35, 2.35, 3.9, 5, O, 0, white); c.box(-5.7, 5.7, 5, 5.5, O - 0.12, 0, trim); c.box(-5.6, 5.6, 5.5, 11.4, O, 0.6, white); c.box(-5.95, 5.95, 11.4, 11.9, O - 0.35, 0.9, trim);
  for (const u of [-3.4, 0, 3.4]) { const D = O - 0.02; c.put([[u - 0.8, 6.3, D], [u + 0.8, 6.3, D], [u + 0.8, 8.4, D], [u - 0.8, 8.4, D]], [0, 0, -1], C(0x39474a)); c.put(Array.from({ length: 11 }, (_, i) => { const t = (i / 10) * Math.PI; return [u + Math.cos(t) * 0.8, 8.4 + Math.sin(t) * 0.8, D]; }), [0, 0, -1], C(0x39474a)); c.box(u - 0.05, u + 0.05, 6.3, 9.2, D - 0.06, D, white); c.box(u - 0.8, u + 0.8, 7.4, 7.5, D - 0.06, D, white); c.box(u - 0.95, u + 0.95, 6.1, 6.3, D - 0.18, D, trim); }
  for (const u of [-5.3, -1.7, 1.7, 5.3]) c.box(u - 0.28, u + 0.28, 5.5, 11.4, O - 0.14, O, trim);
  for (const [w, y0, h, d, col] of [[5.95, 11.9, 2.3, O - 0.35, trim], [5.1, 12.05, 1.85, O - 0.4, white]] as const) c.put([[-w, y0, d], [w, y0, d], [0, y0 + h, d]], [0, 0, -1], col);
  for (const s of [-1, 1]) { const l = Math.hypot(5.95, 2.3); c.put([[s * 5.95, 11.9, O - 0.35], [0, 14.2, O - 0.35], [0, 14.2, 0.9], [s * 5.95, 11.9, 0.9]], [(s * 2.3) / l, 5.95 / l, 0], trim); }
  c.put([[-5.95, 11.9, 0.9], [5.95, 11.9, 0.9], [0, 14.2, 0.9]], [0, 0, 1], trim);
  collision.addPolygon(rectOf(S, -5.6, 5.6, O, 0.6, F.ox, F.oz), undefined, 13);
  // ---------- the porch the carriages drew up under ----------
  const P0 = -7.2, P1 = O;
  c.box(-5.6, 5.6, 0, 0.12, P0 - 0.3, P1, stone);
  for (const u of [-3.6, 0, 3.6]) c.arch(u, 1.8, 1.4, 2.9, 5, P0, P0 + 0.5, white, stones, 0.28);
  for (const u of [-5.15, -1.8, 1.8, 5.15]) { const w = Math.abs(u) > 3 ? 0.25 : 0.4; c.box(u - w, u + w, 0.1, 2.9, P0, P0 + 0.5, white); c.box(u - w - 0.08, u + w + 0.08, 0.1, 0.5, P0 - 0.08, P0 + 0.58, trim); c.box(u - w - 0.07, u + w + 0.07, 2.7, 2.9, P0 - 0.07, P0 + 0.57, trim); collision.addPolygon(rectOf(S, u - w, u + w, P0, P0 + 0.5, F.ox, F.oz), undefined, 5); }
  for (const s of [-1, 1]) {
    // (the side arches: the same shape, turned a quarter)
    const q = carver((pts, n, col) => c.put(pts.map(([a, y, d]) => [s * (5.4 - (d - P0)), y, (P0 + 0.5 + P1) / 2 + a]), [-s * n[2], n[1], n[0]], col)), h = (P1 - P0 - 0.5) / 2;
    q.arch(0, h, 2.1, 2.7, 5, P0, P0 + 0.5, white, stones, 0.28);
    for (const e of [-1, 1]) { q.box(Math.min(e * 2.1, e * h), Math.max(e * 2.1, e * h), 0.1, 2.7, P0, P0 + 0.5, white); const m = (P0 + 0.5 + P1) / 2; collision.addPolygon(rectOf(S, Math.min(s * 4.9, s * 5.4), Math.max(s * 4.9, s * 5.4), m + Math.min(e * 2.1, e * h), m + Math.max(e * 2.1, e * h), F.ox, F.oz), undefined, 5); }
  }
  c.box(-5.75, 5.75, 5, 5.5, P0 - 0.35, P1, trim); collision.addPolygon(rectOf(S, -5.7, 5.7, P0 - 0.3, P1, F.ox, F.oz), undefined, 6.5, 4.9);
  rail(-5.4, 5.4, 5.5, P0, P0 + 0.25); for (const s of [-1, 1]) rail(s * 5.27 - 0.12, s * 5.27 + 0.12, 5.5, P0 + 0.3, P1, false);
  const sign = lettering('NATIONAL MUSEUM', 0.62, 0x6a4a24, frame(0, 0, -S.ux, -S.uz, -S.dx, -S.dz), 0, 12.6, -(O - 0.43));
  // the stone Buddha of the first room, on the plinth built for it in greatHalls.ts
  placeStatue('dhyana', px(F, 0, 15), 1.16, pz(F, 0, 15), Math.atan2(-F.dx, -F.dz), 1.15, C(0xa39c8c), 0, 0.16);

  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide, emissive: 0xffe2b0, emissiveIntensity: 0 });
  addLampLight(mat);
  const m = new THREE.Mesh(mb.build(), mat);
  m.castShadow = m.receiveShadow = true;
  group.add(m, sign);
  group.position.set(F.ox, 0, F.oz);
  return { group, update(night: number) { mat.emissiveIntensity = night * 0.16; } };
}
