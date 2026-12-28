import * as THREE from 'three';
import type { Building, CityData, Flat } from '../types';
import type { Collision } from './collision';
import { addLampLight } from './lamplight';
import { type Frame, box, facade, frame, lettering, lid, outlineWalls, px, pz, rectOf, solidBuilder, wallBox, wallBuilder } from './towerKit';
import { column, hipRoof } from './masonry';

// The skyline of Fort as it is seen from Galle Face: the Bank of Ceylon's round tower, the World Trade Center, the
// Galadari and the Hilton, the unfinished towers on York Street, and the old Parliament and Secretariat in front.
// Plans come from the map. Heights: Bank of Ceylon and World Trade Center as published, Galadari from the map,
// the Hilton and the unfinished towers measured against those in a photograph.

const X = 100, Z = 260;
const BOC = { x: 6, z: 242.2, r: 19.9 };
type Site = 'bank' | 'bankHall' | 'wtc' | 'galadari' | 'hilton' | 'works' | 'parliament' | 'secretariat';
const sites = new Map<Site, Building>();
export const GALADARI_DOOR: [number, number] = [35, 351], HILTON_DOOR: [number, number] = [198, 335];
const HILTON_H = 64;

/** Call before the buildings are built. */
export function prepareFort(city: CityData) {
  const first: [Site, number, number][] = [['bank', -12.5, 250.6], ['bankHall', 7, 214.4], ['wtc', 74.2, 239.6], ['galadari', -9.7, 327.7], ['hilton', 177.8, 330], ['works', 236.5, 70.1], ['parliament', 40.7, 430.4], ['secretariat', 47.9, 404.5]];
  const filler = city.buildings.length - city.fillerCount;
  city.buildings.forEach((b, i) => {
    const p = b.p;
    if (!p.length || p[0] < -160 || p[0] > 330 || p[1] < 40 || p[1] > 660) return;
    if (i >= filler) {
      // made-up houses on the forecourts and lawns
      const n = p.length / 2;
      let x = 0, z = 0;
      for (let k = 0; k < p.length; k += 2) { x += p[k] / n; z += p[k + 1] / n; }
      if ((x > -48 && x < 266 && z > 198 && z < 402) || (x > -140 && x < 266 && z >= 370 && z < 640) || (x > 211 && x < 312 && z > 62 && z < 134)) { b.model = true; b.p = []; }
      return;
    }
    for (const [name, a, c] of first) if (Math.abs(p[0] - a) < 1 && Math.abs(p[1] - c) < 1) { b.model = true; sites.set(name, b); }
    // the smaller offices round the old Parliament, unnamed on the map: plain stone colour like the rest
    if (!b.model && !b.n && p[0] > -40 && p[0] < 135 && p[1] > 425 && p[1] < 480) { b.s = 2; b.paint = 0xcdb994; }
  });
  const hilton = sites.get('hilton');
  if (hilton) hilton.h = HILTON_H; // the door is under the tall block
}

const C = (h: number) => new THREE.Color(h);
/** relative to the middle of the group, running the way the wall builder wants */
const plan = (p: Flat): Flat => {
  const q = p.map((v, i) => v - (i % 2 ? Z : X)), n = q.length / 2;
  let a = 0;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; a += q[i * 2] * q[j * 2 + 1] - q[j * 2] * q[i * 2 + 1]; }
  if (a > 0) return q;
  const r: Flat = [];
  for (let i = n - 1; i >= 0; i--) r.push(q[i * 2], q[i * 2 + 1]);
  return r;
};
const ring = (x: number, z: number, r: number, n: number): Flat => Array.from({ length: n * 2 }, (_, i) => { const a = ((i >> 1) / n) * Math.PI * 2; return i % 2 ? z - Z + Math.sin(a) * r : x - X + Math.cos(a) * r; });
/** a square with its corners cut off */
const cut = (x: number, z: number, hx: number, hz: number, c: number): Flat => [-hx + c, -hz, hx - c, -hz, hx, -hz + c, hx, hz - c, hx - c, hz, -hx + c, hz, -hx, hz - c, -hx, -hz + c].map((v, i) => v + (i % 2 ? z - Z : x - X));

