import * as THREE from 'three';
import type { CityData, Flat, Road } from '../types';
import type { Collision } from './collision';
import { MeshBuilder, flatPolygon } from './geom';
import { box, frame, lettering, rectOf, solidBuilder } from './towerKit';

// A race track, made up for this game, on the empty land of Port City between the port road and the airstrip.
// One lap runs clockwise: east past the stand, round the lawn by the canal, back west along the airstrip.

/** the middle of the track, corner by corner */
const LINE: [number, number][] = [
  [-1400, -205], [-1250, -205], [-1100, -205], [-985, -203], [-932, -178], [-915, -125], [-938, -62], [-935, 0], [-888, 62], [-868, 130],
  [-880, 215], [-893, 300], [-925, 352], [-985, 368], [-1055, 350], [-1105, 290], [-1160, 235], [-1235, 222], [-1300, 262], [-1355, 330],
  [-1425, 366], [-1520, 372], [-1612, 352], [-1662, 290], [-1655, 215], [-1600, 165], [-1520, 135], [-1462, 90], [-1465, 30], [-1530, -5],
  [-1612, -35], [-1660, -95], [-1655, -165], [-1645, -230], [-1600, -272], [-1540, -272], [-1480, -232],
];
export const HALF = 6.5;
/** how far apart the points along it are, in metres */
export const GAP = 2;
/** where the lap starts, and where to sign up */
const START_X = -1172;
export const OFFICE = { x: -1212, z: -231 };

export interface Track { n: number; x: Float32Array; z: Float32Array; /** direction */ dx: Float32Array; dz: Float32Array; /** bend: 1 / radius, + to the right */ k: Float32Array; len: number }

