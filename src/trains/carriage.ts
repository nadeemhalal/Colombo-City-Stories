import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { PHONE } from '../ui/device';
import { partKit, TRAIN_CAR_LEN, TRAIN_CAR_W, TRAIN_DOORS } from '../traffic/models';

// A suburban diesel train of Sri Lanka Railways: maroon with cream lines, doors that are never shut, windows you put
// them up and down by hand, blue benches, and people on them. Local +z is forward, +x is left; the floor is at 1.05.

const { box, limb, slab, section, strip, disc } = partKit;
type Part = THREE.BufferGeometry;
type P2 = [number, number];

const MAROON = 0x7e2226, DEEP = 0x571a1d, CREAM = 0xe6d6a2, ROOF = 0x85888a, DARK = 0x232323, IRON = 0x1b1a19, GLASS = 0x1d2a33, STEEL = 0x9a9ea3, YELLOW = 0xe3ae1c;
const LINING = 0xcfcab4, FLOOR = 0x4a4038, SEAT = 0x27507c, HEAD = 0xfff3c4, TAIL = 0xb01212;
const L = TRAIN_CAR_LEN, HW = TRAIN_CAR_W / 2;
export const WHEEL_R = 0.46;
/** axles, along the car */
export const AXLES = [5, 7, -5, -7].map((z) => z);

/** the side of the body: how far out it is at a height */
const SIDE: P2[] = [[0.95, 1.38], [1.2, 1.435], [1.55, HW], [2.0, HW], [2.9, 1.42], [3.2, 1.375], [3.42, 1.27]];
export const sideAt = (y: number) => { for (let i = 1; i < SIDE.length; i++) if (y <= SIDE[i][0]) { const [a, b] = [SIDE[i - 1], SIDE[i]], t = Math.max(0, (y - a[0]) / (b[0] - a[0])); return a[1] + (b[1] - a[1]) * t; } return SIDE[SIDE.length - 1][1]; };
const TOP: P2[] = [[1.27, 3.42], [1.1, 3.58], [0.85, 3.71], [0.5, 3.82], [0.17, 3.86]];

/** windows: middle and half width; the doorways are at TRAIN_DOORS, 1.2 m wide */
const SILL = 1.98, LINTEL = 2.86, DOOR = 0.6, DOOR_TOP = 3.12;
const windows = (cab: boolean): [number, number][] => [[-8.05, 0.52], [-6.72, 0.52], ...[-3.65, -2.19, -0.73, 0.73, 2.19, 3.65].map((z): [number, number] => [z, 0.58]), [6.72, 0.52], cab ? [7.98, 0.3] : [8.05, 0.52]];

/** part: how closed in from the sky it is, rougher, more metallic; lit: it is inside and the lamps are on at night */
const surf = (g: Part, shade: number, rough = 0, metal = 0, lit = false) => {
  const n = g.getAttribute('position').count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([shade, rough, metal], i * 3);
  g.setAttribute('aSurf', new THREE.BufferAttribute(a, 3));
  if (lit) { const q = g.getAttribute('aGlow') as THREE.BufferAttribute; for (let i = 0; i < n; i++) if (q.getX(i) < 0.5) q.setX(i, 3); }
  return g;
};
const done = (parts: Part[], crease = 0.6) => {
  for (const g of parts) if (!g.getAttribute('aSurf')) surf(g, 0);
  const wheels = parts.some((g) => g.getAttribute('aWheel'));
  if (wheels) for (const g of parts) if (!g.getAttribute('aWheel')) g.setAttribute('aWheel', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 3), 3));
  const g = toCreasedNormals(mergeGeometries(parts)!, crease);
  g.computeBoundingSphere();
  return g;
};

/** a piece of the side from z0 to z1 and y0 to y1, maroon outside and painted plank inside */
function panel(side: 1 | -1, z0: number, z1: number, y0: number, y1: number, hex: number, parts: Part[], inner: Part[]) {
  const ys = [y0, ...SIDE.map((p) => p[0]).filter((y) => y > y0 + 0.01 && y < y1 - 0.01), y1];
  const face = (a: number, b: number): P2[] => [...ys.map((y): P2 => [side * (sideAt(y) + a), y]), ...[...ys].reverse().map((y): P2 => [side * (sideAt(y) + b), y])];
  parts.push(section(face(0, -0.035), z1 - z0, hex, (z0 + z1) / 2));
  inner.push(surf(section(face(-0.036, -0.06), z1 - z0, LINING, (z0 + z1) / 2), 0.35, 0.3, 0, true));
}