export function buildFort(collision: Collision) {
  const group = new THREE.Group(), uNight = { value: 0 }, signs: THREE.Mesh[] = [];
  group.name = 'fort';
  const solid = solidBuilder(), old = solidBuilder();
  const walls = { bank: wallBuilder(), wtc: wallBuilder(), galadari: wallBuilder(), hilton: wallBuilder(), works: wallBuilder(), base: wallBuilder(), stone: wallBuilder() };
  const white = C(0xe9e8e2), beige = C(0xcdbfae), roof = C(0x98968f), dark = C(0x2b3238), concrete = C(0x9a9890);
  const block = (p: Flat, h: number, y0 = 0) => collision.addPolygon(p.map((v, i) => v + (i % 2 ? Z : X)), undefined, h, y0);
  /** walls with a roof; edge: a coping round the top */
  const rise = (mb: ReturnType<typeof wallBuilder>, p: Flat, y0: number, y1: number, top = roof) => { outlineWalls(mb, p, y0, y1); lid(solid, p, y1, top); };
  const axis = (x: number, z: number): Frame => frame(x - X, z - Z, 1, 0, 0, 1);

  // ---------- Bank of Ceylon: a white drum of slim ribs, a dark glass storey near the top ----------
  if (sites.has('bank')) {
    const { x, z, r } = BOC, N = 40, TOP = 105;
    rise(walls.bank, ring(x, z, r, N), 0, 86); rise(walls.bank, ring(x, z, r - 1.6, N), 86, 96); rise(walls.bank, ring(x, z, r, N), 96, TOP);
    const under = ring(x, z, r, N), b = solid.count;
    // the ring over the glass storey, seen from below
    for (let i = 0; i < N; i++) solid.vert(under[i * 2], 96, under[i * 2 + 1], 0, -1, 0, white);
    for (let i = 1; i + 1 < N; i++) solid.triFacing(b, b + i, b + i + 1, 0, -1, 0);
    for (let i = 0; i < N; i++) {
      const a = ((i + 0.5) / N) * Math.PI * 2, f = frame(x - X + Math.cos(a) * r, z - Z + Math.sin(a) * r, -Math.sin(a), Math.cos(a), Math.cos(a), Math.sin(a));
      box(solid, f, -0.42, 0.42, 14, 86.4, -0.3, 0.7, white); box(solid, f, -0.42, 0.42, 95.6, TOP + 0.8, -0.3, 0.7, white);
    }
    rise(walls.base, ring(x, z, r * 0.62, 28), TOP, TOP + 5, white);
    box(solid, axis(x, z), -5, 5, TOP + 5, TOP + 8, -4, 4, white, false); box(solid, axis(x, z), -0.15, 0.15, TOP + 8, TOP + 17, -0.15, 0.15, dark, false);
    block(ring(x, z, r + 0.6, 20), TOP + 1); block(ring(x, z, r * 0.62, 16), TOP + 8, TOP);
    const hall = sites.get('bankHall');
    if (hall) { rise(walls.base, plan(hall.p), 0, 14.4); block(plan(hall.p), 14.4); }
  }

  // ---------- World Trade Center: two towers of pale stone piers on one base ----------
  const wtc = sites.get('wtc');
  if (wtc) {
    rise(walls.base, plan(wtc.p), 0, 17.6); block(plan(wtc.p), 17.6);
    for (const [x, z] of [[95, 225], [148, 224.5]]) {
      const p = cut(x, z, 17.5, 16.5, 5.2), H = 144;
      rise(walls.wtc, p, 17.6, H); rise(walls.base, cut(x, z, 15.6, 14.6, 4.6), H, 149, white); lid(solid, cut(x, z, 17.9, 16.9, 5.3), H + 0.05, beige);
      const n = p.length / 2;
      // strong piers on the corners and a deep stone crown
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, ex = p[j * 2] - p[i * 2], ez = p[j * 2 + 1] - p[i * 2 + 1], w = Math.hypot(ex, ez), f = frame(p[i * 2], p[i * 2 + 1], ex / w, ez / w, ez / w, -ex / w);
        box(solid, f, -0.1, 0.95, 17.6, H, -0.4, 0.45, beige, false); box(solid, f, w - 0.95, w + 0.1, 17.6, H, -0.4, 0.45, beige, false);
        box(solid, f, -0.2, w + 0.2, H - 4.4, H + 0.6, -0.5, 0.6, beige);
      }
      box(solid, axis(x, z), -7, 7, 149, 152, -6, 6, white, false);
      block(p, 152, 17);
    }
  }

  // ---------- Galadari: a long white slab of ribbon windows ----------
  const gal = sites.get('galadari');
  if (gal) {
    const p = plan(gal.p), H = 48;
    rise(walls.galadari, p, 0, H); block(p, H);
    const f = frame(-9.2 - X, 347.3 - Z, 0.99969, -0.0248, 0.0248, 0.99969), W = 88.7, D = -19.6;
    for (const u of [0, W - 1.2]) box(solid, f, u - 0.15, u + 1.35, 0, H + 1.2, D - 0.3, 0.45, white, false);
    for (const d of [-0.2, D - 0.35]) box(solid, f, -0.2, W + 0.2, H - 1.2, H + 1.2, d, d + 0.6, white);
    box(solid, f, 30, 62, H, H + 5, D + 4, -5, white, false); box(solid, f, 38, 46, H + 5, H + 8, D + 6, -7, white, false);
    signs.push(lettering('GALADARI HOTEL', 2.6, 0xc9a24a, f, 46, H + 2.8, -4.9));
  }

  // ---------- Hilton: two blocks of white balconies, one set back from the other ----------
  const hil = sites.get('hilton');
  if (hil) {
    const p = plan(hil.p), f = axis(177.8, 329.55);
    rise(walls.base, p, 0, 14.2); block(p, 14.2);
    for (const [u0, u1, d0, d1, h, sign] of [[1, 39, -21, -0.02, HILTON_H, true], [41.5, 70, -29, -8, HILTON_H - 5, false]] as const) {
      wallBox(walls.hilton, solid, f, u0, u1, 14.2, h, d0, d1, roof);
      block(plan(rectOf(f, u0, u1, d0, d1, X, Z)), h, 14);
      box(solid, f, u0 - 0.5, u1 + 0.5, h - 4.2, h + 0.7, d1 - 0.3, d1 + 0.5, white); box(solid, f, u0 - 0.5, u1 + 0.5, h - 4.2, h + 0.7, d0 - 0.5, d0 + 0.3, white);
      for (const u of [u0 - 0.5, u1 - 0.3]) box(solid, f, u, u + 0.8, 14.2, h + 0.7, d0 - 0.5, d1 + 0.5, white);
      for (let y = 17.5; y < h - 5; y += 3.3) for (const d of [d1, d0 - 0.45]) box(solid, f, u0, u1, y - 0.95, y, d, d + 0.45, white);
      if (sign) signs.push(lettering('Hilton', 3, 0x24457c, f, (u0 + u1) / 2, h - 1.7, d1 + 0.55));
    }
    box(solid, f, 48, 60, HILTON_H - 5, HILTON_H - 1, -24, -14, white, false);
  }

  // ---------- the unfinished towers on York Street ----------
  const works = sites.get('works');
  if (works) {
    // the map's outline is an L: a tower on each arm
    const q = works.p, o: [number, number] = [q[0] - X, q[1] - Z], ux = 0.9846, uz = 0.1746, f = frame(o[0], o[1], ux, uz, uz, -ux);
    lid(solid, plan(works.p), 9, concrete); outlineWalls(walls.works, plan(works.p), 0, 9); block(plan(works.p), 9);
    for (const [u0, u1, d0, d1, h] of [[1, 26, -50, -20, 200], [29, 55, -28, -1, 188]]) {
      wallBox(walls.works, solid, f, u0, u1, 9, h, d0, d1, concrete);
      block(plan(rectOf(f, u0, u1, d0, d1, X, Z)), h, 8);
      // pale edges, a recess of finished glass, and blue netting round the floors still being cast
      for (const u of [u0 - 0.3, (u0 + u1) / 2 - 4, (u0 + u1) / 2 + 3, u1 - 0.9]) for (const d of [d0 - 0.4, d1 - 0.3]) box(solid, f, u, u + 1.2, 9, h - 14, d, d + 0.7, concrete, false);
      for (const u of [u0 - 0.4, u1 - 0.3]) for (const d of [d0, (d0 + d1) / 2, d1 - 1.2]) box(solid, f, u, u + 0.7, 9, h - 14, d, d + 1.2, concrete, false);
      wallBox(walls.works, solid, f, u0 - 1, u1 + 1, h - 13, h - 3, d0 - 1, d1 + 1, concrete);
      for (const [a, b, c, d] of [[u0 - 1.2, u1 + 1.2, d1 + 1, d1 + 1.15], [u0 - 1.2, u1 + 1.2, d0 - 1.15, d0 - 1], [u0 - 1.2, u0 - 1.05, d0 - 1, d1 + 1], [u1 + 1.05, u1 + 1.2, d0 - 1, d1 + 1]]) box(solid, f, a, b, h - 12.5, h + 1.5, c, d, C(0x3f6f93));
      box(solid, f, (u0 + u1) / 2 - 4, (u0 + u1) / 2 + 4, h, h + 5, (d0 + d1) / 2 - 4, (d0 + d1) / 2 + 4, concrete, false);
    }
    // the tower crane
    const yel = C(0xd8c27a), cu = 13, cd = -35, H = 216;
    for (const a of [-0.9, 0.7]) for (const b of [-0.9, 0.7]) box(solid, f, cu + a, cu + a + 0.2, 200, H + 7, cd + b, cd + b + 0.2, yel, false);
    for (let y = 202; y < H + 6; y += 2.4) for (const b of [-0.9, 0.7]) { box(solid, f, cu - 0.9, cu + 0.9, y, y + 0.15, cd + b, cd + b + 0.2, yel); box(solid, f, cu + b, cu + b + 0.2, y, y + 0.15, cd - 0.9, cd + 0.9, yel); }
    const J = frame(px(f, cu, cd), pz(f, cu, cd), 0.985, -0.17, -0.17, -0.985);
    for (const d of [-0.6, 0.45]) box(solid, J, -15, 44, H, H + 0.22, d, d + 0.2, yel);
    box(solid, J, -8, 42, H + 1.5, H + 1.7, -0.1, 0.1, yel);
    for (let u = -14; u < 43; u += 2.6) { box(solid, J, u, u + 0.14, H, H + 1.6, -0.1, 0.1, yel); box(solid, J, u, u + 0.14, H, H + 0.15, -0.6, 0.6, yel); }
    box(solid, J, -16, -12.5, H - 2, H + 0.6, -0.9, 0.9, concrete); box(solid, J, 30, 30.12, H - 22, H, -0.06, 0.06, dark);
    box(solid, J, 1.2, 3, H - 2.2, H - 0.1, -0.9, 0.9, white);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3020 }));
    lamp.position.set(px(f, cu, cd), H + 7.4, pz(f, cu, cd));
    group.add(lamp);
  }

  // ---------- the old Parliament and the Secretariat: brown stone, tall columns, tiled roofs ----------
  const stone = C(0xb79c78), pale = C(0xc9b08c), tile = C(0xa5563a);
  /** a row of columns before a wall, carrying a beam */
  const portico = (f: Frame, u0: number, u1: number, y1: number, out = 1.9) => {
    box(old, f, u0 - 0.6, u1 + 0.6, 0, 0.8, 0, out + 0.7, pale, false);
    const n = Math.max(2, Math.round((u1 - u0) / 3.1));
    for (let i = 0; i <= n; i++) {
      const u = u0 + 0.7 + ((u1 - u0 - 1.4) * i) / n;
      column(old, f, u, out - 0.2, 0.8, y1, 0.62, pale);
      collision.addCircle(px(f, u, out - 0.2) + X, pz(f, u, out - 0.2) + Z, 0.75, y1);
    }
    box(old, f, u0 - 0.2, u1 + 0.2, y1, y1 + 1.7, -0.2, out + 0.6, pale); box(old, f, u0 - 0.6, u1 + 0.6, y1 + 1.7, y1 + 2.1, -0.2, out + 1.05, pale);
  };
  for (const [name, H, min] of [['parliament', 15.2, 17], ['secretariat', 14, 17]] as const) {
    const b = sites.get(name);
    if (!b) continue;
    const p = plan(b.p), n = p.length / 2;
    outlineWalls(walls.stone, p, 0, H); lid(old, p, H, roof); block(p, H + 1);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ex = p[j * 2] - p[i * 2], ez = p[j * 2 + 1] - p[i * 2 + 1], w = Math.hypot(ex, ez);
      if (w < 1) continue;
      const f = frame(p[i * 2], p[i * 2 + 1], ex / w, ez / w, ez / w, -ex / w);
      box(old, f, -0.3, w + 0.3, H - 1.1, H - 0.5, -0.3, 0.55, pale); box(old, f, 0, w, H, H + 0.9, -0.5, 0, stone);
      box(old, f, -0.1, w + 0.1, 0, 0.9, -0.2, 0.2, pale, false); box(old, f, 0, w, 6.4, 6.8, -0.2, 0.25, pale);
      // the ends of the wings have the colonnades
      if (w >= min && w < 28) portico(f, 1.2, w - 1.2, H - 3.2);
    }
  }
  if (sites.has('parliament')) {
    const f = axis(11, 417.4);
    hipRoof(old, f, -28, 28, -8, 8, 16, 0.32, tile, pale, 0.2); hipRoof(old, f, -10, 10, -25, 25, 16, 0.32, tile, pale, 0.2);
    box(old, f, -8, 8, 16, 21.5, -8, 8, stone, false); hipRoof(old, f, -8, 8, -8, 8, 21.8, 0.4, tile, pale, 0.7);
  }
  if (sites.has('secretariat')) {
    const f = frame(48 - X, 404.6 - Z, 0.9995, -0.029, 0.029, 0.9995);
    for (const [a, b, c, d] of [[1, 176, 1, 20.5], [22, 41, -16.5, 42.5], [151, 174.6, -17, 41.5]]) hipRoof(old, f, a, b, c, d, 14.9, 0.34, tile, pale, 0.3);
  }

  const put = (mb: ReturnType<typeof solidBuilder>, m: THREE.Material) => { if (!mb.count) return; const o = new THREE.Mesh(mb.build(), m); o.castShadow = o.receiveShadow = true; group.add(o); };
  put(walls.bank, facade(uNight, 'boc', 0.2, `
    float band = step(86.0, p.y) * step(p.y, 96.0), wall = max(lines(p.x, 3.126, 0.62, w.x), lines(p.y, 3.3, 0.75, w.y));
    wall = mix(wall, max(lines(p.x, 3.126, 0.08, w.x), lines(p.y, 5.0, 0.2, w.y)), band);
    room = floor(vec2(p.x / 3.126, p.y / 3.3)); glass = 1.0 - wall;
    col = mix(vec3(0.07, 0.10, 0.13) * (0.8 + 0.5 * mix(th(room), 0.5, far)), vec3(0.72, 0.72, 0.69), wall);`));
  put(walls.wtc, facade(uNight, 'wtc', 0.22, `
    float q = p.y - 17.6, pier = lines(p.x, 2.2, 0.42, w.x), slab = lines(q, 3.6, 0.55, w.y), wall = 1.0 - (1.0 - pier) * (1.0 - slab);
    room = floor(vec2(p.x / 4.4, q / 3.6)); glass = 1.0 - wall;
    col = mix(vec3(0.06, 0.085, 0.10) * (0.8 + 0.6 * mix(th(room + 2.0), 0.5, far)), mix(vec3(0.46, 0.40, 0.34), vec3(0.60, 0.52, 0.45), pier), wall);`));
  put(walls.galadari, facade(uNight, 'galadari', 0.34, `
    float low = 1.0 - smoothstep(5.8 - w.y, 5.8 + w.y, p.y), slab = lines(p.y, 3.0, 0.78, w.y), mull = lines(p.x, 1.85, 0.12, w.x), post = lines(p.x, 7.4, 0.3, w.x);
    float wall = mix(max(slab, max(mull, post)), max(lines(p.x, 7.4, 0.5, w.x), smoothstep(4.9, 5.0, p.y)), low);
    room = floor(vec2(p.x / 3.7, p.y / 3.0)); glass = 1.0 - wall;
    col = mix(vec3(0.075, 0.085, 0.09) * (0.8 + 0.6 * mix(th(room + 1.0), 0.5, far)), vec3(0.70, 0.66, 0.58), wall);`));
  put(walls.hilton, facade(uNight, 'hilton', 0.36, `
    float q = p.y - 14.2, slab = lines(q, 3.3, 0.3, w.y), post = lines(p.x, 4.1, 0.16, w.x), mull = lines(p.x, 1.37, 0.05, w.x), wall = max(slab, max(post, mull));
    room = floor(vec2(p.x / 4.1, q / 3.3)); glass = 1.0 - wall;
    col = mix(vec3(0.07, 0.09, 0.10) * (0.8 + 0.6 * mix(th(room + 4.0), 0.5, far)), vec3(0.66, 0.66, 0.63), wall);`));
  put(walls.works, facade(uNight, 'works', 0.0, `
    float slab = lines(p.y, 3.65, 0.32, w.y), post = lines(p.x, 5.2, 0.35, w.x), c = max(slab, post), fill = step(0.45, mix(th(floor(vec2(p.x / 5.2, p.y / 3.65))), 0.6, far)) * (1.0 - smoothstep(150.0, 165.0, p.y));
    col = mix(mix(vec3(0.05, 0.05, 0.05), vec3(0.17, 0.20, 0.21), fill), vec3(0.42, 0.41, 0.39), c);
    glow = vec3(1.0, 0.75, 0.45) * 0.25 * step(0.965, th(floor(vec2(p.x / 5.2, p.y / 3.65)) + 9.0)) * (1.0 - c) * (1.0 - far);`));
  put(walls.base, facade(uNight, 'fort-base', 0.4, `
    float slab = max(lines(p.y, 4.4, 0.7, w.y), step(13.2, p.y) * step(p.y, 14.6)), post = lines(p.x, 4.2, 0.4, w.x), mull = lines(p.x, 1.4, 0.06, w.x), wall = max(slab, max(post, mull));
    room = floor(vec2(p.x / 4.2, p.y / 4.4)); glass = 1.0 - wall;
    col = mix(vec3(0.07, 0.085, 0.095) * (0.8 + 0.6 * mix(th(room + 6.0), 0.5, far)), vec3(0.64, 0.61, 0.55), wall);`));
  put(walls.stone, facade(uNight, 'fort-stone', 0.3, `
    float f = p.y < 6.6 ? p.y : p.y - 6.6, x = abs(fract(p.x / 3.4) * 3.4 - 1.7);
    float open = (1.0 - smoothstep(0.62 - w.x, 0.62 + w.x, x)) * smoothstep(1.3 - w.y, 1.3 + w.y, f) * (1.0 - smoothstep(4.7 - w.y, 4.7 + w.y, f));
    float bar = max(1.0 - smoothstep(0.03, 0.03 + w.x, x), lines(f, 0.85, 0.03, w.y));
    float joint = max(lines(p.y, 0.6, 0.02, w.y), lines(p.x + step(0.5, fract(p.y / 1.2)) * 0.6, 1.2, 0.02, w.x));
    room = floor(vec2(p.x / 3.4, p.y / 6.6)); glass = open * (1.0 - bar);
    col = mix(vec3(0.47, 0.35, 0.225) * (1.0 - 0.2 * joint), mix(vec3(0.06, 0.06, 0.055), vec3(0.30, 0.24, 0.17), bar), open);`));
  put(solid, addLampLight(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 })));
  const lit = addLampLight(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide, emissive: 0xffc98a, emissiveIntensity: 0 }));
  put(old, lit);
  for (const s of signs) group.add(s);
  group.position.set(X, 0, Z);
  const glow = signs.map((s) => s.material as THREE.MeshStandardMaterial);
  return { group, update(night: number) { uNight.value = night; lit.emissiveIntensity = night * 0.12; for (const m of glow) m.emissiveIntensity = 0.2 + night * 0.8; } };
}
