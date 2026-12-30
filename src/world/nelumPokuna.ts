import * as THREE from 'three';
import type { CityData, Flat } from '../types';
import type { Collision } from './collision';
import { addLampLight } from './lamplight';
import { type Frame, frame, lettering, px, pz, rectOf, solidBuilder } from './towerKit';
import { carver, onSite } from './carve';

// The Nelum Pokuna theatre (2011), shaped like the lotus pond at Polonnaruwa it is named after: a round glass hall behind
// slender posts, under petals of pale metal. It stands on its mapped outline; heights and the door's place are by eye.

export const THEATRE = 'Nelum Pokuna Theatre';
const CX = 2247.5, CZ = 2651, G = 37; // the glass stands this far from the middle at the door
const A = Math.atan2(47, -31); // the door looks north-east, where a canopy is mapped
/** the way in: d runs to the middle of the hall */
export const THEATRE_DOOR: Frame = (() => { const dx = -Math.sin(A), dz = -Math.cos(A); return frame(CX - dx * G, CZ - dz * G, dz, -dx, dx, dz); })();
let ring: Flat | null = null;
export const hasTheatre = () => !!ring;
/** the paving round it: no grass there */
export const onTheatre = (x: number, z: number) => !!ring && Math.hypot(x - CX, z - CZ) < 53;

/** Call before the buildings are built. */
export function prepareTheatre(city: CityData) {
  const b = city.buildings.find((q) => q.n?.startsWith('Nelum Pokuna'));
  if (!b) return;
  b.model = true; ring = b.p;
  // the canopy mapped beside it is part of the new front
  for (const q of city.buildings) if (q !== b && q.p.length && q.h < 5 && Math.hypot(q.p[0] - 2286, q.p[1] - 2622) < 32 && q.p.length > 16) { q.model = true; q.p = []; }
  const l = city.landmarks.find((q) => q.id === 'nelumpokuna');
  if (l) { l.x = px(THEATRE_DOOR, 0, -14); l.z = pz(THEATRE_DOOR, 0, -14); }
}

