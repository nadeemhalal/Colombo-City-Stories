import * as THREE from 'three';
import { AREA_KINDS, type CityData, type Flat } from '../types';
import type { Collision } from './collision';
import { addLampLight } from './lamplight';
import { type Frame, box, claimSite, facade, frame, lettering, lid, outlineWalls, px, pz, rectFrames, rectOf, relative, solidBuilder, wallBox, wallBuilder } from './towerKit';

// Majestic City and Havelock City Mall (with the Mireka Tower beside it) on their mapped outlines, and the entrance
// of One Galle Face. The look is judged from photographs; the tower's height is the published one.

const C = (h: number) => new THREE.Color(h);
type P3 = [number, number, number];

/** u runs along the front, left to right as seen from the street; d straight out of the building */
export const MAJESTIC = frame(1369.8, 4520.5, -0.3083, -0.9513, 0.9513, -0.3083);
export const MAJESTIC_DOOR = 29.85, MAJESTIC_H = 19.4;
export const HAVELOCK = frame(2785.45, 5755.05, -0.9824, -0.1868, 0.1868, -0.9824);
export const HAVELOCK_H = 25.6;
const OGF = frame(177.4, 796, 0.31, 0.951, -0.951, 0.31);

const sites = new Map<string, Flat>();
/** Call before the buildings are built. */
export function prepareMalls(city: CityData) {
  const claim = (names: RegExp, x: number, z: number, r: number, clear: (x: number, z: number) => boolean) => { for (const [n, p] of claimSite(city, names, x, z, r, clear)) sites.set(n, p); };
  claim(/^majestic city/i, 1309, 4514, 110, () => false);
  // the plaza inside the curve, the forecourt on Havelock Road and the gardens between the apartment towers
  claim(/^(havelock city mall|mireka tower)$/i, 2770, 5740, 190, (x, z) => (x > 2695 && x < 2875 && z > 5650 && z < 5750) || (x > 2835 && x < 2870 && z < 5795 && z > 5700) || (x > 2640 && x < 2732 && z > 5675 && z < 5838));
  if (hasMajestic()) pave(city, rectOf(MAJESTIC, -4, 62, 0, 9, 0, 0));
  if (hasHavelock()) pave(city, [...site('Havelock City Mall')!.slice(0, 28), 2866, 5757, 2873, 5735, 2844, 5700, 2826, 5679, 2800, 5698, 2777, 5733, 2739, 5722]);
  if (city.buildings.some((b) => b.n === 'One Galle Face')) pave(city, rectOf(OGF, -42, 42, 0, 17, 0, 0));
}
const site = (n: string) => sites.get(n);
/** paving in front of the doors, wound the way the map's own areas are */
function pave(city: CityData, p: Flat) {
  let a = 0;
  for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length; a += p[i] * p[j + 1] - p[j] * p[i + 1]; }
  const q = p.slice();
  if (a < 0) for (let i = 0; i < p.length; i += 2) { q[i] = p[p.length - 2 - i]; q[i + 1] = p[p.length - 1 - i]; }
  city.areas.push({ k: AREA_KINDS.indexOf('paved'), p: q });
}
export const hasMajestic = () => !!site('Majestic City Shopping Mall'), hasHavelock = () => !!site('Havelock City Mall');

