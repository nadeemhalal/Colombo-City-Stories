import * as THREE from 'three';
import type { Building, CityData } from '../types';
import type { Collision } from './collision';
import { addLampLight } from './lamplight';
import { archWall, hipRoof } from './masonry';
import { box, face, frame, px, pz, rectOf, solidBuilder } from './towerKit';

// The two old landmarks of Fort: the Dutch Hospital, long low wings with tiled roofs round two courtyards, now cafés and
// shops, and the clock tower on Chatham Street that was the lighthouse.

const X = 60, Z = 90;
const sites = new Map<'hospital' | 'tower', Building>();

/** Call before the buildings are built. */
export function prepareFortOld(city: CityData) {
  for (const b of city.buildings) {
    if (b.n === 'Old Dutch Hospital') { b.model = true; sites.set('hospital', b); }
    else if (b.n?.startsWith('Old Colombo Lighthouse')) { b.model = true; sites.set('tower', b); }
  }
}

const C = (h: number) => new THREE.Color(h);

export function buildFortOld(collision: Collision) {
  const group = new THREE.Group(), mb = solidBuilder(), lamps = solidBuilder(), glass = solidBuilder();
  group.name = 'fort-old';
  if (sites.has('hospital')) {
    const wall = C(0xe9d9a6), white = C(0xf2eee2), tile = C(0xb5674a), teak = C(0x4a2e1c), door = C(0x2f4f42), stone = C(0x9b958a), warm = C(0xffd9a0);
    // u along Hospital Street's side from its north-west corner, d into the block
    const l = Math.hypot(61, 10), f = frame(53 - X, 113 - Z, 61 / l, 10 / l, -10 / l, 61 / l), U = 58.5, D = 36.5, T = 7.4, H = 4.1;
    const solid = (u0: number, u1: number, d0: number, d1: number, h: number) => collision.addPolygon(rectOf(f, u0, u1, d0, d1, X, Z), undefined, h);
    /** the wall of a wing: doors and shuttered windows by turns; side: which way it looks, +1 along +d */
    const side = (along: 'u' | 'd', at: number, a: number, b: number, s: number, gate?: [number, number]) => {
      const g = along === 'u' ? frame(px(f, 0, at), pz(f, 0, at), f.ux, f.uz, f.dx * s, f.dz * s) : frame(px(f, at, 0), pz(f, at, 0), f.dx, f.dz, f.ux * s, f.uz * s);
      for (const [p, q] of gate ? [[a, gate[0]], [gate[1], b]] : [[a, b]]) {
        if (q - p < 0.3) continue;
        box(mb, g, p, q, 0, H, -0.6, 0, wall, false); box(mb, g, p, q, 0, 0.55, 0, 0.1, stone, false); box(mb, g, p, q, H - 0.35, H, 0, 0.12, white);
        const n = Math.floor((q - p) / 3.2), w = (q - p) / Math.max(1, n);
        for (let i = 0; i < n; i++) {
          const m = p + (i + 0.5) * w, tall = i % 2 === 1, y0 = tall ? 0.12 : 1.15;
          box(mb, g, m - 0.72, m + 0.72, y0, 3.02, 0, 0.1, white, !tall); box(mb, g, m - 0.58, m + 0.58, y0 + 0.02, 2.88, 0.1, 0.13, tall ? teak : door);
          if (tall) box(glass, g, m - 0.44, m + 0.44, 1.05, 2.74, 0.13, 0.15, C(0x3a3a34)); else for (let y = 1.3; y < 2.8; y += 0.17) box(mb, g, m - 0.5, m + 0.5, y, y + 0.07, 0.13, 0.17, C(0x3d6656), false);
          if (tall) { box(mb, g, m - 0.02, m + 0.02, 0.2, 2.88, 0.13, 0.17, white, false); box(lamps, g, m + 0.9, m + 1.05, 2.25, 2.5, 0.1, 0.28, warm); }
        }
      }
      if (gate) {
        const w = gate[1] - gate[0], m = (gate[0] + gate[1]) / 2;
        archWall(mb, g, gate[0], gate[1], 0, H + 0.02, 0.06, 0.72, [{ u: m, w: w - 0.5, spring: 1.95 }], white);
      }
    };
    const mid0 = (U - T) / 2, mid1 = mid0 + T, c1 = (T + mid0) / 2, c2 = (mid1 + U - T) / 2, G = 1.9;
    // the street sides, with a gate into each courtyard, and the sides on the courts
    side('u', 0, 0, U, -1, [c1 - G, c1 + G]); side('u', D, 0, U, 1, [c2 - G, c2 + G]); side('d', 0, 0, D, -1); side('d', U, 0, D, 1);
    for (const [a, b, gate, back] of [[T, mid0, c1, 0], [mid1, U - T, c2, 1]] as const) {
      side('u', T, a, b, 1, back ? undefined : [gate - G, gate + G]); side('u', D - T, a, b, -1, back ? [gate - G, gate + G] : undefined);
      side('d', a, T, D - T, 1, a === mid1 ? [D / 2 - 1.6, D / 2 + 1.6] : undefined); side('d', b, T, D - T, -1, b === mid0 ? [D / 2 - 1.6, D / 2 + 1.6] : undefined);
      // a tiled walk on teak posts round the court
      const V = 2.3, y = 3.35, low = 2.75, P = (u: number, h: number, d: number): [number, number, number] => [px(f, u, d), h, pz(f, u, d)];
      const inn = [[a + V, T + V], [b - V, T + V], [b - V, D - T - V], [a + V, D - T - V]], out = [[a, T], [b, T], [b, D - T], [a, D - T]];
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4, up = (e: number): [number, number, number][] => [P(out[i][0], y + e, out[i][1]), P(out[j][0], y + e, out[j][1]), P(inn[j][0], low + e, inn[j][1]), P(inn[i][0], low + e, inn[i][1])];
        face(mb, up(0.1), [0, 1, 0], tile); face(mb, up(0), [0, -1, 0], teak);
        const len = Math.hypot(inn[j][0] - inn[i][0], inn[j][1] - inn[i][1]), n = Math.max(2, Math.round(len / 2.9));
        for (let q = 0; q < n; q++) {
          const u = inn[i][0] + ((inn[j][0] - inn[i][0]) * q) / n, d = inn[i][1] + ((inn[j][1] - inn[i][1]) * q) / n;
          box(mb, f, u - 0.09, u + 0.09, 0, low + 0.06, d - 0.09, d + 0.09, teak); box(mb, f, u - 0.2, u + 0.2, 0, 0.35, d - 0.2, d + 0.2, stone, false);
          collision.addCircle(px(f, u, d) + X, pz(f, u, d) + Z, 0.22, 2.8);
        }
      }
      box(mb, f, a, b, -0.2, 0.05, T, D - T, C(0xb7a58c), false);
      // tables in the middle of the court, under canvas
      for (const [e, g] of [[-0.2, -0.24], [0.2, -0.24], [-0.2, 0.24], [0.2, 0.24]]) {
        const u = (a + b) / 2 + e * (b - a), d = D / 2 + g * (D - 2 * T);
        box(mb, f, u - 0.05, u + 0.05, 0.05, 0.8, d - 0.05, d + 0.05, teak, false); box(mb, f, u - 0.5, u + 0.5, 0.78, 0.83, d - 0.5, d + 0.5, C(0xd9cdb6));
        for (const [x, z] of [[-0.95, 0], [0.95, 0], [0, -0.95], [0, 0.95]]) { box(mb, f, u + x - 0.04, u + x + 0.04, 0.05, 0.46, d + z - 0.04, d + z + 0.04, teak, false); box(mb, f, u + x - 0.2, u + x + 0.2, 0.46, 0.51, d + z - 0.2, d + z + 0.2, C(0x9a6a40)); box(mb, f, u + x - 0.2, u + x + 0.2, 0.5, 0.95, d + z + (z ? Math.sign(z) * 0.2 : -0.2) - 0.02, d + z + (z ? Math.sign(z) * 0.2 : 0.2) + 0.02, teak); }
        box(mb, f, u - 0.03, u + 0.03, 0.8, 2.5, d - 0.03, d + 0.03, teak);
        const top = P(u, 2.75, d), rim = [[-1.35, -1.35], [1.35, -1.35], [1.35, 1.35], [-1.35, 1.35]].map(([x, z]) => P(u + x, 2.3, d + z));
        for (let i = 0; i < 4; i++) for (const s of [1, -1]) face(mb, [rim[i], rim[(i + 1) % 4], top, top], [0, s, 0], C(s > 0 ? 0xf0ead8 : 0xb8b09c));
        collision.addCircle(px(f, u, d) + X, pz(f, u, d) + Z, 0.75, 1);
      }
    }
    // tiled roofs over the five wings
    for (const [a, b, c, d] of [[0, U, 0, T], [0, U, D - T, D], [0, T, 0, D], [mid0, mid1, T / 2, D - T / 2], [U - T, U, 0, D]]) hipRoof(mb, f, a, b, c, d, H + 0.26, 0.62, tile, teak, 0.55);
    // solid wings, open at the gates
    const wing = (u0: number, u1: number, d0: number, d1: number) => solid(u0, u1, d0, d1, H + 2.4);
    const N = G - 0.25;
    wing(0, c1 - N, 0, T); wing(c1 + N, U, 0, T); wing(0, c2 - N, D - T, D); wing(c2 + N, U, D - T, D);
    wing(0, T, T, D - T); wing(U - T, U, T, D - T); wing(mid0, mid1, T, D / 2 - 1.35); wing(mid0, mid1, D / 2 + 1.35, D - T);
    // walls and a boarded ceiling in the three passages
    for (const [a, b, c, d] of [[c1 - G, c1 + G, 0.6, T - 0.6], [c2 - G, c2 + G, D - T + 0.6, D - 0.6]]) for (const [p, q] of [[a - 0.2, a + 0.25], [b - 0.25, b + 0.2]]) box(mb, f, p, q, 0, H, c, d, white);
    for (const [p, q] of [[D / 2 - 1.8, D / 2 - 1.35], [D / 2 + 1.35, D / 2 + 1.8]]) box(mb, f, mid0 + 0.6, mid1 - 0.6, 0, H, p, q, white);
    for (const [a, b, c, d] of [[c1 - G, c1 + G, 0, T], [c2 - G, c2 + G, D - T, D], [mid0, mid1, D / 2 - 1.8, D / 2 + 1.8]]) { box(mb, f, a, b, H - 0.12, H, c, d, teak); box(mb, f, a, b, -0.2, 0.04, c, d, stone, false); }
  }
  const tower = sites.get('tower');
  if (tower) {
    const p = tower.p, n = p.length / 2;
    let x = 0, z = 0;
    for (let i = 0; i < n; i++) { x += p[i * 2] / n; z += p[i * 2 + 1] / n; }
    const e = Math.hypot(p[2] - p[0], p[3] - p[1]), f = frame(x - X, z - Z, (p[2] - p[0]) / e, (p[3] - p[1]) / e, -(p[3] - p[1]) / e, (p[2] - p[0]) / e);
    const cream = C(0xeee6d2), pale = C(0xf8f5ec), stone = C(0xa9a294), black = C(0x1b1d20), R = 2.7;
    box(mb, f, -4, 4, 0, 0.5, -4, 4, stone, false); box(mb, f, -3.3, 3.3, 0.5, 3.6, -3.3, 3.3, pale, false); box(mb, f, -3.55, 3.55, 3.6, 3.95, -3.55, 3.55, pale);
    box(mb, f, -R, R, 3.95, 20, -R, R, cream, false);
    collision.addPolygon(rectOf(f, -3.4, 3.4, -3.4, 3.4, X, Z), undefined, 29);
    for (const y of [9.3, 14.7]) box(mb, f, -R - 0.18, R + 0.18, y, y + 0.35, -R - 0.18, R + 0.18, pale);
    for (const u of [-1, 1]) for (const d of [-1, 1]) box(mb, f, u * R - 0.35, u * R + 0.35, 3.95, 20, d * R - 0.35, d * R + 0.35, pale, false);
    box(mb, f, -3.1, 3.1, 20, 20.4, -3.1, 3.1, pale); box(mb, f, -3.5, 3.5, 20.4, 20.85, -3.5, 3.5, pale);
    for (const [q, w] of [[0, 1], [1, 1], [2, 1], [3, 1]]) {
      const a = (q * Math.PI) / 2, c = Math.round(Math.cos(a)), s = Math.round(Math.sin(a)), g = frame(f.ox, f.oz, (f.ux * c + f.dx * s) * w, (f.uz * c + f.dz * s) * w, f.dx * c - f.ux * s, f.dz * c - f.uz * s);
      // slit windows, and a clock on every side
      for (const y of [6, 11.2]) { box(mb, g, -0.55, 0.55, y - 0.15, y + 2.25, R, R + 0.12, pale); box(glass, g, -0.36, 0.36, y, y + 2.05, R + 0.12, R + 0.14, C(0x2c3238)); }
      const disc = (r: number, d: number, col: THREE.Color, to = mb) => { for (let i = 0; i < 24; i++) { const t = (i / 24) * Math.PI * 2, v = ((i + 1) / 24) * Math.PI * 2, P = (k: number, m: number): [number, number, number] => [px(g, Math.sin(k) * m, d), 17.4 + Math.cos(k) * m, pz(g, Math.sin(k) * m, d)]; face(to, [P(t, 0), P(t, r), P(v, r), P(v, 0)], [g.dx, 0, g.dz], col); } };
      disc(1.62, R + 0.05, black); disc(1.45, R + 0.08, C(0xf6efd8), lamps);
      for (let i = 0; i < 12; i++) { const t = (i / 12) * Math.PI * 2; box(mb, g, Math.sin(t) * 1.22 - 0.06, Math.sin(t) * 1.22 + 0.06, 17.4 + Math.cos(t) * 1.22 - 0.1, 17.4 + Math.cos(t) * 1.22 + 0.1, R + 0.08, R + 0.11, black); }
      box(mb, g, -0.05, 0.05, 17.3, 18.5, R + 0.1, R + 0.14, black); box(mb, g, -0.1, 0.8, 17.34, 17.46, R + 0.1, R + 0.14, black);
      // the railing of the gallery
      box(mb, g, -3.4, 3.4, 21.75, 21.83, 3.3, 3.38, black);
      for (let i = 0; i <= 14; i++) { const u = -3.36 + i * 0.48; box(mb, g, u - 0.025, u + 0.025, 20.85, 21.75, 3.32, 3.36, black); }
    }
    // the lantern: a round room, glass all round, a copper dome
    const turn = (prof: [number, number][], col: THREE.Color, to = mb, N = 16) => { for (let i = 0; i + 1 < prof.length; i++) for (let k = 0; k < N; k++) { const t = (k / N) * Math.PI * 2, v = ((k + 1) / N) * Math.PI * 2, m = (t + v) / 2, P = (q: number, [r, y]: [number, number]): [number, number, number] => [f.ox + Math.sin(q) * r, y, f.oz + Math.cos(q) * r], dr = prof[i][0] - prof[i + 1][0], dy = prof[i + 1][1] - prof[i][1], h = Math.hypot(dr, dy) || 1; face(to, [P(t, prof[i]), P(v, prof[i]), P(v, prof[i + 1]), P(t, prof[i + 1])], [(Math.sin(m) * dy) / h, dr / h, (Math.cos(m) * dy) / h], col); } };
    turn([[2, 20.85], [2, 22.6], [2.15, 22.7], [2.15, 22.9], [1.75, 22.95]], pale); turn([[1.6, 22.95], [1.6, 25]], C(0xffeac0), lamps);
    for (let k = 0; k < 8; k++) { const t = (k / 8) * Math.PI * 2, g = frame(f.ox + Math.sin(t) * 1.68, f.oz + Math.cos(t) * 1.68, Math.cos(t), -Math.sin(t), Math.sin(t), Math.cos(t)); box(mb, g, -0.05, 0.05, 22.95, 25, -0.05, 0.05, black); }
    turn([[1.95, 25], [2.1, 25.1], [2.05, 25.35], [1.7, 26.2], [1.1, 26.9], [0.35, 27.3], [0.3, 27.7], [0.05, 27.9], [0.03, 29]], C(0x7d9a8c));
  }
  const put = (b: ReturnType<typeof solidBuilder>, m: THREE.Material) => { if (!b.count) return; const o = new THREE.Mesh(b.build(), m); o.castShadow = o.receiveShadow = true; group.add(o); };
  put(mb, addLampLight(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide })));
  const lit = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, emissive: 0xffd9a0, emissiveIntensity: 0 }), room = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, metalness: 0.3, emissive: 0xffb866, emissiveIntensity: 0 });
  put(lamps, lit); put(glass, room);
  group.position.set(X, 0, Z);
  return { group, update(night: number) { lit.emissiveIntensity = night * 0.9; room.emissiveIntensity = night * 0.4; } };
}