const wheelset = (z: number): Part[] => {
  const out: Part[] = [], put = (g: THREE.BufferGeometry, hex: number, metal = 0) => {
    const p = surf(partKit.col(g, hex), 0.25, 0.1, metal), n = p.getAttribute('position').count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([0, WHEEL_R, z], i * 3);
    p.setAttribute('aWheel', new THREE.BufferAttribute(a, 3));
    out.push(p);
  };
  const cyl = (r: number, w: number, x: number, seg = 28) => new THREE.CylinderGeometry(r, r, w, seg).rotateZ(Math.PI / 2).translate(x, WHEEL_R, z);
  put(cyl(0.075, 1.7, 0, 10), IRON);
  for (const s of [1, -1]) {
    put(cyl(WHEEL_R, 0.1, s * 0.885), 0x77716b, 0.5); // tread, worn bright
    put(cyl(WHEEL_R - 0.055, 0.112, s * 0.886), 0x3a2b22);
    put(cyl(WHEEL_R + 0.028, 0.025, s * 0.825), 0x3a2b22); // flange
    put(cyl(0.13, 0.17, s * 0.9, 12), IRON);
    // holes in the disc, by which one sees it turn
    for (let k = 0; k < 4; k++) put(new THREE.CylinderGeometry(0.055, 0.055, 0.118, 8).rotateZ(Math.PI / 2).translate(s * 0.888, WHEEL_R + Math.cos(k * Math.PI / 2) * 0.25, z + Math.sin(k * Math.PI / 2) * 0.25), 0x0a0908);
  }
  return out;
};

function bogie(z: number): Part[] {
  const out: Part[] = [...wheelset(z - 1), ...wheelset(z + 1), surf(box(1.9, 0.18, 0.5, 0, 0.66, z, IRON), 0.5)];
  for (const s of [1, -1]) {
    // side frame, dropping in the middle, with the axle boxes and springs on it
    out.push(slab([[z - 1.5, 0.62], [z - 1.5, 0.76], [z + 1.5, 0.76], [z + 1.5, 0.62], [z + 0.62, 0.6], [z + 0.45, 0.4], [z - 0.45, 0.4], [z - 0.62, 0.6]], 0.1, DARK, { x: s * 1.08 }));
    for (const d of [-1, 1]) {
      out.push(box(0.2, 0.26, 0.26, s * 1.12, WHEEL_R, z + d, 0x35302c), surf(partKit.col(new THREE.CylinderGeometry(0.095, 0.095, 0.06, 12).rotateZ(Math.PI / 2).translate(s * 1.24, WHEEL_R, z + d), 0x5d5a55), 0, 0, 0.4));
      for (const e of [-0.22, 0.22]) for (let k = 0; k < 3; k++) out.push(partKit.col(new THREE.CylinderGeometry(0.072, 0.056, 0.05, 8).translate(s * 1.12, 0.64 + k * 0.05, z + d + e), 0x4b4a46));
      out.push(box(0.07, 0.3, 0.06, s * 0.89, 0.44, z + d * 0.47, 0x2a211c)); // brake block
    }
    for (const e of [-0.2, 0, 0.2]) out.push(partKit.col(new THREE.CylinderGeometry(0.075, 0.075, 0.3, 10).translate(s * 1.12, 0.57, z + e), 0x45443f));
  }
  return out;
}

