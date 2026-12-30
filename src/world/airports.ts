import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { CityData, Flat } from '../types';
import type { Collision } from './collision';
import { MeshBuilder, dropAfterUpload, flatPolygon, ribbon } from './geom';
import { surfaceMaterial } from './ground';
import { addLampLight } from './lamplight';
import { box, facade, frame, lettering, px, pz, solidBuilder, wallBox, wallBuilder, type Frame } from './towerKit';
import { BIA, DOM, PLAN, SMALL, at, bend, head, siteFrame, uv, type Site } from './airportSite';
import { AIRLINES, doorOf, noseOf, type AirlineId } from '../player/airliners';
import type { AircraftKind } from '../player/aircraft';

// Bandaranaike International Airport and the domestic one, from the outside: runways, taxiways, aprons, the terminal with
// its pier and boarding bridges, the tower, hangars and cargo sheds, lights and fences. The rooms are in airportInside.ts,
// the aircraft that come and go in game/flights.ts. Look: photographs of the real terminal (a long low front with a glazed
// band and ribbed brown storey above it, blue corners, a white pier with a blue skylight along its ridge).

const C = (h: number) => new THREE.Color(h);
const M = PLAN.mid;

/** what the maps show of them */
export function airportShapes(): { p: Flat; c: string }[] {
  const q = (s: Site, u0: number, u1: number, v0: number, v1: number): Flat => [...at(s, u0, v0), ...at(s, u1, v0), ...at(s, u1, v1), ...at(s, u0, v1)];
  const grass = '#cfdcb8', apron = '#c3c7ce', run = '#7f8790', house = '#b9b2c9';
  return [
    { p: q(BIA, -100, 2480, -95, 480), c: grass }, { p: q(BIA, M - 165, M + 165, 195, 452), c: apron }, { p: q(BIA, 310, 560, 150, 330), c: apron }, { p: q(BIA, 24, 1212, 139, 161), c: apron },
    { p: q(BIA, 24, 46, 0, 160), c: apron }, { p: q(BIA, 1189, 1211, 0, 160), c: apron }, { p: q(BIA, M - 136, M - 114, 150, 200), c: apron }, { p: q(BIA, M + 114, M + 136, 150, 200), c: apron },
    { p: q(BIA, 0, BIA.len, -24, 24), c: run }, { p: q(BIA, M - 13, M + 13, PLAN.tip, PLAN.back), c: house }, { p: q(BIA, M - 75, M + 75, PLAN.back, PLAN.front), c: house }, { p: q(BIA, M - 100, M + 100, 528, 602), c: '#d9d6cf' },
    { p: q(DOM, -20, DOM.len + 20, -34, 34), c: grass }, { p: q(DOM, 215, 600, 34, 112), c: apron }, { p: q(DOM, 240, 260, 0, 40), c: apron }, { p: q(DOM, 550, 570, 0, 40), c: apron }, { p: q(DOM, 0, DOM.len, -13, 13), c: run }, { p: q(DOM, 322, 382, 114, 130), c: house },
  ];
}

/** where an aircraft stands at a gate, nose to the pier */
export function gateSpot(n: number, kind: 'wide' | 'narrow') {
  const g = PLAN.gates.find((q) => q.n === n)!, [x, z] = at(BIA, M + g.s * (PLAN.pier + 10 + noseOf(kind)), g.v);
  return { x, z, h: head(BIA, -g.s, 0), g };
}
const doorAt = (x: number, z: number, h: number, d: [number, number, number]): [number, number] => [x + Math.sin(h) * d[2] + Math.cos(h) * d[0], z + Math.cos(h) * d[2] - Math.sin(h) * d[0]];

interface Bridge { n: number; hold: THREE.Group; docked: number; away: number; t: number; want: number }

export class Airports {
  group = new THREE.Group();
  /** aircraft nobody has boarded, free to fly: kind, x, z, heading, and the airline or two colours */
  readonly empty: [AircraftKind, number, number, number, number, number][] = [];
  private night = { value: 0 };
  private big = new THREE.Group();
  private small = new THREE.Group();
  private lamps: THREE.MeshBasicMaterial;
  private bridges: Bridge[] = [];
  private beacons: THREE.Mesh[] = [];
  private socks: THREE.Object3D[] = [];
  private signs: THREE.MeshStandardMaterial[] = [];
  private last = 0;
  private bigAt = at(BIA, 1000, 200);
  private smallAt = at(DOM, 400, 50);

  constructor(_city: CityData, private collision: Collision) {
    this.group.name = 'airports';
    this.group.add(this.big, this.small);
    this.lamps = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const ids = Object.keys(AIRLINES) as AirlineId[], up = head(BIA, 0, -1), upD = head(DOM, 0, -1);
    const [a, b, c, d] = PLAN.remote.map(([u, v]) => at(BIA, u, v)), [e, f, g] = SMALL.parked.map(([u, v]) => at(DOM, u, v));
    this.empty.push(['wide', ...a, up, ids.indexOf('taprobane'), 0], ['narrow', ...b, up, ids.indexOf('everpeak'), 0], ['narrow', ...c, up, ids.indexOf('kokis'), 0], ['prop', ...d, up, ids.indexOf('islet'), 0],
      ['prop', ...e, upD, ids.indexOf('hopper'), 0], ['commuter', ...f, upD, 0xf7f7f4, 0x1d6fb8], ['plane', ...g, upD, 0xf4f4f1, 0x1f8a5b]);
    this.ground();
    this.terminal();
    this.around();
    this.domestic();
  }

  // ---------- small helpers ----------
  private solid(f: Frame, u0: number, u1: number, d0: number, d1: number, h: number, y0 = 0) {
    this.collision.addPolygon([px(f, u0, d0), pz(f, u0, d0), px(f, u1, d0), pz(f, u1, d0), px(f, u1, d1), pz(f, u1, d1), px(f, u0, d1), pz(f, u0, d1)], undefined, h, y0);
  }
  private put(to: THREE.Group, mb: MeshBuilder, m: THREE.Material, shadow = true) {
    if (!mb.count) return;
    const mesh = new THREE.Mesh(mb.build(), m);
    mesh.castShadow = shadow; mesh.receiveShadow = true;
    to.add(mesh);
  }
  private sign(to: THREE.Group, text: string, h: number, col: number, f: Frame, u: number, y: number, d: number, back = false) {
    const m = lettering(text, h, col, f, u, y, d);
    if (back) m.rotation.y += Math.PI;
    this.signs.push(m.material as THREE.MeshStandardMaterial);
    to.add(m);
  }

