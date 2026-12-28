import * as THREE from 'three';
import type { CityData, Flat } from '../types';
import type { Collision } from './collision';
import { addLampLight } from './lamplight';
import { type Frame, box, facade, frame, lettering, px, pz, rectOf, solidBuilder, wallBuilder } from './towerKit';
import { archWall, awning, balustrade, hipRoof, pane } from './masonry';

// The Galle Face Hotel's long white front on the green, from a photograph: three pavilions with tiled roofs, two
// wings between them with an arcade along the ground floor and a terrace on top of it. It stands on the mapped
// outline; heights are judged from the photo.

/** u runs along the front from the sea to Galle Road, d straight out towards the green */
export const HOTEL = frame(307.5, 1569.4, 0.9515, -0.3077, -0.3077, -0.9515);
const L: Frame = { ...HOTEL, ox: 0, oz: 0 };
const BACK = -25.6, ARCADE = 5.7, WING = 15, PAVILION = 19;
/** the way in: the middle arch of the middle pavilion */
export const HOTEL_DOOR = { u: 46, d: -5.65 };
const PARTS = [
  { u0: 0, u1: 14.7, d: 0, bays: 3 }, { u0: 14.7, u1: 38.6, d: -11.45, bays: 6 }, { u0: 38.6, u1: 53.4, d: -5.65, bays: 3 },
  { u0: 53.4, u1: 77.6, d: -13, bays: 6 }, { u0: 77.6, u1: 90.8, d: -3.3, bays: 3 },
];
const near = (p: Flat, x: number, z: number) => p.length > 0 && Math.abs(p[0] - x) < 1.5 && Math.abs(p[1] - z) < 1.5;
let found = false, annex: Flat = [];

/** Call before the buildings are built. */
export function prepareGalleFaceHotel(city: CityData) {
  for (const b of city.buildings) {
    if (near(b.p, 307.5, 1569.4)) {
      b.model = true; found = true;
      // the round hall behind the pavilion by the road
      annex = [401.8, 1565.7, 408.7, 1566.2, 410.4, 1568.5, 414, 1580.7, 406, 1588.3, 400.4, 1588.6, 393.9, 1585.7, 390.3, 1581, 390, 1569.5];
    } else if ([[380.8, 1604.6], [348.7, 1582.6], [341.1, 1670.4]].some(([x, z]) => near(b.p, x, z))) { b.s = 2; b.hotel = true; b.paint = 0xf0ebde; }
    else if (b.p[0] > 285 && b.p[0] < 330 && b.p[1] > 1520 && b.p[1] < 1548) b.paint = 0xf0ebde; // the low buildings by the sea wall
  }
}
export const hasGalleFaceHotel = () => found;