/** evenly spaced points round the lap, beginning at the start line */
function trace(): Track {
  const c = new THREE.CatmullRomCurve3(LINE.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal');
  c.arcLengthDivisions = 4000;
  const len = c.getLength(), n = Math.round(len / GAP), pts = c.getSpacedPoints(n).slice(0, n);
  let s0 = 0;
  for (let i = 0, bd = 1e9; i < n; i++) { const d = Math.hypot(pts[i].x - START_X, pts[i].z + 205); if (d < bd) { bd = d; s0 = i; } }
  const t: Track = { n, len, x: new Float32Array(n), z: new Float32Array(n), dx: new Float32Array(n), dz: new Float32Array(n), k: new Float32Array(n) };
  for (let i = 0; i < n; i++) { const p = pts[(i + s0) % n]; t.x[i] = p.x; t.z[i] = p.z; }
  for (let i = 0; i < n; i++) { const a = (i + n - 1) % n, b = (i + 1) % n, ex = t.x[b] - t.x[a], ez = t.z[b] - t.z[a], l = Math.hypot(ex, ez); t.dx[i] = ex / l; t.dz[i] = ez / l; }
  for (let i = 0; i < n; i++) { const a = (i + n - 5) % n, b = (i + 5) % n; t.k[i] = Math.asin(THREE.MathUtils.clamp(t.dx[a] * t.dz[b] - t.dz[a] * t.dx[b], -1, 1)) / (10 * GAP); }
  return t;
}
export const TRACK = trace();
/** the box round every stretch of so many points: x from, to, z from, to */
const STRETCH = 32, BOXES = new Float64Array(Math.ceil(TRACK.n / STRETCH) * 4);
for (let b = 0; b * STRETCH < TRACK.n; b++) {
  const x = TRACK.x.subarray(b * STRETCH, (b + 1) * STRETCH), z = TRACK.z.subarray(b * STRETCH, (b + 1) * STRETCH);
  BOXES.set([Math.min(...x), Math.max(...x), Math.min(...z), Math.max(...z)], b * 4);
}
/** the nearest point of the track to (x, z), looking `span` points either way from `from` (everywhere without it) */
export function nearest(x: number, z: number, from = 0, span = TRACK.n >> 1) {
  let best = from, bd = Infinity;
  for (let j = -span; j <= span; j++) {
    const i = (from + j + TRACK.n) % TRACK.n;
    // a whole stretch at a time where none of it can be nearer
    if (!(i % STRETCH) && j + STRETCH - 1 <= span && i + STRETCH <= TRACK.n) {
      const b = (i / STRETCH) * 4, ex = Math.max(0, BOXES[b] - x, x - BOXES[b + 1]), ez = Math.max(0, BOXES[b + 2] - z, z - BOXES[b + 3]);
      if (ex * ex + ez * ez >= bd) { j += STRETCH - 1; continue; }
    }
    const d = (TRACK.x[i] - x) ** 2 + (TRACK.z[i] - z) ** 2; if (d < bd) { bd = d; best = i; }
  }
  return { i: best, d: Math.sqrt(bd) };
}
/** the track as the map draws a road */
export const CIRCUIT: Road = { t: 4, w: HALF * 2, p: [...Array.from(TRACK.x).flatMap((x, i) => (i % 6 ? [] : [x, TRACK.z[i]])), TRACK.x[0], TRACK.z[0]] };

/** where it crosses the inlet from the sea, on a bridge: from this point to that one */
const BRIDGE = [1119, 1182];

/** on the pit lane or the way into it */
export const inPits = (x: number, z: number) => x > -1345 && x < -985 && z > -248 && z < -210 && (z > -230 || (x > -1235 && x < -1048));

/** clears the ground and joins the pits to the road that ends there; call right after loading the city */
export function prepareCircuit(city: CityData) {
  const t = city.trees, keep: number[] = [];
  const inside = (x: number, z: number) => x > -1700 && x < -840 && z > -300 && z < 400;
  for (let i = 0; i < t.length; i += 4) {
    const x = t[i], z = t[i + 1];
    if (inside(x, z) && ((x > -1500 && x < -960 && z < -165) || nearest(x, z).d < 24)) continue;
    keep.push(x, z, t[i + 2], t[i + 3]);
  }
  city.trees = keep;
  const over: Flat = [];
  for (let i = BRIDGE[0]; i <= BRIDGE[1]; i++) over.push(TRACK.x[i], TRACK.z[i]);
  city.piers.push({ w: HALF * 2 + 3, p: over, open: true });
  const end = city.roads.find((r) => r.n === 'Ocean Vista Avenue');
  if (end) {
    const p = end.p, last = p.length - 2, k = p[0] < p[last] ? 0 : last;
    city.roads.push({ t: end.t, w: end.w, n: 'Circuit Road', p: [p[k], p[k + 1], -1211, -271, -1213, -262, -1213, -242] });
  }
  city.landmarks.push({ id: 'circuit', n: 'Port City Circuit', info: 'Made up for this game: a race track for cars and motorbikes. Sign up at the pits.', x: OFFICE.x, z: OFFICE.z, osm: false } as CityData['landmarks'][number]);
}

export interface Circuit { group: THREE.Group; lights: { x: number; z: number; y?: number }[]; /** red lamps over the start line: how many are lit; 0 none, -1 all green */ signal(n: number): void; update(night: number, x: number, z: number): void }

export function buildCircuit(collision: Collision): Circuit {
  const T = TRACK, group = new THREE.Group(), C = (h: number) => new THREE.Color(h), lights: Circuit['lights'] = [];
  group.name = 'circuit';
  const tar = new MeshBuilder(true), paint = new MeshBuilder(true), solid = solidBuilder();
  const black = [C(0x35373a), C(0x38393c)], white = C(0xe9e9e4), red = C(0xb8201c), run = C(0x6d6a63);
  /** a band along the track from i to i+1, between two distances to its right */
  const band = (mb: MeshBuilder, i: number, a: number, b: number, y: number, c: THREE.Color, part = 1) => {
    const j = (i + 1) % T.n, v = mb.count, P = (q: number, r: number, o: number) => { const x = T.x[i] + (T.x[j] - T.x[i]) * q, z = T.z[i] + (T.z[j] - T.z[i]) * q, dx = T.dx[r], dz = T.dz[r]; mb.vert(x - dz * o, y, z + dx * o, 0, 1, 0, c); };
    P(0, i, a); P(0, i, b); P(part, j, b); P(part, j, a);
    mb.triFacing(v, v + 1, v + 2, 0, 1, 0); mb.triFacing(v, v + 2, v + 3, 0, 1, 0);
  };
  const tyres: [number, number, number][] = [], wet = (i: number) => i > BRIDGE[0] - 4 && i < BRIDGE[1] + 4;
  let gone = 99;
  for (let i = 0; i < T.n; i++) {
    band(tar, i, -HALF, HALF, 0.05, black[(i >> 3) & 1]);
    let tight = 0;
    for (let j = -6; j <= 6; j++) { const k = T.k[(i + j + T.n) % T.n]; if (Math.abs(k) > Math.abs(tight)) tight = k; }
    const bend = Math.abs(tight) > 1 / 130;
    for (const s of [-1, 1]) {
      // s is 1 on the right: the outside of a left-hand bend
      if (bend) band(paint, i, s * HALF, s * (HALF + 1.1), 0.065, i % 2 ? red : white); else band(paint, i, s * (HALF - 0.35), s * (HALF - 0.15), 0.065, white);
      const outer = Math.sign(tight) === -s && Math.abs(tight) > 1 / 95 && !wet(i);
      if (outer) {
        band(tar, i, s * (HALF + 1.1), s * (HALF + 9), 0.035, run);
        const x = T.x[i] - T.dz[i] * s * (HALF + 10), z = T.z[i] + T.dx[i] * s * (HALF + 10);
        // not where another part of the track runs, nor over the way in
        if (nearest(x, z).d > HALF + 6 && !tyres.some(([a, b]) => Math.hypot(a - x, b - z) < 1.15)) tyres.push([x, z, tyres.length]);
      }
    }
    // rubber laid down where they all brake and turn
    gone = bend ? 0 : gone + 1;
    if (gone < 12) band(paint, i, Math.sign(tight) * 1.4 - 1.1, Math.sign(tight) * 1.4 + 1.1, 0.058, C(0x2b2c2f));
  }
  // the bridge: a deep edge beam and a parapet on both sides
  for (let i = BRIDGE[0]; i < BRIDGE[1]; i++) for (const s of [-1, 1]) {
    const o = s * (HALF + 1.5), ax = T.x[i] - T.dz[i] * o, az = T.z[i] + T.dx[i] * o, bx = T.x[i + 1] - T.dz[i + 1] * o, bz = T.z[i + 1] + T.dx[i + 1] * o, l = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / l, uz = (bz - az) / l;
    const e = frame((ax + bx) / 2, (az + bz) / 2, ux, uz, -uz, ux);
    box(solid, e, -l / 2 - 0.02, l / 2 + 0.02, -1.6, 0.95, -0.16, 0.16, C(0xc6c8c8)); box(solid, e, -l / 2 - 0.02, l / 2 + 0.02, 0.95, 1.1, -0.2, 0.2, (i >> 2) % 2 ? white : red);
    collision.addPolygon(rectOf(e, -l / 2, l / 2, -0.18, 0.18, 0, 0), undefined, 1.1);
  }
  // start line and grid
  const rect = (mb: MeshBuilder, x0: number, x1: number, z0: number, z1: number, y: number, c: THREE.Color) => flatPolygon(mb, [x0, z0, x1, z0, x1, z1, x0, z1], undefined, y, c);
  const X = T.x[0], Z = T.z[0];
  for (let a = 0; a < 3; a++) for (let b = 0; b < 16; b++) rect(paint, X + a * 0.8, X + (a + 1) * 0.8, Z - HALF + 0.4 + b * 0.76, Z - HALF + 0.4 + (b + 1) * 0.76, 0.07, (a + b) % 2 ? white : C(0x141416));
  for (let g = 0; g < 8; g++) { const p = gridSlot(g); rect(paint, p.x + 2.9, p.x + 3.05, p.z - 1.3, p.z + 1.3, 0.07, white); for (const e of [-1.3, 1.18]) rect(paint, p.x + 1.4, p.x + 3.05, p.z + e, p.z + e + 0.12, 0.07, white); }
  // pit lane, with ways in and out
  const lane = C(0x46484b);
  rect(tar, -1300, -1030, -229, -218, 0.045, lane); flatPolygon(tar, [-1340, -211, -1300, -229, -1300, -218, -1318, -211], undefined, 0.042, lane); flatPolygon(tar, [-1030, -229, -990, -209, -1012, -209, -1030, -218], undefined, 0.042, lane);
  rect(tar, -1222, -1200, -246, -229, 0.045, lane);
  rect(paint, -1298, -1032, -218.4, -218.2, 0.06, white);
  const wall = (x0: number, x1: number, z0: number, z1: number, h: number, y0 = 0) => collision.addPolygon([x0, z0, x1, z0, x1, z1, x0, z1] as Flat, undefined, h, y0);
  const f = frame(0, 0, 1, 0, 0, 1); // u is x, d is z
  const grey = C(0xc6c8c8), dark = C(0x202327), deep = C(0x101214), blue = C(0x14566b);
  // the wall between pits and track
  for (const [a, b] of [[-1285, -1225], [-1201, -1040]]) { box(solid, f, a, b, 0, 1.05, -214.4, -214, grey); box(solid, f, a, b, 1.05, 1.15, -214.45, -213.95, red); wall(a, b, -214.4, -214, 1.15); }
  // pit garages with a glazed floor above
  const P0 = -1194, P1 = -1050;
  box(solid, f, P0, P1, 4.4, 9, -246, -231.5, grey); box(solid, f, P0, P1, 0, 4.4, -246, -245.6, grey); box(solid, f, P0 - 0.6, P1 + 0.6, 9, 9.4, -246.6, -229.5, dark); box(solid, f, P0, P1, 4.2, 4.6, -231.6, -229.6, blue);
  wall(P0, P1, -246, -231.5, 9, 4.2); wall(P0, P1, -246, -245.6, 9);
  for (let i = 0; i <= 18; i++) { const x = P0 + (i * (P1 - P0)) / 18; box(solid, f, x - 0.25, x + 0.25, 0, 4.4, -246, -231.5, grey); wall(x - 0.25, x + 0.25, -246, -231.5, 4.4); if (i < 18) { box(solid, f, x + 0.4, x + 7.6, 5.4, 8.2, -231.5, -231.42, deep); box(solid, f, x + 0.25, x + 7.75, 3.5, 4.4, -231.7, -231.5, i % 2 ? red : blue); } }
  // the office at the way in
  box(solid, f, -1232, -1223, 0, 3.4, -243, -235, C(0xe2ded4)); box(solid, f, -1232.5, -1222.4, 3.4, 3.7, -243.5, -234, dark); box(solid, f, -1231, -1226.5, 1, 2.5, -235, -234.94, deep); box(solid, f, -1225.6, -1224.4, 0, 2.2, -235, -234.94, blue);
  wall(-1232, -1223, -243, -235, 3.7);
  // the stand across the track, full of people
  const S0 = -1262, S1 = -1092, seats: [number, number, number][] = [];
  for (let r = 0; r < 7; r++) { const z = -190 + r * 1.5, y = 1 + r * 0.6; box(solid, f, S0, S1, 0, y, z, z + 1.5, r % 2 ? C(0xa9acad) : C(0xb6b8b8)); for (let x = S0 + 0.8; x < S1 - 0.6; x += 1.25) if (Math.abs(Math.sin(x * 12.9 + r * 78.2) * 43758.5) % 1 < 0.72) seats.push([x, y, z + 0.6]); }
  wall(S0, S1, -190, -179.5, 5);
  box(solid, f, S0, S1, 0, 9.4, -179.5, -179.1, blue); box(solid, f, S0 - 1, S1 + 1, 9.4, 9.7, -192, -178.6, C(0xe6e8e8));
  for (let x = S0 + 0.3; x <= S1; x += 17) box(solid, f, x - 0.15, x + 0.15, 0, 9.4, -190.4, -190.1, grey);
  box(solid, f, S0, S1, 0, 1, -194.6, -194.3, grey); wall(S0, S1, -194.6, -194.3, 1);
  // lamps over the start line
  for (const z of [Z - HALF - 2.2, Z + HALF + 2.2]) { box(solid, f, X - 0.25, X + 0.25, 0, 8.6, z - 0.25, z + 0.25, dark); collision.addCircle(X, z, 0.35, 8); }
  box(solid, f, X - 0.4, X + 0.4, 6.9, 8.6, Z - HALF - 2.4, Z + HALF + 2.4, dark);
  const west = frame(X, Z, 0, 1, -1, 0);
  const sign = [lettering('PORT CITY CIRCUIT', 1, 0xffffff, west, 0, 7.75, 0.42), lettering('PORT CITY CIRCUIT', 2.2, 0xffffff, frame(-1122, -229.5, 1, 0, 0, 1), 0, 7, -1.85), lettering('RACE OFFICE', 0.6, 0x1d2a30, frame(-1227.5, -235, 1, 0, 0, 1), 0, 2.95, 0.05)];
  const lampM = Array.from({ length: 5 }, () => new THREE.MeshBasicMaterial({ color: 0x220505, toneMapped: false }));
  lampM.forEach((m, i) => { const q = new THREE.Mesh(new THREE.CircleGeometry(0.34, 18), m); q.position.set(X - 0.45, 6.45, Z + (i - 2) * 1.1); q.rotation.y = -Math.PI / 2; group.add(q); });
  box(solid, f, X - 0.35, X + 0.35, 6, 6.9, Z - 3, Z + 3, C(0x0d0f11));

  const lay = (m: THREE.MeshStandardMaterial, n: number) => { m.polygonOffset = true; m.polygonOffsetFactor = -n; m.polygonOffsetUnits = -n; return m; };
  for (const [mb, m, shade] of [[tar, lay(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }), 2), false], [paint, lay(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }), 4), false], [solid, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }), true]] as const) {
    const q = new THREE.Mesh(mb.build(), m);
    q.receiveShadow = true; q.castShadow = shade;
    group.add(q);
  }
  group.add(...sign);
  // tyres stacked behind the run-offs
  const near = new THREE.Group(), m4 = new THREE.Matrix4(), c = new THREE.Color();
  const stack = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.58, 0.58, 1.1, 10), new THREE.MeshStandardMaterial({ roughness: 0.9 }), Math.max(1, tyres.length));
  tyres.forEach(([x, z], i) => { stack.setMatrixAt(i, m4.makeTranslation(x, 0.55, z)); stack.setColorAt(i, c.setHex((i >> 2) % 3 === 0 ? 0xb8201c : (i >> 2) % 3 === 1 ? 0xe4e4e0 : 0x1c1d1f)); collision.addCircle(x, z, 0.6, 1.1); });
  stack.count = tyres.length; stack.castShadow = stack.receiveShadow = true;
  // people in the stand: a body and a head each
  const body = new THREE.CapsuleGeometry(0.2, 0.42, 2, 6).translate(0, 0.62, 0), head = new THREE.SphereGeometry(0.13, 7, 5).translate(0, 1.18, 0);
  const bodies = new THREE.InstancedMesh(body, new THREE.MeshStandardMaterial({ roughness: 0.9 }), seats.length), heads = new THREE.InstancedMesh(head, new THREE.MeshStandardMaterial({ roughness: 0.8 }), seats.length);
  const SHIRTS = [0xc84a3a, 0x3a6ea8, 0xe0c34a, 0xf0efe8, 0x3e8a5a, 0x7a4a8a, 0xe08a3a, 0x2c3440], SKINS = [0x8a5a3c, 0x74492f, 0xa06c48];
  seats.forEach(([x, y, z], i) => { m4.makeTranslation(x, y, z); bodies.setMatrixAt(i, m4); heads.setMatrixAt(i, m4); bodies.setColorAt(i, c.setHex(SHIRTS[(i * 7 + (i >> 3)) % 8])); heads.setColorAt(i, c.setHex(SKINS[(i * 5) % 3])); });
  near.add(stack, bodies, heads);
  group.add(near);

  // floodlights round the lap
  const posts: [number, number][] = [];
  for (let i = 10; i < T.n; i += Math.round(62 / GAP)) {
    const s = (i / 31) & 1 ? 1 : -1, x = T.x[i] - T.dz[i] * s * (HALF + 11.5), z = T.z[i] + T.dx[i] * s * (HALF + 11.5);
    if (wet(i) || nearest(x, z).d < HALF + 6 || (z < -170 && x > -1300 && x < -1040)) continue;
    posts.push([x, z]); lights.push({ x: x + T.dz[i] * s * 6, z: z - T.dx[i] * s * 6, y: 0 });
    collision.addCircle(x, z, 0.25, 9);
  }
  for (let x = -1290; x < -1040; x += 40) lights.push({ x, z: -205, y: 0 });
  const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.1, 0.16, 10, 6).translate(0, 5, 0), new THREE.MeshStandardMaterial({ color: 0x9aa0a3, roughness: 0.6, metalness: 0.4 }), posts.length);
  const flood = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), top = new THREE.InstancedMesh(new THREE.BoxGeometry(1.7, 0.5, 0.5).translate(0, 10, 0), flood, posts.length);
  posts.forEach(([x, z], i) => { m4.makeTranslation(x, 0, z); pole.setMatrixAt(i, m4); top.setMatrixAt(i, m4); });
  group.add(pole, top);
  return {
    group, lights,
    signal(n) { lampM.forEach((m, i) => m.color.setHex(n < 0 ? 0x20ff50 : i < n ? 0xff1a10 : 0x220505)); },
    update(night, x, z) {
      const d = Math.hypot(x + 1270, z - 70);
      group.visible = d < 2600; near.visible = d < 1000;
      flood.color.setScalar(0.5 + night * 1.6);
      for (const q of sign) (q.material as THREE.MeshStandardMaterial).emissiveIntensity = night * 0.9;
    },
  };
}

/** where the g-th in line waits for the start, first at the front: two by two, one a little behind the other */
export function gridSlot(g: number) { return { x: TRACK.x[0] - 5 - g * 7, z: TRACK.z[0] + (g % 2 ? 2.9 : -2.9), heading: Math.PI / 2 }; }