export function buildMalls(collision: Collision, ogf: boolean) {
  const group = new THREE.Group(), uNight = { value: 0 }, signs: THREE.Mesh[] = [];
  group.name = 'malls';
  const paint = addLampLight(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }));
  const put = (g: THREE.Group, mb: ReturnType<typeof solidBuilder>, m: THREE.Material) => { if (!mb.count) return; const o = new THREE.Mesh(mb.build(), m); o.castShadow = o.receiveShadow = true; g.add(o); };
  const start = (name: string, x: number, z: number) => { const g = new THREE.Group(); g.name = name; g.position.set(x, 0, z); group.add(g); return g; };
  const local = (f: Frame, x: number, z: number): Frame => ({ ...f, ox: f.ox - x, oz: f.oz - z });
  const sign = (g: THREE.Group, text: string, h: number, col: number, f: Frame, u: number, y: number, d: number) => { const s = lettering(text, h, col, f, u, y, d); signs.push(s); g.add(s); };
  const white = C(0xe8e8e4), cream = C(0xd8cdb8), roof = C(0x97958e), green = C(0x4a7a33), steel = C(0x3a4247);

  const glassy = facade(uNight, 'mall-glass', 0.75, `
    float bar = max(lines(p.x, 2.4, 0.07, w.x), lines(p.y, 2.05, 0.06, w.y)), slab = lines(p.y, 6.2, 0.3, w.y);
    room = floor(vec2(p.x / 4.8, p.y / 6.2)); glass = 1.0 - max(bar, slab);
    col = mix(vec3(0.10, 0.16, 0.18) * (0.8 + 0.6 * mix(th(room + 2.0), 0.5, far)), vec3(0.62, 0.64, 0.64), max(bar, slab));`);

  // ---------- Majestic City ----------
  const mc = site('Majestic City Shopping Mall');
  if (mc) {
    const X = 1310, Z = 4515, g = start('majestic-city', X, Z), f = local(MAJESTIC, X, Z), H = MAJESTIC_H, W = 59.7;
    const solid = solidBuilder(), walls = wallBuilder(), tall = wallBuilder(), glass = wallBuilder();
    const red = C(0xb5342a), dark = C(0x7d231d);
    outlineWalls(walls, relative(mc, X, Z), 0, H); lid(solid, relative(mc, X, Z), H, roof);
    for (const { f: q, w } of rectFrames(mc, X, Z)) box(solid, q, 0, w, H - 0.5, H + 0.9, -0.4, 0.25, cream);
    collision.addPolygon(mc, undefined, H);
    // the cinemas: a tall plain block at the southern end
    wallBox(tall, solid, f, 0.3, 37, H, 31, -52, -5, roof);
    box(solid, f, 0, 37.3, 30.4, 31.8, -52.3, -4.7, cream); box(solid, f, 12, 24, 31.8, 34.5, -34, -22, cream, false);
    collision.addPolygon(rectOf(MAJESTIC, 0.3, 37, -52, -5, 0, 0), undefined, 31.5, H - 1);
    // the red band with the name, hanging over the pavement and round the corner into Station Road
    box(solid, f, -2.6, 40, 5.6, 14.6, 0, 2.8, red); box(solid, f, -2.6, 0, 5.6, 14.6, -26, 0, red);
    for (const y of [5.4, 14.6]) { box(solid, f, -2.8, 40.2, y, y + 0.35, 0, 3, dark); box(solid, f, -2.8, 0, y, y + 0.35, -26.2, 0, dark); }
    collision.addPolygon(rectOf(MAJESTIC, -2.6, 40, 0, 2.8, 0, 0), undefined, 14.9, 5.4); collision.addPolygon(rectOf(MAJESTIC, -2.6, 0, -26, 0, 0, 0), undefined, 14.9, 5.4);
    sign(g, 'Majestic', 3.9, 0xf6efe2, f, 15.6, 11.2, 2.86); sign(g, 'City', 3.3, 0xf6efe2, f, 21.6, 8.2, 2.86);
    // the glass hall at the northern end, in a white frame
    wallBox(glass, solid, f, 41.5, W - 0.6, 0.3, 17.6, -6, 2.2, roof);
    for (const u of [40.6, W - 0.9]) box(solid, f, u, u + 1, 0, 18.5, -0.5, 2.7, white, false);
    box(solid, f, 40.6, W + 0.1, 17.4, 18.6, -0.5, 2.8, white);
    collision.addPolygon(rectOf(MAJESTIC, 40.6, W + 0.1, 0, 2.7, 0, 0), undefined, 18.6);
    // shop windows under the band, leaving the way in open
    for (const [a, b] of [[1, 24.2], [35.4, 40]]) { wallBox(glass, solid, f, a, b, 0.4, 4.9, -0.3, 0.25, steel); for (let u = a; u <= b; u += 4.64) box(solid, f, u - 0.35, u + 0.35, 0, 5.5, 0, 0.6, cream, false); }
    for (let u = 1; u < 60; u += 8) box(solid, f, u, u + 3.4, H, H + 1.8, -66 - (u % 3), -60, C(0xb6b4ad), false);
    put(g, walls, facade(uNight, 'majestic', 0.3, `
      float shop = 1.0 - smoothstep(4.8 - w.y, 4.8 + w.y, p.y), post = lines(p.x, 5.0, 0.4, w.x);
      float joint = max(lines(p.x, 2.5, 0.03, w.x), lines(p.y - 5.0, 2.4, 0.03, w.y)), win = lines(p.y - 8.0, 5.0, 0.7, w.y) * (1.0 - post) * step(5.5, p.y);
      room = floor(vec2(p.x / 5.0, p.y / 5.0)); glass = max(shop * (1.0 - post), win);
      col = mix(vec3(0.62, 0.55, 0.45) * (1.0 - 0.16 * joint), vec3(0.09, 0.11, 0.12), glass);`));
    put(g, tall, facade(uNight, 'majestic-cinema', 0.0, `
      vec2 cell = floor(p / vec2(4.6, 3.0));
      float joint = max(lines(p.x, 4.6, 0.05, w.x), lines(p.y, 3.0, 0.05, w.y));
      col = vec3(0.60, 0.54, 0.46) * (0.95 + 0.09 * mix(th(cell), 0.5, far)) * (1.0 - 0.3 * joint);`));
    put(g, glass, glassy); put(g, solid, paint);
  }

  // ---------- Havelock City Mall and the Mireka Tower ----------
  const hc = site('Havelock City Mall');
  if (hc) {
    const X = 2785, Z = 5765, g = start('havelock-city-mall', X, Z), H = HAVELOCK_H, p = relative(hc, X, Z), n = p.length / 2;
    const solid = solidBuilder(), curve = wallBuilder(), plain = wallBuilder(), glass = wallBuilder();
    lid(solid, p, H, C(0x8f9a78)); collision.addPolygon(hc, undefined, H);
    let along = 0, area = 0;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; area += p[i * 2] * p[j * 2 + 1] - p[j * 2] * p[i * 2 + 1]; }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ax = p[i * 2], az = p[i * 2 + 1], w = Math.hypot(p[j * 2] - ax, p[j * 2 + 1] - az), ux = (p[j * 2] - ax) / w, uz = (p[j * 2 + 1] - az) / w, s = Math.sign(area);
      const f = frame(ax, az, ux, uz, uz * s, -ux * s), front = i < 12, mb = front ? curve : plain;
      const c: P3[] = [[ax, 0, az], [p[j * 2], 0, p[j * 2 + 1]], [p[j * 2], H, p[j * 2 + 1]], [ax, H, az]];
      const b = mb.count;
      c.forEach((v, k) => mb.vert(v[0], v[1], v[2], f.dx, 0, f.dz, undefined, { aU: [along + (k === 1 || k === 2 ? w : 0)] }));
      mb.triFacing(b, b + 1, b + 2, f.dx, 0, f.dz); mb.triFacing(b, b + 2, b + 3, f.dx, 0, f.dz);
      along += w;
      if (front) {
        // sweeping white bands, a glass canopy over the pavement, and planting hanging over the top
        box(solid, f, -0.1, w + 0.1, 5.9, 7, -0.2, 0.9, white); box(solid, f, -0.1, w + 0.1, 12.6, 13.3, -0.2, 0.6, white); box(solid, f, -0.1, w + 0.1, 18.9, 19.6, -0.2, 0.6, white);
        box(solid, f, -0.1, w + 0.1, H - 1.9, H + 0.4, -0.3, 1.5, white); box(solid, f, -0.1, w + 0.1, H + 0.4, H + 1.4, -1.8, 1.2, green, false); box(solid, f, -0.1, w + 0.1, H - 0.4, H + 0.6, 1.2, 1.8, green, false);
      } else { box(solid, f, 0, w, H - 0.8, H + 0.8, -0.4, 0.4, white); if (w > 12) box(solid, f, 0, w, H, H + 1.3, -2.2, -0.6, green, false); }
      // the end towards Havelock Road: glass boxes in white frames, some with a poster in them
      if (Math.abs(w - 26.4) < 1.5 && f.dx > 0.5) {
        const cols = 3, cw = (w - 1.2) / cols, pics = [0x7b4a86, 0x2f6f86, 0xc9a24a, 0xb64d5d, 0x3f7a5a];
        for (let a = 0; a < cols; a++) for (let r = 0; r < 3; r++) {
          const u = 0.6 + a * cw, y = 6.2 + r * 6.3, out = 1.2 + ((a + r) % 2) * 0.8;
          box(solid, f, u, u + cw, y, y + 0.55, -0.1, out, white); box(solid, f, u, u + cw, y + 5.75, y + 6.3, -0.1, out, white);
          for (const q of [u, u + cw - 0.55]) box(solid, f, q, q + 0.55, y + 0.5, y + 5.8, -0.1, out, white, false);
          wallBox(glass, solid, f, u + 0.55, u + cw - 0.55, y + 0.55, y + 5.75, 0, 0.3, white);
          if ((a * 2 + r) % 3 !== 1) { box(solid, f, u + 1.4, u + cw - 1.4, y + 1.1, y + 5.2, 0.2, 0.5, C(pics[(a * 3 + r) % 5]), false); box(solid, f, u + 2.2, u + cw - 2.2, y + 1.9, y + 2.5, 0.4, 0.55, white, false); }
        }
        sign(g, 'HAVELOCK CITY MALL', 1.7, 0x4b3a63, f, w / 2, 4.6, 0.35);
      }
    }
    // the name over the way in, on a dark screen
    const f = local(HAVELOCK, X, Z);
    box(solid, f, -7.6, 7.6, 7.4, 12.4, 0, 0.75, C(0x3b2350)); sign(g, 'havelock city', 1.35, 0xf2ecf8, f, 0, 11, 0.82); sign(g, 'mall', 2.7, 0xf2ecf8, f, 0, 9.1, 0.82);
    const fins = `
      float q = p.y - 0.4, fin = lines(p.x, 1.55, 0.13, w.x) * step(7.0, p.y), slab = lines(q, 6.3, 0.5, w.y);
      float solidPart = step(0.62, mix(th(floor(vec2(p.x / 9.3, q / 6.3)) + 5.0), 0.5, far)) * step(7.0, p.y);
      float post = lines(p.x, 6.2, 0.22, w.x), wall = max(max(fin, slab), max(post, solidPart * 0.92));
      room = floor(vec2(p.x / 6.2, q / 6.3)); glass = 1.0 - wall;
      col = mix(vec3(0.10, 0.15, 0.17) * (0.8 + 0.6 * mix(th(room), 0.5, far)), vec3(0.70, 0.71, 0.70), wall);`;
    put(g, curve, facade(uNight, 'havelock-front', 0.8, fins));
    put(g, plain, facade(uNight, 'havelock-back', 0.35, `
      float joint = max(lines(p.x, 3.1, 0.04, w.x), lines(p.y, 2.1, 0.04, w.y)), win = lines(p.y - 3.2, 6.3, 0.8, w.y) * (1.0 - lines(p.x, 6.2, 1.2, w.x));
      room = floor(vec2(p.x / 6.2, p.y / 6.3)); glass = win; col = mix(vec3(0.66, 0.66, 0.63) * (1.0 - 0.2 * joint), vec3(0.09, 0.12, 0.13), win);`));
    put(g, glass, glassy);

    const mt = site('Mireka Tower');
    if (mt) {
      const T = 210, q = relative(mt, X, Z), shaft = wallBuilder();
      outlineWalls(shaft, q, 0, T - 6); lid(solid, q, T - 6, roof); collision.addPolygon(mt, undefined, T);
      for (const { f: e, w } of rectFrames(mt, X, Z)) {
        // pale piers from the ground to an open crown
        const k = Math.round(w / 3.3);
        for (let i = 0; i <= k; i++) { const u = (i * (w - 0.7)) / k; box(solid, e, u, u + 0.7, 9, T, -0.3, 0.75, white, false); }
        box(solid, e, -0.3, w + 0.3, T - 0.9, T, -0.8, 0.8, white); box(solid, e, -0.3, w + 0.3, 8.2, 9.4, -0.3, 0.9, white);
        for (const u of [-0.2, w - 1.3]) box(solid, e, u, u + 1.5, 0, T, -0.4, 0.85, white, false);
      }
      put(g, shaft, facade(uNight, 'mireka', 0.24, `
        float slab = lines(p.y, 4.1, 0.55, w.y), mull = lines(p.x, 1.65, 0.06, w.x), wall = max(slab, mull);
        room = floor(vec2(p.x / 6.6, p.y / 4.1)); glass = 1.0 - wall;
        col = mix(vec3(0.09, 0.14, 0.17) * (0.8 + 0.5 * mix(th(room), 0.5, far)), vec3(0.52, 0.54, 0.54), wall);`));
    }
    put(g, solid, paint);
  }

  // ---------- the way into One Galle Face: a tall dark glass hall between stone walls, and the ring in front ----------
  if (ogf) {
    const X = 177, Z = 796, g = start('ogf-entrance', X, Z), f = local(OGF, X, Z), solid = solidBuilder(), glass = wallBuilder(), stone = C(0xcdbfa4);
    wallBox(glass, solid, f, -13, 13, 5.9, 24.5, 0, 0.7, steel);
    for (const u of [-15.4, 13]) box(solid, f, u, u + 2.4, 5.6, 27, -0.2, 1.5, stone); box(solid, f, -15.4, 15.4, 24.5, 27.4, -0.2, 1.7, stone);
    for (let u = -13; u <= 13.01; u += 4.33) box(solid, f, u - 0.12, u + 0.12, 5.9, 24.5, 0.6, 1, steel, false);
    sign(g, 'ONE GALLE FACE', 1.9, 0x2a2f33, f, 0, 25.9, 1.78);
    // screens either side
    for (const [u, a, b, top, low] of [[-23.5, 0x1f6f8a, 0xe9f0f2, 'FASHION', 'Level 1'], [23.5, 0xb8562f, 0xf6e7c8, 'FOOD COURT', 'Level 3']] as const) {
      box(solid, f, u - 5.4, u + 5.4, 10.6, 18.4, 0, 0.6, steel); box(solid, f, u - 5.1, u + 5.1, 10.9, 18.1, 0.5, 0.68, C(a), false);
      sign(g, top, 1.45, b, f, u, 15.4, 0.74); sign(g, low, 1, b, f, u, 13, 0.74);
    }
    // a low planted wall with the name in letters, and the silver-blue ring
    box(solid, f, 12.6, 27.4, 0, 1, 4.6, 5.4, stone, false); box(solid, f, 12.8, 27.2, 0.6, 1.35, 3.6, 4.6, green, false);
    sign(g, 'ONE GALLE FACE', 1.5, 0x2c4f8f, f, 20.6, 1.75, 5.2);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.35, 0.62, 12, 40), new THREE.MeshStandardMaterial({ color: 0x8fa3c4, roughness: 0.35, metalness: 0.45 }));
    ring.position.set(px(f, 10.2, 4.6), 2.95, pz(f, 10.2, 4.6)); ring.rotation.y = Math.atan2(f.dx, f.dz); ring.castShadow = true;
    g.add(ring);
    collision.addPolygon(rectOf(OGF, 12.6, 27.4, 3.6, 5.4, 0, 0), undefined, 1.35); collision.addPolygon(rectOf(OGF, 7.6, 12.6, 4, 5.2, 0, 0), undefined, 5.6);
    collision.addPolygon(rectOf(OGF, -15.4, 15.4, 0, 1.6, 0, 0), undefined, 27.4, 5.6);
    put(g, glass, glassy); put(g, solid, paint);
  }

  return { group, update(night: number) { uNight.value = night; for (const s of signs) (s.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.22 + night * 0.75; } };
}