interface Sit { hip: number; shoulder: [number, number]; hand: [number, number, number]; knee: [number, number, number]; foot: [number, number, number]; shirt: number; legs: number; hair: boolean; /** the other hand hangs down */ one?: boolean }
/** a passenger, seen through a window: few corners, there are dozens */
function rider(p: Sit): Part[] {
  const SKIN = 0x8f6044, [sy, sz] = p.shoulder, out: Part[] = [];
  const cone = (a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, hex: number, seg = 5, flat = 1) => { const d = b.clone().sub(a), n = d.length(), g = new THREE.CylinderGeometry(r1, r0, n, seg, 1).scale(1, 1, flat); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); out.push(partKit.col(g, hex)); };
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  cone(v(0, p.hip - 0.08, 0), v(0, sy - 0.02, sz), 0.155, 0.19, p.shirt, 9, 0.66);
  cone(v(0, sy - 0.02, sz), v(0, sy + 0.05, sz), 0.19, 0.06, p.shirt, 9, 0.66);
  cone(v(0, sy, sz), v(0, sy + 0.12, sz + 0.01), 0.05, 0.048, SKIN, 6);
  out.push(partKit.col(new THREE.SphereGeometry(0.1, 9, 7).scale(0.86, 1.15, 1).translate(0, sy + 0.2, sz + 0.02), SKIN), partKit.col(new THREE.SphereGeometry(0.108, 9, 5, 0, Math.PI * 2, 0, Math.PI * 0.55).scale(0.9, 1.1, 1).rotateX(-0.4).translate(0, sy + 0.215, sz + 0.005), 0x17120f));
  if (p.hair) out.push(partKit.col(new THREE.SphereGeometry(0.075, 7, 5).scale(1, 1.6, 0.6).translate(0, sy + 0.1, sz - 0.085), 0x17120f));
  for (const s of [1, -1]) {
    const sh = v(s * 0.185, sy - 0.03, sz), hd = p.one && s < 0 ? v(-0.24, p.hip - 0.06, 0.06) : v(s * p.hand[0], p.hand[1], p.hand[2]), el = sh.clone().add(hd).multiplyScalar(0.5).add(v(s * 0.05, hd.y > sy ? 0.02 : -0.09, -0.03)), hp = v(s * 0.085, p.hip, 0), kn = v(s * p.knee[0], p.knee[1], p.knee[2]), ft = v(s * p.foot[0], p.foot[1], p.foot[2]);
    cone(sh, el, 0.058, 0.048, p.shirt); cone(el, hd, 0.04, 0.032, SKIN);
    cone(hp, kn, 0.088, 0.066, p.legs, 6); cone(kn, ft, 0.066, 0.05, p.legs, 6);
    out.push(box(0.085, 0.07, 0.23, ft.x, ft.y - 0.04, ft.z + 0.05, 0x1c1a19));
  }
  return out;
}