  // ---------- on the ground ----------
  private ground() {
    const lay = (m: THREE.Material, k: number) => { m.polygonOffset = true; m.polygonOffsetFactor = m.polygonOffsetUnits = -k; return m; };
    for (const [to, s, big] of [[this.big, BIA, true], [this.small, DOM, false]] as const) {
      const green = new MeshBuilder(true), tar = new MeshBuilder(true), slab = new MeshBuilder(true), white = new MeshBuilder(true), yellow = new MeshBuilder(true), rubber = new MeshBuilder(true);
      const grid = (mb: MeshBuilder, u0: number, u1: number, v0: number, v1: number, y: number, c: THREE.Color, step = 60) => {
        const nu = Math.max(1, Math.ceil((u1 - u0) / step)), nv = Math.max(1, Math.ceil((v1 - v0) / step)), b = mb.count;
        for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const [x, z] = at(s, u0 + ((u1 - u0) * i) / nu, v0 + ((v1 - v0) * j) / nv); mb.vert(x, y, z, 0, 1, 0, c); }
        for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const q = b + i * (nv + 1) + j; mb.triFacing(q, q + 1, q + nv + 1, 0, 1, 0); mb.triFacing(q + 1, q + nv + 2, q + nv + 1, 0, 1, 0); }
      };
      const line = (mb: MeshBuilder, pts: [number, number][], w: number, y: number, r = 0, step = 5) => {
        const p = bend(pts.map(([u, v]) => at(s, u, v)), r, step), b = mb.count;
        ribbon(mb, p, w, y, false);
        for (let i = b; i < mb.count; i++) mb.col!.push(1, 1, 1);
      };
      const W = C(0xffffff), road = C(0x4b4c4e), old = C(0x5d5e5f), con = C(0xa3a29b), H = s.half, L = s.len;
      if (big) grid(green, -110, 2490, -100, 484, 0.02, C(0x6f8f45), 100); else grid(green, -30, L + 30, -33, 34, 0.025, C(0x7a9150), 40);
      grid(tar, big ? -60 : -6, big ? L + 60 : L + 6, -H - (big ? 7 : 1), H + (big ? 7 : 1), 0.05, C(0x565756)); grid(tar, 0, L, -H, H, 0.056, road);
      // runway paint
      const y = 0.075, bars = big ? 6 : 3, e = big ? 30 : 20;
      for (const [u0, d] of [[6, 1], [L - 6, -1]] as const) {
        for (let k = 0; k < bars; k++) for (const q of [1, -1]) { const v = q * (big ? 1.8 + k * 3.4 : 1.6 + k * 3.1); grid(white, Math.min(u0, u0 + d * e), Math.max(u0, u0 + d * e), v - 0.9, v + 0.9, y, W); }
        this.digits(white, s, big ? (d > 0 ? '04' : '22') : d > 0 ? '03' : '21', u0 + d * (e + (big ? 14 : 9)), d, big ? 9 : 6, y);
        const aim = big ? 300 : 110;
        for (const q of [1, -1]) grid(white, Math.min(u0 + d * aim, u0 + d * (aim + (big ? 45 : 20))), Math.max(u0 + d * aim, u0 + d * (aim + (big ? 45 : 20))), q * (big ? 9 : 5) - (big ? 3 : 1.2), q * (big ? 9 : 5) + (big ? 3 : 1.2), y, W);
        if (big) for (const u of [150, 450, 600]) for (let k = 0; k < (u === 150 ? 3 : u === 450 ? 2 : 1); k++) for (const q of [1, -1]) grid(white, Math.min(u0 + d * u, u0 + d * (u + 22)), Math.max(u0 + d * u, u0 + d * (u + 22)), q * (9 + k * 3) - 0.9, q * (9 + k * 3) + 0.9, y, W);
        // where the tyres touch down
        const t = big ? 360 : 130;
        for (const v of big ? [-6, -4.6, 4.6, 6, -3.6, 3.6, 0.3] : [-2, 2]) grid(rubber, Math.min(u0 + d * (t - (big ? 170 : 40)), u0 + d * (t + (big ? 330 : 60))), Math.max(u0 + d * (t - (big ? 170 : 40)), u0 + d * (t + (big ? 330 : 60))), v - 0.6, v + 0.6, 0.066, C(0x1c1c1d));
      }
      for (let u = big ? 90 : 60; u < L - (big ? 110 : 75); u += big ? 50 : 40) grid(white, u, u + (big ? 30 : 22), -0.45, 0.45, y, W);
      for (const q of [1, -1]) grid(white, 2, L - 2, q * (H - 1.2) - 0.4, q * (H - 1.2) + 0.4, y, W);
      // taxiways with their yellow lines
      const way = (pts: [number, number][], w: number, r: number, paint = true) => { line(tar, pts, w, 0.047, r, 8); if (paint) line(yellow, pts, 0.35, y, r, 4); };
      const fixTar = (b: number) => { for (let i = b * 3; i < tar.col!.length; i += 3) { tar.col![i] = old.r; tar.col![i + 1] = old.g; tar.col![i + 2] = old.b; } };
      let b = tar.count;
      if (big) {
        way([[72, 0], [35, 0], [35, PLAN.taxi], [1200, PLAN.taxi], [1200, 0], [1160, 0]], 23, 42);
        for (const q of [1, -1]) { way([[M + q * PLAN.lane, 448], [M + q * PLAN.lane, PLAN.taxi], [M + q * PLAN.lane - 90, PLAN.taxi]], 23, 40); if (q > 0) way([[M + PLAN.lane, 240], [M + PLAN.lane, PLAN.taxi], [M + PLAN.lane + 90, PLAN.taxi]], 23, 40); }
        fixTar(b);
        grid(slab, M + PLAN.pier, M + 172, 192, 430, 0.052, con); grid(slab, M - 172, M - PLAN.pier, 192, 430, 0.052, con); grid(slab, M + 76, M + 172, 430, 456, 0.052, con); grid(slab, M - 172, M - 76, 430, 456, 0.052, con); grid(slab, 306, 566, 160, 332, 0.052, con);
        // joints between the slabs
        const seam = (u0: number, u1: number, v0: number, v1: number) => { for (let u = u0; u <= u1; u += 7.5) grid(rubber, u - 0.05, u + 0.05, v0, v1, 0.064, C(0x5a5954), 1e4); for (let v = v0; v <= v1; v += 7.5) grid(rubber, u0, u1, v - 0.05, v + 0.05, 0.064, C(0x5a5954), 1e4); };
        seam(M + 13, M + 172, 192, 430); seam(M - 172, M - 13, 192, 430); seam(306, 566, 160, 332);
        for (const g of PLAN.gates) {
          const n = noseOf(g.wide ? 'wide' : 'narrow'), near = PLAN.pier + 6, half = g.wide ? 32.5 : 20.5;
          line(yellow, [[M + g.s * (PLAN.pier + 10 + n * 0.2), g.v], [M + g.s * (PLAN.lane - 0), g.v], [M + g.s * PLAN.lane, g.v - 40]], 0.3, y, 26, 4);
          line(yellow, [[M + g.s * (PLAN.pier + 10 + n * 0.2), g.v - 1.6], [M + g.s * (PLAN.pier + 10 + n * 0.2), g.v + 1.6]], 0.35, y);
          for (const q of [1, -1]) { line(white, [[M + g.s * near, g.v + q * half], [M + g.s * (near + (g.wide ? 70 : 44)), g.v + q * half]], 0.22, y); }
          this.digits(yellow, BIA, String(g.n), M + g.s * (PLAN.pier + (g.wide ? 74 : 50)), -g.s as 1 | -1, 4.2, y, g.v + 7);
        }
        for (const [i, [u, v]] of PLAN.remote.entries()) { line(yellow, [[u, v + 4], [u, 200], [u, PLAN.taxi], [u - 60, PLAN.taxi]], 0.3, y, 34, 4); void i; }
        // hold short of the runway
        for (const u of [35, 1200]) for (const v of [PLAN.hold - 2, PLAN.hold - 1.2, PLAN.hold]) grid(yellow, u - 11, u + 11, v - 0.18, v + 0.18, y + 0.003, W);
        // the car park
        grid(tar, M - 102, M + 102, 526, 604, 0.045, C(0x5b5b5a));
        for (const v of [536, 553, 570, 587]) for (let u = M - 92; u <= M + 92; u += 2.7) if (Math.abs(((u - M + 92) % 46) - 23) > 3) grid(white, u - 0.06, u + 0.06, v - 2.6, v + 2.6, 0.066, W);
        for (const u of [M - 60, M + 60]) grid(tar, u - 4, u + 4, PLAN.road + 4, 528, 0.046, C(0x5b5b5a));
        // paving in front of the doors
        grid(slab, M - 86, M + 86, PLAN.front - 1, PLAN.road - 7, 0.05, C(0xb9b2a4));
        grid(slab, M + 96, M + 112, 455, 503, 0.05, con);
      } else {
        way([[SMALL.in - 40, 0], [SMALL.in, 0], [SMALL.in, SMALL.lane], [SMALL.out, SMALL.lane], [SMALL.out, 0], [SMALL.out - 40, 0]], 11, 20);
        way([[60, 0], [26, 0]], 12, 5, false);
        fixTar(b);
        const [u0, u1, v0, v1] = SMALL.apron; grid(slab, u0, u1, v0, v1, 0.052, con);
        for (let u = u0; u <= u1; u += 7) grid(rubber, u - 0.05, u + 0.05, v0, v1, 0.064, C(0x5a5954), 1e4); for (let v = v0; v <= v1; v += 6.5) grid(rubber, u0, u1, v - 0.05, v + 0.05, 0.064, C(0x5a5954), 1e4);
        for (const [u, v] of SMALL.parked) line(yellow, [[u, v + 2], [u, SMALL.lane], [u - 40, SMALL.lane]], 0.25, y, 18, 3);
        grid(yellow, SMALL.stand - 0.2, SMALL.stand + 0.2, SMALL.lane - 4, SMALL.lane + 4, y + 0.003, W);
        for (const u of [SMALL.in, SMALL.out]) for (const v of [30, 30.8]) grid(yellow, u - 5, u + 5, v - 0.15, v + 0.15, y + 0.003, W);
        grid(slab, SMALL.hall[0] - 6, SMALL.hall[1] + 6, SMALL.hall[3] - 1, SMALL.road - 3, 0.05, C(0xb9b2a4)); grid(slab, SMALL.hall[0] - 4, SMALL.hall[1] + 4, 110, SMALL.hall[2] + 1, 0.05, con);
      }
      const paint = (c: number, k: number) => lay(addLampLight(surfaceMaterial('paint', { color: c, vertexColors: true, roughness: 0.75 }), 0.35), k);
      this.put(to, green, surfaceMaterial('grass', { vertexColors: true, roughness: 1 }), false);
      this.put(to, tar, lay(addLampLight(surfaceMaterial('asphalt', { vertexColors: true, roughness: 0.92 })), 1), false);
      this.put(to, slab, lay(addLampLight(surfaceMaterial('asphalt', { vertexColors: true, roughness: 0.92 }), 0.3), 2), false);
      this.put(to, rubber, lay(new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.42, roughness: 1, depthWrite: false }), 3), false);
      this.put(to, white, paint(0xe9e8e2, 4), false); this.put(to, yellow, paint(0xe0a81f, 4), false);
    }
    this.lights();
  }

  /** figures painted on the ground, to be read coming from -d */
  private digits(mb: MeshBuilder, s: Site, text: string, u: number, d: number, h: number, y: number, v0 = 0) {
    const SEG: Record<string, string> = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 6: 'afgedc', 7: 'abc', 8: 'abcdefg' }, w = h * 0.5, t = h * 0.15, K = C(0xffffff);
    [...text].forEach((c, i) => {
      // (seen from the approach the first figure is on the left)
      const left = (i - (text.length - 1) / 2) * (w + h * 0.3);
      for (const q of SEG[c] ?? '') {
        const [a0, a1, b0, b1] = { a: [0, w, h - t, h], g: [0, w, h / 2 - t / 2, h / 2 + t / 2], d: [0, w, 0, t], f: [0, t, h / 2, h], b: [w - t, w, h / 2, h], e: [0, t, 0, h / 2], c: [w - t, w, 0, h / 2] }[q as 'a'];
        const side = s === BIA ? 1 : -1, P = (a: number, b: number) => at(s, u + d * b * 1.6, v0 + side * d * (left + a - w / 2));
        flatPolygon(mb, [...P(a0, b0), ...P(a1, b0), ...P(a1, b1), ...P(a0, b1)], undefined, y, K);
      }
    });
  }

  private lights() {
    const list: { x: number; y: number; z: number; c: THREE.Color; k: number }[] = [], W = C(0xfff2d8), G = C(0x37ff6a), R = C(0xff3322), B = C(0x3d6bff);
    const put = (s: Site, u: number, v: number, c: THREE.Color, y = 0.35, k = 1) => { const [x, z] = at(s, u, v); list.push({ x, y, z, c, k }); };
    for (const s of [BIA, DOM]) {
      const big = s === BIA, H = s.half + (big ? 3 : 1.2);
      for (let u = 0; u <= s.len; u += big ? 60 : 40) for (const q of [1, -1]) put(s, u, q * H, u > s.len - (big ? 600 : 160) ? C(0xffc35a) : W);
      for (let v = -s.half; v <= s.half; v += big ? 3 : 2.4) { put(s, -1.5, v, G); put(s, s.len + 1.5, v, R); }
      for (let i = 0; i < 4; i++) put(s, big ? 300 : 90, -(s.half + 12 + i * (big ? 9 : 4)), i < 2 ? C(0xffffff) : R, 0.7, 1.7);
    }
    for (let u = 60; u < 1200; u += 40) for (const v of [PLAN.taxi - 13, PLAN.taxi + 13]) if (v < PLAN.taxi || !(Math.abs(Math.abs(u - M) - PLAN.lane) < 26 || (u > 300 && u < 570))) put(BIA, u, v, B);
    for (let v = 25; v < 140; v += 25) for (const u of [22, 48, 1187, 1213]) put(BIA, u, v, B);
    // the way in, over the grass before the threshold
    for (let u = -25; u >= -145; u -= 24) for (const v of u === -73 ? [-8, -5.5, -3, 0, 3, 5.5, 8] : [-1.2, 0, 1.2]) put(BIA, u, v, W, 0.9, 1.4);
    const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.17, 8, 6), this.lamps, list.length), m4 = new THREE.Matrix4();
    list.forEach((l, i) => { mesh.setMatrixAt(i, m4.makeScale(l.k, l.k, l.k).setPosition(l.x, l.y, l.z)); mesh.setColorAt(i, l.c); });
    mesh.frustumCulled = false;
    this.group.add(mesh);
  }

  // ---------- Bandaranaike's buildings ----------
  private terminal() {
    const f = siteFrame(BIA, M, 0), S = solidBuilder(), main = wallBuilder(), side = wallBuilder(), cab = wallBuilder();
    const white = C(0xe9e9e5), grey = C(0xb7b8b4), blue = C(0x2456a6), dark = C(0x33383d), roof = C(0x9fa3a4), con = C(0xaaa89f), glassBlue = C(0x3f7fb0);
    const { back, front, tip, pier } = PLAN, TOP = 10.9;
    // the main block: glass below, a white slab, and the ribbed brown storey; the shell faces outwards only, so that from inside one looks out
    // (it is open where the pier joins it, and so is the pier)
    wallBox(main, S, f, -75.6, 75.6, 0, TOP, back + 0.05, front, roof, roof, 0, { side: 0, u0: -12.95, u1: 12.95, y1: 8.75 });
    for (const [u0, u1, d0, d1] of [[-77, 77, front, front + 1.5], [-77, 77, back - 1.2, back - 0.1], [-77, -75.7, back, front], [75.7, 77, back, front]]) {
      if (d0 === back - 1.2) { box(S, f, -77, -pier - 0.4, 4.7, 5.3, d0, d1, white); box(S, f, pier + 0.4, 77, 4.7, 5.3, d0, d1, white); box(S, f, -77, 77, TOP - 0.5, TOP + 0.5, d0, d1, white); continue; }
      box(S, f, u0, u1, 4.7, 5.3, d0, d1, white); box(S, f, u0, u1, TOP - 0.5, TOP + 0.5, d0, d1, white);
    }
    for (const q of [1, -1]) { /* (outside the hall: before its glass, round its corner and over its roof) */ box(S, f, q * 72 - 5.6, q * 72 + 5.6, 0, 12.6, front + 0.05, front + 2.6, blue); box(S, f, q * 72 - 5.6, q * 72 + 5.6, TOP, 12.6, front - 7, front + 0.05, blue); box(S, f, q > 0 ? 75.65 : -77.6, q > 0 ? 77.6 : -75.65, 0, TOP, front - 7, front + 0.05, blue); box(S, f, q * 72 - 5.9, q * 72 + 5.9, 12.6, 13.1, front - 7.4, front + 3, white); for (let k = -2; k <= 2; k++) box(S, f, q * 72 + k * 2.2 - 0.06, q * 72 + k * 2.2 + 0.06, 0.4, 12.4, front + 2.6, front + 2.68, C(0x1a417f)); this.solid(f, q * 72 - 5.6, q * 72 + 5.6, front - 0.5, front + 2.6, 12.6); }
    // plant on the roof
    for (const [u, d, w, l, h] of [[-50, 445, 12, 6, 2.2], [-22, 462, 9, 9, 1.8], [24, 448, 14, 6, 2.4], [52, 466, 9, 8, 2]]) { box(S, f, u - w / 2, u + w / 2, TOP, TOP + h, d - l / 2, d + l / 2, grey); for (let k = 0; k < 3; k++) box(S, f, u - w / 2 + 1 + k * (w / 3), u - w / 2 + 2.6 + k * (w / 3), TOP + h, TOP + h + 0.35, d - 1, d + 1, dark); }
    this.solid(f, -75.6, 75.6, back, front, TOP);
    // canopies: departures and arrivals, each on two rows of round-headed columns
    for (const [u, name] of [[-37, 'DEPARTURES'], [37, 'ARRIVALS']] as const) {
      box(S, f, u - 25, u + 25, 5.4, 6.0, front + 1.5, front + 15, white); box(S, f, u - 25.3, u + 25.3, 5.2, 6.4, front + 15, front + 15.3, blue);
      for (let k = -2; k <= 2; k++) { box(S, f, u + k * 10 - 0.3, u + k * 10 + 0.3, 0, 5.4, front + 12.4, front + 13, white); box(S, f, u + k * 10 - 0.9, u + k * 10 + 0.9, 5.05, 5.4, front + 11.8, front + 13.6, white); this.solid(f, u + k * 10 - 0.3, u + k * 10 + 0.3, front + 12.4, front + 13, 5.4); for (const d of [4, 8.4]) box(S, f, u + k * 10 - 3, u + k * 10 + 3, 5.32, 5.41, front + d, front + d + 0.5, C(0xfff4da)); }
      this.sign(this.big, name, 0.95, 0xffffff, f, u, 5.8, front + 15.34);
    }
    this.sign(this.big, 'BANDARANAIKE INTERNATIONAL AIRPORT', 3, 0x1c4d9b, f, 0, TOP + 2.2, front + 1.2);
    for (let u = -40; u <= 40; u += 8) box(S, f, u - 0.05, u + 0.05, TOP, TOP + 3.2, front + 0.9, front + 1.0, dark);
    this.sign(this.big, 'COLOMBO', 2.6, 0x1c4d9b, f, -46, TOP + 1.9, back - 0.6, true);
    this.sign(this.big, 'AYUBOWAN', 1.2, 0xf4e7c3, f, 0, 7.9, front + 0.12);

    // the pier: a plain ground storey, a glazed one above, and a pitched roof with the blue skylight along its ridge
    const EAVE = 8.7, RIDGE = 11.4;
    wallBox(side, S, f, -pier, pier, 0, EAVE, tip, back, roof, roof, 0, { side: 2, u0: -pier, u1: pier, y1: EAVE });
    for (const q of [1, -1]) box(S, f, q > 0 ? pier : -pier - 0.7, q > 0 ? pier + 0.7 : -pier, EAVE - 0.35, EAVE + 0.15, tip - 0.7, back - 0.1, white);
    box(S, f, -pier - 0.7, pier + 0.7, EAVE - 0.35, EAVE + 0.15, tip - 0.7, tip, white);
    const V = (u: number, y: number, d: number): [number, number, number] => [px(f, u, d), y, pz(f, u, d)];
    const quad = (c: [number, number, number][], n: [number, number, number], col: THREE.Color) => { const i = S.count; for (const v of c) S.vert(...v, ...n, col); S.triFacing(i, i + 1, i + 2, ...n); S.triFacing(i, i + 2, i + 3, ...n); };
    for (const q of [1, -1]) {
      const n: [number, number, number] = [f.ux * q * 0.2, 0.98, f.uz * q * 0.2];
      for (let d = tip - 0.7; d < back - 1; d += 10) { const e = Math.min(back, d + 10); quad([V(q * (pier + 0.7), EAVE + 0.15, d), V(q * 2, RIDGE - 0.4, d), V(q * 2, RIDGE - 0.4, e), V(q * (pier + 0.7), EAVE + 0.15, e)], n, C(0xd5d8d8)); quad([V(q * 2, RIDGE - 0.4, d + 0.3), V(0, RIDGE, d + 0.3), V(0, RIDGE, e - 0.3), V(q * 2, RIDGE - 0.4, e - 0.3)], n, glassBlue); box(S, f, q > 0 ? 0 : -2, q > 0 ? 2 : 0, RIDGE - 0.42, RIDGE + 0.02, d - 0.15, d + 0.3, white); }
    }
    for (const [d, s] of [[tip - 0.7, -1], [back - 0.02, 1]] as const) { const n: [number, number, number] = [f.dx * s, 0, f.dz * s]; quad([V(-pier - 0.7, EAVE + 0.1, d), V(pier + 0.7, EAVE + 0.1, d), V(2, RIDGE - 0.4, d), V(-2, RIDGE - 0.4, d)], n, white); quad([V(-2, RIDGE - 0.4, d), V(2, RIDGE - 0.4, d), V(0, RIDGE, d), V(0, RIDGE, d)], n, white); }
    this.solid(f, -pier, pier, tip, back + 1, EAVE + 1.4);
    // doors and stairs for the ground crew
    for (let d = tip + 10; d < back - 4; d += 24) for (const q of [1, -1]) { const u = q * pier; box(S, f, Math.min(u, u + q * 0.08), Math.max(u, u + q * 0.08), 0, 3.4, d - 2.4, d + 2.4, C(0x5f6b74)); box(S, f, Math.min(u, u + q * 1.2), Math.max(u, u + q * 1.2), 3.6, 3.8, d - 2.8, d + 2.8, blue); }

    // boarding bridges: a round lobby at the wall, and a tunnel that swings out to the aircraft's door
    const tube = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
    for (const g of PLAN.gates) {
      const kind = g.wide ? 'wide' : 'narrow', at0 = gateSpot(g.n, kind), door = doorOf(kind), [du, dv] = uv(BIA, ...doorAt(at0.x, at0.z, at0.h, [door[0] + 1.5, 0, door[2]]));
      const s = Math.sign(dv - g.v), ru = M + g.s * (pier + 2.6), rv = dv + s * 9;
      box(S, siteFrame(BIA), ru - 2.2, ru + 2.2, 4.4, 8.1, rv - 2.2, rv + 2.2, white); box(S, siteFrame(BIA), ru - 0.5, ru + 0.5, 0, 4.4, rv - 0.5, rv + 0.5, grey); box(S, siteFrame(BIA), ru - 2.4, ru + 2.4, 8.1, 8.35, rv - 2.4, rv + 2.4, grey);
      this.solid(siteFrame(BIA), ru - 0.6, ru + 0.6, rv - 0.6, rv + 0.6, 4.4); this.solid(siteFrame(BIA), ru - 2.4, ru + 2.4, rv - 2.4, rv + 2.4, 8.3, 4.4);
      const [rx, rz] = at(BIA, ru, rv), [dx, dz] = at(BIA, du, dv), L = Math.hypot(dx - rx, dz - rz), T = solidBuilder(), o = frame(0, 0, 1, 0, 0, 1), drop = door[1] - 4.75;
      box(T, o, 1, L - 2.4, 4.7, 7.5, -1.25, 1.25, white); box(T, o, 1.6, L - 3.2, 5.7, 6.7, -1.29, 1.29, C(0xc3202c)); box(T, o, 2.2, L - 3.8, 5.95, 6.45, -1.31, 1.31, white); box(T, o, 0.9, L - 2.2, 7.5, 7.66, -1.35, 1.35, grey);
      box(T, o, L - 3.4, L - 0.7, 4.55, 7.75, -1.9, 1.7, white); box(T, o, L - 0.9, L + 0.1, 4.7, 7.6, -1.75, 1.55, C(0x26282b)); box(T, o, L - 2.6, L - 1.2, 5.7, 7, -1.93, -1.88, C(0x22303a));
      for (const q of [1, -1]) box(T, o, L * 0.66 - 0.18, L * 0.66 + 0.18, 0.6, 4.8, q * 1.2 - 0.18, q * 1.2 + 0.18, C(0xd8dadb));
      box(T, o, L * 0.66 - 0.5, L * 0.66 + 0.5, 0.3, 0.9, -1.5, 1.5, C(0xe0a81f)); for (const q of [1, -1]) box(T, o, L * 0.66 - 0.45, L * 0.66 + 0.45, 0, 0.9, q * 1.2 - 0.22, q * 1.2 + 0.22, dark);
      // it slopes down (or up) to the sill
      for (let i = 0; i < T.count; i++) if (T.pos[i * 3 + 1] > 4.2) T.pos[i * 3 + 1] += drop * THREE.MathUtils.clamp(T.pos[i * 3] / L, 0, 1);
      const hold = new THREE.Group(), docked = Math.atan2(-(dz - rz), dx - rx);
      hold.position.set(rx, 0, rz);
      this.put(hold, T, tube);
      this.big.add(hold);
      // away from the aircraft: turned back towards the pier
      const along = Math.atan2(-(BIA.vz * s), BIA.vx * s), dif = Math.atan2(Math.sin(along - docked), Math.cos(along - docked));
      this.bridges.push({ n: g.n, hold, docked, away: docked + dif * 0.42, t: 0, want: 0 });
      hold.rotation.y = docked + dif * 0.42;
      this.sign(this.big, String(g.n), 1.6, 0x1c1c1c, siteFrame(BIA, M + g.s * (pier + 0.9), rv + s * 4.2), 0, 7.6, 0); this.signs.pop();
      const last = this.big.children[this.big.children.length - 1]; last.rotation.y = Math.atan2(BIA.dx * g.s, BIA.dz * g.s);
      box(S, siteFrame(BIA), M + g.s * pier + Math.min(0, g.s * 0.86), M + g.s * pier + Math.max(0, g.s * 0.86), 6.6, 8.6, rv + s * 4.2 - 1, rv + s * 4.2 + 1, C(0xf2c230));
    }

    // the control tower: a plain concrete shaft, wider at the top, with sloping glass
    const t = siteFrame(BIA, M + 232, 452);
    box(S, t, -4, 4, 0, 33, -4, 4, con); for (const q of [-1, 1]) box(S, t, q * 4 - 0.35, q * 4 + 0.35, 0, 33, -1.3, 1.3, C(0x8f8d85));
    for (let y = 5; y < 32; y += 4) for (const q of [4.02, -4.06]) box(S, t, -0.7, 0.7, y, y + 1.5, q, q + 0.04, dark);
    box(S, t, -6, 6, 33, 34.6, -6, 6, con); box(S, t, -5.6, 5.6, 34.6, 35.2, -5.6, 5.6, white);
    wallBox(cab, S, t, -4.8, 4.8, 35.2, 38.8, -4.8, 4.8, roof, roof, 0.9); box(S, t, -6.3, 6.3, 38.8, 39.5, -6.3, 6.3, white); box(S, t, -0.08, 0.08, 39.5, 46, -0.08, 0.08, C(0xc8362e)); box(S, t, 2.4, 2.5, 39.5, 43, 1, 1.1, dark); box(S, t, -2.6, -1.4, 39.5, 40.8, -1.6, -0.4, white);
    box(S, t, -14, 12, 0, 5, 4, 16, C(0xd5d2c8)); box(S, t, -14.4, 12.4, 5, 5.4, 3.6, 16.4, grey); for (let u = -12; u < 11; u += 3.2) box(S, t, u, u + 2.2, 1.2, 3.2, 16, 16.06, dark);
    this.solid(t, -4.4, 4.4, -4, 4, 33); this.solid(t, -6, 6, -6, 6, 39.5, 33); this.solid(t, -14, 12, 4, 16, 5);
    this.beacons.push(this.lamp(this.big, ...at(BIA, M + 232, 452), 46.2));

    // hangars and the cargo sheds
    const shed = (u: number, d: number, w: number, l: number, h: number, col: number, name: string, doors: number) => {
      const q = siteFrame(BIA, u, d), wall = C(col), c = C(0x8f999d);
      box(S, q, -w / 2, w / 2, 0, h, 0, l, wall);
      for (const [a, b] of [[-w / 2 - 0.4, 0], [0, w / 2 + 0.4]]) { const n: [number, number, number] = [q.ux * (a < -1 ? -0.16 : 0.16), 0.98, q.uz * (a < -1 ? -0.16 : 0.16)], yy = (x: number) => h + 0.2 + (1 - Math.abs(x) / (w / 2)) * w * 0.08, i = S.count; for (const [x, y] of [[a, -0.6], [b, -0.6], [b, l + 0.4], [a, l + 0.4]]) S.vert(px(q, x, y), yy(x), pz(q, x, y), ...n, c); S.triFacing(i, i + 1, i + 2, ...n); S.triFacing(i, i + 2, i + 3, ...n); }
      for (const [e, s] of [[-0.6, -1], [l + 0.4, 1]]) { const i = S.count, n: [number, number, number] = [q.dx * s, 0, q.dz * s]; for (const [x, y] of [[-w / 2 - 0.4, h], [w / 2 + 0.4, h], [0, h + 0.2 + w * 0.08]]) S.vert(px(q, x, e), y, pz(q, x, e), ...n, wall); S.triFacing(i, i + 1, i + 2, ...n); }
      const g = (w - 4) / doors; for (let k = 0; k < doors; k++) { const a = -w / 2 + 2 + k * g; box(S, q, a + 0.1, a + g - 0.1, 0, h * 0.8, -0.16, 0, C(k % 2 ? 0x4c6f9e : 0x456794)); for (let r = 1; r < 5; r++) box(S, q, a + 0.1, a + g - 0.1, (h * 0.8 * r) / 5 - 0.05, (h * 0.8 * r) / 5 + 0.05, -0.22, -0.16, C(0x3a5780)); }
      this.sign(this.big, name, h * 0.11, 0x24405f, q, 0, h * 0.9, -0.25, true);
      this.solid(q, -w / 2, w / 2, 0, l, h + 2);
    };
    shed(M + 330, 290, 74, 62, 19, 0xd9dcda, 'SRILANKAN ENGINEERING', 8); shed(M + 412, 300, 58, 52, 16, 0xe2ded2, 'AIRCRAFT MAINTENANCE', 6);
    shed(M - 280, 392, 92, 34, 9, 0xd8d3c4, 'CARGO VILLAGE', 12);
    // fire station with red doors
    const e = siteFrame(BIA, M + 270, 212); box(S, e, -17, 17, 0, 6.4, 0, 15, C(0xe6e2d8)); box(S, e, -17.4, 17.4, 6.4, 6.9, -1, 15.4, C(0xb3261e)); for (let k = 0; k < 4; k++) box(S, e, -15.5 + k * 8, -9 + k * 8, 0, 4.8, -0.1, 0, C(0xb3261e)); this.sign(this.big, 'FIRE & RESCUE', 0.9, 0xb3261e, e, 0, 5.6, -0.12, true); this.solid(e, -17, 17, 0, 15, 6.9);

    this.put(this.big, S, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }));
    this.put(this.big, main, facade(this.night, 'air-main', 0.85, `
      if (p.y < 4.7) { glass = 1.0; col = vec3(0.09, 0.14, 0.17); room = floor(vec2(p.x / 5.0, 0.0)); float m = max(lines(p.x, 2.5, 0.06, w.x), lines(p.y - 2.9, 40.0, 0.05, w.y)); m = max(m, step(p.y, 0.35)); col = mix(col, vec3(0.8, 0.81, 0.8), m); glass *= 1.0 - m; }
      else if (p.y < 5.3) col = vec3(0.8, 0.8, 0.78);
      else { float r = lines(p.x, 0.7, 0.13, w.x); col = mix(vec3(0.42, 0.31, 0.22), vec3(0.62, 0.52, 0.4), r); col = mix(col, vec3(0.7, 0.66, 0.58), lines(p.x, 15.0, 0.5, w.x)); }`));
    this.put(this.big, side, facade(this.night, 'air-pier', 0.9, `
      if (p.y < 4.5) { col = vec3(0.6, 0.6, 0.57) * (1.0 - 0.18 * max(lines(p.x, 6.0, 0.03, w.x), lines(p.y, 2.25, 0.03, w.y))); }
      else if (p.y < 5.0 || p.y > 8.2) col = vec3(0.82, 0.82, 0.8);
      else { glass = 1.0; col = vec3(0.1, 0.17, 0.21); room = floor(vec2(p.x / 6.0, 1.0)); float m = max(lines(p.x, 2.0, 0.07, w.x), lines(p.y - 7.2, 40.0, 0.05, w.y)); col = mix(col, vec3(0.85, 0.86, 0.85), m); glass *= 1.0 - m; }`));
    this.put(this.big, cab, facade(this.night, 'air-cab', 0.5, `glass = 1.0; col = vec3(0.08, 0.14, 0.16); float m = lines(p.x, 2.4, 0.06, w.x); col = mix(col, vec3(0.7), m); glass *= 1.0 - m;`));
  }

  private lamp(to: THREE.Group, x: number, z: number, y: number) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.3, 0.2) }));
    m.position.set(x, y, z);
    to.add(m);
    return m;
  }

  /** fences, floodlights, service vehicles, stairs, and the elephants in the garden */
  private around() {
    const S = solidBuilder(), bits: THREE.BufferGeometry[] = [], F = siteFrame(BIA);
    const dye = (g: THREE.BufferGeometry, h: number) => { const q = g.index ? g.toNonIndexed() : g, c = C(h), n = q.getAttribute('position').count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); q.setAttribute('color', new THREE.BufferAttribute(a, 3)); q.deleteAttribute('uv'); return q; };
    // the fence, with one open gate for vehicles beside the terminal
    const fence = new MeshBuilder(false), uvs: number[] = [];
    const run: [number, number][][] = [[[M + 114, 484], [2486, 484], [2486, -94], [-100, -94], [-100, 190], [200, 400], [330, 452], [M - 150, 482], [M - 78, 482]], [[M + 78, 484], [M + 96, 484]]];
    for (const l of run) for (let i = 0; i + 1 < l.length; i++) {
      const [ax, az] = at(BIA, ...l[i]), [bx, bz] = at(BIA, ...l[i + 1]), L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / 60), ox = ((bz - az) / L) * 0.12, oz = (-(bx - ax) / L) * 0.12;
      for (let k = 0; k < n; k++) {
        const x0 = ax + ((bx - ax) * k) / n, z0 = az + ((bz - az) * k) / n, x1 = ax + ((bx - ax) * (k + 1)) / n, z1 = az + ((bz - az) * (k + 1)) / n, b = fence.count;
        for (const [x, y, z] of [[x0, 0, z0], [x1, 0, z1], [x1, 2.6, z1], [x0, 2.6, z0]]) fence.vert(x, y, z, 0, 1, 0);
        uvs.push((L * k) / n / 3, 0, (L * (k + 1)) / n / 3, 0, (L * (k + 1)) / n / 3, 1, (L * k) / n / 3, 1);
        fence.tri(b, b + 1, b + 2); fence.tri(b, b + 2, b + 3);
        this.collision.addPolygon([x0 + ox, z0 + oz, x1 + ox, z1 + oz, x1 - ox, z1 - oz, x0 - ox, z0 - oz], undefined, 2.6);
      }
    }
    const cv = document.createElement('canvas'); cv.width = 192; cv.height = 166;
    const g = cv.getContext('2d')!; g.strokeStyle = 'rgba(150,158,160,0.95)'; g.lineWidth = 1.5;
    for (let i = -170; i < 200; i += 8) { g.beginPath(); g.moveTo(i, 24); g.lineTo(i + 142, 166); g.moveTo(i + 142, 24); g.lineTo(i, 166); g.stroke(); }
    g.fillStyle = '#8d9596'; g.fillRect(0, 0, 7, 166); g.fillRect(0, 22, 192, 4); g.lineWidth = 2; for (const y of [4, 11, 17]) { g.beginPath(); g.moveTo(0, y); g.lineTo(192, y); g.stroke(); }
    const tex = new THREE.CanvasTexture(cv); tex.wrapS = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const geo = fence.build(); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    this.big.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.32, side: THREE.DoubleSide, roughness: 0.8 })));
    // the gate, its box and the lifted bar
    box(S, F, M + 95, M + 96, 0, 1.1, 483.4, 484.6, C(0xd9b23a)); box(S, F, M + 95.4, M + 95.6, 1, 7, 483.9, 484.1, C(0xd8352c)); box(S, F, M + 113, M + 116.4, 0, 2.7, 485, 488.4, C(0xe9e9e5)); box(S, F, M + 112.7, M + 116.7, 2.7, 2.9, 484.7, 488.7, C(0x2456a6)); this.solid(F, M + 113, M + 116.4, 485, 488.4, 2.9);
    this.sign(this.big, 'AIRSIDE', 0.5, 0xffffff, F, M + 114.7, 2.4, 488.45);

    // floodlights on tall masts
    const mast = (s: Site, u: number, v: number, h: number, to: MeshBuilder) => { const f = siteFrame(s, u, v); box(to, f, -0.22, 0.22, 0, h, -0.22, 0.22, C(0xb9bdbf)); box(to, f, -1.8, 1.8, h, h + 0.3, -1.1, 1.1, C(0x83898c)); for (let i = 0; i < 4; i++) for (const q of [-1, 1]) box(to, f, -1.6 + i * 0.9, -1 + i * 0.9, h - 0.25, h + 0.05, q * 1.1 - 0.15, q * 1.1 + 0.15, C(0xfff4d8)); this.solid(f, -0.3, 0.3, -0.3, 0.3, h); };
    for (const q of [1, -1]) for (const v of [306, 432]) mast(BIA, M + q * 176, v, 24, S);
    for (const u of [330, 465, 545]) mast(BIA, u, 336, 22, S);
    for (const u of [M - 104, M, M + 104]) mast(BIA, u, 565, 12, S);

    // vehicles of the ground crew
    const at4 = (u: number, v: number, h: number) => frame(...at(BIA, u, v), Math.sin(h), Math.cos(h), Math.cos(h), -Math.sin(h));
    const wheels = (f: Frame, l: [number, number][], r = 0.36) => { for (const [a, b] of l) { const w = new THREE.CylinderGeometry(r, r, 0.26, 14).rotateX(Math.PI / 2).rotateY(Math.atan2(-f.uz, f.ux)).translate(px(f, a, b), r, pz(f, a, b)); bits.push(dye(w, 0x1a1b1c)); } };
    const tug = (u: number, v: number, h: number, carts: number) => {
      const f = at4(u, v, h); box(S, f, -1.4, 1.4, 0.45, 1.05, -0.75, 0.75, C(0xe8b21c)); box(S, f, -0.5, 0.7, 1.05, 1.9, -0.7, 0.7, C(0x2b3034)); box(S, f, -0.7, 0.9, 1.9, 2.0, -0.75, 0.75, C(0xe8b21c)); wheels(f, [[1, 0.7], [1, -0.7], [-1, 0.7], [-1, -0.7]]);
      for (let k = 0; k < carts; k++) { const o = -3.4 - k * 3.4; box(S, f, o - 1.3, o + 1.3, 0.5, 0.68, -0.8, 0.8, C(0x7b8388)); box(S, f, o + 1.2, o + 1.9, 0.52, 0.6, -0.05, 0.05, C(0x3a3e41)); wheels(f, [[o + 0.9, 0.7], [o + 0.9, -0.7], [o - 0.9, 0.7], [o - 0.9, -0.7]], 0.25); for (let i = 0; i < 7; i++) { const a = o - 1.1 + (i % 4) * 0.58, b = i > 3 ? 0.42 : -0.42; box(S, f, a, a + 0.5, 0.68, 0.98 + ((i * 7) % 5) * 0.08, b - 0.33, b + 0.33, C([0x2b3f63, 0x7a2430, 0x33383d, 0x4d6b4a, 0x8a6a3a, 0x1f1f22][(i + k * 2) % 6])); } }
      this.solid(f, -1.6 - carts * 3.4, 1.5, -0.9, 0.9, 1.6);
    };
    tug(M + 34, 306, 0.4 + head(BIA, 0, 1), 3); tug(M - 36, 372, head(BIA, 0, -1), 2); tug(M - 60, 424.5, head(BIA, 1, 0), 3); tug(452, 300, head(BIA, 1, 0.2), 2);
    const lorry = (u: number, v: number, h: number, col: number, round: boolean) => {
      const f = at4(u, v, h); box(S, f, -4.4, 4.2, 0.6, 0.95, -1.1, 1.1, C(0x3b4044)); box(S, f, 2.5, 4.3, 0.7, 2.6, -1.15, 1.15, C(0xf1f1ee)); box(S, f, 3.4, 4.34, 1.6, 2.4, -1.05, 1.05, C(0x1d262c)); wheels(f, [[3.3, 1.05], [3.3, -1.05], [-1.6, 1.05], [-1.6, -1.05], [-3, 1.05], [-3, -1.05]], 0.48);
      if (round) { const t = new THREE.CapsuleGeometry(1.1, 4.4, 6, 18).rotateZ(Math.PI / 2).rotateY(Math.atan2(-f.uz, f.ux)).translate(px(f, -1.2, 0), 2.1, pz(f, -1.2, 0)); bits.push(dye(t, col)); } else box(S, f, -4.4, 2.2, 1, 3.5, -1.2, 1.2, C(col));
      this.solid(f, -4.5, 4.4, -1.25, 1.25, 3.4);
    };
    lorry(M + 40, 250, head(BIA, 1, 0), 0xd8dadb, true); lorry(M - 42, 300, head(BIA, -1, 0.1), 0x2456a6, false); lorry(410, 312, head(BIA, 0, -1), 0xe7e4dc, true); lorry(M - 240, 384, head(BIA, 0, 1), 0x8f2a26, false); lorry(M - 300, 384, head(BIA, 0, 1), 0xe7e4dc, false);

    // stairs up to the doors of the empty airliners
    for (const [kind, x, z, h] of this.empty) {
      if (kind !== 'wide' && kind !== 'narrow') continue;
      const [ox, sill, oz] = doorOf(kind), [bx, bz] = doorAt(x, z, h, [ox + 0.15, 0, oz]), f = frame(bx, bz, Math.cos(h), -Math.sin(h), Math.sin(h), Math.cos(h)), n = Math.round(sill / 0.26), run = sill * 1.05;
      box(S, f, 0, 1.5, sill - 0.12, sill, -0.95, 0.95, C(0xc7ccd0));
      for (let k = 0; k < n; k++) box(S, f, 1.5 + (run * (n - 1 - k)) / n, 1.5 + (run * (n - k)) / n + 0.05, (sill * k) / n, (sill * (k + 1)) / n - 0.12, -0.8, 0.8, C(k % 2 ? 0x9aa1a6 : 0x8b9297));
      const [a, b] = doorAt(x, z, h, [ox + 1.65, 0, oz]), [c, e] = doorAt(x, z, h, [ox + 1.65 + run, 0, oz]);
      for (const q of [0.86, -0.86]) for (const y of [0.55, 1.05]) { const s = Math.sin(h) * q, t = Math.cos(h) * q, A = new THREE.Vector3(a + s, sill + y, b + t), B = new THREE.Vector3(c + s, y, e + t), L = A.distanceTo(B), t2 = new THREE.CylinderGeometry(0.03, 0.03, L, 6); t2.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize())); const m = A.clone().add(B).multiplyScalar(0.5); bits.push(dye(t2.translate(m.x, m.y, m.z), 0xe8b21c)); }
      this.solid(f, 0.4, 1.5 + run, -0.85, 0.85, 1.1);
    }

    // elephants clipped from hedges, on the lawn before the terminal
    const elephant = (u: number, v: number, h: number, k: number) => {
      const [x, z] = at(BIA, u, v), m = new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), h), new THREE.Vector3(k, k, k));
      const e = (rx: number, ry: number, rz: number, a: number, b: number, c: number, col = 0x3c6b2c) => { const g2 = new THREE.SphereGeometry(1, 16, 12), p = g2.getAttribute('position') as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { const j = 1 + 0.05 * Math.sin(p.getX(i) * 17 + p.getY(i) * 23) * Math.cos(p.getZ(i) * 19); p.setXYZ(i, p.getX(i) * j, p.getY(i) * j, p.getZ(i) * j); } g2.computeVertexNormals(); bits.push(dye(g2.scale(rx, ry, rz).translate(a, b, c).applyMatrix4(m), col)); };
      e(0.85, 0.9, 1.3, 0, 1.75, 0); e(0.6, 0.62, 0.62, 0, 2.25, 1.45, 0x427331); for (const q of [1, -1]) { e(0.12, 0.55, 0.42, q * 0.62, 2.2, 1.25, 0x356127); for (const c of [0.75, -0.8]) e(0.3, 0.75, 0.32, q * 0.48, 0.7, c); }
      for (let i = 0; i < 6; i++) e(0.24 - i * 0.022, 0.26, 0.24 - i * 0.022, 0, 1.95 - i * 0.3 + (i > 4 ? 0.15 : 0), 2 + Math.sin(i * 0.5) * 0.18 + (i > 3 ? (i - 3) * 0.14 : 0));
      this.collision.addCircle(x, z, 1.3 * k, 2.6 * k);
    };
    for (const [i, u] of [-16, -5.5, 5, 14.5].entries()) elephant(M + u, PLAN.road + 13.5, head(BIA, i > 1 ? 1 : 1, 0), [1.15, 0.95, 0.8, 0.6][i]);

    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
    this.put(this.big, S, mat);
    const extra = new THREE.Mesh(dropAfterUpload(mergeGeometries(bits.map((q) => { for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'color'].includes(k)) q.deleteAttribute(k); return q; }))!), mat);
    extra.castShadow = extra.receiveShadow = true;
    this.big.add(extra);
    this.sock(this.big, BIA, 330, 46); this.sock(this.big, BIA, 2100, 46); this.sock(this.small, DOM, 200, 24);
  }
  private sock(to: THREE.Group, s: Site, u: number, v: number) {
    const [x, z] = at(s, u, v), g = new THREE.Group(), pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 6, 8).translate(0, 3, 0), new THREE.MeshStandardMaterial({ color: 0xd8d8d4 })), w = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.2, 2.8, 12, 4, true).rotateZ(Math.PI / 2).translate(1.5, 0, 0), new THREE.MeshStandardMaterial({ color: 0xe8642c, side: THREE.DoubleSide, roughness: 0.9 })), h = new THREE.Group();
    h.position.y = 5.8; h.add(w); g.add(pole, h); g.position.set(x, 0, z); to.add(g); this.socks.push(h);
    this.collision.addCircle(x, z, 0.1, 6);
  }

  // ---------- the domestic airport ----------
  private domestic() {
    const S = solidBuilder(), W = wallBuilder(), [u0, u1, v0, v1] = SMALL.hall, f = siteFrame(DOM), H = 5, tile = C(0xb4532f), wall = C(0xf0e6d2);
    wallBox(W, S, f, u0, u1, 0, H, v0, v1, C(0x9a9a94));
    // a broad tiled roof over it, down to posts on both sides
    const hip = (a0: number, a1: number, b0: number, b1: number, y0: number, y1: number, col: THREE.Color) => {
      const m = (b0 + b1) / 2, r = (b1 - b0) / 2, P = (u: number, y: number, d: number): [number, number, number] => [px(f, u, d), y, pz(f, u, d)], up = y1 - y0, L = Math.hypot(r, up);
      const face = (c: [number, number, number][], nu: number, nd: number, k = 1) => { const n: [number, number, number] = [(f.ux * nu + f.dx * nd) * (up / L) * k, (r / L) * k, (f.uz * nu + f.dz * nd) * (up / L) * k], i = S.count; for (const q of c) S.vert(...q, ...n, k > 0 ? col : C(0x8b6a48)); S.triFacing(i, i + 1, i + 2, ...n); if (c.length > 3) S.triFacing(i, i + 2, i + 3, ...n); };
      for (const k of [1, -1]) { const o = k > 0 ? 0.16 : 0; face([P(a0, y0 + o, b0), P(a1, y0 + o, b0), P(a1 - r, y1 + o, m), P(a0 + r, y1 + o, m)], 0, -1, k); face([P(a0, y0 + o, b1), P(a1, y0 + o, b1), P(a1 - r, y1 + o, m), P(a0 + r, y1 + o, m)], 0, 1, k); face([P(a0, y0 + o, b0), P(a0, y0 + o, b1), P(a0 + r, y1 + o, m)], -1, 0, k); face([P(a1, y0 + o, b0), P(a1, y0 + o, b1), P(a1 - r, y1 + o, m)], 1, 0, k); }
      for (const [a, b, c, d] of [[a0, a1, b0, b0 + 0.12], [a0, a1, b1 - 0.12, b1], [a0, a0 + 0.12, b0, b1], [a1 - 0.12, a1, b0, b1]]) box(S, f, a, b, y0 - 0.16, y0 + 0.18, c, d, C(0xe9e4d8));
    };
    hip(u0 - 5, u1 + 5, v0 - 4.5, v1 + 6.5, 4.6, 10.2, tile);
    for (let u = u0 - 4; u <= u1 + 4.1; u += 8.5) for (const v of [v0 - 3.8, v1 + 5.8]) { box(S, f, u - 0.2, u + 0.2, 0, 4.7, v - 0.2, v + 0.2, C(0xf3ede0)); box(S, f, u - 0.3, u + 0.3, 0, 0.6, v - 0.3, v + 0.3, C(0x8f8374)); this.collision.addCircle(px(f, u, v), pz(f, u, v), 0.25, 4.6); }
    this.solid(f, u0, u1, v0, v1, H);
    const mid = (u0 + u1) / 2;
    box(S, f, mid - 14, mid + 14, 4.7, 6.3, v1 + 6.5, v1 + 6.7, C(0x17617a)); this.sign(this.small, 'COLOMBO DOMESTIC AIRPORT', 0.95, 0xffffff, f, mid, 5.5, v1 + 6.74);
    box(S, f, mid - 9, mid + 9, 4.7, 6.1, v0 - 4.7, v0 - 4.5, C(0x17617a)); this.sign(this.small, 'WELCOME TO COLOMBO', 0.8, 0xffffff, f, mid, 5.4, v0 - 4.74, true);
    // a small tower beside it
    const t = siteFrame(DOM, u0 - 14, v0 + 7), cab = wallBuilder();
    box(S, t, -2.6, 2.6, 0, 11, -2.6, 2.6, wall); box(S, t, -3.6, 3.6, 11, 11.5, -3.6, 3.6, C(0xe9e4d8)); wallBox(cab, S, t, -2.8, 2.8, 11.5, 14.1, -2.8, 2.8, C(0x8d8f8e), C(0x8d8f8e), 0.5); box(S, t, -3.8, 3.8, 14.1, 14.6, -3.8, 3.8, tile); box(S, t, -0.05, 0.05, 14.6, 18, -0.05, 0.05, C(0xc8362e));
    for (const y of [2, 5.4, 8.4]) box(S, t, -0.6, 0.6, y, y + 1.3, -2.66, -2.6, C(0x27343a)); this.solid(t, -2.6, 2.6, -2.6, 2.6, 14.6); this.beacons.push(this.lamp(this.small, ...at(DOM, u0 - 14, v0 + 7), 18.1));
    // a hangar open to the apron
    const h = siteFrame(DOM, 246, 86), hw = 15, hd = 22, sheet = C(0x9fb0b5);
    box(S, h, -hw, -hw + 0.3, 0, 7.4, 0, hd, sheet); box(S, h, hw - 0.3, hw, 0, 7.4, 0, hd, sheet); box(S, h, -hw, hw, 0, 7.4, hd - 0.3, hd, sheet); box(S, h, -hw - 0.4, hw + 0.4, 7.4, 7.8, -0.8, hd + 0.4, C(0x7f8d92)); box(S, h, -hw, hw, 6.2, 7.4, -0.3, 0, C(0x17617a)); this.sign(this.small, 'ISLAND AIR SERVICES', 0.75, 0xffffff, h, 0, 6.8, -0.34, true);
    for (const [a, b, y, c] of [[-13, -10, 1, 0x8a2b22], [-9.4, -8, 1.7, 0x33475a], [6, 12, 0.9, 0x5b6a4a]] as const) { box(S, h, a, b, 0.05, y, hd - 2, hd - 0.6, C(c)); this.solid(h, a, b, hd - 2, hd - 0.6, y); }
    for (const [a, b, c, d] of [[-hw, -hw + 0.3, 0, hd], [hw - 0.3, hw, 0, hd], [-hw, hw, hd - 0.3, hd]]) this.solid(h, a, b, c, d, 7.8);
    this.solid(h, -hw, hw, 0, hd, 7.8, 6.2);
    for (const u of [300, 470]) { const m = siteFrame(DOM, u, 113); box(S, m, -0.15, 0.15, 0, 13, -0.15, 0.15, C(0xb9bdbf)); box(S, m, -1.2, 1.2, 13, 13.25, -0.5, 0.5, C(0x83898c)); this.collision.addCircle(m.ox, m.oz, 0.2, 13); }
    this.put(this.small, S, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }));
    this.put(this.small, W, facade(this.night, 'air-dom', 0.8, `
      col = vec3(0.86, 0.79, 0.67); float bay = abs(fract(p.x / 5.0) - 0.5) * 5.0;
      if (p.y > 0.9 && p.y < 3.2 && bay < 1.6) { glass = 1.0; col = vec3(0.1, 0.15, 0.17); room = floor(vec2(p.x / 5.0, 0.0)); float m = max(lines(p.x, 1.6, 0.05, w.x), lines(p.y - 2.4, 9.0, 0.05, w.y)); col = mix(col, vec3(0.45, 0.3, 0.18), m); glass *= 1.0 - m; }
      else if (p.y < 0.6) col = vec3(0.42, 0.36, 0.3);`));
    this.put(this.small, cab, facade(this.night, 'air-cab', 0.5, `glass = 1.0; col = vec3(0.08, 0.14, 0.16); float m = lines(p.x, 2.4, 0.06, w.x); col = mix(col, vec3(0.7), m); glass *= 1.0 - m;`));
  }

  /** the bridge at a gate: out to the aircraft or back */
  dock(n: number, on: boolean) { const b = this.bridges.find((q) => q.n === n); if (b) b.want = on ? 1 : 0; }
  bridgeFree(n: number) { const b = this.bridges.find((q) => q.n === n); return !b || (b.want === 0 && b.t < 0.02); }

  update(x: number, z: number, _cam: THREE.Vector3, night: number, t: number) {
    this.night.value = night;
    const step = Math.min(0.1, Math.max(0, t - this.last)) / 10;
    this.last = t;
    this.big.visible = Math.hypot(x - this.bigAt[0], z - this.bigAt[1]) < 5200;
    this.small.visible = Math.hypot(x - this.smallAt[0], z - this.smallAt[1]) < 2600;
    this.lamps.color.setScalar(0.55 + night * 2.6);
    for (const m of this.signs) m.emissiveIntensity = night * 0.7;
    this.beacons.forEach((b, i) => { b.visible = (t * 0.7 + i * 0.4) % 1 < 0.5; });
    this.socks.forEach((s, i) => s.rotation.set(0, 0.5 + i + 0.25 * Math.sin(t * 0.4 + i), -0.18 + 0.05 * Math.sin(t * 2.3)));
    if (!this.big.visible) { for (const b of this.bridges) { b.t = b.want; b.hold.rotation.y = b.away + (b.docked - b.away) * b.t; } return; }
    for (const b of this.bridges) if (b.t !== b.want) {
      b.t += THREE.MathUtils.clamp(b.want - b.t, -step, step);
      b.hold.rotation.y = b.away + (b.docked - b.away) * (b.t * b.t * (3 - 2 * b.t));
    }
  }
}
