import * as THREE from 'three';
import { dropAfterUpload } from './geom';
import type { CityData, Flat } from '../types';
import type { Collision } from './collision';
import type { RoadIndex } from './roads';
import type { Spot } from '../people/pedestrians';
import { partKit, TRAIN_CAR_W, trafficShape, VEHICLE_TYPES, vehicleMaterial } from '../traffic/models';
import { isLand, type LandMask } from './landmask';

// Railway and bus stations. Where they are, and the tracks, come from OpenStreetMap; the buildings are made up in
// the manner of the old ones along the coastal line: maroon tiled roofs on iron columns, cream walls, a footbridge.

const { box, limb, col, merge } = partKit;
type Part = THREE.BufferGeometry;
type V2 = [number, number];

const CONCRETE = 0xb9b3a7, DARK = 0x8f8a80, POLE = 0x5b5f63, IRON = 0x3f5a52, YELLOW = 0xe3c22b, TILE = 0x7a3b2e, CREAM = 0xe9dcb0, WOOD = 0x6a4a31, WHITE = 0xf1ede0, GLOW = 0xfff2c4;
const TOP = 0.95; // height of a railway platform
const DECK = 6.1; // and of the footbridge
const Y = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3(1, 1, 1);
/** in metres: x along, z towards whoever looks at it */
export const frame = (x: number, y: number, z: number, h: number) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(Y, h), ONE);

interface P { x: number; z: number; nx: number; nz: number; dx: number; dz: number; s: number }
/** points every `step` m along polyline p, from `from` to `to` metres either side of (segment i, t) */
function sample(p: Flat, i0: number, t0: number, from: number, to: number, step: number): P[] {
  const n = p.length / 2, long = (i: number) => Math.hypot(p[i * 2 + 2] - p[i * 2], p[i * 2 + 3] - p[i * 2 + 1]), out: P[] = [];
  for (let s = from; s <= to + 1e-6; s += step) {
    let i = i0, t = t0 * long(i0) + s;
    while (t < 0 && i > 0) { i--; t += long(i); }
    while (t > long(i) && i < n - 2) { t -= long(i); i++; }
    const L = long(i) || 1, dx = (p[i * 2 + 2] - p[i * 2]) / L, dz = (p[i * 2 + 3] - p[i * 2 + 1]) / L;
    out.push({ x: p[i * 2] + dx * t, z: p[i * 2 + 1] + dz * t, nx: dz, nz: -dx, dx, dz, s });
  }
  return out;
}
/** a flat ring (x, z pairs) raised from y0 to y1 */
function prism(ring: number[], y0: number, y1: number, hex: number): Part {
  const shape = new THREE.Shape();
  shape.moveTo(ring[0], -ring[1]);
  for (let i = 2; i < ring.length; i += 2) shape.lineTo(ring[i], -ring[i + 1]);
  shape.closePath();
  return col(new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false, curveSegments: 1 }).rotateX(-Math.PI / 2).translate(0, y0, 0), hex);
}
/** a cross-section (closed: distance out from the line, height) carried along a line of points */
function loft(pts: P[], side: number, prof: V2[], hex: number): Part {
  const v: number[] = [], at = (q: P, [o, y]: V2) => new THREE.Vector3(q.x + q.nx * o * side, y, q.z + q.nz * o * side);
  const mid: V2 = [prof.reduce((a, q) => a + q[0], 0) / prof.length, prof.reduce((a, q) => a + q[1], 0) / prof.length];
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), c = new THREE.Vector3();
  const tri = (a: THREE.Vector3, b: THREE.Vector3, d: THREE.Vector3, from: THREE.Vector3) => {
    e1.subVectors(b, a).cross(e2.subVectors(d, a));
    const out = e1.dot(c.copy(a).add(b).add(d).divideScalar(3).sub(from)) >= 0;
    for (const q of out ? [a, b, d] : [a, d, b]) v.push(q.x, q.y, q.z);
  };
  // (a bent section such as a roof has its middle below it: work from the middle of each piece's own thickness)
  const n = prof.length, inner = (j: number): V2 => { const o = (2 * n - 1 - j - 1) % n; return n === 6 || n === 4 ? [(prof[j][0] + prof[(j + 1) % n][0] + prof[o][0] + prof[(o + 1) % n][0]) / 4, (prof[j][1] + prof[(j + 1) % n][1] + prof[o][1] + prof[(o + 1) % n][1]) / 4] : mid; };
  for (let i = 0; i + 1 < pts.length; i++) for (let j = 0; j < n; j++) {
    const a = at(pts[i], prof[j]), b = at(pts[i], prof[(j + 1) % n]), d = at(pts[i + 1], prof[(j + 1) % n]), f = at(pts[i + 1], prof[j]), from = at(pts[i], inner(j)).add(at(pts[i + 1], inner(j))).divideScalar(2);
    tri(a, b, d, from); tri(a, d, f, from);
  }
  // the two ends
  const tris = THREE.ShapeUtils.triangulateShape(prof.map(([x, y]) => new THREE.Vector2(x, y)), []);
  for (const [q, r] of [[pts[0], pts[1]], [pts[pts.length - 1], pts[pts.length - 2]]] as [P, P][]) for (const [a, b, d] of tris) tri(at(q, prof[a]), at(q, prof[b]), at(q, prof[d]), at(r, mid));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((v.length / 3) * 2), 2));
  g.computeVertexNormals();
  return col(g, hex);
}
/** two slopes of tiles, t thick, from a to b with the ridge in the middle */
const gable = (a: number, b: number, eaves: number, ridge: number, t = 0.12): V2[] => [[a, eaves], [(a + b) / 2, ridge], [b, eaves], [b, eaves - t], [(a + b) / 2, ridge - t], [a, eaves - t]];