export interface CarShapes { body: Part; inside: Part; people: Part }
/** kind: front (lamps lit), rear (red lamps lit) or a middle car. +z is the end with the cab. which: for who sits where */
export function carriage(kind: 'front' | 'mid' | 'rear', which = 0): CarShapes {
  const cab = kind !== 'mid', nose = cab ? 1.15 : 0, z1 = L / 2 - nose, z0 = -L / 2, parts: Part[] = [], inner: Part[] = [], mid = (z0 + z1) / 2, len = z1 - z0;
  const wins = windows(cab), doors = TRAIN_DOORS.map((z): [number, number] => [z - DOOR, z + DOOR]);
  // ------------------------------------------------ sides
  const runs: [number, number][] = [[z0, doors[0][0]], [doors[0][1], doors[1][0]], [doors[1][1], z1]];
  for (const s of [1, -1] as const) {
    for (const [a, b] of runs) {
      panel(s, a, b, 0.95, SILL, MAROON, parts, inner);
      panel(s, a, b, LINTEL, 3.42, MAROON, parts, inner);
      const here = wins.filter(([z]) => z > a && z < b);
      let at = a;
      for (const [z, h] of here) { panel(s, at, z - h, SILL, LINTEL, MAROON, parts, inner); at = z + h; }
      panel(s, at, b, SILL, LINTEL, MAROON, parts, inner);
      // cream lines, and the rain strip under the roof
      const x = (y: number) => s * (sideAt(y) + 0.004);
      parts.push(box(0.012, 0.075, b - a, x(1.84), 1.84, (a + b) / 2, CREAM), box(0.012, 0.03, b - a, x(1.72), 1.72, (a + b) / 2, CREAM), box(0.012, 0.05, b - a, x(3.05), 3.05, (a + b) / 2, CREAM), box(0.035, 0.03, b - a, s * 1.285, 3.41, (a + b) / 2, DEEP));
      // where the plates join
      for (let z = Math.ceil(a / 1.46) * 1.46; z < b - 0.1; z += 1.46) if (z > a + 0.1) parts.push(box(0.008, 0.72, 0.014, x(1.35) - s * 0.006, 1.34, z, DEEP));
    }
    for (const [a, b] of doors) {
      panel(s, a, b, DOOR_TOP, 3.42, MAROON, parts, inner);
      const z = (a + b) / 2;
      parts.push(surf(box(0.1, 0.05, 1.2, s * 1.4, 1.03, z, STEEL), 0, 0.1, 0.5), box(0.22, 0.03, 1.1, s * 1.36, 0.62, z, IRON));
      for (const e of [a + 0.14, b - 0.14]) parts.push(box(0.03, 0.42, 0.04, s * 1.34, 0.82, e, IRON));
      // the rails people hang on to
      for (const e of [a - 0.07, b + 0.07]) parts.push(surf(limb([s * 1.5, 1.45, e], [s * 1.48, 2.75, e], 0.016, STEEL), 0, -0.1, 0.6));
      // the door itself, slid back inside
      inner.push(surf(box(0.03, 2, 0.5, s * 1.335, 2.08, a - 0.27, DEEP), 0.3, 0, 0, true));
    }
    for (const [z, h] of wins) {
      const x = s * (sideAt(2.4) + 0.002), tilt = (sideAt(LINTEL) - sideAt(SILL)) / (LINTEL - SILL);
      const pane = (y0: number, y1: number, z_: number, w: number, hex: number, out: number, t = 0.014) => { const g = box(t, y1 - y0, w, s * out, (y0 + y1) / 2, z_, hex), p = g.getAttribute('position') as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + s * tilt * (p.getY(i) - 2.4)); return g; };
      void x;
      const o = sideAt(2.4);
      // frame
      for (const e of [-h, h]) parts.push(surf(pane(SILL - 0.03, LINTEL + 0.03, z + e, 0.045, STEEL, o + 0.004, 0.03), 0, 0.05, 0.4));
      parts.push(surf(pane(SILL - 0.045, SILL, z, h * 2 + 0.05, STEEL, o + 0.01, 0.05), 0, 0.05, 0.4), surf(pane(LINTEL, LINTEL + 0.035, z, h * 2 + 0.05, STEEL, o + 0.004, 0.03), 0, 0.05, 0.4));
      // the top light is fixed glass; the lower one is down, half down or shut (by the look of the day)
      const r = Math.abs(Math.sin(z * 12.9 + s * 3.1 + which * 7.7)), glass = (a: number, b: number) => surf(pane(a, b, z, h * 2, GLASS, o - 0.02), 0, -0.35, 0.1);
      parts.push(glass(2.62, LINTEL), pane(2.6, 2.625, z, h * 2, STEEL, o - 0.012, 0.03));
      if (cab && z > 7.5) parts.push(glass(SILL, 2.62));
      else if (r > 0.72) parts.push(glass(SILL + 0.3, 2.62), pane(SILL + 0.28, SILL + 0.305, z, h * 2, STEEL, o - 0.012, 0.03));
      else for (const y of [SILL + 0.16, SILL + 0.32]) parts.push(surf(pane(y, y + 0.018, z, h * 2, STEEL, o - 0.02, 0.018), 0, 0, 0.5));
    }
  }
  // ------------------------------------------------ roof and ends
  const arch = (d: number): P2[] => [...TOP.map(([x, y]): P2 => [x - d, y - d]), ...[...TOP].reverse().map(([x, y]): P2 => [-(x - d), y - d])];
  parts.push(surf(section([...arch(0), ...arch(0.04).reverse()], len, ROOF, mid), 0, 0.3));
  inner.push(surf(section([...arch(0.045), ...arch(0.065).reverse()], len - 0.05, LINING, mid), 0.3, 0.2, 0, true));
  for (let z = z0 + 0.9; z < z1 - 0.3; z += 1.46) parts.push(surf(section([...arch(-0.012), ...arch(0.01).reverse()], 0.05, 0x777a7c, z), 0, 0.3));
  for (const z of [-6.6, -3.3, 0, 3.3, 6.2]) parts.push(partKit.col(new THREE.CylinderGeometry(0.2, 0.26, 0.14, 14).translate(0, 3.92, z), 0x74777a), partKit.col(new THREE.CylinderGeometry(0.26, 0.22, 0.05, 14).translate(0, 4.0, z), 0x8d9092));
  if (cab) parts.push(box(0.9, 0.2, 1.7, 0, 3.9, 4.75, 0x5c5f61), ...[4.3, 4.6, 4.9, 5.2].map((z) => box(0.76, 0.03, 0.16, 0, 4.01, z, IRON)), partKit.col(new THREE.CylinderGeometry(0.075, 0.075, 0.34, 10).translate(0.62, 3.98, 1.6), IRON), surf(box(1.2, 0.05, 0.9, 0, 3.87, 1.6, 0x2c2a28), 0, 0.3));
  const wall = (z: number, hex: number, t = 0.05) => {
    const edge: P2[] = [...SIDE.map(([y, x]): P2 => [x - 0.01, y]), ...TOP.slice(1).map(([x, y]): P2 => [x - 0.01, y - 0.01])], s = new THREE.Shape();
    [...edge, ...[...edge].reverse().map(([x, y]): P2 => [-x, y])].forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
    const hole = new THREE.Path(); hole.moveTo(-0.42, 1.06); hole.lineTo(-0.42, 3.05); hole.lineTo(0.42, 3.05); hole.lineTo(0.42, 1.06); hole.closePath(); s.holes.push(hole);
    return partKit.col(new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false }).translate(0, 0, z - t / 2), hex);
  };
  for (const e of cab ? [-1] : [1, -1]) {
    const z = e * (L / 2 - 0.03);
    parts.push(wall(z, MAROON));
    // bellows, between one car and the next
    for (let k = 0; k < 5; k++) { const d = k % 2 ? 0.05 : 0, zz = e * (L / 2 + 0.035 + k * 0.066); for (const x of [-1, 1]) parts.push(box(0.1, 2.2 + d, 0.07, x * (0.5 + d), 2.1, zz, 0x1a1a1a)); parts.push(box(1.1 + d * 2, 0.1, 0.07, 0, 3.15 + d, zz, 0x1a1a1a), box(1.1, 0.06, 0.07, 0, 1.03, zz, 0x2b2b2b)); }
    for (const x of [-0.98, 0.98]) parts.push(...buffer(x, e));
    for (let k = 0; k < 6; k++) parts.push(box(0.34, 0.025, 0.03, 1.02, 1.3 + k * 0.36, e * (L / 2 + 0.05), IRON));
    for (const x of [0.86, 1.18]) parts.push(box(0.025, 2.1, 0.025, x, 2.2, e * (L / 2 + 0.05), IRON));
  }
  // ------------------------------------------------ under the floor
  parts.push(surf(box(2.66, 0.14, len, 0, 0.97, mid, DARK), 0.3));
  for (const s of [1, -1]) parts.push(box(0.08, 0.2, L - 1, s * 1.05, 0.83, 0, IRON));
  for (const z of [6, -6]) parts.push(...bogie(z));
  parts.push(box(1.5, 0.5, 1.5, 0.35, 0.62, 1.1, 0x2d2b29), box(0.6, 0.44, 1.1, -0.98, 0.64, 1.5, 0x34312d), box(0.6, 0.4, 0.9, -0.98, 0.66, 0.1, 0x2a2826), box(0.5, 0.42, 1.5, 1.02, 0.64, -1.1, 0x34312d));
  for (const x of [-0.55, 0.1]) parts.push(partKit.col(new THREE.CylinderGeometry(0.2, 0.2, 1.5, 14).rotateX(Math.PI / 2).translate(x, 0.62, -1.9), 0x3b3a37), ...[-2.5, -1.3].map((z) => partKit.col(new THREE.CylinderGeometry(0.21, 0.21, 0.05, 14).rotateX(Math.PI / 2).translate(x, 0.62, z), IRON)));
  for (const s of [1, -1]) for (let k = 0; k < 5; k++) parts.push(box(0.01, 0.03, 0.9, s * 1.285 + (s < 0 ? 0 : 0), 0.5 + k * 0.07, s < 0 ? 1.5 : -1.1, IRON));
  parts.push(limb([0.75, 0.84, -8.4], [0.75, 0.84, 8.2], 0.025, 0x3d3c39), limb([-0.7, 0.86, -8.4], [-0.7, 0.86, 8.2], 0.02, 0x3d3c39));
  if (cab) parts.push(...front(z1, kind === 'front'));

  // ------------------------------------------------ inside
  inner.push(surf(box(2.66, 0.02, len - 0.06, 0, 1.045, mid, FLOOR), 0.35, 0.3, 0, true));
  if (cab) inner.push(surf(box(2.6, 2.5, 0.05, 0, 2.3, 7.42, LINING), 0.35, 0.3, 0, true));
  // tubes along the ceiling: dull by day, lit by night
  for (const s of [1, -1]) {
    for (let z = -7.2; z < (cab ? 7 : 8); z += 2.4) inner.push(surf(box(0.09, 0.05, 1.15, s * 0.62, 3.69, z, 0xf3f1e6), 0, 0, 0, true));
    inner.push(surf(limb([s * 0.5, 2.95, z0 + 0.3], [s * 0.5, 2.95, cab ? 7.3 : L / 2 - 0.3], 0.016, STEEL), 0.2, 0, 0.5, true));
    for (let z = -4.2; z < 4.4; z += 0.7) inner.push(surf(box(0.02, 0.22, 0.03, s * 0.5, 2.84, z, 0xbdb9a8), 0.2, 0, 0, true), surf(box(0.03, 0.025, 0.13, s * 0.5, 2.72, z, 0x1f1f1f), 0.2, 0, 0, true));
    for (const d of TRAIN_DOORS) for (const e of [-0.72, 0.72]) inner.push(surf(limb([s * 0.72, 1.05, d + e], [s * 0.72, 3.55, d + e], 0.018, STEEL), 0.2, 0, 0.5, true));
  }
  for (const z of [-2.9, 0, 2.9]) inner.push(surf(partKit.col(new THREE.CylinderGeometry(0.05, 0.07, 0.12, 8).translate(0, 3.7, z), 0x777777), 0.3, 0, 0, true), ...[0, 1, 2].map((k) => surf(partKit.col(new THREE.BoxGeometry(0.1, 0.012, 0.42).translate(0, 0, 0.26).rotateY((k * Math.PI * 2) / 3).translate(0, 3.63, z), 0xb9b6a8), 0.3, 0, 0, true)));
  const people: Part[] = [];
  let r = which * 17 + 5;
  const roll = () => { r = (r * 1103515245 + 12345) & 0x7fffffff; return r / 0x7fffffff; };
  const SHIRTS = [0xd9d6cc, 0x5b86ad, 0xa8433c, 0x3f6a4c, 0xd8b25a, 0x7a5a8e, 0xe7e7e3, 0x394b66, 0xc77a55], LEGS = [0x2b2f3a, 0x4a4238, 0x1f2328, 0x5a5f66];
  const turn = (g: Part, x: number, z: number, back: boolean) => { if (back) g.rotateY(Math.PI); return surf(g.translate(x, 1.05, z), 0.3, 0.3, 0, true); };
  // benches back to back, two to each side of the gangway
  const rows = [-7.95, ...[-4.1, -2.65, -1.2, 0.25, 1.7, 3.15], ...(cab ? [] : [7.4])];
  for (const z of rows) for (const s of [1, -1]) for (const back of [false, true]) {
    const f = back ? -1 : 1, zz = z + f * 0.3;
    if (Math.abs(Math.abs(zz) - 5.2) < 0.85) continue;
    inner.push(surf(box(0.84, 0.1, 0.44, s * 0.93, 1.47, zz, SEAT), 0.3, 0.1, 0, true), surf(box(0.84, 0.62, 0.07, s * 0.93, 1.83, z + f * 0.06, SEAT), 0.3, 0.1, 0, true), surf(box(0.8, 0.34, 0.05, s * 0.93, 1.24, zz - f * 0.1, 0x6b6a64), 0.4, 0, 0, true), surf(limb([s * 0.53, 2.15, z], [s * 0.53, 1.1, z], 0.018, STEEL, 5), 0.3, 0, 0.5, true));
    for (const x of [0.74, 1.13]) {
      if (roll() > (PHONE ? 0.16 : 0.3)) continue;
      const shirt = SHIRTS[Math.floor(roll() * SHIRTS.length)], legs = LEGS[Math.floor(roll() * LEGS.length)];
      for (const g of rider({ hair: roll() > 0.55, hip: 0.53, shoulder: [0.96, -0.07], hand: [0.13, 0.62, 0.3], knee: [0.11, 0.53, 0.42], foot: [0.11, 0.1, 0.44], shirt, legs })) people.push(turn(g, s * x, z + f * 0.22, back));
    }
  }
  // and some on their feet, holding on
  for (const z of [-3.4, -0.4, 2.3, 6.55, -6.5]) if (roll() < 0.6 && !(PHONE && z < 0)) {
    const s = roll() > 0.5 ? 1 : -1, back = roll() > 0.5;
    for (const g of rider({ one: true, hair: roll() > 0.55, hip: 0.92, shoulder: [1.37, 0], hand: [0.3, 1.62, 0.06], knee: [0.1, 0.5, 0.02], foot: [0.11, 0.1, 0], shirt: SHIRTS[Math.floor(roll() * SHIRTS.length)], legs: LEGS[Math.floor(roll() * LEGS.length)] })) people.push(turn(g, s * 0.16, z, back));
  }
  if (cab) for (const g of rider({ hair: false, hip: 0.75, shoulder: [1.2, 0], hand: [0.2, 0.95, 0.4], knee: [0.12, 0.75, 0.42], foot: [0.12, 0.3, 0.45], shirt: 0xdfe3e6, legs: 0x1f2738 })) people.push(turn(g, 0.55, 7.75, false));
  return { body: done(parts), inside: done(inner), people: done(people, 1) };
}

