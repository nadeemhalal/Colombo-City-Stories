import * as THREE from 'three';
import type { CityData } from '../types';
import type { Collision } from './collision';
import { addLampLight } from './lamplight';
import { box, frame, px, pz, rectOf, solidBuilder } from './towerKit';

// The Town Hall opposite Viharamahadevi Park: the mapped building, painted white, with the porch on tall columns
// and the dome that the map doesn't have. Their sizes are judged by eye.

/** the front door: u runs along the front, d inwards */
// (true unit vectors: rounded ones make everybody inside creep towards the door)
const A = Math.atan2(0.785, 0.619);
export const TOWN_HALL = frame(2291.8, 2118.25, -Math.sin(A), -Math.cos(A), Math.cos(A), -Math.sin(A));
const NAME = 'Town Hall, Colombo', ROOF = 21;

/** Call before the buildings are built. */
export function prepareTownHall(city: CityData) {
  const F = TOWN_HALL, b = city.buildings.find((q) => q.n === NAME);
  if (!b) return;
  b.hotel = true; // no shops along it
  b.s = 2; b.paint = 0xf1efe8;
  // the porch is a little house of its own on the map
  for (const q of city.buildings) {
    if (q === b || !q.p.length || q.p.length > 24 || Math.hypot(q.p[0] - F.ox, q.p[1] - F.oz) > 30) continue;
    const n = q.p.length / 2, x = q.p.reduce((a, v, i) => a + (i % 2 ? 0 : v), 0) / n - F.ox, z = q.p.reduce((a, v, i) => a + (i % 2 ? v : 0), 0) / n - F.oz;
    const u = x * F.ux + z * F.uz, d = x * F.dx + z * F.dz;
    if (Math.abs(u) < 11 && d > -20 && d < 0) { q.model = true; q.p = []; }
  }
  // the landmark was mapped off to one side
  const l = city.landmarks.find((q) => q.id === 'townhall');
  if (l) { l.x = px(F, 0, -11); l.z = pz(F, 0, -11); }
}