export const bench = (): Part[] => [
  ...[-0.14, 0, 0.14].map((z) => box(1.8, 0.05, 0.11, 0, 0.46, z, WOOD)), ...[0.62, 0.8].map((y) => box(1.8, 0.12, 0.04, 0, y, -0.22, WOOD)),
  ...[0.75, -0.75].flatMap((x) => [box(0.06, 0.45, 0.4, x, 0.22, 0, IRON), box(0.06, 0.45, 0.05, x, 0.66, -0.25, IRON)]),
];
/** a tea and newspaper kiosk, open towards +z */
export const kiosk = (hex: number): Part[] => [
  box(2.4, 1.0, 1.3, 0, 0.5, 0, hex), box(2.4, 1.3, 0.08, 0, 1.65, -0.61, hex), ...[1.16, -1.16].map((x) => box(0.08, 1.3, 1.3, x, 1.65, 0, hex)), box(2.7, 0.1, 2.0, 0, 2.35, 0.25, TILE),
  box(2.3, 0.05, 1.4, 0, 1.03, 0.05, WOOD), box(2.2, 0.04, 0.3, 0, 1.55, -0.42, WOOD), box(0.9, 0.05, 0.12, 0, 2.27, 0.2, GLOW),
  ...[0xc8102e, 0xe8b81e, 0x2b6cb0, 0x3e7a52, 0xe58e1a, 0xf1ede0].flatMap((c, i) => [box(0.26, 0.28, 0.2, -0.85 + i * 0.34, 1.71, -0.42, c), box(0.24, 0.12, 0.3, -0.85 + i * 0.34, 1.12, 0.35, [0xf1ede0, 0xe8b81e, 0xc8102e][i % 3])]),
];
export const clock = (): Part[] => [
  limb([0, 0.42, 0], [0, 0.9, 0], 0.025, IRON), col(new THREE.CylinderGeometry(0.42, 0.42, 0.16, 20).rotateX(Math.PI / 2), IRON), col(new THREE.CylinderGeometry(0.36, 0.36, 0.18, 20).rotateX(Math.PI / 2), WHITE),
  ...[1, -1].flatMap((s) => [box(0.035, 0.24, 0.01, 0, 0.1, 0.1 * s, 0x1b1b1b), box(0.2, 0.035, 0.01, 0.08 * s, 0, 0.1 * s, 0x1b1b1b)]),
];

/** a sign with words painted on it, readable from both sides; the middle of it at y */
export function sign(text: string, w: number, h: number, m: THREE.Matrix4, look = { back: '#f4f1e6', ink: '#1b1b1b' }) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = Math.round((512 * h) / w);
  const x = c.getContext('2d')!, H = c.height;
  x.fillStyle = look.back; x.fillRect(0, 0, 512, H);
  x.strokeStyle = look.ink; x.lineWidth = 8; x.strokeRect(6, 6, 500, H - 12);
  x.fillStyle = look.ink; x.textAlign = 'center'; x.textBaseline = 'middle';
  let size = H * 0.56;
  const font = () => (x.font = `bold ${size}px sans-serif`);
  for (font(); x.measureText(text).width > 462 && size > 14; font()) size -= 3;
  x.fillText(text, 256, H / 2 + 3);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const face = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 }), rim = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.6 });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.06), [rim, rim, rim, rim, face, face]);
  mesh.applyMatrix4(m);
  mesh.castShadow = true;
  return mesh;
}

/** some platform roofs are mapped as long low buildings: they make way for the real thing. Call before anything is built */
export function prepareHalts(city: CityData) {
  city.buildings = city.buildings.filter((b) => {
    const xs = b.p.filter((_, i) => !(i % 2)), zs = b.p.filter((_, i) => i % 2), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    return b.h > 4.5 || Math.max(x1 - x0, z1 - z0) < 80 || !(city.trains?.stations ?? []).some((s) => Math.hypot((x0 + x1) / 2 - s.x, (z0 + z1) / 2 - s.z) < 25);
  });
}