const buffer = (x: number, e: number): Part[] => {
  const z = e * (L / 2), cyl = (r: number, h: number, at: number, hex: number, metal = 0) => surf(partKit.col(new THREE.CylinderGeometry(r, r, h, 14).rotateX(Math.PI / 2).translate(x, 0.98, z + e * at), hex), 0, 0, metal);
  return [cyl(0.1, 0.2, 0.06, IRON), cyl(0.055, 0.16, 0.2, STEEL, 0.5), cyl(0.19, 0.035, 0.29, 0x3c3a38, 0.3)];
};

/** the driver's end: a sloping front with two windscreens, a lamp over them and a pair below */
function front(z0: number, lit: boolean): Part[] {
  const e = L / 2;
  // a ring at every height: along the side, round the corner and across the front
  const rings = ([[0.95, 1.38, -0.02], [1.2, 1.435, 0.06], [1.55, HW, 0.06], [1.95, HW, 0.06], [2.5, 1.434, -0.112], [3.1, 1.388, -0.3], [3.42, 1.27, -0.47], [3.58, 1.1, -0.62], [3.71, 0.85, -0.77], [3.82, 0.5, -0.92], [3.86, 0.17, -1.05]] as [number, number, number][]).map(([y, w, f]) => {
    const t = w * 0.95, c = Math.min(0.13, w * 0.4), z = e + f, half: [number, number, number][] = [[w, y, z0 - 0.02], [(w + t) / 2 + 0.01, y, (z0 + z) / 2], [t, y, z - c * 1.3], [t - c * 0.3, y, z - c * 0.35], [t - c, y, z]];
    return [...half, ...[...half].reverse().map(([x, yy, zz]): [number, number, number] => [-x, yy, zz])];
  });
  const q: number[] = [];
  for (let r = 1; r < rings.length; r++) for (let k = 1; k < 10; k++) { const a = rings[r - 1][k - 1], b = rings[r - 1][k], c = rings[r][k - 1], d = rings[r][k]; q.push(...a, ...c, ...b, ...b, ...c, ...d); }
  const shell = new THREE.BufferGeometry(); shell.setAttribute('position', new THREE.Float32BufferAttribute(q, 3));
  const body = partKit.col(shell, MAROON);
  const on = (x: number, y: number) => { let z = e + 0.06; if (y > 1.95) z = e + 0.06 - ((y - 1.95) / 1.15) * 0.36; return z + 0 * x; };
  const out: Part[] = [body];
  out.push(slab([[e + 0.055, 1.24], [e + 0.072, 1.24], [e + 0.072, 1.7], [e + 0.055, 1.7]], 2.5, YELLOW));
  // black stripes across the yellow
  for (let k = -4; k <= 4; k++) { const s = new THREE.Shape(); s.moveTo(k * 0.27 - 0.12, 1.24); s.lineTo(k * 0.27 - 0.0, 1.24); s.lineTo(k * 0.27 + 0.14, 1.7); s.lineTo(k * 0.27 + 0.02, 1.7); out.push(partKit.col(new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: false }).translate(0, 0, e + 0.07), 0x17171a)); }
  out.push(box(2.56, 0.05, 0.012, 0, 1.84, e + 0.066, CREAM));
  for (const x of [0.62, -0.62]) {
    out.push(slab(strip([e - 0.3, 3.1], [e + 0.06, 1.95], 0.07, 0.008, 0.02), 1.16, 0x15171a, { x }), surf(slab(strip([e - 0.3, 3.1], [e + 0.06, 1.95], 0.12, 0.016, 0.02), 1.04, GLASS, { x }), 0, -0.38, 0.1));
    out.push(limb([x + 0.3, 2.05, on(0, 2.05) + 0.03], [x - 0.1, 2.62, on(0, 2.62) + 0.035], 0.012, IRON, 4)); // wiper
  }
  const lamp = (x: number, y: number, r: number, hex: number, z = on(x, y)) => { out.push(surf(partKit.col(new THREE.CylinderGeometry(r + 0.03, r + 0.04, 0.08, 16).rotateX(Math.PI / 2).translate(x, y, z + 0.02), STEEL), 0, -0.1, 0.5), disc(r, x, y, z + 0.045, hex)); };
  // what shines at this end: white going forward, red behind
  lamp(0, 3.36, 0.15, lit ? HEAD : 0x6f726c, e - 0.44);
  for (const x of [-0.98, 0.98]) { lamp(x, 1.47, 0.12, lit ? HEAD : 0x6f726c); lamp(x * 0.74, 1.47, 0.075, lit ? 0x4a1212 : TAIL); }
  out.push(box(1.5, 0.2, 0.05, 0, 3.02 + 0.13, on(0, 3.08) - 0.03, 0x111111)); // where it goes
  for (const x of [-0.98, 0.98]) out.push(...buffer(x, 1));
  out.push(box(0.26, 0.24, 0.5, 0, 0.94, e + 0.16, IRON), box(0.1, 0.34, 0.1, 0, 0.9, e + 0.42, 0x3a3733));
  for (const x of [-0.45, 0.45]) out.push(limb([x, 0.98, e + 0.08], [x * 0.9, 0.62, e + 0.14], 0.022, x < 0 ? 0x7c1c1c : IRON), limb([x * 0.9, 0.62, e + 0.14], [x * 0.5, 0.7, e + 0.1], 0.022, IRON));
  // the guard that keeps cattle and branches off the wheels
  for (let k = -5; k <= 5; k++) out.push(box(0.05, 0.42, 0.03, k * 0.22, 0.4, e - 0.05 + 0.18 * (1 - Math.abs(k) / 5), IRON, 0.22));
  for (const s of [1, -1]) { const a: [number, number, number] = [s * 1.1, 0.2, e - 0.1], b: [number, number, number] = [0, 0.2, e + 0.08]; out.push(limb(a, b, 0.03, IRON), limb([a[0], 0.62, a[2] + 0.05], [0, 0.62, e + 0.14], 0.03, IRON)); }
  // horns, and steps up to the cab
  for (const x of [-0.3, -0.16]) out.push(surf(partKit.col(new THREE.CylinderGeometry(0.03, 0.065, 0.36, 10).rotateX(-Math.PI / 2).translate(x, 3.93, e - 1.0), STEEL), 0, 0, 0.5));
  for (const s of [1, -1]) { for (const y of [0.45, 0.75]) out.push(box(0.16, 0.025, 0.34, s * 1.34, y, 7.95, IRON)); out.push(surf(limb([s * 1.49, 1.3, 7.55], [s * 1.47, 2.6, 7.55], 0.015, STEEL), 0, 0, 0.5)); }
  return out;
}