export function buildTheatre(collision: Collision) {
  const group = new THREE.Group();
  group.name = 'nelum-pokuna';
  if (!ring) return { group, update(_night: number) {} };
  const F = THEATRE_DOOR, S = { ...F, ox: 0, oz: 0 }, mb = solidBuilder(), gb = solidBuilder(), c = carver(onSite(mb, S)), glass = carver(onSite(gb, S)), C = (h: number) => new THREE.Color(h);
  /** how far the mapped outline reaches in a direction (angle measured in the building's own axes, 0 towards the door) */
  const pts = Array.from({ length: ring.length / 2 }, (_, i) => { const x = ring![i * 2] - F.ox, z = ring![i * 2 + 1] - F.oz, u = x * F.ux + z * F.uz, d = x * F.dx + z * F.dz - G; return { a: Math.atan2(u, -d), r: Math.hypot(u, d) }; }).sort((p, q) => p.a - q.a);
  const reach = (a: number) => {
    a = Math.atan2(Math.sin(a), Math.cos(a));
    let i = pts.findIndex((p) => p.a > a);
    if (i < 0) i = 0;
    const q = pts[i], p = pts[(i + pts.length - 1) % pts.length], w = (q.a - p.a + Math.PI * 4) % (Math.PI * 2) || 1, t = ((a - p.a + Math.PI * 4) % (Math.PI * 2)) / w;
    return p.r + (q.r - p.r) * t;
  };
  const N = 128, at = (i: number, r: number, y: number): [number, number, number] => { const a = (i / N) * Math.PI * 2; return [Math.sin(a) * r, y, G - Math.cos(a) * r]; };
  const R = Array.from({ length: N + 1 }, (_, i) => reach((i / N) * Math.PI * 2)), EAVE = 16;
  const pale = C(0xe9e4da), petal = C(0xe2c9b6), petal2 = C(0xd3b49f), floor = C(0xbdb7ab), dark = C(0x2f3d42);
  // ---------- the floor round it, the glass and the posts ----------
  for (let i = 0; i < N; i++) {
    c.put([[0, 0.13, G], at(i, R[i] + 1.5, 0.13), at(i + 1, R[i + 1] + 1.5, 0.13)], [0, 1, 0], floor);
    // the glass is flat across the front, where the door is; seen from inside it is not there
    const flat = (p: [number, number, number]): [number, number, number] => [p[0], p[1], Math.max(0, p[2])], g0 = flat(at(i, R[i] - 5, 0)), g1 = flat(at(i + 1, R[i + 1] - 5, 0)), m = ((i + 0.5) / N) * Math.PI * 2;
    const n: [number, number, number] = [Math.sin(m), 0, -Math.cos(m)];
    for (let k = 0; k < 4; k++) { const y0 = k * 4, y1 = y0 + 3.55; glass.put([[g0[0], y0, g0[2]], [g1[0], y0, g1[2]], [g1[0], y1, g1[2]], [g0[0], y1, g0[2]]], n, dark.clone().multiplyScalar(0.85 + ((i * 7 + k * 3) % 5) * 0.09)); glass.put([[g0[0], y1, g0[2]], [g1[0], y1, g1[2]], [g1[0], y0 + 4, g1[2]], [g0[0], y0 + 4, g0[2]]], n, pale); }
    if (i % 2 === 0) { const [u, , d] = at(i, R[i] - 0.9, 0); if (Math.abs(u) > 5 || d > 0) { c.round(u, d, [[0.24, 0.1], [0.16, 8], [0.24, EAVE]], 6, pale); collision.addPolygon(rectOf(S, u - 0.2, u + 0.2, d - 0.2, d + 0.2, F.ox, F.oz), undefined, EAVE); } }
  }
  // ---------- the petals: eight broad ones over the eaves, eight more between them, folding up to the middle ----------
  const lobe = (i: number, k: number) => Math.abs(Math.cos(((i / N) * Math.PI * 2 * 8) / 2 + k)), STEPS = 7;
  for (const [k, r1, y0, rise, col] of [[0, 1, EAVE, 5.2, petal], [Math.PI / 2, 0.72, EAVE + 3.4, 4.2, petal2], [0, 0.42, EAVE + 6.4, 3, petal]] as const) {
    const P = (i: number, s: number): [number, number, number] => { const l = lobe(i, k), t = s / STEPS, r = R[i % N] * r1 * (1 - t) * (0.93 + 0.09 * l * (1 - t)); return at(i, r, y0 + 1.5 * l * (1 - t) ** 3 + rise * Math.sin((t * Math.PI) / 2)); };
    for (let i = 0; i < N; i++) {
      for (let s = 0; s < STEPS; s++) {
        const q = [P(i, s), P(i + 1, s), P(i + 1, s + 1), P(i, s + 1)], x = new THREE.Vector3(...q[1]).sub(new THREE.Vector3(...q[0])), z = new THREE.Vector3(...q[3]).sub(new THREE.Vector3(...q[0])), n = x.cross(z).normalize();
        if (n.y < 0) n.negate();
        c.put(q, [n.x, n.y, n.z], col.clone().multiplyScalar(0.9 + 0.12 * lobe(i, k)));
      }
      // the turned-down edge of each petal
      const a = P(i, 0), b = P(i + 1, 0), m = ((i + 0.5) / N) * Math.PI * 2, e = r1 === 1 ? 1.5 : 0.9;
      c.put([[a[0], a[1] - e, a[2]], [b[0], b[1] - e, b[2]], b, a], [Math.sin(m), 0, -Math.cos(m)], pale);
      if (r1 === 1) c.put([[a[0], a[1] - e, a[2]], [b[0], b[1] - e, b[2]], at(i + 1, R[i + 1] - 5.2, EAVE), at(i, R[i] - 5.2, EAVE)], [0, -1, 0], pale);
    }
  }
  c.round(0, G, [[3, EAVE + 9], [2.4, EAVE + 10.4], [0, EAVE + 11.4]], 24, C(0xc9992f));
  // ---------- the canopy over the steps ----------
  c.box(-6.5, 6.5, 4.6, 5, -14.5, -0.6, pale); for (const s of [-1, 1]) { c.round(s * 5.6, -13.6, [[0.26, 0.1], [0.2, 4.6]], 10, pale); collision.addPolygon(rectOf(S, s * 5.6 - 0.25, s * 5.6 + 0.25, -13.85, -13.35, F.ox, F.oz), undefined, 4.6); }
  collision.addPolygon(rectOf(S, -6.5, 6.5, -14.5, -0.6, F.ox, F.oz), undefined, 5, 4.6);
  c.box(-3.2, 3.2, 0, 0.14, -14, 0, C(0xcfc8bb));
  const sign = lettering('NELUM POKUNA', 0.9, 0xf3d9a4, frame(0, 0, -S.ux, -S.uz, -S.dx, -S.dz), 0, 5.45, 14.4);

  // ---------- what you bump into ----------
  const outline = (r: (i: number) => number, flat = false): Flat => { const o: number[] = []; for (let i = 0; i < N; i += 4) { const p = at(i, r(i), 0), d = flat ? Math.max(0, p[2]) : p[2]; o.push(px(F, p[0], d), pz(F, p[0], d)); } return o; };
  collision.addPolygon(outline((i) => R[i] - 5, true), undefined, EAVE);
  collision.addPolygon(outline((i) => R[i]), undefined, EAVE + 2.6, EAVE - 0.6); collision.addPolygon(outline((i) => R[i] * 0.6), undefined, EAVE + 6.6, EAVE + 2.6); collision.addPolygon(outline((i) => R[i] * 0.25), undefined, EAVE + 10, EAVE + 6.6);

  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.1, side: THREE.DoubleSide, emissive: 0xffd9b8, emissiveIntensity: 0 });
  const gm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.18, metalness: 0.35, emissive: 0xffc98a, emissiveIntensity: 0 });
  // (at night some rooms behind the glass are brighter than others)
  gm.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 0.35 + 1.3 * fract(vColor.b * 61.7);'); };
  gm.customProgramCacheKey = () => 'nelum-glass';
  addLampLight(mat); addLampLight(gm);
  const m = new THREE.Mesh(mb.build(), mat), w = new THREE.Mesh(gb.build(), gm);
  m.castShadow = m.receiveShadow = w.receiveShadow = true;
  group.add(m, w, sign);
  group.position.set(F.ox, 0, F.oz);
  return { group, update(night: number) { mat.emissiveIntensity = night * 0.14; gm.emissiveIntensity = night * 0.16; } };
}