export class Stations {
  group = new THREE.Group();
  /** places to wait at */
  spots: Spot[] = [];
  stats = { platforms: 0, halls: 0, bridges: 0, stands: 0, buses: 0 };
  private regions = new Map<number, Part[]>();
  private lines: Flat[];
  /** the pieces of track in or beside each square of 32 m */
  private boxes = new Map<number, { p: Flat; x0: number; x1: number; z0: number; z1: number }[]>();

  constructor(private city: CityData, private collision: Collision, private tarmac: RoadIndex, private mask: LandMask) {
    this.group.name = 'stations';
    this.lines = [...city.rails, ...(city.trains?.routes ?? [])];
    for (const p of this.lines) for (let i = 0; i + 3 < p.length; i += 2) {
      const b = { p: p.slice(i, i + 4), x0: Math.min(p[i], p[i + 2]) - 4, x1: Math.max(p[i], p[i + 2]) + 4, z0: Math.min(p[i + 1], p[i + 3]) - 4, z1: Math.max(p[i + 1], p[i + 3]) + 4 };
      for (let x = b.x0 >> 5; x <= b.x1 >> 5; x++) for (let z = b.z0 >> 5; z <= b.z1 >> 5; z++) { const k = x * 100000 + z, l = this.boxes.get(k); if (l) l.push(b); else this.boxes.set(k, [b]); }
    }
    // (Fort is hand-made, in fortStation.ts)
    for (const st of city.trains?.stations ?? []) if (st.n !== 'Colombo Fort') this.railway(st);
    const buses: { m: THREE.Matrix4; c: number }[] = [];
    // the Central Bus Station is on the map as buildings only
    for (const s of [{ n: 'Central Bus Station', x: 1300, z: -20 }, ...(city.busStations ?? [])]) this.busStand(s, buses);
    const mat = vehicleMaterial();
    for (const parts of this.regions.values()) {
      const g = merge(parts), m = new THREE.Mesh(g, mat);
      g.computeBoundingSphere();
      dropAfterUpload(g);
      m.castShadow = m.receiveShadow = true;
      this.group.add(m);
    }
    // the pieces they were put together from take as much again
    this.regions.clear();
    const type = VEHICLE_TYPES.find((t) => t.name === 'bus')!, fleet = new THREE.InstancedMesh(trafficShape(type), mat, Math.max(1, buses.length)), c = new THREE.Color();
    buses.forEach((b, i) => { fleet.setMatrixAt(i, b.m); fleet.setColorAt(i, c.setHex(b.c)); });
    fleet.count = buses.length;
    fleet.computeBoundingSphere();
    fleet.castShadow = fleet.receiveShadow = true;
    this.group.add(fleet);
  }

