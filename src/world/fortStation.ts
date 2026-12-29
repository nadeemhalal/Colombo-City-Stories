import * as THREE from 'three';
import type { CityData } from '../types';
import type { Spot } from '../people/pedestrians';
import { partKit, vehicleMaterial } from '../traffic/models';
import type { Collision } from './collision';
import { dropAfterUpload, MeshBuilder } from './geom';
import { addLampLight } from './lamplight';
import { bench, clock as hangingClock, frame as spotAt, kiosk, sign } from './stations';
import { type Frame, frame, lettering, px, pz, rectOf } from './towerKit';

// Colombo Fort Railway Station (1917): a long white front with a clock gable and an arched tower at each end, a boarded
// canopy with the name in three languages, and an iron train shed over the platforms behind. Outside is the square with
// Olcott's statue. The front stands on its mapped outline and the platforms between the mapped tracks; heights are judged
// from photographs, as none are published.

/** u runs east along the front, d inwards (south, to the tracks) */
const F = frame(760.3, 101.2, 0.99606, 0.08868, -0.08868, 0.99606);
const NAME = 'Colombo Fort', MID = 42.7, LONG = 85.4, TOP = 0.95, TOWERS = [13.9, 71.5];
/** platforms: from and to, metres in from the street; the trains run at 25.8 and 35 */
const ISLANDS: [number, number][] = [[27.45, 33.35], [40.2, 47.55]];
const EDGE = 24.05, WEST = -15, EAST = 125;
let here = false;

/** Call before the buildings and roads are built. */
export function prepareFortStation(city: CityData) {
  const real = city.buildings.length - city.fillerCount;
  const at = (x: number, z: number) => { const a = x - F.ox, b = z - F.oz; return [a * F.ux + b * F.uz, a * F.dx + b * F.dz]; };
  city.buildings.forEach((b, i) => {
    if (!b.p.length || Math.hypot(b.p[0] - 800, b.p[1] - 105) > 90) return;
    if (i < real) { if (b.n === NAME) { b.model = true; here = true; } return; }
    // made-up houses in the square outside
    const n = b.p.length / 2;
    let x = 0, z = 0;
    for (let k = 0; k < n; k++) { x += b.p[k * 2] / n; z += b.p[k * 2 + 1] / n; }
    const [u, d] = at(x, z);
    if (u > -24 && u < 102 && d > -31 && d < 0) { b.model = true; b.p = []; }
  });
  if (!here) return;
  // the footways along the platforms: people there would walk at street level, inside them
  city.roads = city.roads.filter((r) => {
    if (r.t !== 7) return true;
    for (let k = 0; k < r.p.length; k += 2) { const [u, d] = at(r.p[k], r.p[k + 1]); if (u > -16 && u < 185 && d > 5 && d < 62) return false; }
    return true;
  });
  const l = city.landmarks.find((q) => q.id === 'fortstation');
  if (l) { l.x = px(F, MID, -6.2); l.z = pz(F, MID, -6.2); }
}

// finishes, drawn in the shader
const PLAIN = 0, WALL = 1, TILE = 2, PLANK = 3, STONE = 4, FLOOR = 5, SHEET = 6, PAVE = 7, GLOW = 8, BOARD = 9, SHOP = 10;
const C = (h: number) => new THREE.Color(h);
const WHITE = C(0xe9e8e2), TRIM = C(0xf5f4ef), GREY = C(0xb9b9b3), ROOF = C(0x6f625a), IRON = C(0x59666a), DARK = C(0x22262a), GREEN = C(0x9fae9c), TILES = C(0xa9927c), CONCRETE = C(0x99948a), YELLOW = C(0xe3c22b), LAMP = C(0xfff1cf), BRONZE = C(0x8d6a2f), WOOD = C(0x5f4330), TIN = C(0x8d9290);