export function buildGalleFaceHotel(collision: Collision) {
  const group = new THREE.Group();
  group.name = 'galle-face-hotel';
  if (!found) return { group, update(_night: number) {} };
  const mb = solidBuilder(), glass = wallBuilder(), uNight = { value: 0 }, C = (h: number) => new THREE.Color(h);
  const white = C(0xfaf1dc), trim = C(0xfbf8ef), shade = C(0xd9d2c2), tile = C(0xb4552f), cloth = C(0xf6f2e6), wood = C(0x6d3a22), stone = C(0xb8b0a0);
  let id = 0;
  const solid = (u0: number, u1: number, d0: number, d1: number, h: number, y0 = 0) => collision.addPolygon(rectOf(L, u0, u1, d0, d1, HOTEL.ox, HOTEL.oz), undefined, h, y0);
  /** the three rows of windows between u0 and u1 of any wall */
  const window = (f: Frame, u: number, d: number, y0: number, y1: number, w = 1.15) => {
    box(mb, f, u - w / 2 - 0.16, u + w / 2 + 0.16, y0 - 0.18, y0, d, d + 0.22, trim);
    for (const s of [-1, 1]) box(mb, f, u + s * (w / 2 + 0.08) - 0.08, u + s * (w / 2 + 0.08) + 0.08, y0, y1 + 0.1, d, d + 0.1, trim, false);
    pane(glass, f, u, w, y0, y1, d + 0.03, id++);
    awning(mb, f, u, w + 0.35, y1 + 0.42, d, cloth);
  };
  const band = (f: Frame, u0: number, u1: number, y: number, d: number, h = 0.3, out = 0.28) => box(mb, f, u0 - out, u1 + out, y, y + h, d - 0.4, d + out, trim);

  /** one side of a pavilion: round-headed ground floor windows, two rows of windows, an open gallery under the eaves */
  const pavilionSide = (f: Frame, w: number, d: number, bays: number, ground: boolean) => {
    const step = w / (bays + 0.55), first = (w - step * (bays - 1)) / 2;
    for (const y of [ARCADE, 10.4, 15]) band(f, 0, w, y, d);
    for (const u of [0.45, w - 0.45]) box(mb, f, u - 0.45, u + 0.45, 0, PAVILION - 0.4, d, d + 0.16, trim, false);
    for (let i = 0; i < bays; i++) {
      const u = first + i * step;
      if (ground) { box(mb, f, u - 0.95, u + 0.95, 0.7, 0.9, d, d + 0.2, trim); pane(glass, f, u, 1.5, 0.9, 4.3, d + 0.04, id++, true); for (const s of [-1, 1]) box(mb, f, u + s * 0.8 - 0.07, u + s * 0.8 + 0.07, 0.9, 3.55, d, d + 0.12, wood, false); }
      window(f, u, d, 7.3, 9.1); window(f, u, d, 11.6, 13.3);
    }
    // the gallery: dark glass set between short piers, a railing below and one long awning above
    const g0 = 1.3, g1 = w - 1.3, n = bays + 2;
    for (let i = 0; i < n; i++) pane(glass, f, g0 + ((i + 0.5) * (g1 - g0)) / n, (g1 - g0) / n - 0.35, 15.9, 17.4, d + 0.03, id++);
    awning(mb, f, w / 2, g1 - g0 + 0.3, 17.95, d, cloth, 0.4, 0.75);
    balustrade(mb, f, g0, g1, 15.3, d + 0.2, trim);
  };

  PARTS.forEach(({ u0, u1, d, bays }, k) => {
    const w = u1 - u0, f = frame(px(L, u0, d), pz(L, u0, d), L.ux, L.uz, L.dx, L.dz), depth = d - BACK, tall = k % 2 === 0;
    const top = tall ? PAVILION : WING;
    box(mb, f, 0, w, 0, top, -depth, 0, white, false);
    solid(u0, u1, BACK, d, top + 1);
    box(mb, f, -0.12, w + 0.12, 0, 0.6, -depth, 0.14, stone, false);
    if (tall) {
      const middle = k === 2;
      pavilionSide(f, w, 0, bays, !middle);
      // the sides that stand clear of the wings, and the whole wall towards the sea and the road
      const left = frame(px(f, 0, 0), pz(f, 0, 0), -f.dx, -f.dz, -f.ux, -f.uz), right = frame(px(f, w, 0), pz(f, w, 0), -f.dx, -f.dz, f.ux, f.uz);
      const clear = [k === 0 ? depth : k === 2 ? 5.8 : 9.7, k === 4 ? depth : k === 2 ? 7.35 : 11.45];
      [left, right].forEach((q, i) => {
        const whole = (i === 0 && k === 0) || (i === 1 && k === 4);
        if (whole) pavilionSide(q, clear[i], 0, 6, true);
        else for (let u = 1.7; u < clear[i] - 0.8; u += 2.9) { window(q, u, 0, 7.3, 9.1); window(q, u, 0, 11.6, 13.3); if (u < clear[i] - 1) pane(glass, q, u, 1.7, 15.9, 17.4, 0.03, id++); }
      });
      if (middle) {
        // three open arches; the middle one is the way in
        const arches = [2.9, w / 2, w - 2.9].map((u) => ({ u, w: 3, spring: 3.1 }));
        archWall(mb, f, 0, w, 0, ARCADE, 0.75, 0.7, [arches[0], { u: w / 2, w: 4.3, spring: 2.95 }, arches[2]], white, shade);
        for (const a of [arches[0], arches[2]]) pane(glass, f, a.u, 1.7, 0.7, 4.1, 0.03, id++, true);
        band(f, 0, w, ARCADE, 0.78);
        balustrade(mb, f, 0.2, w - 0.2, ARCADE + 0.3, 0.75, trim);
        const sign = lettering('GALLE FACE HOTEL', 0.62, 0x7a5a24, f, w / 2, 10.05, 0.06);
        group.add(sign);
      }
      hipRoof(mb, f, 0, w, -depth, 0, PAVILION, 0.42, tile, trim, 1.1, true);
      // brackets under the eaves
      for (let u = 0.4; u < w; u += 0.75) box(mb, f, u - 0.1, u + 0.1, PAVILION - 0.62, PAVILION - 0.28, 0, 0.75, trim, false);
    } else {
      // the arcade in front, with the terrace on it
      const OUT = 4.4, step = w / bays;
      archWall(mb, f, 0, w, 0, ARCADE, OUT, 0.6, Array.from({ length: bays }, (_, i) => ({ u: (i + 0.5) * step, w: 3, spring: 3 })), white, shade);
      for (let i = 0; i <= bays; i++) box(mb, f, Math.max(0, i * step - 0.3), Math.min(w, i * step + 0.3), 0, ARCADE, OUT, OUT + 0.18, trim, false);
      box(mb, f, 0, w, ARCADE - 0.35, ARCADE + 0.05, 0, OUT, shade);
      box(mb, f, 0, w, 0, 0.12, 0, OUT + 0.1, stone, false);
      band(f, 0.3, w - 0.3, ARCADE, OUT, 0.3);
      balustrade(mb, f, 0.3, w - 0.3, ARCADE + 0.3, OUT, trim);
      collision.addPolygon(rectOf(L, u0, u1, d, d + OUT, HOTEL.ox, HOTEL.oz), undefined, ARCADE + 0.05, ARCADE - 0.35);
      for (let i = 0; i <= bays; i++) { const a = u0 + i * step, r = step / 2 - 1.5; solid(Math.max(u0, a - r), Math.min(u1, a + r), d + OUT - 0.6, d + OUT + 0.18, ARCADE); }
      for (let i = 0; i < bays; i++) {
        const u = (i + 0.5) * step;
        pane(glass, f, u, 1.7, 0.3, 4, 0.04, id++, true);
        window(f, u, 0, 6.9, 9); window(f, u, 0, 11.4, 13.1);
        box(mb, f, i * step - 0.14, i * step + 0.14, ARCADE, WING, 0, 0.12, trim, false);
      }
      band(f, 0, w, 10.2, 0, 0.22, 0.14); band(f, 0, w, 14.2, 0, 0.3, 0.2);
      hipRoof(mb, f, -4, w + 4, -depth, 0, WING, 0.34, tile, trim, 0.7);
    }
  });
  // the round hall
  {
    const rel = annex.map((v, i) => v - (i % 2 ? HOTEL.oz : HOTEL.ox)), n = rel.length / 2, H = 8.5;
    let mx = 0, mz = 0;
    for (let i = 0; i < n; i++) { mx += rel[i * 2] / n; mz += rel[i * 2 + 1] / n; }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ax = rel[i * 2], az = rel[i * 2 + 1], bx = rel[j * 2], bz = rel[j * 2 + 1], w = Math.hypot(bx - ax, bz - az);
      let nx = (bz - az) / w, nz = -(bx - ax) / w;
      if (nx * ((ax + bx) / 2 - mx) + nz * ((az + bz) / 2 - mz) < 0) { nx = -nx; nz = -nz; }
      const f = frame(ax, az, (bx - ax) / w, (bz - az) / w, nx, nz);
      box(mb, f, 0, w, 0, H, -0.5, 0, white, false); band(f, 0, w, H - 0.5, 0, 0.5, 0.25);
      const c = Math.floor(w / 3.4);
      if (w < 24) for (let q = 0; q < c; q++) pane(glass, f, ((q + 0.5) * w) / c, 1.5, 0.8, 5, 0.04, id++, true);
      const b = mb.count, up = 2.6, out = 0.7;
      for (const v of [[ax + nx * out, H, az + nz * out], [bx + nx * out, H, bz + nz * out], [mx, H + up, mz]]) mb.vert(v[0], v[1], v[2], 0, 1, 0, tile);
      mb.triFacing(b, b + 1, b + 2, 0, 1, 0);
    }
    collision.addPolygon(annex, undefined, H + 1);
  }
  // tiled roofs over the hotel's other wings, which the map gives as plain blocks
  hipRoof(mb, L, 33.4, 55.2, -108, BACK, 14.7, 0.34, tile, trim, 0.6);
  for (const [a, b, c, d] of [[0.4, 15.6, -130.5, -106.6], [15, 37, -128, -110.2], [36.5, 53.2, -133, -108]]) hipRoof(mb, L, a, b, c, d, 14.7, 0.36, tile, trim, 0.6);

  const mat = addLampLight(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide, emissive: 0xffdca6, emissiveIntensity: 0 }));
  const panes = facade(uNight, 'gfh-glass', 0.6, `
    float x = fract(p.x / 10.0) * 10.0 - 5.0;
    room = vec2(floor(p.x / 10.0), floor(p.y / 4.5));
    float bar = max(lines(x, 20.0, 0.035, w.x), lines(p.y, 0.95, 0.03, w.y));
    glass = 1.0 - bar;
    col = mix(vec3(0.045, 0.055, 0.06) * (0.8 + 0.6 * th(room + 3.0)), vec3(0.16, 0.08, 0.045), bar);`, THREE.DoubleSide);
  for (const [b, m] of [[mb, mat], [glass, panes]] as const) {
    const o = new THREE.Mesh(b.build(), m);
    o.position.set(HOTEL.ox, 0, HOTEL.oz);
    o.castShadow = b === mb; o.receiveShadow = true;
    group.add(o);
  }
  for (const o of group.children) if (!(o as THREE.Mesh).receiveShadow) { o.position.x += HOTEL.ox; o.position.z += HOTEL.oz; }
  return { group, update(night: number) { uNight.value = night; mat.emissiveIntensity = night * 0.17; } };
}