  private put(x: number, z: number, parts: Part[], m?: THREE.Matrix4) {
    const k = Math.floor(x / 400) * 1000 + Math.floor(z / 400);
    let r = this.regions.get(k);
    if (!r) this.regions.set(k, (r = []));
    for (const p of parts) r.push(m ? p.applyMatrix4(m) : p);
  }
  /** would a train passing here brush this spot? */
  private onTrack(x: number, z: number) {
    for (const { p, x0, x1, z0, z1 } of this.boxes.get((x >> 5) * 100000 + (z >> 5)) ?? []) {
      if (x < x0 || x > x1 || z < z0 || z > z1) continue;
      const dx = p[2] - p[0], dz = p[3] - p[1], t = THREE.MathUtils.clamp(((x - p[0]) * dx + (z - p[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      if (Math.hypot(x - p[0] - dx * t, z - p[1] - dz * t) < TRAIN_CAR_W / 2 + 0.12) return true;
    }
    return false;
  }
  private open(x: number, z: number, margin = 0.2) { return isLand(this.mask, x, z) && !this.tarmac.on(x, z, margin) && !this.onTrack(x, z) && !this.collision.pointBlocked(x, 0.5, z); }

  // ---------------------------------------------------------------- railway

  private railway(st: { n: string; x: number; z: number }) {
    let best = { p: null as Flat | null, i: 0, t: 0, d: 90 };
    const near: { p: Flat; i: number; t: number }[] = [];
    for (const p of this.city.rails) for (let i = 0; i + 3 < p.length; i += 2) {
      const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], t = THREE.MathUtils.clamp(((st.x - p[i]) * dx + (st.z - p[i + 1]) * dz) / (dx * dx + dz * dz || 1), 0, 1), d = Math.hypot(st.x - p[i] - dx * t, st.z - p[i + 1] - dz * t);
      if (d < 90) near.push({ p, i, t });
      if (d < best.d) best = { p, i, t, d };
    }
    if (!best.p) return;
    const p = best.p, at = (s: number) => sample(p, best.i / 2, best.t, s, s, 1)[0], c = at(0);
    // the other tracks alongside, so that the platforms go outside them
    let lo = 0, hi = 0;
    for (const q of near) {
      const ex = q.p[q.i + 2] - q.p[q.i], ez = q.p[q.i + 3] - q.p[q.i + 1], x = q.p[q.i] + ex * q.t - c.x, z = q.p[q.i + 1] + ez * q.t - c.z, across = x * c.nx + z * c.nz;
      if (Math.abs(x * c.dx + z * c.dz) > 30 || Math.abs(across) > 14 || Math.abs((ex * c.dx + ez * c.dz) / (Math.hypot(ex, ez) || 1)) < 0.9) continue;
      lo = Math.min(lo, across); hi = Math.max(hi, across);
    }
    const all = sample(p, best.i / 2, best.t, -60, 60, 2), built: { side: number; o1: number; o2: number; from: number; to: number }[] = [];
    let hall = false;
    for (const side of [1, -1]) {
      const base = (side > 0 ? hi : -lo) + TRAIN_CAR_W / 2 + 0.15;
      // the longest stretch clear of roads, buildings and every track, stepping outwards past a track in the way
      let o1 = base, D = 0, pts: P[] = [];
      for (const depth of [6, 4.4, 2.8]) for (let o = base; o <= base + 9 && pts.length < all.length; o += 0.5) {
        const clear = (q: P) => [0, 0.25, 0.5, 0.75, 1].every((u) => this.open(q.x + q.nx * (o + depth * u) * side, q.z + q.nz * (o + depth * u) * side));
        // looking back from as far on as a better one would have to reach: whatever is in the way there rules out all before it
        for (let from = 0; ;) {
          const least = from + pts.length + (D > depth ? 6 : 0);
          if (least >= all.length) break;
          let i = least;
          while (i >= from && clear(all[i])) i--;
          if (i >= from) { from = i + 1; continue; }
          let end = least + 1;
          while (end < all.length && clear(all[end])) end++;
          pts = all.slice(from, end); o1 = o; D = depth;
          from = end + 1;
        }
      }
      if (pts.length < (built.length || side > 0 ? 13 : 8)) continue; // no room for even 25 m (15 where it would be the only one)
      const o2 = o1 + D, from = pts[0].s, to = pts[pts.length - 1].s;
      this.platform(st.n, pts, at, side, o1, D);
      built.push({ side, o1, o2, from, to });
      if (!hall) hall = this.hall(st.n, at, side, o2, from, to);
    }
    if (built.length === 2) {
      const a = Math.max(built[0].from, built[1].from), b = Math.min(built[0].to, built[1].to);
      if (b >= 44) this.bridge(at, built, 1); else if (a <= -44) this.bridge(at, built, -1);
    }
  }

  private platform(name: string, pts: P[], at: (s: number) => P, side: number, o1: number, D: number) {
    const o2 = o1 + D, a = pts[0].s, b = pts[pts.length - 1].s, mid = (a + b) / 2, c = at(mid), parts: Part[] = [];
    const on = (q: P, o: number): V2 => [q.x + q.nx * o * side, q.z + q.nz * o * side];
    const band = (l: P[], u: number, w: number) => [...l.flatMap((q) => on(q, u)), ...l.slice().reverse().flatMap((q) => on(q, w))];
    const ring = band(pts, o1, o2);
    parts.push(prism(ring, 0, TOP - 0.08, DARK), prism(ring, TOP - 0.08, TOP, CONCRETE), prism(band(pts, o1 + 0.4, o1 + 0.6), TOP, TOP + 0.006, YELLOW));
    this.collision.addPolygon(ring, undefined, TOP);
    // steps up at both ends
    for (const [q, way] of [[pts[0], -1], [pts[pts.length - 1], 1]] as [P, number][]) for (let k = 0; k < 3; k++) {
      const e0 = k * 0.36 * way, e1 = (k + 1) * 0.36 * way, w = [[e0, o1 + 0.7], [e0, o2], [e1, o2], [e1, o1 + 0.7]].flatMap(([e, o]) => { const [x, z] = on(q, o); return [x + q.dx * e, z + q.dz * e]; });
      if (!this.open(w[4], w[5]) || !this.open(w[6], w[7])) break;
      const h = TOP - 0.24 * (k + 1);
      parts.push(prism(w, 0, h, CONCRETE));
      this.collision.addPolygon(w, undefined, h);
    }
    // the roof: two slopes of maroon tiles with a cream board along the edge, on iron columns
    const roof = pts.filter((q) => Math.abs(q.s - mid) <= 26);
    if (roof.length > 1) {
      const e0 = o1 + 0.35, e1 = o2 + 0.4;
      parts.push(loft(roof, side, gable(e0, e1, 4.35, 5.25), TILE));
      for (const o of [e0, e1]) parts.push(loft(roof, side, [[o - 0.03, 4.4], [o + 0.03, 4.4], [o + 0.03, 4.02], [o - 0.03, 4.02]], CREAM));
      const from = roof[0].s, to = roof[roof.length - 1].s, n = Math.max(1, Math.round((to - from - 2) / 7.5));
      for (let k = 0; k <= n; k++) {
        const q = at(from + 1 + ((to - from - 2) * k) / n), h = Math.atan2(q.nx * side, q.nz * side), [x, z] = on(q, o1 + D * 0.62);
        // local z runs away from the track
        const back = e1 - o1 - D * 0.62, front = e0 - o1 - D * 0.62, m = frame(x, 0, z, h);
        parts.push(...[
          limb([0, TOP, 0], [0, 4.7, 0], 0.085, IRON), box(0.34, 0.22, 0.34, 0, TOP + 0.11, 0, IRON), box(0.08, 0.1, back - front, 0, 4.2, (back + front) / 2, IRON),
          limb([0, 3.5, 0], [0, 4.18, 0.9], 0.04, IRON), limb([0, 3.5, 0], [0, 4.18, -1.1], 0.04, IRON),
          box(0.95, 0.07, 0.16, 0, 4.08, front * 0.55, GLOW), box(1.0, 0.05, 0.22, 0, 4.13, front * 0.55, POLE),
        ].map((g) => g.applyMatrix4(m)));
        this.collision.addCircle(x, z, 0.13, 4.6);
        // a bench between each two columns
        if (k < n) {
          const u = at(q.s + (to - from - 2) / n / 2), [bx, bz] = on(u, o2 - 0.65), f = Math.atan2(-u.nx * side, -u.nz * side);
          parts.push(...bench().map((g) => g.applyMatrix4(frame(bx, TOP, bz, f))));
          for (const w of [0.45, -0.45]) this.spots.push({ x: bx + u.dx * w, z: bz + u.dz * w, y: TOP, h: f, sit: true });
        }
      }
      const m = at(mid + 2.4), [kx, kz] = on(m, o1 + D * 0.4);
      parts.push(...clock().map((g) => g.applyMatrix4(frame(kx, 3.45, kz, Math.atan2(m.dx, m.dz)))));
      // tea at one end
      const k = at(from - 3 > a + 1 ? from - 3 : from + 4.6), [x, z] = on(k, o2 - 0.75), f = Math.atan2(-k.nx * side, -k.nz * side);
      parts.push(...kiosk(side > 0 ? 0x3e7a52 : 0x2b5f8c).map((g) => g.applyMatrix4(frame(x, TOP, z, f))));
      this.collision.addPolygon([[1.25, 0.65], [1.25, -0.65], [-1.25, -0.65], [-1.25, 0.65]].flatMap(([u, w]) => [x + k.dx * u - k.nx * side * w, z + k.dz * u - k.nz * side * w]), undefined, TOP + 2.3);
    }
    // people wait behind the yellow line, not all in a row
    let r = 0.37;
    for (let s = a + 3; s < b - 3; s += 3.4) { r = (r * 7.13 + 0.271) % 1; const q = at(s + r), [x, z] = on(q, o1 + 1 + r * D * 0.3); this.spots.push({ x, z, y: TOP, h: Math.atan2(-q.nx * side, -q.nz * side) }); }
    this.put(c.x, c.z, parts);
    // name boards at both ends, across the platform, as you see them from the train
    for (const s of [Math.max(a + 4, mid - 28), Math.min(b - 4, mid + 28)]) {
      const q = at(s), [x, z] = on(q, o2 - 0.5), h = Math.atan2(-q.nx * side, -q.nz * side);
      this.group.add(sign(name, 3, 0.75, frame(x, TOP + 2.2, z, h)));
      this.put(c.x, c.z, [1.35, -1.35].map((u) => limb([u, 0, 0], [u, 1.85, 0], 0.05, IRON)), frame(x, TOP, z, h));
    }
    this.stats.platforms++;
  }

  /** the booking hall behind the platform, where there is room for one */
  private hall(name: string, at: (s: number) => P, side: number, o2: number, from: number, to: number): boolean {
    for (const [L, W] of [[16, 6.5], [11, 5], [8, 3.6]]) for (const s of [0, 10, -10, 20, -20, 30, -30]) {
      if (s - L / 2 < from || s + L / 2 > to) continue;
      const q = at(s), o = o2 + 0.6 + W / 2, x = q.x + q.nx * o * side, z = q.z + q.nz * o * side;
      let free = true;
      for (let u = -L / 2 - 0.5; u <= L / 2 + 0.51 && free; u += 1) for (let w = -W / 2; w <= W / 2 + 1.6 && free; w += 0.8) free = this.open(x + q.dx * u + q.nx * side * w, z + q.dz * u + q.nz * side * w, 0.6);
      if (!free) continue;
      // local z faces the street
      const h = Math.atan2(q.nx * side, q.nz * side), m = frame(x, 0, z, h), half = L / 2, H = 4.3, n = Math.floor(L / 3.6), parts: Part[] = [
        box(L + 0.5, 0.35, W + 0.5, 0, 0.175, 0, DARK), box(L, H, W, 0, H / 2, 0, CREAM), box(L + 0.12, 0.18, W + 0.12, 0, 3.55, 0, WHITE), box(L + 0.1, 0.7, W + 0.1, 0, 0.6, 0, 0xa8553f),
      ];
      const line = (z0: number, z1: number): P[] => [-half - 0.6, half + 0.6].map((u) => ({ x: u, z: (z0 + z1) / 2, nx: 0, nz: 1, dx: 1, dz: 0, s: u }));
      parts.push(loft(line(0, 0), 1, [[-W / 2 - 0.7, H], [0, H + W * 0.3], [W / 2 + 0.7, H]], TILE));
      for (let k = 0; k < n; k++) for (const f of [1, -1]) {
        const u = (k - (n - 1) / 2) * 3.6, door = k === n >> 1, zf = f * (W / 2 + 0.03), y0 = door ? 0.35 : 1.35, y1 = 2.6;
        parts.push(box(door ? 2.1 : 1.5, y1 - y0, 0.05, u, (y0 + y1) / 2, zf, door ? 0x2a2018 : 0x33454c), col(new THREE.CylinderGeometry(door ? 1.05 : 0.75, door ? 1.05 : 0.75, 0.05, 16, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2).translate(u, y1, zf), door ? 0x2a2018 : 0x33454c));
        if (!door) parts.push(box(1.7, 0.1, 0.2, u, y0 - 0.05, zf, WHITE), box(0.06, y1 - y0, 0.09, u, (y0 + y1) / 2, zf, WHITE), box(1.5, 0.06, 0.09, u, 2.0, zf, WHITE));
        else parts.push(box(0.8, 0.07, 0.16, u, 3.2, zf + f * 0.12, GLOW));
      }
      // a porch over the way in, on the street side
      parts.push(box(4.2, 0.12, 1.5, 0, 3.72, W / 2 + 0.75, TILE), ...[1.9, -1.9].map((u) => limb([u, 0, W / 2 + 1.35], [u, 3.7, W / 2 + 1.35], 0.07, IRON)));
      this.put(q.x, q.z, parts, m);
      const c = (u: number, w: number) => [x + q.dx * u + q.nx * side * w, z + q.dz * u + q.nz * side * w];
      this.collision.addPolygon([...c(-half, -W / 2), ...c(half, -W / 2), ...c(half, W / 2), ...c(-half, W / 2)], undefined, H);
      this.group.add(sign(`${name} Railway Station`.replace('Halt Railway Station', 'Halt'), Math.min(6, L * 0.6), 0.62, m.clone().multiply(frame(0, 4.16, W / 2 + 1.45, 0)), { back: '#7a2a22', ink: '#f6e7bd' }));
      this.stats.halls++;
      return true;
    }
    return false;
  }

  /** stairs up from both platforms and a covered way over the tracks. end: which end of the station */
  private bridge(at: (s: number) => P, sides: { side: number; o1: number; o2: number }[], end: number) {
    const parts: Part[] = [], N = 21, tread = 0.5, rise = (DECK - TOP) / N, W = 1.7, top = 31.2;
    const cross = [at((top - 2.2) * end), at(top * end)];
    const on = (q: P, side: number, o: number): V2 => [q.x + q.nx * o * side, q.z + q.nz * o * side];
    const solid = (ring: number[], y0: number, y1: number, hex: number) => { parts.push(prism(ring, y0, y1, hex)); this.collision.addPolygon(ring, undefined, y1, y0); };
    const bar = (a: V2, b: V2, ya: number, yb: number) => { for (const u of [1.02, 0.55]) parts.push(limb([a[0], ya + u, a[1]], [b[0], yb + u, b[1]], 0.03, IRON)); parts.push(limb([a[0], ya, a[1]], [a[0], ya + 1.05, a[1]], 0.035, IRON)); };
    const wall = (a: V2, b: V2, y0: number, y1: number) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, x = ((b[1] - a[1]) / l) * 0.04, z = (-(b[0] - a[0]) / l) * 0.04; this.collision.addPolygon([a[0] - x, a[1] - z, b[0] - x, b[1] - z, b[0] + x, b[1] + z, a[0] + x, a[1] + z], undefined, y1, y0); };
    for (const { side, o2 } of sides) {
      const back = o2 - 0.12, front = back - W;
      for (let k = 0; k < N; k++) {
        const a = at((top + (N - k) * tread) * end), b = at((top + (N - k - 1) * tread) * end), y = TOP + rise * (k + 1);
        solid([...on(a, side, front), ...on(a, side, back), ...on(b, side, back), ...on(b, side, front)], Math.max(TOP, y - 0.36), y, CONCRETE);
        if (k % 3 === 0) { const c = at((top + Math.max(0, N - k - 3) * tread) * end), yc = TOP + rise * Math.min(N, k + 3); for (const o of [front, back]) { bar(on(a, side, o), on(c, side, o), y, yc); wall(on(a, side, o), on(c, side, o), y - 0.3, y + 1.9); } }
      }
      // legs under the landing
      for (const q of cross) for (const o of [front + 0.1, back]) { const [x, z] = on(q, side, o); parts.push(limb([x, TOP, z], [x, DECK - 0.2, z], 0.09, IRON)); this.collision.addCircle(x, z, 0.1, DECK - 0.3); }
    }
    const [A, B] = sides, a0 = on(cross[0], A.side, A.o2 - 0.12), a1 = on(cross[1], A.side, A.o2 - 0.12), b0 = on(cross[0], B.side, B.o2 - 0.12), b1 = on(cross[1], B.side, B.o2 - 0.12);
    solid([...a0, ...a1, ...b1, ...b0], DECK - 0.25, DECK, CONCRETE);
    // railings: the inner side all the way, the outer side between the two stairs, and both ends
    const cut = (p: V2, q: V2, m: number): V2 => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [p[0] + ((q[0] - p[0]) * m) / l, p[1] + ((q[1] - p[1]) * m) / l]; };
    for (const [p, q] of [[a0, b0], [cut(a1, b1, W), cut(b1, a1, W)], [a0, a1], [b0, b1]] as [V2, V2][]) {
      const n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / 2.4));
      for (let k = 0; k < n; k++) bar([p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n], [p[0] + ((q[0] - p[0]) * (k + 1)) / n, p[1] + ((q[1] - p[1]) * (k + 1)) / n], DECK, DECK);
      wall(p, q, DECK, DECK + 1.1);
      for (const e of [p, q]) parts.push(limb([e[0], DECK, e[1]], [e[0], DECK + 2.55, e[1]], 0.05, IRON));
    }
    // its roof
    const l = Math.hypot(b0[0] - a0[0], b0[1] - a0[1]) || 1, dx = (b0[0] - a0[0]) / l, dz = (b0[1] - a0[1]) / l, w = (a1[0] - a0[0]) * dz - (a1[1] - a0[1]) * dx;
    const ends = [-0.4, l + 0.4].map((s): P => ({ x: a0[0] + dx * s, z: a0[1] + dz * s, nx: dz, nz: -dx, dx, dz, s }));
    parts.push(loft(ends, 1, gable(Math.min(0, w) - 0.4, Math.max(0, w) + 0.4, DECK + 2.5, DECK + 3.1, 0.08), TILE));
    this.put(a0[0], a0[1], parts);
    this.stats.bridges++;
  }

  // ---------------------------------------------------------------- buses

  private busStand(s: { n: string; x: number; z: number }, buses: { m: THREE.Matrix4; c: number }[]) {
    const road = this.tarmac.nearest(s.x, s.z, 90, () => true), dx0 = road?.seg.dx ?? 1, dz0 = road?.seg.dz ?? 0;
    for (const L of [25, 17, 10]) for (let r = 0; r <= 42; r += 3) for (let k = 0; k < (r ? 12 : 1); k++) for (const [dx, dz] of [[dx0, dz0], [dz0, -dx0]]) {
      const x = s.x + Math.cos(k * 0.5236) * r, z = s.z + Math.sin(k * 0.5236) * r, W = 5.6;
      const p = (u: number, w: number): V2 => [x + dx * u + dz * w, z + dz * u - dx * w];
      let free = true;
      for (let u = -L / 2 - 0.6; u <= L / 2 + 0.61 && free; u += 1.2) for (let w = -W / 2 - 0.6; w <= W / 2 + 0.61 && free; w += 0.97) free = this.open(...p(u, w), 0.4);
      if (free) { this.island(/^\d+$/.test(s.n) ? `Bus Stand ${s.n}` : s.n, x, z, dx, dz, L, W, buses); return; }
    }
  }
  private island(name: string, x: number, z: number, dx: number, dz: number, L: number, W: number, buses: { m: THREE.Matrix4; c: number }[]) {
    // local x along the bays, local z to one side
    const h = Math.atan2(-dz, dx), m = frame(x, 0, z, h), w = (u: number, v: number): V2 => { const q = new THREE.Vector3(u, 0, v).applyMatrix4(m); return [q.x, q.z]; };
    const y = 0.2, half = L / 2, parts: Part[] = [box(L, y, W, 0, y / 2, 0, CONCRETE), ...[1, -1].map((s) => box(L, 0.012, 0.18, 0, y + 0.004, s * (W / 2 - 0.12), YELLOW))];
    const line = [-half - 0.5, half + 0.5].map((u): P => ({ x: u, z: 0, nx: 0, nz: 1, dx: 1, dz: 0, s: u }));
    parts.push(loft(line, 1, gable(-W / 2 - 0.9, W / 2 + 0.9, 3.75, 4.85), 0x2f5f6b));
    for (const s of [1, -1]) parts.push(box(L + 1, 0.42, 0.06, 0, 3.72, s * (W / 2 + 0.9), CREAM));
    this.collision.addPolygon([...w(-half, -W / 2), ...w(half, -W / 2), ...w(half, W / 2), ...w(-half, W / 2)], undefined, y);
    const n = Math.max(2, Math.round(L / 6)), step = (L - 1.6) / n;
    for (let k = 0; k <= n; k++) {
      const u = -half + 0.8 + step * k;
      for (const s of [1, -1]) { parts.push(limb([u, y, s * 1.9], [u, 4.1, s * 1.9], 0.09, IRON), limb([u, 3.1, s * 1.9], [u, 3.68, s * 3.1], 0.04, IRON)); this.collision.addCircle(...w(u, s * 1.9), 0.12, 4); }
      parts.push(box(0.09, 0.12, W + 1.4, u, 3.68, 0, IRON), box(0.1, 0.08, 1.1, u, 3.6, 0, GLOW));
      if (k === n) break;
      const c = u + step / 2;
      // benches back to back, and people in a queue at each bay
      for (const s of [1, -1]) {
        parts.push(...bench().map((g) => g.applyMatrix4(frame(c, y, s * 0.45, s > 0 ? 0 : Math.PI))));
        const f = h + (s > 0 ? 0 : Math.PI);
        for (const e of [0.45, -0.45]) { const [px, pz] = w(c + e, s * 0.45); this.spots.push({ x: px, z: pz, y, h: f, sit: true }); }
        for (let q = 0; q < 3; q++) { const [px, pz] = w(c + 1.1 - q * 0.75, s * (W / 2 - 0.55 - (q % 2) * 0.15)); this.spots.push({ x: px, z: pz, y, h: f + (q ? 0.5 * s : 0) }); }
      }
      if (n <= 5) this.group.add(sign(String(k + 1), 0.62, 0.55, m.clone().multiply(frame(c, 3.2, W / 2 + 0.55, 0)), { back: '#f2c230', ink: '#1b1b1b' }));
    }
    parts.push(...kiosk(0xc8102e).map((g) => g.applyMatrix4(frame(-half + 1.5 > -4 ? -half + 1.4 : -half + 2.6, y, 0, Math.PI / 2))));
    { const u = -half + 1.5 > -4 ? -half + 1.4 : -half + 2.6; this.collision.addPolygon([...w(u - 0.65, -1.2), ...w(u + 0.65, -1.2), ...w(u + 0.65, 1.2), ...w(u - 0.65, 1.2)], undefined, 2.4); }
    this.put(x, z, parts, m);
    for (const s of [1, -1]) this.group.add(sign(name, Math.min(7, L * 0.42), 0.85, m.clone().multiply(frame(0, 4.35, s * (W / 2 + 0.98), 0)), { back: '#14436b', ink: '#ffffff' }));
    // buses standing at the bays
    let count = 0;
    for (const s of [1, -1]) for (const u of L > 20 ? [6.2, -6.2] : [0]) {
      let free = count < 3;
      for (let a = -6.4; a <= 6.41 && free; a += 1.28) for (const b of [0.35, 1.5, 3]) if (!this.open(...w(u + a, s * (W / 2 + b)), 0.1)) free = false;
      if (!free) continue;
      count++;
      const [bx, bz] = w(u, s * (W / 2 + 1.7));
      // the door is on the left
      buses.push({ m: frame(bx, 0.02, bz, h + (s > 0 ? Math.PI / 2 : -Math.PI / 2)), c: [0xb3201e, 0x2b6cb0, 0xe58e1a, 0x1f7a5c][(buses.length * 7) % 4] });
      this.collision.addPolygon([...w(u - 5.55, s * (W / 2 + 0.45)), ...w(u + 5.55, s * (W / 2 + 0.45)), ...w(u + 5.55, s * (W / 2 + 2.95)), ...w(u - 5.55, s * (W / 2 + 2.95))], undefined, 3);
      this.stats.buses++;
    }
    this.stats.stands++;
  }
}