export function buildFortStation(collision: Collision) {
  const group = new THREE.Group(), uNight = { value: 0 }, spots: Spot[] = [];
  group.name = 'fort-station';
  if (!here) return { group, spots, update(_night: number) {} };
  const L: Frame = { ...F, ox: 0, oz: 0 }, main = new MeshBuilder(true, { aFin: 3 }), thin = new MeshBuilder(true, { aFin: 3 });
  let mb = main;
  type V3 = [number, number, number];
  const P = (u: number, y: number, d: number): V3 => [px(L, u, d), y, pz(L, u, d)];
  const D = (u: number, y: number, d: number): V3 => { const n = Math.hypot(u, y, d) || 1; return [(L.ux * u + L.dx * d) / n, y / n, (L.uz * u + L.dz * d) / n]; };
  const quad = (c: V3[], n: V3, fin: number, col: THREE.Color, us: number[], vs: number[]) => {
    const b = mb.count;
    c.forEach((v, i) => mb.vert(...v, ...n, col, { aFin: [us[i], vs[i], fin] }));
    for (let i = 1; i + 1 < c.length; i++) mb.triFacing(b, b + i, b + i + 1, ...n);
  };
  const O4 = [0, 0, 0, 0];
  /** the four ways a wall can look: a runs along it, o straight out */
  const N = frame(0, 0, L.ux, L.uz, -L.dx, -L.dz), S = frame(0, 0, L.ux, L.uz, L.dx, L.dz), W = frame(0, 0, L.dx, L.dz, -L.ux, -L.uz), E = frame(0, 0, L.dx, L.dz, L.ux, L.uz);
  const at = (f: Frame, a: number, y: number, o: number): V3 => [px(f, a, o), y, pz(f, a, o)];
  const panel = (f: Frame, a0: number, a1: number, y0: number, y1: number, o: number, fin: number, col: THREE.Color) =>
    quad([at(f, a0, y0, o), at(f, a1, y0, o), at(f, a1, y1, o), at(f, a0, y1, o)], [f.dx, 0, f.dz], fin, col, [a0, a1, a1, a0], [y0, y0, y1, y1]);
  const flat = (u0: number, u1: number, d0: number, d1: number, y: number, fin: number, col: THREE.Color, up = 1) =>
    quad([P(u0, y, d0), P(u1, y, d0), P(u1, y, d1), P(u0, y, d1)], [0, up, 0], fin, col, [u0, u1, u1, u0], [d0, d0, d1, d1]);
  const box = (u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, fin = PLAIN, col = WHITE, top = fin === WALL || fin === STONE ? PLAIN : fin) => {
    panel(N, u0, u1, y0, y1, -d0, fin, col); panel(S, u0, u1, y0, y1, d1, fin, col); panel(W, d0, d1, y0, y1, -u0, fin, col); panel(E, d0, d1, y0, y1, u1, fin, col);
    flat(u0, u1, d0, d1, y1, top, col); if (y0 > 0.2) flat(u0, u1, d0, d1, y0, PLAIN, col, -1);
  };
  /** a square bar between two points given as along, height, in */
  const bar = (a: V3, b: V3, r: number, col = IRON) => {
    mb = thin; // rods and rails, which cast no shadow: there are hundreds
    const v = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...v), k = v.map((q) => q / l), s: V3 = Math.abs(k[1]) > 0.99 ? [1, 0, 0] : [-k[2] / Math.hypot(k[0], k[2]), 0, k[0] / Math.hypot(k[0], k[2])];
    const t: V3 = [k[1] * s[2] - k[2] * s[1], k[2] * s[0] - k[0] * s[2], k[0] * s[1] - k[1] * s[0]], c = (p: V3, i: number, j: number) => P(p[0] + (s[0] * i + t[0] * j) * r, p[1] + (s[1] * i + t[1] * j) * r, p[2] + (s[2] * i + t[2] * j) * r);
    for (const [i, j, m, n] of [[1, 1, 1, -1], [-1, 1, -1, -1], [1, 1, -1, 1], [1, -1, -1, -1]]) quad([c(a, i, j), c(b, i, j), c(b, m, n), c(a, m, n)], D(...[0, 1, 2].map((q) => s[q] * (i + m) + t[q] * (j + n)) as V3), PLAIN, col, O4, O4);
    mb = main;
  };
  /** a round or many-sided thing standing at (u, d): [radius, height] from the bottom up */
  const turned = (u: number, d: number, line: [number, number][], seg: number, col: THREE.Color, fin = PLAIN) => {
    const [x, , z] = P(u, 0, d);
    for (let i = 0; i + 1 < line.length; i++) {
      const [r0, y0] = line[i], [r1, y1] = line[i + 1], len = Math.hypot(r1 - r0, y1 - y0) || 1, nr = (y1 - y0) / len, ny = (r0 - r1) / len;
      for (let s = 0; s < seg; s++) {
        const a = (s / seg) * Math.PI * 2, e = ((s + 1) / seg) * Math.PI * 2, b = mb.count, m = (a + e) / 2;
        for (const [q, r, y] of [[a, r0, y0], [e, r0, y0], [e, r1, y1], [a, r1, y1]]) mb.vert(x + Math.sin(q) * r, y, z + Math.cos(q) * r, Math.sin(q) * nr, ny, Math.cos(q) * nr, col, { aFin: [0, 0, fin] });
        if (r0 > 0) mb.triFacing(b, b + 1, b + 2, Math.sin(m) * nr, ny, Math.cos(m) * nr);
        if (r1 > 0) mb.triFacing(b, b + 2, b + 3, Math.sin(m) * nr, ny, Math.cos(m) * nr);
      }
    }
  };
  const urn = (u: number, d: number, y: number) => turned(u, d, [[0.2, y], [0.2, y + 0.12], [0.08, y + 0.22], [0.12, y + 0.35], [0.3, y + 0.62], [0.32, y + 0.8], [0.14, y + 0.9], [0.07, y + 1.12], [0, y + 1.25]], 10, TRIM);
  const arc = (f: Frame, a: number, y: number, r: number, o: number, n = 14) => Array.from({ length: n + 1 }, (_, i) => at(f, a - Math.cos((i / n) * Math.PI) * r, y + Math.sin((i / n) * Math.PI) * r, o));
  /** a wall with a round-headed opening, and the inside of the opening `deep` metres back */
  const archWall = (f: Frame, a0: number, a1: number, y0: number, y1: number, o: number, a: number, r: number, spring: number, deep: number) => {
    panel(f, a0, a - r, y0, y1, o, WALL, WHITE); panel(f, a + r, a1, y0, y1, o, WALL, WHITE);
    const p = arc(f, a, spring, r, o), q = arc(f, a, spring, r, o - deep), n: V3 = [f.dx, 0, f.dz], k = p.length - 1, x = (i: number) => a - Math.cos((i / k) * Math.PI) * r;
    for (let i = 0; i < k; i++) {
      quad([p[i], p[i + 1], at(f, x(i + 1), y1, o), at(f, x(i), y1, o)], n, WALL, WHITE, [x(i), x(i + 1), x(i + 1), x(i)], [p[i][1], p[i + 1][1], y1, y1]);
      const t = ((i + 0.5) / k) * Math.PI;
      quad([p[i], p[i + 1], q[i + 1], q[i]], [f.ux * Math.cos(t), -Math.sin(t), f.uz * Math.cos(t)], PLAIN, WHITE, O4, O4);
    }
    for (const s of [-1, 1]) quad([at(f, a + s * r, y0, o), at(f, a + s * r, y0, o - deep), at(f, a + s * r, spring, o - deep), at(f, a + s * r, spring, o)], [-s * f.ux, 0, -s * f.uz], PLAIN, WHITE, O4, O4);
  };
  /** a raised band round an arch, with small blocks under it */
  const hood = (f: Frame, a: number, y: number, r: number, w: number, o: number, out: number, teeth = 0) => {
    const k = 18, p = arc(f, a, y, r, o + out, k), q = arc(f, a, y, r + w, o + out, k), g = arc(f, a, y, r + w, o, k), h = arc(f, a, y, r, o, k);
    for (let i = 0; i < k; i++) {
      const t = ((i + 0.5) / k) * Math.PI, c = -Math.cos(t), s = Math.sin(t);
      quad([p[i], p[i + 1], q[i + 1], q[i]], [f.dx, 0, f.dz], PLAIN, TRIM, O4, O4); quad([q[i], q[i + 1], g[i + 1], g[i]], [f.ux * c, s, f.uz * c], PLAIN, TRIM, O4, O4); quad([p[i], p[i + 1], h[i + 1], h[i]], [-f.ux * c, -s, -f.uz * c], PLAIN, GREY, O4, O4);
    }
    for (let i = 0; i < teeth; i++) { const t = ((i + 0.5) / teeth) * Math.PI, x = a - Math.cos(t) * (r - 0.09), yy = y + Math.sin(t) * (r - 0.09); panel(f, x - 0.07, x + 0.07, yy - 0.07, yy + 0.07, o + out * 0.8, PLAIN, TRIM); }
  };
  const disc = (f: Frame, a: number, y: number, r: number, o: number, col: THREE.Color, fin = PLAIN) => quad(Array.from({ length: 24 }, (_, i) => at(f, a + Math.cos((i / 12) * Math.PI) * r, y + Math.sin((i / 12) * Math.PI) * r, o)), [f.dx, 0, f.dz], fin, col, Array(24).fill(0), Array(24).fill(0));
  const dial = (f: Frame, a: number, y: number, r: number, o: number, flip = 1) => {
    disc(f, a, y, r * 1.15, o, DARK); disc(f, a, y, r, o + 0.03, C(0xf3efe0), GLOW);
    for (let i = 0; i < 12; i++) { const t = (i / 12) * Math.PI * 2, x = a + Math.sin(t) * r * 0.82, yy = y + Math.cos(t) * r * 0.82; panel(f, x - 0.03, x + 0.03, yy - 0.055, yy + 0.055, o + 0.05, PLAIN, DARK); }
    for (const [t, l, w] of [[-0.95, 0.5, 0.05], [1.05, 0.76, 0.035]]) { const s = Math.sin(t) * flip, c = Math.cos(t); quad([[-c * w, s * w], [c * w, -s * w], [s * r * l, c * r * l]].map(([x, yy]) => at(f, a + x, y + yy, o + 0.06)), [f.dx, 0, f.dz], PLAIN, DARK, [0, 0, 0], [0, 0, 0]); }
  };
  const solid = (u0: number, u1: number, d0: number, d1: number, h: number, y0 = 0) => collision.addPolygon(rectOf(L, u0, u1, d0, d1, F.ox, F.oz), undefined, h, y0);
  /** a sloping roof: tiles over, sheets and battens under */
  const slope = (u0: number, u1: number, d0: number, y0: number, d1: number, y1: number, hit = true) => {
    const l = Math.hypot(d1 - d0, y1 - y0), n = D(0, Math.abs(d1 - d0), -(y1 - y0) * Math.sign(d1 - d0)), us = [u0, u1, u1, u0], vs = [0, 0, l, l];
    quad([P(u0, y0, d0), P(u1, y0, d0), P(u1, y1, d1), P(u0, y1, d1)], n, TILE, ROOF, us, vs);
    quad([P(u0, y0 - 0.12, d0), P(u1, y0 - 0.12, d0), P(u1, y1 - 0.12, d1), P(u0, y1 - 0.12, d1)], [-n[0], -n[1], -n[2]], SHEET, TIN, us, vs);
    if (!hit) return;
    const k = Math.ceil(l / 2.6);
    for (let i = 0; i < k; i++) { const a = d0 + ((d1 - d0) * i) / k, b = d0 + ((d1 - d0) * (i + 1)) / k, p = y0 + ((y1 - y0) * i) / k, q = y0 + ((y1 - y0) * (i + 1)) / k; solid(u0, u1, Math.min(a, b), Math.max(a, b), (p + q) / 2, Math.min(p, q) - 0.2); }
  };

  // ---------- the front building ----------
  const DOORS: [number, number][] = [[12.55, 15.25], [27, 36], [49.4, 58.4], [70.15, 72.85]], WALL_D = 4.6, BACK = 12.6, EAVES = 5.85;
  let from = 0;
  for (const [a, b] of [...DOORS, [LONG, LONG]]) {
    box(from, a, 0, EAVES, WALL_D, BACK, WALL, WHITE);
    solid(from, a, WALL_D, BACK, EAVES);
    // green stone to shoulder height, on the street and platform sides
    panel(N, from, a, 0.15, 2.05, -WALL_D + 0.04, STONE, GREEN); panel(S, from, a, TOP, 2.7, BACK + 0.04, STONE, GREEN);
    box(from, a, 2.05, 2.16, WALL_D - 0.09, WALL_D, PLAIN, TRIM); box(from, a, 2.7, 2.8, BACK, BACK + 0.08, PLAIN, TRIM);
    from = b;
    if (b === LONG) break;
    // steps up from the street, and the floor through to the platform
    for (let k = 0; k < 4; k++) { box(a, b, 0, 0.35 + k * 0.2, WALL_D + k * 0.48, WALL_D + (k + 1) * 0.48, FLOOR, TILES); solid(a, b, WALL_D + k * 0.48, WALL_D + (k + 1) * 0.48, 0.35 + k * 0.2); }
    box(a, b, 0, TOP, WALL_D + 1.92, BACK, FLOOR, TILES); solid(a, b, WALL_D + 1.92, BACK, TOP);
  }
  box(0, LONG, EAVES - 0.7, 8.45, BACK - 0.2, BACK, WALL, WHITE); solid(0, LONG, BACK - 0.2, BACK, 8.6, EAVES - 0.7);
  for (const [a, b] of [DOORS[1], DOORS[2]]) box(a, b, EAVES - 0.8, EAVES, WALL_D, WALL_D + 0.3, PLAIN, WHITE);
  slope(-0.5, LONG + 0.5, WALL_D - 0.2, 5.9, BACK - 0.1, 8.45);
  for (const [f, o] of [[W, 0], [E, LONG]] as const) quad([at(f, WALL_D, EAVES, o), at(f, BACK, EAVES, o), at(f, BACK, 8.4, o)], [f.dx, 0, f.dz], WALL, WHITE, [0, 8, 8], [6, 6, 8.4]);

  // under the canopy: ticket windows, a door, shops
  const window = (u: number, w: number, y0: number, y1: number, fin: number, col = DARK) => { panel(N, u - w / 2, u + w / 2, y0, y1, -WALL_D + 0.07, fin, col); box(u - w / 2 - 0.1, u + w / 2 + 0.1, y0 - 0.1, y0, WALL_D - 0.28, WALL_D, PLAIN, WOOD); box(u - w / 2 - 0.1, u + w / 2 + 0.1, y1, y1 + 0.12, WALL_D - 0.16, WALL_D, PLAIN, TRIM); };
  for (const u of [38, 40.3, 45.1, 47.4]) { window(u, 1.3, 1.2, 2.5, SHOP); box(u - 0.55, u + 0.55, 2.85, 3.3, WALL_D - 0.1, WALL_D, PLAIN, C(0x274b8a)); box(u - 0.03, u + 0.03, 1.2, 2.5, WALL_D - 0.12, WALL_D, PLAIN, DARK); }
  box(MID - 0.75, MID + 0.75, 0.15, 3.1, WALL_D - 0.1, WALL_D, PLAIN, WOOD); box(MID - 0.9, MID + 0.9, 3.1, 3.3, WALL_D - 0.2, WALL_D, PLAIN, TRIM); panel(N, MID - 0.6, MID + 0.6, 2.35, 3, -WALL_D + 0.12, GLOW, LAMP);
  for (const u of [36.3, 39.2, 41.3, 44.1, 46.2, 49.1]) box(u - 0.22, u + 0.22, 0.15, EAVES, WALL_D - 0.16, WALL_D, WALL, WHITE);
  for (const [u, col] of [[20.6, 0x7a2a22], [24.6, 0x2b5f8c], [60.9, 0x3e7a52], [64.9, 0x7a2a22]]) { window(u, 2.6, 1, 2.9, SHOP); box(u - 1.45, u + 1.45, 3.05, 3.6, WALL_D - 0.14, WALL_D, PLAIN, C(col)); }
  for (const [u, t] of [[20.6, 'REFRESHMENTS'], [24.6, 'BOOK STALL'], [60.9, 'PHARMACY'], [64.9, 'BAKERY']] as const) group.add(lettering(t, 0.42, 0xfff6dc, frame(0, 0, -L.ux, -L.uz, -L.dx, -L.dz), -u, 3.32, -WALL_D + 0.17));
  // the two halls beside the ticket office
  for (const [a, b] of [DOORS[1], DOORS[2]]) {
    for (const u of [a + 3, b - 3]) { turned(u, WALL_D + 0.15, [[0.22, 0.35], [0.22, 0.6], [0.12, 0.7], [0.1, 4.6], [0.24, 5.05]], 10, IRON); collision.addCircle(px(F, u, WALL_D + 0.15), pz(F, u, WALL_D + 0.15), 0.16, 5); }
    for (const f of [N, S]) { const o = f === N ? -BACK + 0.45 : BACK - 0.35; panel(f, a + 2, b - 2, 3.35, 4.95, o, BOARD, DARK); }
    box(a + 1.9, b - 1.9, 3.25, 5.05, BACK - 0.44, BACK - 0.36, PLAIN, DARK);
    // rails to queue between
    for (const u of [a + 1.7, a + 3.4, b - 3.4, b - 1.7]) { for (const y of [0.55, 1.02]) bar([u, TOP + y, 8.4], [u, TOP + y, 11], 0.025, GREY); for (const d of [8.4, 9.7, 11]) bar([u, TOP, d], [u, TOP + 1.02, d], 0.03, GREY); solid(u - 0.05, u + 0.05, 8.4, 11, TOP + 1.05); }
    for (const d of [6.6, 10]) box((a + b) / 2 - 0.9, (a + b) / 2 + 0.9, 5.25, 5.33, d - 0.12, d + 0.12, GLOW, LAMP);
  }

  // ---------- the clock gable ----------
  {
    const a = MID - 6.2, b = MID + 6.2, d0 = 4.25, d1 = 5.05;
    box(a, b, EAVES, 7.3, d0, d1, WALL, WHITE); box(a - 0.18, b + 0.18, 7.3, 7.52, d0 - 0.2, d1 + 0.1, PLAIN, TRIM);
    for (const u of [a + 1.7, MID - 3.4, MID + 3.4, b - 1.7]) panel(N, u - 0.85, u + 0.85, 6.55, 7.1, -d0 + 0.05, PLAIN, GREY);
    for (const [q, r] of [[a, MID - 2.5], [MID + 2.5, b]]) {
      for (const u of [q + 0.45, r - 0.45]) box(u - 0.45, u + 0.45, 7.52, 8.6, d0, d1, WALL, WHITE);
      box(q + 0.9, r - 0.9, 7.52, 7.72, d0 + 0.15, d1 - 0.15); box(q + 0.9, r - 0.9, 8.35, 8.6, d0 + 0.1, d1 - 0.1);
      for (let i = 0; i < 7; i++) { const u = q + 1.13 + (i * (r - q - 2.26)) / 6; turned(u, (d0 + d1) / 2, [[0.07, 7.72], [0.12, 7.95], [0.06, 8.2], [0.09, 8.35]], 6, WHITE); }
      box(q - 0.12, r + 0.12, 8.6, 8.76, d0 - 0.14, d1 + 0.1, PLAIN, TRIM);
    }
    urn(a + 0.45, 4.65, 8.76); urn(b - 0.45, 4.65, 8.76);
    const R = 2.35, y = 9.3;
    box(MID - 2.6, MID + 2.6, 7.52, y, d0 - 0.12, d1, WALL, WHITE);
    for (const s of [-1, 1]) { box(MID + s * 2.35 - 0.35, MID + s * 2.35 + 0.35, 7.52, y - 0.3, d0 - 0.26, d0, WALL, WHITE); box(MID + s * 2.35 - 0.5, MID + s * 2.35 + 0.5, y - 0.3, y, d0 - 0.4, d1, PLAIN, TRIM); }
    for (const [f, o] of [[N, -d0 + 0.12], [S, d1]] as const) quad(arc(f, MID, y, R + 0.3, o), [f.dx, 0, f.dz], WALL, WHITE, arc(f, 0, 0, 2.6, 0).map((_, i) => i * 0.4), arc(f, 0, y, 2.6, 0).map((q) => q[1]));
    hood(N, MID, y, R, 0.5, -d0 + 0.12, 0.34, 17);
    { const g = arc(N, MID, y, R + 0.5, -d0 + 0.12, 18), h = arc(N, MID, y, R + 0.5, -d1, 18); for (let i = 0; i < 18; i++) { const t = ((i + 0.5) / 18) * Math.PI; quad([g[i], g[i + 1], h[i + 1], h[i]], D(-Math.cos(t), Math.sin(t), 0), PLAIN, WHITE, O4, O4); } }
    // plaster garlands over the clock
    for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { const t = i / 5; disc(N, MID + s * (0.35 + t * 1.25), 10.55 - Math.sin(t * Math.PI) * 0.32 - t * 0.25, 0.13, -d0 + 0.2, TRIM); }
    box(MID - 0.16, MID + 0.16, 10.5, 11.95, d0 - 0.4, d0 - 0.1, PLAIN, TRIM);
    dial(N, MID, 8.95, 0.72, -d0 + 0.2, -1);
    bar([MID, 11.8, 4.7], [MID, 16, 4.7], 0.035, GREY);
    solid(a, b, d0, d1, 8.7, EAVES); solid(MID - 2.7, MID + 2.7, d0 - 0.2, d1, 12, EAVES);
  }

  // ---------- the canopy over the pavement ----------
  {
    const a = 18.4, b = 67, n = 9, w = (b - a) / n, M = 10, low = (t: number) => 4.02 + 0.52 * Math.sin(Math.PI * t);
    for (let i = 0; i < n * M; i++) {
      const u0 = a + (i / M) * w, u1 = a + ((i + 1) / M) * w, l0 = low((i % M) / M), l1 = low(((i % M) + 1) / M);
      quad([P(u0, l0, 0), P(u1, l1, 0), P(u1, 6.2, 0), P(u0, 6.2, 0)], D(0, 0, -1), PLANK, WHITE, [u0, u1, u1, u0], [l0, l1, 6.2, 6.2]);
      quad([P(u0, l0, -0.06), P(u1, l1, -0.06), P(u1, l1 + 0.1, -0.06), P(u0, l0 + 0.1, -0.06)], D(0, 0, -1), PLAIN, IRON, O4, O4);
    }
    box(a, b, 6.2, 6.32, -0.16, 0.1, PLAIN, GREY); box(a, b, 5.62, 5.68, -0.05, 0, PLAIN, GREY);
    quad([P(a, 6.3, 0), P(b, 6.3, 0), P(b, 6.42, 4.5), P(a, 6.42, 4.5)], [0, 1, 0], TILE, ROOF, [a, b, b, a], [0, 0, 4.5, 4.5]);
    flat(a, b, 0, WALL_D, 5.55, SHEET, TIN, -1);
    for (const u of [a, b]) quad([P(u, 4.1, 0), P(u, 5.3, WALL_D), P(u, 6.4, WALL_D), P(u, 6.25, 0)], D(u === a ? -1 : 1, 0, 0), PLANK, WHITE, [0, 4.6, 4.6, 0], [4, 5, 6.4, 6.2]);
    solid(a, b, -0.1, WALL_D, 6.35, 5.5);
    for (let i = 0; i <= n; i++) {
      // iron brackets
      const u = Math.min(b - 0.15, Math.max(a + 0.15, a + i * w));
      const q = (t: number): V3 => [u, 3 + Math.sin((t * Math.PI) / 2) * 2.2, WALL_D - 0.05 - (1 - Math.cos((t * Math.PI) / 2)) * 4.3];
      for (let k = 0; k < 5; k++) bar(q(k / 5), q((k + 1) / 5), 0.05);
      bar([u, 5.42, WALL_D], [u, 5.42, 0.1], 0.06); bar([u, 3, WALL_D - 0.05], [u, 5.4, WALL_D - 0.05], 0.05); bar([u, 5.4, 3], [u, 4.62, 3.5], 0.03);
      if (i < n) box(u + w / 2 - 0.8, u + w / 2 + 0.8, 5.36, 5.44, 2.2, 2.44, GLOW, LAMP);
    }
    // trains due, over the ticket office
    for (let i = 0; i < 5; i++) box(MID - 5.2 + i * 2.2, MID - 3.6 + i * 2.2, 5.74, 6.12, -0.05, 0, PLAIN, i === 2 ? C(0xd9d7cc) : IRON);
    const O = frame(0, 0, -L.ux, -L.uz, -L.dx, -L.dz);
    for (const [t, h, u] of [['කොටුව දුම්රිය ස්ථානය', 1.42, MID], ['FORT RAILWAY STATION', 1.02, 59], ['கோட்டை புகையிரத நிலையம்', 1.12, 26.4]] as const) {
      group.add(lettering(t, h, 0x263334, O, -u, 5.12, 0.03));
    }
  }
  // the pavement in front
  box(-0.5, LONG + 0.5, 0, 0.15, 0.4, WALL_D, FLOOR, TILES); solid(-0.5, LONG + 0.5, 0.4, WALL_D, 0.15);

  // ---------- an arched tower at each end ----------
  for (const m of TOWERS) {
    const a = m - 3.5, b = m + 3.5, d0 = 1.2, H = 9.2, r = 1.35;
    archWall(N, a, b, 0, H, -d0, m, 2.55, 5.55, 0.45);
    archWall(N, m - 2.55, m + 2.55, 0, 8.15, -d0 - 0.45, m, r, 3.55, 3.4);
    panel(S, a, b, EAVES, H, 5.6, WALL, WHITE); panel(W, d0, 5.6, 0, H, -a, WALL, WHITE); panel(E, d0, 5.6, 0, H, b, WALL, WHITE);
    flat(m - r, m + r, d0 + 0.45, WALL_D + 0.3, 5.2, PLAIN, WHITE, -1);
    hood(N, m, 5.55, 2.55, 0.38, -d0, 0.2, 21); hood(N, m, 3.55, r, 0.36, -d0 - 0.45, 0.14);
    for (const s of [-1, 1]) {
      const u = m + s * 3;
      box(u - 0.5, u + 0.5, 0, H, d0 - 0.18, d0, WALL, WHITE); box(u - 0.6, u + 0.6, 0, 0.9, d0 - 0.28, d0, PLAIN, GREY); box(u - 0.62, u + 0.62, 5.3, 5.62, d0 - 0.32, d0, PLAIN, TRIM); box(u - 0.3, u + 0.3, 4.6, 5, d0 - 0.24, d0, PLAIN, GREY);
      const v = m + s * 1.72; box(v - 0.32, v + 0.32, 0, 3.4, d0 + 0.3, d0 + 0.45, WALL, WHITE); box(v - 0.4, v + 0.4, 3.4, 3.6, d0 + 0.22, d0 + 0.45, PLAIN, TRIM);
    }
    // a little shrine of plaster above the way in
    box(m - 0.32, m + 0.32, 5.6, 6.9, d0 + 0.32, d0 + 0.45, PLAIN, GREY); box(m - 0.5, m + 0.5, 5.4, 5.6, d0 + 0.2, d0 + 0.45, PLAIN, TRIM); box(m - 0.45, m + 0.45, 6.9, 7.05, d0 + 0.22, d0 + 0.45, PLAIN, TRIM); box(m - 0.2, m + 0.2, 4.75, 5.3, d0 + 0.22, d0 + 0.45, PLAIN, TRIM);
    box(m - 0.22, m + 0.22, 7.95, 8.75, d0 - 0.26, d0, PLAIN, TRIM);
    box(a - 0.12, b + 0.12, H, H + 0.14, d0 - 0.2, 5.7, PLAIN, GREY); box(a - 0.3, b + 0.3, H + 0.14, H + 0.36, d0 - 0.42, 5.85, PLAIN, TRIM);
    const y = H + 0.36;
    for (const u of [a + 0.6, b - 0.6]) { box(u - 0.6, u + 0.6, y, y + 1.15, d0, d0 + 0.9, WALL, WHITE); panel(N, u - 0.3, u + 0.3, y + 0.25, y + 0.9, -d0 + 0.04, PLAIN, GREY); urn(u, d0 + 0.45, y + 1.33); }
    box(a + 1.2, b - 1.2, y, y + 0.22, d0 + 0.15, d0 + 0.7); box(a + 1.2, b - 1.2, y + 0.92, y + 1.15, d0 + 0.1, d0 + 0.75);
    for (let i = 0; i < 11; i++) turned(a + 1.5 + i * 0.4, d0 + 0.42, [[0.08, y + 0.22], [0.13, y + 0.48], [0.07, y + 0.74], [0.1, y + 0.92]], 6, WHITE);
    box(a - 0.12, b + 0.12, y + 1.15, y + 1.33, d0 - 0.14, d0 + 1, PLAIN, TRIM);
    solid(a, m - r, d0 - 0.15, WALL_D, 10.6); solid(m + r, b, d0 - 0.15, WALL_D, 10.6); solid(m - r, m + r, d0 - 0.15, WALL_D, 10.6, 4.9); solid(a, b, WALL_D, 5.7, 9.5, EAVES);
    box(m - 0.6, m + 0.6, 4.6, 4.68, 3, 3.25, GLOW, LAMP);
  }
  // the low ends, with a tiled porch and striped awnings
  for (const [a, b] of [[0, 10.4], [75, LONG]]) {
    slope(a - 0.4, b, 2.2, 3.75, WALL_D, 4.75, false); box(a - 0.4, b, 3.55, 3.75, 2.1, 2.25, PLAIN, TRIM); solid(a - 0.4, b, 2.1, WALL_D, 4.4, 3.5);
    for (let i = 0; i <= 3; i++) { const u = a + 0.25 + (i * (b - a - 0.6)) / 3; box(u - 0.09, u + 0.09, 0.15, 3.6, 2.2, 2.38, PLAIN, TRIM); collision.addCircle(px(F, u, 2.3), pz(F, u, 2.3), 0.13, 3.6); }
    for (let i = 0; i < 3; i++) window(a + 1.9 + i * 3.3, 2, 1.1, 2.75, i === 1 ? SHOP : PLAIN);
    for (let i = 0; i < 26; i++) { const u = a + ((b - a) * i) / 26, v = a + ((b - a) * (i + 1)) / 26; quad([P(u, 3.6, 2.15), P(v, 3.6, 2.15), P(v, 3.05, 0.75), P(u, 3.05, 0.75)], D(0, 1, -0.4), PLAIN, i % 2 ? TRIM : C(0xa53b32), O4, O4); }
  }

  // ---------- platforms ----------
  const slab = (u0: number, u1: number, d0: number, d1: number) => { box(u0, u1, 0, TOP, d0, d1, PLAIN, CONCRETE, FLOOR); solid(u0, u1, d0, d1, TOP); };
  slab(WEST, 0, 14.4, EDGE); slab(0, LONG, BACK, EDGE); slab(LONG, EAST, 15.3, EDGE);
  for (const [a, b] of ISLANDS) slab(WEST, EAST, a, b);
  for (const [d, s] of [[EDGE, -1], [ISLANDS[0][0], 1], [ISLANDS[0][1], -1], [ISLANDS[1][0], 1], [ISLANDS[1][1], -1]]) { flat(WEST, EAST, d + s * 0.62, d + s * 0.44, TOP + 0.008, PLAIN, YELLOW); flat(WEST, EAST, d + s * 0.3, d, TOP + 0.008, PLAIN, TRIM); }
  for (const [a, b] of [[15.6, EDGE - 0.7], ...ISLANDS.map(([p, q]) => [p + 0.6, q - 0.6])]) for (const [e, s] of [[WEST, -1], [EAST, 1]]) for (let k = 0; k < 3; k++) {
    const p = e + s * k * 0.48, q = p + s * 0.48, h = TOP - 0.24 * (k + 1);
    box(Math.min(p, q), Math.max(p, q), 0, h, a, b, PLAIN, CONCRETE); solid(Math.min(p, q), Math.max(p, q), a, b, h);
  }

  // ---------- the train shed ----------
  const A = -4, B = 99, V1 = 30.3, V2 = 44, POSTS = [-3, 10, 23, 33.2, 48, 61, 74, 87, 98], R1 = 21.4, R2 = 37.15;
  slope(A, B, 12.3, 8.8, R1, 11.5); slope(A, B, V1, 8.4, R1, 11.5); slope(A, B, V1, 8.4, R2, 11); slope(A, B, V2, 8.4, R2, 11); slope(A, B, 50, 7.5, V2, 8.4);
  box(A, B, 8.42, 8.82, 12.3, 12.42, PLAIN, GREY);
  for (const d of [R1, R2]) box(A, B, (d === R1 ? 11.5 : 11) - 0.06, (d === R1 ? 11.5 : 11) + 0.1, d - 0.18, d + 0.18, PLAIN, C(0x5d514a));
  for (const d of [V1, V2]) box(A, B, 8.05, 8.32, d - 0.17, d + 0.17, PLAIN, IRON);
  box(A, B, 7.1, 7.48, 49.95, 50.05, PLANK, WHITE);
  for (const [f, o] of [[W, -A], [E, B]] as const) for (const [p, r, q, y0, y1] of [[12.3, R1, V1, 8.6, 11.4], [V1, R2, V2, 8.3, 10.9]]) quad([at(f, p, y0 - 0.2, o), at(f, q, 8.15, o), at(f, r, y1, o)], [f.dx, 0, f.dz], PLANK, TIN, [p, q, r], [8, 8, 11]);
  for (let i = 0; i <= 16; i++) {
    const u = A + 0.3 + (i * (B - A - 0.6)) / 16;
    for (const [p, r, q, e0, e1, top] of [[12.6, R1, V1, 8.6, 8.25, 11.35], [V1, R2, V2, 8.25, 8.25, 10.85]]) {
      const y = 8.15, h = (d: number) => (d < r ? e0 + ((top - e0) * (d - p)) / (r - p) : e1 + ((top - e1) * (q - d)) / (q - r));
      bar([u, y, p], [u, y, q], 0.06); bar([u, e0 - 0.08, p], [u, top - 0.08, r], 0.06); bar([u, top - 0.08, r], [u, e1 - 0.08, q], 0.06); bar([u, y, r], [u, top - 0.1, r], 0.045);
      for (const s of [-1, 1]) { const m = r + (s * (q - p)) / 4; bar([u, y, m], [u, h(m) - 0.1, m], 0.04); bar([u, y, m], [u, top - 0.2, r], 0.035); bar([u, y, m], [u, h(m + (s * (q - p)) / 8) - 0.1, m + (s * (q - p)) / 8], 0.035); }
    }
    bar([u, 7.35, 50], [u, 8.2, V2], 0.05); bar([u, 6.6, V2], [u, 7.7, 47.6], 0.045);
    if (i % 2 === 0) for (const d of [18, 23, 28.6, 32, 41.5, 46.4]) { bar([u, 8.1, d], [u, 6.75, d], 0.018, DARK); box(u - 0.65, u + 0.65, 6.62, 6.74, d - 0.1, d + 0.1, GLOW, LAMP); }
  }
  for (const u of POSTS) for (const d of [V1, V2]) {
    turned(u, d, [[0.42, TOP], [0.42, TOP + 0.45], [0.27, TOP + 0.6], [0.24, TOP + 1.6], [0.19, TOP + 1.7], [0.16, 6.5], [0.3, 6.75], [0.34, 7], [0.2, 7.05], [0.2, 8.1]], 12, IRON);
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { bar([u + x * 0.2, 6.9, d + y * 0.2], [u + x * 0.75, 7.75, d + y * 0.75], 0.05); bar([u + x * 0.75, 7.75, d + y * 0.75], [u + x * 1.6, 8.12, d + y * 1.6], 0.05); }
    collision.addCircle(px(F, u, d), pz(F, u, d), 0.34, 8);
  }

  // ---------- the footbridge between the platforms ----------
  {
    const u0 = 34.8, u1 = 37.2, Y = 5.2, n = 17, tread = 0.46, rise = (Y - TOP) / n, runs: [number, number][] = [[14.6, 16.4], [29.4, 31.2], [43.1, 44.9]], end = u1 + n * tread;
    box(u0, u1, Y - 0.25, Y, 14.6, 44.9, PLANK, IRON, FLOOR); solid(u0, u1, 14.6, 44.9, Y, Y - 0.25);
    const rail = (a: V3, b: V3, h0 = 0) => {
      const l = Math.hypot(b[0] - a[0], b[2] - a[2]), k = Math.max(1, Math.round(l / 1.6)), mix = (t: number, y: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + y, a[2] + (b[2] - a[2]) * t];
      for (const y of [0.4, 0.72, 1.06]) bar(mix(0, y), mix(1, y), 0.025); for (let i = 0; i <= k; i++) bar(mix(i / k, h0), mix(i / k, 1.06), 0.03);
      for (let i = 0; i < k; i++) { const p = mix(i / k, 0), q = mix((i + 1) / k, 0); solid(Math.min(p[0], q[0]) - 0.03, Math.max(p[0], q[0]) + 0.03, Math.min(p[2], q[2]) - 0.03, Math.max(p[2], q[2]) + 0.03, Math.max(p[1], q[1]) + 1, Math.min(p[1], q[1]) - 0.3); }
    };
    rail([u0, Y, 14.6], [u0, Y, 44.9]); rail([u0, Y, 14.6], [u1, Y, 14.6]); rail([u0, Y, 44.9], [u1, Y, 44.9]);
    runs.forEach(([a, b], i) => {
      if (runs[i + 1]) rail([u1, Y, b], [u1, Y, runs[i + 1][0]]);
      for (let k = 0; k < n; k++) { const p = u1 + k * tread, y = Y - k * rise; if (!k) continue; box(p - tread, p, y - 0.34, y, a, b, PLAIN, CONCRETE); solid(p - tread, p, a, b, y, Math.max(TOP, y - 0.4)); }
      for (const d of [a, b]) { rail([u1, Y, d], [end - tread, TOP + rise, d]); bar([u1, Y - 0.3, d], [end - tread, TOP, d], 0.09); for (const u of [u0 + 0.1, u1]) bar([u, TOP, d], [u, Y - 0.2, d], 0.08); }
      for (const u of [u0 + 0.1, u1]) for (const d of [a, b]) collision.addCircle(px(F, u, d), pz(F, u, d), 0.1, Y - 0.3);
    });
  }

  // ---------- the square ----------
  box(-11, 71, 0, 0.12, -24, -4.9, PAVE, C(0xa39a8d)); solid(-11, 71, -24, -4.9, 0.12);
  {
    // Henry Steel Olcott on his plinth
    const u = MID, d = -13;
    box(u - 2.6, u + 2.6, 0.12, 0.32, d - 2.6, d + 2.6, STONE, GREEN); box(u - 1.1, u + 1.1, 0.32, 0.62, d - 1.1, d + 1.1); box(u - 0.75, u + 0.75, 0.62, 2.5, d - 0.75, d + 0.75, WALL, TRIM); box(u - 0.92, u + 0.92, 2.5, 2.7, d - 0.92, d + 0.92, PLAIN, TRIM);
    panel(N, u - 0.5, u + 0.5, 1.2, 2, -d + 0.78, PLAIN, C(0x7d5b26));
    const y = 2.7;
    turned(u, d, [[0.34, y], [0.36, y + 0.1], [0.29, y + 0.8], [0.27, y + 1.15], [0.31, y + 1.5], [0.27, y + 1.68], [0.1, y + 1.78], [0.09, y + 1.86]], 14, BRONZE);
    turned(u, d, [[0.06, y + 1.83], [0.13, y + 1.92], [0.15, y + 2.06], [0.13, y + 2.18], [0.07, y + 2.25], [0, y + 2.27]], 12, BRONZE);
    turned(u, d - 0.1, [[0, y + 1.6], [0.1, y + 1.74], [0.12, y + 1.93], [0.08, y + 1.98]], 8, BRONZE);
    for (const s of [-1, 1]) { turned(u + s * 0.34, d - 0.03, [[0.05, y + 0.98], [0.12, y + 1], [0.1, y + 1.3], [0.11, y + 1.52], [0.06, y + 1.63], [0, y + 1.66]], 10, BRONZE); bar([u + s * 0.4, y + 1.08, d - 0.05], [u + s * 0.22, y + 1, d - 0.36], 0.06, BRONZE); }
    solid(u - 1.1, u + 1.1, d - 1.1, d + 1.1, 4.9); solid(u - 2.6, u + 2.6, d - 2.6, d + 2.6, 0.32);
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { turned(u + a * 2.3, d + b * 2.3, [[0.36, 0.32], [0.45, 0.65], [0.5, 0.8], [0, 0.8]], 16, TRIM); turned(u + a * 2.3, d + b * 2.3, [[0.36, 0.8], [0.5, 0.95], [0.55, 1.12], [0.5, 1.3], [0.34, 1.44], [0.14, 1.51], [0, 1.52]], 16, C(0x5d7a42)); }
    // lamps with four globes
    for (const [a, b] of [[4, -9.5], [23, -9.5], [62, -9.5], [23, -21], [62, -21]]) {
      turned(a, b, [[0.2, 0.12], [0.2, 0.5], [0.08, 0.6], [0.06, 5.2]], 8, GREY); collision.addCircle(px(F, a, b), pz(F, a, b), 0.2, 5.4);
      for (const [x, z] of [[0.55, 0], [-0.55, 0], [0, 0.55], [0, -0.55]]) { bar([a, 4.7, b], [a + x, 4.95, b + z], 0.025, GREY); turned(a + x, b + z, [[0, 4.95], [0.2, 5.05], [0.27, 5.22], [0.2, 5.4], [0, 5.49]], 10, C(0xf4f1e6), GLOW); }
    }
    // pavement sellers under umbrellas
    const cloth = [0xc8102e, 0x2b6cb0, 0xe8b81e, 0x3e7a52, 0xe58e1a, 0x7a4f9a, 0xf1ede0];
    [[2, -16], [6.5, -19.5], [11.5, -15.5], [16, -19], [20, -15.5], [51, -20], [55.5, -16.5], [66, -16]].forEach(([a, b], i) => {
      const [x, , z] = P(a, 0, b), n = 10;
      bar([a, 0.12, b], [a, 2.75, b], 0.03, GREY);
      for (let k = 0; k < n; k++) { const p = (k / n) * Math.PI * 2, q = ((k + 1) / n) * Math.PI * 2, c = C(cloth[(i + (k % 2) * 3) % 7]); quad([[x, 2.75, z], [x + Math.sin(p) * 1.45, 2.1, z + Math.cos(p) * 1.45], [x + Math.sin(q) * 1.45, 2.1, z + Math.cos(q) * 1.45]], [Math.sin((p + q) / 2) * 0.4, 0.9, Math.cos((p + q) / 2) * 0.4], PLAIN, c, [0, 0, 0], [0, 0, 0]); }
      box(a - 0.95, a + 0.95, 0.75, 0.82, b - 0.5, b + 0.5, PLAIN, WOOD); for (const [s, t] of [[-0.85, -0.4], [0.85, -0.4], [-0.85, 0.4], [0.85, 0.4]]) bar([a + s, 0.12, b + t], [a + s, 0.76, b + t], 0.03, WOOD);
      for (let k = 0; k < 12; k++) box(a - 0.86 + (k % 6) * 0.29, a - 0.62 + (k % 6) * 0.29, 0.82, 0.92 + ((k * 5 + i) % 4) * 0.05, b - 0.42 + Math.floor(k / 6) * 0.45, b - 0.06 + Math.floor(k / 6) * 0.45, PLAIN, C(cloth[(k * 3 + i) % 7]));
      solid(a - 0.95, a + 0.95, b - 0.5, b + 0.5, 0.9);
      const q = i % 2 ? 1 : -1;
      spots.push({ x: px(F, a, b + q * 0.95), z: pz(F, a, b + q * 0.95), y: 0.12, h: Math.atan2(-q * L.dx, -q * L.dz) }, { x: px(F, a + 0.5, b - q * 1.05), z: pz(F, a + 0.5, b - q * 1.05), y: 0.12, h: Math.atan2(q * L.dx, q * L.dz) });
    });
    // railings along Olcott Mawatha, open in the middle and at the ends
    for (const [a, b] of [[-6, 32], [52, 66]]) { for (const y of [0.55, 1]) bar([a, y, -23.6], [b, y, -23.6], 0.03, GREY); for (let k = a; k <= b; k += 1.9) bar([k, 0.12, -23.6], [k, 1, -23.6], 0.035, GREY); solid(a, b, -23.65, -23.55, 1.05); }
  }

  // ---------- benches, kiosks, clocks and name boards ----------
  {
    const { merge } = partKit, parts: THREE.BufferGeometry[] = [], IN = Math.atan2(L.dx, L.dz), OUT = IN + Math.PI;
    const put = (g: THREE.BufferGeometry[], u: number, d: number, h: number, y = TOP) => { const m = spotAt(...P(u, y, d), h); parts.push(...g.map((q) => q.applyMatrix4(m))); };
    const seat = (u: number, d: number, h: number) => { put(bench(), u, d, h); for (const s of [0.45, -0.45]) spots.push({ x: px(F, u + s, d), z: pz(F, u + s, d), y: TOP, h, sit: true }); };
    for (const u of [5, 9, 20, 24, 47.5, 61, 65, 79, 83]) seat(u, 13.1, IN);
    for (const u of [2, 16, 54, 67.5, 80.5, 93]) for (const [a, b] of ISLANDS) { const d = a === ISLANDS[0][0] ? V1 : V2; seat(u, d - 0.5, OUT); if (b) seat(u, d + 0.5, IN); }
    for (const [u, d, h, c] of [[88, 16.4, IN, 0x3e7a52], [-6, 15.6, IN, 0x2b5f8c], [28.5, V1, OUT, 0xb3201e], [70.8, V2, IN, 0x3e7a52]]) { put(kiosk(c), u, d, h); solid(u - 1.3, u + 1.3, d - 0.7, d + 0.7, TOP + 2.35); }
    for (const [u, d] of [[21, 20.5], [57, 20.5], [30, 28.6], [64, 32], [64, 41.6]]) { put(hangingClock(), u, d, Math.atan2(L.ux, L.uz), 6.15); bar([u, 7, d], [u, 8.15, d], 0.02, DARK); }
    // people waiting behind the yellow line
    let r = 0.37;
    for (const [d, h] of [[EDGE - 1.7, IN], [ISLANDS[0][0] + 1.2, OUT], [ISLANDS[0][1] - 1.2, IN], [ISLANDS[1][0] + 1.4, OUT]]) for (let u = -2; u < 104; u += 5) { r = (r * 7.13 + 0.271) % 1; const a = u + r * 3.6, b = d + (h === IN ? -1 : 1) * r * 0.9; spots.push({ x: px(F, a, b), z: pz(F, a, b), y: TOP, h }); }
    for (const u of [38.4, 40.6, 45.4, 47.2, 29.6, 55]) spots.push({ x: px(F, u, 3.4), z: pz(F, u, 3.4), y: 0.15, h: IN });
    for (const [a, b] of [...ISLANDS, [17, EDGE - 1]]) for (const u of [WEST + 3, EAST - 3]) {
      const d = (a + b) / 2, h = Math.atan2(L.ux, L.uz);
      group.add(sign('COLOMBO FORT', 3, 0.75, spotAt(...P(u, TOP + 2.2, d), h)));
      for (const s of [-1.35, 1.35]) { bar([u, TOP, d + s], [u, TOP + 1.85, d + s], 0.05); collision.addCircle(px(F, u, d + s), pz(F, u, d + s), 0.08, 3); }
    }
    [[21, '1'], [28.7, '2'], [32, '3'], [41.6, '4']].forEach(([d, t]) => { for (const u of [15, 68]) { group.add(sign(t as string, 0.75, 0.62, spotAt(...P(u, 6, d as number), Math.atan2(L.ux, L.uz)), { back: '#274b8a', ink: '#ffffff' })); bar([u, 6.3, d as number], [u, 8.15, d as number], 0.02, DARK); } });
    for (const m of TOWERS) group.add(sign('COLOMBO FORT', 1.9, 0.5, spotAt(...P(m, 3.85, 1.75), OUT)));
    const g = merge(parts), m = new THREE.Mesh(g, vehicleMaterial());
    g.computeBoundingSphere(); dropAfterUpload(g);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  }

  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = uNight;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aFin; varying vec3 vFin;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFin = aFin;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vFin; uniform float uNight; vec3 gGlow;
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
        vec3 c = diffuseColor.rgb, lit = c * vec3(1.0, 0.84, 0.62);
        gGlow = lit * 0.09 * uNight;
        if (fin == ${WALL}) {
          // old limewash: damp marks running down, dirt near the ground
          c *= 1.0 - 0.13 * smoothstep(0.45, 0.95, fn(vec2(p.x * 2.6, p.y * 0.35))) - 0.08 * fn(p * 0.8) - 0.12 * (1.0 - smoothstep(0.0, 1.4, p.y));
          gGlow = lit * 0.2 * uNight;
        } else if (fin == ${TILE}) {
          float row = ln(p.y, 0.36, 0.035, w.y), rib = ln(p.x, 0.24, 0.03, w.x);
          float patchy = fn(p * vec2(0.22, 0.5)), one = fh(floor(p / vec2(0.24, 0.36)));
          c *= (0.78 + 0.5 * patchy) * (1.0 + 0.28 * near * (one - 0.5)); c = mix(c, c * vec3(1.28, 0.9, 0.74), 0.5 * fn(p * vec2(0.09, 0.3) + 7.0));
          c *= 1.0 - 0.5 * row - 0.22 * rib; gGlow *= 0.15;
        } else if (fin == ${PLANK}) {
          c *= 1.0 - 0.3 * ln(p.x, 0.2, 0.008, w.x) - 0.1 * near * fh(vec2(floor(p.x / 0.2), 3.0)) - 0.12 * fn(vec2(p.x * 1.3, p.y * 0.8)); gGlow = lit * 0.2 * uNight;
        } else if (fin == ${STONE}) {
          c *= 0.9 + 0.3 * near * (fh(floor(p / 0.03)) - 0.4); c *= 1.0 - 0.3 * max(ln(p.x, 1.2, 0.008, w.x), ln(p.y, 0.95, 0.008, w.y)); gGlow = lit * 0.2 * uNight;
        } else if (fin == ${FLOOR}) {
          float seam = max(ln(p.x, 0.5, 0.008, w.x), ln(p.y, 0.5, 0.008, w.y));
          c *= (0.86 + 0.2 * fn(p * 0.7)) * (1.0 + 0.1 * near * (fh(floor(p / 0.5)) - 0.5)) * (1.0 - 0.3 * seam); gGlow = lit * 0.42 * uNight;
        } else if (fin == ${SHEET}) {
          // from below: ribs, battens, and here and there a clear sheet that lets the sky in
          float clear = step(0.72, fract(p.x / 12.9 + 0.36)) * step(1.6, p.y) * step(p.y, 5.6);
          c *= (0.62 + 0.25 * fn(p * vec2(0.4, 0.9))) * (1.0 - 0.3 * ln(p.x, 0.3, 0.05, w.x)) * (1.0 - 0.45 * ln(p.y, 1.1, 0.05, w.y));
          float bars = 1.0 - 0.6 * max(ln(p.x, 0.9, 0.03, w.x), ln(p.y, 1.1, 0.05, w.y));
          gGlow = mix(lit * 0.36 * uNight, vec3(0.62, 0.68, 0.72) * bars * (1.0 - uNight), clear);
        } else if (fin == ${PAVE}) {
          vec2 q = vec2(p.x + 0.12 * mod(floor(p.y / 0.12), 2.0), p.y);
          c *= (0.82 + 0.3 * fn(p * 0.35)) * (1.0 + 0.2 * near * (fh(floor(q / vec2(0.24, 0.12))) - 0.5)) * (1.0 - 0.25 * near * max(ln(q.x, 0.24, 0.006, w.x), ln(p.y, 0.12, 0.006, w.y)));
          c = mix(c, c * vec3(1.05, 0.72, 0.6), 0.55 * max(ln(p.x, 6.0, 0.24, w.x), ln(p.y, 6.0, 0.24, w.y)));
        } else if (fin == ${GLOW}) gGlow = c * mix(0.12, 0.95, uNight);
        else if (fin == ${BOARD}) {
          // rows of amber letters
          float row = floor(p.y / 0.2), y = fract(p.y / 0.2), ch = step(0.28, fh(vec2(floor(p.x / 0.09), row))) * step(0.15, fract(p.x / 0.09)) * step(0.25, y) * step(y, 0.8) * step(0.25, fract(p.x / 1.7));
          float dots = mix(0.32, ch * (0.55 + 0.45 * fh(floor(p / vec2(0.022, 0.028)))), near);
          c = vec3(0.012, 0.016, 0.02); gGlow = mix(vec3(1.0, 0.62, 0.12), vec3(0.35, 0.9, 0.45), step(0.82, fh(vec2(row, 9.0)))) * dots * 0.7;
        } else if (fin == ${SHOP}) {
          float shelf = ln(p.y, 0.42, 0.03, w.y); vec2 q = floor(p / vec2(0.16, 0.42)); float a = fh(q), gap = step(0.12, fract(p.x / 0.16)) * step(fract(p.y / 0.42), 0.55 + 0.3 * fh(q + 5.0));
          vec3 goods = mix(vec3(0.55, 0.12, 0.08), mix(vec3(0.75, 0.55, 0.15), vec3(0.1, 0.25, 0.42), step(0.66, a)), step(0.33, a)) * (0.5 + 0.7 * fh(q + 2.0));
          c = mix(vec3(0.03, 0.028, 0.025), mix(vec3(0.16, 0.11, 0.09), goods, gap * near), 0.9); c = mix(c, vec3(0.22, 0.15, 0.1), shelf); gGlow = c * vec3(1.0, 0.85, 0.65) * uNight * 1.1;
        }
        diffuseColor.rgb = c;
      }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += gGlow;');
  };
  mat.customProgramCacheKey = () => 'fort-station';
  addLampLight(mat);
  for (const b of [main, thin]) {
    const m = new THREE.Mesh(b.build(), mat);
    m.castShadow = b === main;
    m.receiveShadow = true;
    group.add(m);
  }
  group.position.set(F.ox, 0, F.oz);
  // some sitting, some standing, wherever there are only enough people for a few of them
  spots.forEach((s, i) => { const j = (i * 37 + 11) % spots.length; spots[i] = spots[j]; spots[j] = s; });
  return { group, spots, update(night: number) { uNight.value = night; } };
}