export function buildTownHall(city: CityData, collision: Collision) {
  const group = new THREE.Group();
  group.name = 'town-hall';
  if (!city.buildings.some((q) => q.n === NAME)) return { group, update(_night: number) {} };
  const F = TOWN_HALL, L = { ...F, ox: 0, oz: 0 }, mb = solidBuilder(), white = new THREE.Color(0xf1efe8), trim = new THREE.Color(0xdcd8cc), stone = new THREE.Color(0xb9b3a6), lead = new THREE.Color(0xe4e6e4);
  const bx = (u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, c = white) => box(mb, L, u0, u1, y0, y1, d0, d1, c);
  /** a round shape standing at (u, d): outline of [radius, height] */
  const turned = (u: number, d: number, line: [number, number][], seg: number, c: THREE.Color) => {
    const x = px(L, u, d), z = pz(L, u, d);
    for (let i = 0; i + 1 < line.length; i++) {
      const [r0, y0] = line[i], [r1, y1] = line[i + 1], len = Math.hypot(r1 - r0, y1 - y0) || 1, nr = (y1 - y0) / len, ny = (r0 - r1) / len, at = mb.count;
      for (let s = 0; s <= seg; s++) for (const [r, y] of [[r0, y0], [r1, y1]]) { const a = (s / seg) * Math.PI * 2; mb.vert(x + Math.cos(a) * r, y, z + Math.sin(a) * r, Math.cos(a) * nr, ny, Math.sin(a) * nr, c); }
      for (let s = 0; s < seg; s++) {
        const a = ((s + 0.5) / seg) * Math.PI * 2, n: [number, number, number] = [Math.cos(a) * nr, ny, Math.sin(a) * nr], k = at + s * 2;
        if (r0 > 0) mb.triFacing(k, k + 1, k + 2, ...n);
        if (r1 > 0) mb.triFacing(k + 1, k + 3, k + 2, ...n);
      }
    }
  };
  // ---------- the porch ----------
  const W = 10.4, OUT = -8.4, TOP = 13.2;
  bx(-W - 0.4, W + 0.4, 0, 0.12, OUT - 0.6, -1.5, stone);
  for (const u of [-9.4, -6.6, -3.8, 3.8, 6.6, 9.4]) {
    bx(u - 0.85, u + 0.85, 0.1, 0.8, OUT + 0.1, OUT + 1.8, trim);
    turned(u, OUT + 0.95, [[0.72, 0.8], [0.72, 1.1], [0.6, 1.25], [0.62, 5], [0.52, TOP - 0.8], [0.8, TOP - 0.35], [0.85, TOP]], 14, white);
    collision.addPolygon(rectOf(L, u - 0.75, u + 0.75, OUT + 0.2, OUT + 1.7, F.ox, F.oz), undefined, TOP);
    // half columns on the wall behind
    if (Math.abs(u) > 4) bx(u - 0.5, u + 0.5, 0, TOP, -0.45, 0, trim);
  }
  bx(-W, W, TOP, TOP + 1.7, OUT, 0); bx(-W - 0.45, W + 0.45, TOP + 1.7, TOP + 2.15, OUT - 0.45, 0, trim);
  // the pediment over it
  {
    const y0 = TOP + 2.15, y1 = y0 + 3.6, P = (u: number, y: number, d: number): [number, number, number] => [px(L, u, d), y, pz(L, u, d)];
    const tri = (d: number, s: number) => { const b = mb.count; for (const v of [P(-W, y0, d), P(W, y0, d), P(0, y1, d)]) mb.vert(...v, L.dx * s, 0, L.dz * s, white); mb.triFacing(b, b + 1, b + 2, L.dx * s, 0, L.dz * s); };
    tri(OUT, -1);
    for (const s of [-1, 1]) {
      const l = Math.hypot(W, y1 - y0), n: [number, number, number] = [(L.ux * s * (y1 - y0)) / l, W / l, (L.uz * s * (y1 - y0)) / l], b = mb.count, o = 0.5;
      for (const v of [P(s * (W + o), y0, OUT - o), P(s * (W + o), y0, 0), P(0, y1 + 0.18, 0), P(0, y1 + 0.18, OUT - o)]) mb.vert(...v, ...n, trim);
      mb.triFacing(b, b + 1, b + 2, ...n); mb.triFacing(b, b + 2, b + 3, ...n);
      // the edge of the roof seen from the front
      const e = mb.count;
      for (const v of [P(s * (W + o), y0 - 0.05, OUT - o), P(0, y1 - 0.45, OUT - o), P(0, y1 + 0.18, OUT - o), P(s * (W + o), y0 + 0.02, OUT - o)]) mb.vert(...v, -L.dx, 0, -L.dz, trim);
      mb.triFacing(e, e + 1, e + 2, -L.dx, 0, -L.dz); mb.triFacing(e, e + 2, e + 3, -L.dx, 0, -L.dz);
    }
  }
  // ---------- the dome over the middle ----------
  const D = 17;
  bx(-10.5, 10.5, ROOF, ROOF + 3.4, D - 10.5, D + 10.5); bx(-10.9, 10.9, ROOF + 3.4, ROOF + 3.9, D - 10.9, D + 10.9, trim);
  turned(0, D, [[7.6, ROOF + 3.9], [7.6, ROOF + 11]], 40, white);
  for (let i = 0; i < 16; i++) {
    const a = ((i + 0.5) / 16) * Math.PI * 2;
    turned(Math.sin(a) * 8.7, D + Math.cos(a) * 8.7, [[0.42, ROOF + 3.9], [0.36, ROOF + 10.6], [0.5, ROOF + 11]], 8, white);
  }
  turned(0, D, [[9.4, ROOF + 11], [9.4, ROOF + 11.9], [8.3, ROOF + 11.9], [8.3, ROOF + 13]], 40, trim);
  const dome: [number, number][] = Array.from({ length: 11 }, (_, i) => { const a = (i / 10) * 1.42; return [8.1 * Math.cos(a), ROOF + 13 + 8.6 * Math.sin(a)]; });
  turned(0, D, dome, 40, lead);
  turned(0, D, [[1.5, ROOF + 21.3], [1.5, ROOF + 24], [1.8, ROOF + 24.1], [1.1, ROOF + 25.4], [0.12, ROOF + 26.4], [0.08, ROOF + 29.5], [0, ROOF + 29.6]], 16, trim);
  // helicopters should not fly through it
  collision.addPolygon(rectOf(L, -10.5, 10.5, D - 10.5, D + 10.5, F.ox, F.oz), undefined, ROOF + 4, ROOF);
  for (const [r, y0, y1] of [[8.6, 4, 13], [7, 13, 18], [4.4, 18, 21], [1.4, 21, 28]]) {
    const ring: number[] = [];
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; ring.push(px(F, Math.sin(a) * r, D + Math.cos(a) * r), pz(F, Math.sin(a) * r, D + Math.cos(a) * r)); }
    collision.addPolygon(ring, undefined, ROOF + y1, ROOF + y0);
  }
  collision.addPolygon(rectOf(L, -W, W, OUT, 0, F.ox, F.oz), undefined, TOP + 4.5, TOP);

  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, side: THREE.DoubleSide, emissive: 0xffe2b0, emissiveIntensity: 0 });
  addLampLight(mat);
  const m = new THREE.Mesh(mb.build(), mat);
  m.position.set(F.ox, 0, F.oz);
  m.castShadow = m.receiveShadow = true;
  group.add(m);
  return { group, update(night: number) { mat.emissiveIntensity = night * 0.2; } };
}