/** the plain shape that throws the shadow, a little inside the real one: the real one has thousands of corners */
export function shadeShape(cab: boolean): Part {
  const s = new THREE.Shape(), half: P2[] = [[1.3, 0.55], [1.32, 1.2], [HW - 0.09, 1.6], [HW - 0.09, 2.5], [1.2, 3.35], [0.8, 3.66], [0.1, 3.79]];
  [...half, ...[...half].reverse().map(([x, y]): P2 => [-x, y])].forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  const len = L - (cab ? 1 : 0.2);
  return new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false }).translate(0, 0, -L / 2 + 0.1);
}

/** letters on the side: one picture for all cars. u runs towards the front on one side and towards the back on the other */
export function lettering(): { geo: Part; mat: THREE.Material } {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 64;
  const x = c.getContext('2d')!;
  x.clearRect(0, 0, 1024, 64); x.fillStyle = '#eadcae'; x.textBaseline = 'middle'; x.textAlign = 'center';
  x.font = '600 40px "Noto Sans Sinhala", "Iskoola Pota", "Nirmala UI", sans-serif'; x.fillText('ශ්‍රී ලංකා දුම්රිය', 190, 34);
  x.font = '600 38px Arial, sans-serif'; x.fillText('SRI LANKA RAILWAYS', 570, 34);
  x.font = '700 42px Arial, sans-serif'; x.fillText('S 847', 900, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const g = [1, -1].map((s) => new THREE.PlaneGeometry(4.6, 0.2875).rotateY((s * Math.PI) / 2).translate(s * (sideAt(1.5) + 0.012), 1.5, 0));
  return { geo: mergeGeometries(g)!, mat: new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }) };
}

/** what its lamps throw on the line ahead at night */
export function headlight(): THREE.Mesh {
  const nz = 14, nx = 8, g = new THREE.PlaneGeometry(1, 1, nx, nz), p = g.getAttribute('position'), col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const v = p.getY(i) + 0.5, u = p.getX(i) * 2, w = 1.6 + 5 * v, k = Math.pow(Math.max(0, 1 - u * u), 1.5) * Math.min(1, v * 9) * Math.pow(1 - v, 1.4);
    p.setXYZ(i, u * w, 0.07, L / 2 + 0.6 + v * 46);
    col.set([k, k * 0.93, k * 0.74], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide }));
  m.renderOrder = 5;
  return m;
}
