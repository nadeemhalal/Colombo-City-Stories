import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { dropAfterUpload, packed } from '../world/geom';
import { Body, assemble, type Airframe } from './aircraftModels';

// The boats and ships, built in code like the aircraft. Forward is +z, left is +x, y = 0 is the waterline.
// Types, names and numbers are made up.

type P3 = [number, number, number];
const { sin, cos, PI, max, min, abs, sign } = Math;
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const S = THREE.MathUtils.smoothstep;
const hash = (a: number, b = 0) => { const s = sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

/** wood, rope, cushions, rubber */
const matte = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });
const chrome = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, metalness: 0.85 });
/** sails, flags, awnings: seen from both sides */
const cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
/** windows with somebody at home: dark glass by day, lit from inside at night */
const windows = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0x101b22, roughness: 0.06, metalness: 0.5, emissive: 0xffc27a, emissiveIntensity: 0 });
/** windscreens, which are looked through from both sides */
const clear = new THREE.MeshStandardMaterial({ color: 0x7f9aa6, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false });
const lamp = new THREE.MeshBasicMaterial({ color: 0xfff2d0 });
/** once a frame: how dark it is, 0 to 1 */
export function setBoatNight(n: number) { windows.emissiveIntensity = 0.75 * S(n, 0.25, 0.8); lamp.color.setRGB(1, 0.95, 0.8).multiplyScalar(0.7 + 1.8 * n); }

type Bin = 'paint' | 'matte' | 'chrome' | 'cloth' | 'windows' | 'clear';
/** how a boat is fitted out: as a body, but of more than one material */
class Ship extends Body {
  matte: THREE.BufferGeometry[] = []; chrome: THREE.BufferGeometry[] = []; cloth: THREE.BufferGeometry[] = []; windows: THREE.BufferGeometry[] = []; clear: THREE.BufferGeometry[] = [];
  decals: THREE.Mesh[] = [];
  /** whatever `f` adds is made of that */
  of(bin: Bin, f: () => void) { const was = this.paint; this.paint = this[bin]; f(); this.paint = was; return this; }
  /** a surface through a grid of points, smooth all over, each panel with its own colour (null: a window); `out` is roughly which way it faces */
  sheet(P: THREE.Vector3[][], colour: (i: number, j: number) => number | null, out: (p: THREE.Vector3) => THREE.Vector3, around = false) {
    const R = P.length, C = P[0].length, u = new THREE.Vector3(), v = new THREE.Vector3(), col = new THREE.Color();
    const N = P.map((row, i) => row.map((p, j) => {
      const l = around ? (j === 0 ? C - 2 : j - 1) : max(0, j - 1), r = around ? (j === C - 1 ? 1 : j + 1) : min(C - 1, j + 1);
      u.copy(P[min(R - 1, i + 1)][j]).sub(P[max(0, i - 1)][j]); v.copy(row[r]).sub(row[l]);
      const n = u.clone().cross(v); if (n.lengthSq() < 1e-12) n.copy(out(p));
      n.normalize(); return n.dot(out(p)) < 0 ? n.negate() : n;
    }));
    const A = { p: [] as number[], n: [] as number[], c: [] as number[] }, W = { p: [] as number[], n: [] as number[], c: [] as number[] };
    for (let i = 0; i + 1 < R; i++) for (let j = 0; j + 1 < C; j++) {
      const hex = colour(i, j), o = hex === null ? W : A, q: [number, number][] = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
      u.copy(P[i + 1][j + 1]).sub(P[i][j]); v.copy(P[i][j + 1]).sub(P[i + 1][j]);
      const flip = u.cross(v).dot(N[i][j]) < 0;
      col.setHex(hex ?? 0xffffff);
      for (const k of flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) { const [a, b] = q[k], p = P[a][b], n = N[a][b]; o.p.push(p.x, p.y, p.z); o.n.push(n.x, n.y, n.z); o.c.push(col.r, col.g, col.b); }
    }
    for (const [o, list] of [[A, this.paint], [W, this.windows]] as const) if (o.p.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(o.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(o.c, 3));
      list.push(g);
    }
  }
  /** a cushion or anything else without sharp edges */
  soft(w: number, h: number, l: number, x: number, y: number, z: number, hex: number, r = 0.06, tilt = 0) { return this.add(new RoundedBoxGeometry(w, h, l, 1, min(r, w / 2.1, h / 2.1, l / 2.1)).rotateX(tilt).translate(x, y, z), hex); }
  rod(a: P3, b: P3, r: number, hex: number) { this.tube([a, b], r, hex, false); }
  /** (lighter than the aircraft's: there are many of them on a boat) */
  override tube(pts: P3[], r: number, hex: number, smooth = true) {
    const v = pts.map((q) => new THREE.Vector3(...q)), sides = r > 0.05 ? 8 : 5;
    if (smooth && v.length > 2) return this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(v), (v.length - 1) * (r > 0.05 ? 5 : 3), r, sides), hex);
    for (let i = 0; i + 1 < v.length; i++) {
      const g = new THREE.CylinderGeometry(r, r, v[i].distanceTo(v[i + 1]), sides, 1, true).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v[i + 1].clone().sub(v[i]).normalize())), m = v[i].clone().add(v[i + 1]).multiplyScalar(0.5);
      this.add(g.translate(m.x, m.y, m.z), hex);
    }
    return this;
  }
  ring(x: number, y: number, z: number, r: number, t: number, hex: number, rx = PI / 2, ry = 0) { this.add(new THREE.TorusGeometry(r, t, 5, 16).rotateX(rx).rotateY(ry).translate(x, y, z), hex); }
}

/** everything into as few pieces as it has materials; the small things are left out far away */
function launch(b: Ship, lights: P3[], size: number, far: number): Airframe {
  const f = assemble(b, lights), fine = new THREE.Group();
  f.paint.roughness = 0.24; f.paint.metalness = 0.04; f.size = size;
  const put = (list: THREE.BufferGeometry[], m: THREE.Material, to: THREE.Object3D, shade: boolean) => {
    if (!list.length) return;
    const g = packed(mergeGeometries(list.map((q) => { const o = q.index ? q.toNonIndexed() : q; for (const k of Object.keys(o.attributes)) if (!['position', 'normal', 'color'].includes(k)) o.deleteAttribute(k); return o; }))!);
    g.computeBoundingSphere(); g.computeBoundingBox();
    const mesh = new THREE.Mesh(dropAfterUpload(g), m); mesh.castShadow = shade; mesh.receiveShadow = true; to.add(mesh);
  };
  put(b.windows, windows, f.group, false); put(b.clear, clear, f.group, false); put(b.cloth, cloth, f.group, true); put(b.matte, matte, fine, true); put(b.chrome, chrome, fine, false);
  for (const d of b.decals) fine.add(d);
  f.group.add(fine); f.fine = { o: fine, far };
  return f;
}

/** a slice across the hull: z, half width at the rail, height of the rail, depth under water, share of that width at the waterline */
type Slice = [number, number, number, number, number];
interface HullPaint {
  /** the colour of the side at a place: z, and k from the waterline (0) to the rail (1) */
  side: (z: number, k: number) => number; bottom: number; rail: number; deck: number; /** every other plank */ plank?: number; planks?: number; inside?: number;
  /** the painted lines swept up or down along the side: where the line at height k runs at z */
  sweep?: (z: number, k: number) => number;
  /** how far the stem leans back from the top down to the water, metres */
  rake: number; /** thickness of the rubbing strake */ strake?: number; strakeHex?: number;
}
interface Hull { /** a place on the outside: e the side (1 left), k as above, off: metres out from it */ at: (z: number, k: number, e: number, off?: number) => THREE.Vector3; /** half the width inside and the height of the deck there */ deck: (z: number) => { w: number; y: number } }

/** a smooth hull from stern to bow, leaning stem and flared bow and all, with a deck `sunk` metres below the rail */
function hull(b: Ship, st: Slice[], sunk: number, c: HullPaint, rings = 40): Hull {
  const z0 = st[0][0], z1 = st[st.length - 1][0], len = z1 - z0;
  const slice = (z: number): Slice => {
    let i = 0; while (i < st.length - 2 && z > st[i + 1][0]) i++;
    const t = min(1, max(0, (z - st[i][0]) / (st[i + 1][0] - st[i][0])));
    return [0, 1, 2, 3, 4].map((k) => {
      const p0 = st[max(0, i - 1)][k], p1 = st[i][k], p2 = st[i + 1][k], p3 = st[min(st.length - 1, i + 2)][k];
      return k === 0 ? z : 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3);
    }) as Slice;
  };
  /** how far back a place on the stem lies: k below 0 is under water */
  const back = (z: number, k: number) => c.rake * S((z - z0) / len, 0.6, 1) * (k >= 0 ? (1 - k) ** 1.25 : 1 - k * 0.5);
  const half = (s: Slice, k: number) => { const f = (s[0] - z0) / len, w = max(0.01, s[1]), wl = w * s[4]; return wl + (w - wl) * max(0, k) ** mix(0.62, 1.45, S(f, 0.45, 1)); };
  const at = (z: number, k: number, e: number, off = 0) => { const s = slice(z); return new THREE.Vector3(e * (half(s, k) + off), s[2] * k, z - back(z, k)); };
  const zs = Array.from({ length: rings + 1 }, (_, r) => z0 + len * (1 - (1 - r / rings) ** 1.15)), ks = [0, 0.035, 0.07, 0.14, 0.22, 0.3, 0.38, 0.46, 0.54, 0.6, 0.66, 0.72, 0.78, 0.84, 0.9, 0.95, 1];
  for (const e of [1, -1]) {
    const out = () => new THREE.Vector3(e, 0, 0);
    b.sheet(zs.map((z) => ks.map((k) => at(z, c.sweep ? c.sweep(z, k) : k, e))), (i, j) => c.side((zs[i] + zs[i + 1]) / 2, (ks[j] + ks[j + 1]) / 2), out);
    // under water: down to the chine, and in to the keel
    const low = (z: number, x: number, d: number) => { const s = slice(z); return new THREE.Vector3(e * half(s, 0) * x, -s[3] * d, z - back(z, -d)); };
    b.sheet(zs.map((z) => [low(z, 1, 0), low(z, 0.93, 0.35), low(z, 0.8, 0.62)]), () => c.bottom, out);
    b.sheet(zs.map((z) => [low(z, 0.8, 0.62), low(z, 0, 1)]), () => c.bottom, () => new THREE.Vector3(0, -1, 0));
    // the top of the side, rounded, and the inside of it
    const lip = (z: number, o: number, y: number) => at(z, 1, e, o).add(new THREE.Vector3(0, y, 0));
    const t = (z: number) => min(0.1, max(0.004, slice(z)[1] * 0.5));
    b.sheet(zs.map((z) => [lip(z, 0, 0), lip(z, -t(z) * 0.2, 0.025), lip(z, -t(z) * 0.8, 0.025), lip(z, -t(z), 0)]), () => c.rail, () => new THREE.Vector3(0, 1, 0));
    if (sunk > 0.02) b.sheet(zs.map((z) => [1, 0.5, 0].map((q) => { const s = slice(z), y = s[2] - sunk * (1 - q), p = at(z, y / s[2], e); p.x = e * max(0.003, abs(p.x) - t(z)); return p; })), () => c.inside ?? c.rail, () => new THREE.Vector3(-e, 0, 0));
    if (c.strake) for (const k of [0.9]) b.of('matte', () => { b.tube(zs.filter((_, i) => i % 3 === 0 || i === rings).map((z) => { const p = at(z, k, e, 0.01); return [p.x, p.y, p.z] as P3; }), c.strake!, c.strakeHex ?? 0x24282b); });
  }
  const deck = (z: number) => { const s = slice(z), y = s[2] - sunk; return { w: max(0.003, half(s, y / s[2]) - min(0.1, s[1] * 0.5)), y }; };
  const n = c.planks ?? 1;
  b.sheet(zs.map((z) => { const d = deck(z), s = slice(z); return Array.from({ length: n + 1 }, (_, j) => new THREE.Vector3(mix(-d.w, d.w, j / n), d.y + 0.004, z - back(z, d.y / s[2]))); }), (_i, j) => (c.plank && j % 2 ? c.plank : c.deck), () => new THREE.Vector3(0, 1, 0));
  // the stern
  const s = slice(z0), edge = [...ks].reverse().map((k) => at(z0, k, 1)), x = [half(s, 0) * 0.93, half(s, 0) * 0.8], pts = [...edge.map((p) => [p.x, p.y]), [x[0], -s[3] * 0.35], [x[1], -s[3] * 0.62], [0, -s[3]], [-x[1], -s[3] * 0.62], [-x[0], -s[3] * 0.35], ...[...edge].reverse().map((p) => [-p.x, p.y])];
  b.add(new THREE.ShapeGeometry(new THREE.Shape(pts.map(([a, q]) => new THREE.Vector2(a, q)))).rotateY(PI).translate(0, 0, z0), c.side(z0, 0.5));
  if (sunk > 0.02) { const d = deck(z0); b.add(new THREE.ShapeGeometry(new THREE.Shape([[-d.w, d.y], [d.w, d.y], [s[1] - 0.05, s[2] + 0.02], [-s[1] + 0.05, s[2] + 0.02]].map(([a, q]) => new THREE.Vector2(a, q)))).translate(0, 0, z0 + 0.05), c.inside ?? c.rail); b.box(s[1] * 2 - 0.04, 0.05, 0.09, 0, s[2] + 0.005, z0 + 0.025, c.rail); }
  return { at, deck };
}

interface Cabin { z0: number; z1: number; w: number; y0: number; y1: number; /** how far the front and the back lean in per metre of height */ front: number; back: number; hex: number; /** the windows, as shares of the height */ glass?: [number, number]; posts?: number; /** squareness, 2 an ellipse */ e?: number; /** how far the roof sticks out; no roof: null */ eaves?: number | null; roof?: number }
/** a deckhouse with rounded corners, windows right round and a roof over it */
function cabin(b: Ship, o: Cabin) {
  const e = o.e ?? 5, N = 40, h = o.y1 - o.y0, [g0, g1] = o.glass ?? [2, 2];
  const ring = (y: number, off: number, k = 1) => {
    const d = y - o.y0, f = o.z1 - o.front * min(d, h) + off, r = o.z0 + o.back * min(d, h) - off, zc = (f + r) / 2, hz = ((f - r) / 2) * k, w = (o.w * (1 - 0.045 * min(1, d / h)) + off) * k;
    return Array.from({ length: N + 1 }, (_, i) => { const a = (i / N) * 2 * PI, x = cos(a), z = sin(a); return new THREE.Vector3(sign(x) * abs(x) ** (2 / e) * w, y, zc + sign(z) * abs(z) ** (2 / e) * hz); });
  };
  const ks = [0, ...(o.glass ? [g0, g1] : []), 1], wall = ks.map((k) => ring(o.y0 + h * k, 0));
  const out = (p: THREE.Vector3) => new THREE.Vector3(p.x / o.w, 0, (p.z - (o.z0 + o.z1) / 2) / (o.z1 - o.z0) * 2);
  for (let i = 0; i + 1 < wall.length; i++) b.sheet([wall[i], wall[i + 1]], () => (o.glass && i === 1 ? null : o.hex), out, true);
  if (o.glass) {
    // frames round the glass
    for (const k of [g0, g1]) b.sheet([ring(o.y0 + h * k - 0.03, 0.005), ring(o.y0 + h * k, 0.03), ring(o.y0 + h * k + 0.03, 0.005)], () => o.hex, out, true);
    const n = o.posts ?? 12, lo = ring(o.y0 + h * g0, 0.008), hi = ring(o.y0 + h * g1, 0.008);
    for (let k = 0; k < n; k++) {
      // (evenly along the walls, not along the angle)
      const z = mix(o.z0 + 0.5, o.z1 - 0.5, (k + 0.5) / n);
      for (const s of [1, -1]) { let best = 0, bd = 9; lo.forEach((p, i) => { const d = abs(p.z - z) + (p.x * s > 0 ? 0 : 99); if (d < bd) { bd = d; best = i; } }); if (bd < 1.5) b.rod(lo[best].toArray() as P3, hi[best].toArray() as P3, 0.035, o.hex); }
    }
  }
  if (o.eaves !== null) {
    const v = o.eaves ?? 0.12, y = o.y1, c = o.roof ?? o.hex;
    b.sheet([ring(y, -0.02), ring(y, v), ring(y + 0.05, v + 0.04), ring(y + 0.1, v), ring(y + 0.12, v - 0.1), ring(y + 0.15, 0, 0.6), ring(y + 0.16, 0, 0.02)], () => c, (p) => out(p).multiplyScalar(0.3).add(new THREE.Vector3(0, p.y > y + 0.01 ? 1 : -1, 0)), true);
  }
}

/** lettering that lies on the hull: on both sides from z a (aft) to z b, between two heights (k); `both`: reads from bow to stern on neither */
function letters(b: Ship, h: Hull, text: string, za: number, zb: number, k0: number, k1: number, ink: string, font = '700 78px "Arial Narrow", Arial, sans-serif') {
  const c = document.createElement('canvas'); c.width = 512; c.height = 96;
  const g = c.getContext('2d')!; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = ink; g.fillText(text, 256, 50, 500);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const m = new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: 0.35, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  for (const e of [1, -1]) {
    const p: number[] = [], uv: number[] = [], id: number[] = [], n = 12;
    // seen from outside the left side reads from bow to stern, the right side from stern to bow
    for (let i = 0; i <= n; i++) for (const q of [0, 1]) { const u = i / n, v = h.at(e > 0 ? mix(zb, za, u) : mix(za, zb, u), mix(k0, k1, q), e, 0.012); p.push(v.x, v.y, v.z); uv.push(u, q); }
    for (let i = 0; i < n; i++) id.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
    const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); q.setIndex(id); q.computeVertexNormals();
    b.decals.push(new THREE.Mesh(q, m));
  }
}

const STEEL = 0xd9dee1, WHITE = 0xf5f5f2, RUBBER = 0x1b1e20;
/** rails on posts along points, with a wire half way up */
function rails(b: Ship, pts: P3[], h: number, r = 0.02, wire = true) {
  b.of('chrome', () => {
    b.tube(pts.map(([x, y, z]) => [x, y + h, z]), r, STEEL);
    if (wire) b.tube(pts.map(([x, y, z]) => [x, y + h * 0.52, z]), r * 0.5, STEEL);
    for (const [x, y, z] of pts) { b.rod([x, y, z], [x, y + h, z], r * 0.85, STEEL); b.add(new THREE.CylinderGeometry(r * 2, r * 2.4, r * 1.5, 8).translate(x, y + r * 0.7, z), STEEL); }
  });
}
function cleat(b: Ship, x: number, y: number, z: number, s = 1) { b.of('chrome', () => { b.soft(0.05 * s, 0.035 * s, 0.24 * s, x, y + 0.07 * s, z, STEEL, 0.015); b.box(0.04 * s, 0.06 * s, 0.1 * s, x, y + 0.03 * s, z, STEEL); }); }
function coil(b: Ship, x: number, y: number, z: number, r: number, hex: number) { b.of('matte', () => { for (let i = 0; i < 4; i++) b.ring(x + 0.02 * sin(i * 2), y + 0.03 + i * 0.035, z + 0.02 * cos(i * 3), r * (1 - i * 0.07), 0.024, hex); }); }
/** a fender hanging over the side */
function fender(b: Ship, h: Hull, z: number, e: number, len: number, hex: number) {
  const p = h.at(z, 0.55, e, 0.12), q = h.at(z, 1, e, -0.02);
  b.of('matte', () => { b.add(new THREE.CapsuleGeometry(0.09 * len, 0.5 * len, 4, 10).translate(p.x, p.y, p.z), hex); b.rod([p.x, p.y + 0.3 * len, p.z], [q.x, q.y + 0.03, q.z], 0.01, 0xe8e6dc); });
}
/** a flag or a pennant streaming back from a pole */
function flag(b: Ship, x: number, y: number, z: number, w: number, h: number, colours: number[], point = false) {
  b.of('cloth', () => b.sheet(Array.from({ length: 13 }, (_, i) => { const u = i / 12; return Array.from({ length: 7 }, (_, j) => { const v = j / 6 - 0.5; return new THREE.Vector3(x + 0.13 * w * sin(u * 7 + v) * u, y + v * h * (point ? 1 - u * 0.96 : 1) - 0.12 * h * u * u, z - u * w); }); }), (_i, j) => colours[min(colours.length - 1, Math.floor((j / 6) * colours.length))], () => new THREE.Vector3(1, 0, 0)));
}
/** an outboard engine: clamp, leg, fin and propeller under a two-tone cowling */
function outboard(b: Ship, x: number, z: number, y: number, hex: number, band: number, s = 1) {
  const q = (px: number, py: number, pz: number): P3 => [x + px * s, y + py * s, z + pz * s];
  const P = [[-0.02, 0.62], [0.06, 0.8], [0.18, 0.98], [0.36, 1.04], [0.55, 1.0], [0.68, 0.84], [0.72, 0.6]].map(([h, k]) => Array.from({ length: 25 }, (_, i) => { const a = (i / 24) * 2 * PI, c = cos(a), d = sin(a); return new THREE.Vector3(...q(0.21 * k * sign(c) * abs(c) ** 0.7, h + (d > 0 ? 0 : 0.05 * h * abs(d)), -0.06 + 0.34 * k * sign(d) * abs(d) ** 0.75)); }));
  P.push(P[6].map(() => new THREE.Vector3(...q(0, 0.75, -0.06))));
  b.sheet(P, (i) => (i === 2 ? band : hex), (p) => new THREE.Vector3(p.x - x, (p.y - y - 0.35 * s) * 1.2, p.z - z), true);
  b.of('matte', () => { b.soft(0.3 * s, 0.1 * s, 0.5 * s, ...q(0, -0.04, -0.06), RUBBER, 0.04); b.soft(0.12 * s, 0.85 * s, 0.24 * s, ...q(0, -0.48, -0.08), 0x3a3f43, 0.05); b.box(0.34 * s, 0.025 * s, 0.42 * s, ...q(0, -0.72, -0.14), 0x3a3f43); b.soft(0.3 * s, 0.34 * s, 0.14 * s, ...q(0, -0.12, 0.26), 0x2c3033, 0.03); });
  b.of('chrome', () => { b.add(new THREE.CapsuleGeometry(0.07 * s, 0.3 * s, 4, 10).rotateX(PI / 2).translate(...q(0, -0.92, -0.12)), 0x8d9498); for (let i = 0; i < 3; i++) b.add(new THREE.SphereGeometry(0.12 * s, 8, 5).scale(0.55, 1, 0.14).translate(0, 0.13 * s, 0).rotateY(0.5).rotateZ((i * 2 * PI) / 3).translate(...q(0, -0.92, -0.36)), 0xb9a36a); });
}
/** a wheel with spokes, tilted back */
function wheel(b: Ship, x: number, y: number, z: number, r: number, tilt: number, spokes = 3, hex = 0x17191b) {
  b.of(hex === STEEL ? 'chrome' : 'matte', () => {
    const put = (g: THREE.BufferGeometry, c: number) => b.add(g.rotateX(tilt).translate(x, y, z), c);
    put(new THREE.TorusGeometry(r, r * 0.08, 7, 28), hex);
    for (let i = 0; i < spokes; i++) put(new THREE.CylinderGeometry(r * 0.04, r * 0.06, r, 6).translate(0, r / 2, 0).rotateZ((i * 2 * PI) / spokes), hex === STEEL ? STEEL : 0xaab0b4);
    put(new THREE.CylinderGeometry(r * 0.16, r * 0.2, r * 0.14, 12).rotateX(PI / 2), 0x2a2e31);
  });
}
/** a radar bar that turns on a post */
function radar(f: Airframe, x: number, y: number, z: number, w: number) {
  const g = new THREE.Mesh(new THREE.BoxGeometry(w, w * 0.09, w * 0.1), f.paint.clone()); (g.material as THREE.MeshStandardMaterial).vertexColors = false; g.position.set(x, y, z);
  f.group.add(g); f.spinners.push({ o: g, axis: 'y', k: 2.4 });
}

/** a 7 m sports boat */
export function speedBoat(main: number, stripe: number): Airframe {
  const b = new Ship(), SEAT = 0xf1ece2;
  // the stripe starts thin at the bow, and sweeps down and widens towards the stern
  const side = (_z: number, k: number) => (k < 0.07 || k > 0.9 ? WHITE : k > 0.3 && k < 0.54 ? stripe : k > 0.22 && k < 0.6 ? WHITE : main);
  const sweep = (z: number, k: number) => { const q = S(z, -3, 3.4); return k <= 0.07 ? k : k < 0.3 ? k + 0.38 * q * ((k - 0.07) / 0.23) : k < 0.6 ? mix(k, 0.68 + (k - 0.3) * 0.25, q) : mix(k, 0.755 + (k - 0.6) * 0.6125, q); };
  const h = hull(b, [[-3.4, 1.14, 0.86, 0.3, 0.84], [-1.5, 1.24, 0.88, 0.36, 0.84], [0.6, 1.21, 0.95, 0.36, 0.78], [2.2, 0.9, 1.06, 0.3, 0.6], [3.25, 0.42, 1.17, 0.18, 0.42], [3.95, 0.02, 1.24, 0.04, 0.4]], 0.56, { side, sweep, bottom: 0x1b2732, rail: WHITE, deck: 0xb58c5a, plank: 0xa67c4b, planks: 14, inside: 0xd9d6cc, rake: 0.95, strake: 0.03, strakeHex: 0x23282b }, 36);
  // spray rails, which make the hull look fast
  for (const e of [1, -1]) b.tube(Array.from({ length: 12 }, (_, i) => h.at(-3.3 + i * 0.52, 0.02, e, 0.01).toArray() as P3), 0.028, WHITE);
  // foredeck, humped in the middle, with a hatch and a sun pad
  const fore = Array.from({ length: 19 }, (_, i) => { const z = mix(0.78, 3.86, i / 18), p = h.at(z, 1, 1); return Array.from({ length: 13 }, (_, j) => { const u = (j / 12) * 2 - 1; return new THREE.Vector3(u * max(0.01, p.x - 0.03), p.y + 0.015 + 0.13 * (1 - u * u) * S(z, 3.9, 2.2), z); }); });
  b.sheet(fore, (_i, j) => (j === 5 || j === 6 ? stripe : WHITE), () => new THREE.Vector3(0, 1, 0));
  b.pane(new RoundedBoxGeometry(0.44, 0.03, 0.4, 2, 0.014).rotateX(0.02).translate(0, 1.235, 1.95));
  // wrap-round windscreen in a chrome frame
  const arc = (u: number, y: number): THREE.Vector3 => { const a = u * 1.25; return new THREE.Vector3(sin(a) * 1.08 * (1 - y * 0.05), 1.05 + y * 0.46, 0.42 + cos(a) * 0.72 - y * 0.34); };
  const U = Array.from({ length: 19 }, (_, i) => (i / 18) * 2 - 1);
  b.of('clear', () => b.sheet([0, 0.5, 1].map((y) => U.map((u) => arc(u, y))), () => 0xffffff, (p) => new THREE.Vector3(p.x, 0.3, 1)));
  b.of('chrome', () => { b.tube(U.map((u) => arc(u, 1).toArray() as P3), 0.02, STEEL); b.tube(U.map((u) => arc(u, 0).toArray() as P3), 0.018, STEEL); for (const u of [-1, -0.34, 0.34, 1]) b.rod(arc(u, 0).toArray() as P3, arc(u, 1).toArray() as P3, 0.015, STEEL); });
  // the dashboard: two instruments, switches, wheel and throttle
  b.soft(2.14, 0.58, 0.34, 0, 0.72, 0.84, WHITE, 0.07); b.of('matte', () => { b.soft(0.86, 0.24, 0.22, 0.5, 1.0, 0.68, 0x23272a, 0.05, 0.5); b.soft(0.3, 0.3, 0.05, -0.55, 0.84, 0.66, 0x23272a, 0.03); });
  b.of('chrome', () => { for (const x of [0.3, 0.5, 0.7]) b.ring(x, 1.07, 0.575, 0.06, 0.008, STEEL, 0.5); b.rod([0.86, 0.9, 0.42], [0.86, 1.1, 0.5], 0.018, STEEL); b.add(new THREE.SphereGeometry(0.035, 10, 8).translate(0.86, 1.12, 0.51), 0xc0392b); });
  wheel(b, 0.5, 1.0, 0.46, 0.17, -0.45);
  // bucket seats, and a bench with a sun pad behind it
  b.of('matte', () => {
    for (const e of [1, -1]) { b.soft(0.56, 0.17, 0.54, e * 0.5, 0.66, -0.5, SEAT, 0.07); b.soft(0.54, 0.62, 0.15, e * 0.5, 0.98, -0.8, SEAT, 0.07, -0.16); b.soft(0.24, 0.5, 0.17, e * 0.5, 0.99, -0.785, stripe, 0.06, -0.16); for (const q of [1, -1]) b.soft(0.1, 0.34, 0.44, e * 0.5 + q * 0.27, 0.78, -0.56, SEAT, 0.045); b.add(new THREE.CylinderGeometry(0.06, 0.14, 0.26, 10).translate(e * 0.5, 0.45, -0.5), 0x8d9498); }
    b.soft(1.9, 0.2, 0.56, 0, 0.62, -2.05, SEAT, 0.07); b.soft(1.9, 0.44, 0.15, 0, 0.84, -2.38, SEAT, 0.07, -0.12);
    for (const x of [-0.63, 0, 0.63]) b.soft(0.6, 0.12, 0.8, x, 0.91, -2.86, x ? SEAT : stripe, 0.05);
  });
  b.soft(2.0, 0.42, 0.92, 0, 0.64, -2.88, WHITE, 0.06);
  // tow arch, bow rail, cleats, lamp
  b.of('chrome', () => { for (const z of [-1.55, -1.75]) b.tube([[1.14, 0.9, z + 0.1], [1.1, 1.6, z - 0.15], [0.8, 1.98, z - 0.28], [0, 2.06, z - 0.3], [-0.8, 1.98, z - 0.28], [-1.1, 1.6, z - 0.15], [-1.14, 0.9, z + 0.1]], 0.026, STEEL); for (const x of [-0.7, -0.25, 0.25, 0.7]) b.rod([x, 2.02, -1.83], [x, 2.02, -2.05], 0.018, STEEL); });
  for (const e of [1, -1]) { rails(b, [1.5, 2.1, 2.7, 3.25, 3.65].map((z) => { const p = h.at(z, 1, e, -0.07); return [p.x, p.y + 0.02, p.z] as P3; }), 0.24, 0.016, false); cleat(b, e * 0.98, 0.9, -3.1); cleat(b, e * 0.72, 1.12, 2.4); }
  // swimming platform, ladder, two engines
  b.soft(2.1, 0.07, 0.42, 0, 0.3, -3.58, WHITE, 0.03); b.of('matte', () => b.box(1.9, 0.012, 0.3, 0, 0.342, -3.6, 0xa67c4b));
  for (const e of [1, -1]) outboard(b, e * 0.34, -3.84, 0.52, 0x15181b, stripe, 0.95);
  letters(b, h, main === 0xb3261e ? 'RUHUNU ROCKET' : main === 0xe8642c ? 'SUN CHASER' : 'BLUE MARLIN', -2.9, -0.7, 0.64, 0.88, '#ffffff', 'italic 800 66px "Arial Narrow", Arial, sans-serif');
  return launch(b, [[-0.42, 1.24, 3.0], [0.42, 1.24, 3.0]], 2.2, 320);
}

/** the open fibreglass boats that fish off the Colombo coast */
export function fishingBoat(main: number, stripe: number): Airframe {
  const b = new Ship(), WOOD = 0xb98a4e, third = stripe === 0xf0d040 ? 0xd0352b : 0xf4f2ea;
  // painted in bands by hand, scuffed along the waterline
  const side = (z: number, k: number) => (k < 0.07 ? 0x7d2a22 : k < 0.16 && hash(z * 3, k) > 0.72 ? 0x8d8f86 : k > 0.9 ? stripe : k > 0.78 ? third : k > 0.72 ? WHITE : z > 2.7 && k > 0.3 ? stripe : main);
  const h = hull(b, [[-3.6, 0.78, 0.84, 0.24, 0.78], [-1.6, 0.98, 0.72, 0.32, 0.76], [0.6, 1.0, 0.75, 0.32, 0.72], [2.4, 0.74, 1.02, 0.26, 0.55], [3.8, 0.3, 1.46, 0.14, 0.4], [4.6, 0.03, 1.86, 0.03, 0.3]], 0.5, { side, bottom: 0x7d2a22, rail: stripe, deck: 0x8fa0a4, inside: 0xd6dedd, rake: 1.15, strake: 0.035, strakeHex: 0x20262a }, 34);
  b.of('matte', () => {
    // ribs and thwarts
    for (const z of [-2.9, -1.7, -0.4, 0.9, 2.0]) for (const e of [1, -1]) { const d = h.deck(z), p = h.at(z, 0.98, e, -0.1); b.rod([e * (d.w - 0.02), d.y, z], [p.x, p.y, z], 0.03, 0xc3cccb); }
    for (const z of [-2.35, -0.75, 1.15]) { const w = h.at(z, 0.85, 1).x * 2 - 0.2; for (const o of [-0.1, 0.1]) b.soft(w, 0.045, 0.18, 0, 0.6, z + o, o > 0 ? WOOD : 0xa97c42, 0.015); b.box(0.06, 0.34, 0.06, 0, 0.42, z, 0x9c7440); }
    // a heap of net, folds upon folds, with its floats on a rope
    for (const [x, y, z, s, c] of [[0, 0.5, 2.1, 0.5, 0x2c7d74], [-0.22, 0.66, 1.9, 0.34, 0x35918a], [0.2, 0.68, 2.25, 0.32, 0x246a66], [0.02, 0.8, 2.05, 0.24, 0x3b9a90]]) {
      const g = new THREE.IcosahedronGeometry(s, 3), p = g.getAttribute('position');
      for (let i = 0; i < p.count; i++) { const a = p.getX(i) / s, q = p.getY(i) / s, r = p.getZ(i) / s, f = 1 + 0.13 * sin(a * 9 + q * 6 + z * 7) + 0.09 * sin(r * 13 - q * 8); p.setXYZ(i, p.getX(i) * f, p.getY(i) * f * 0.5, p.getZ(i) * f); }
      g.deleteAttribute('uv'); g.deleteAttribute('normal'); const w = mergeVertices(g); w.computeVertexNormals(); b.add(w.translate(x, y, z), c);
    }
    const line = Array.from({ length: 16 }, (_, i) => { const a = i * 0.95, r = 0.5 - i * 0.02; return [sin(a) * r, 0.78 + 0.05 * sin(i * 2.3) + i * 0.008, 2.08 + cos(a) * r] as P3; });
    b.tube(line, 0.014, 0xe9e2c8); line.forEach(([x, y, z], i) => b.add(new THREE.CapsuleGeometry(0.045, 0.07, 3, 8).rotateZ(1.2).rotateY(i).translate(x, y + 0.02, z), i % 3 ? 0xe8642c : 0xf2d23c));
    // oars with blades, a bamboo pole, water can
    for (const [x, z] of [[0.72, -0.5], [-0.72, -0.2]]) { b.rod([x, 0.74, z - 1.5], [x * 0.96, 0.84, z + 1.5], 0.025, WOOD); b.soft(0.035, 0.15, 0.62, x, 0.72, z - 1.75, 0xd0352b, 0.015); }
    b.rod([0, 0.6, 3.15], [0.05, 2.75, 3.0], 0.026, 0xc9a660); for (let i = 1; i < 7; i++) b.ring(0.008 * i, 0.6 + i * 0.3, 3.15 - 0.021 * i, 0.027, 0.006, 0x9a7a3c);
    b.soft(0.24, 0.3, 0.2, 0.42, 0.42, -1.5, 0x2f6fb0, 0.05); b.add(new THREE.CylinderGeometry(0.03, 0.03, 0.05, 8).translate(0.42, 0.59, -1.5), 0xf2f2ee);
  });
  // ice box with a lid and handles, fuel tank and its hose, a bucket
  b.soft(0.72, 0.4, 0.48, -0.32, 0.45, 0.25, 0xe07a2a, 0.05); b.soft(0.76, 0.09, 0.52, -0.32, 0.68, 0.25, 0xf4f3ee, 0.03); b.of('chrome', () => { for (const e of [1, -1]) b.tube([[-0.32 + e * 0.37, 0.5, 0.15], [-0.32 + e * 0.42, 0.53, 0.25], [-0.32 + e * 0.37, 0.5, 0.35]], 0.012, STEEL); });
  b.soft(0.3, 0.22, 0.44, -0.42, 0.37, -2.85, 0xc0281f, 0.06); b.of('matte', () => { b.add(new THREE.CylinderGeometry(0.04, 0.04, 0.05, 10).translate(-0.42, 0.5, -2.8), RUBBER); b.tube([[-0.42, 0.48, -2.95], [-0.3, 0.5, -3.3], [-0.1, 0.7, -3.6], [-0.05, 0.85, -3.75]], 0.014, RUBBER); });
  b.add(new THREE.CylinderGeometry(0.15, 0.11, 0.24, 14, 1, true).translate(0.4, 0.38, 0.2), 0x2f6fb0); b.add(new THREE.CircleGeometry(0.12, 14).rotateX(-PI / 2).translate(0.4, 0.3, 0.2), 0x1f4f80);
  coil(b, 0, 0.74, 3.35, 0.15, 0xd9cda4); flag(b, 0.05, 2.55, 2.98, 0.7, 0.34, [stripe, third]);
  // a tyre over each side to lie against, and the mooring line over the bow
  b.of('matte', () => { for (const e of [1, -1]) { const p = h.at(-0.9, 0.62, e, 0.06); b.add(new THREE.TorusGeometry(0.19, 0.065, 8, 18).rotateY(PI / 2).translate(p.x, p.y - 0.02, p.z), RUBBER); b.rod([p.x, p.y + 0.18, p.z], [p.x * 0.93, 0.78, p.z], 0.012, 0xd9cda4); } const q = h.at(4.3, 0.62, 1, 0.02); b.tube([[0.04, 1.6, 4.15], [q.x + 0.03, q.y + 0.25, q.z + 0.1], [q.x + 0.02, q.y, q.z + 0.03]], 0.014, 0xd9cda4); });
  outboard(b, 0, -3.94, 0.66, 0x24479a, 0xf2f2ee, 1); b.of('matte', () => { b.rod([0, 0.95, -3.72], [0.06, 1.08, -3.2], 0.022, RUBBER); b.add(new THREE.CapsuleGeometry(0.03, 0.12, 3, 8).rotateX(PI / 2).translate(0.06, 1.09, -3.14), 0x3a3f43); });
  letters(b, h, `OFRP-A-${4100 + (main % 797)}-CBO`, 0.3, 2.5, 0.34, 0.68, '#ffffff'); letters(b, h, main === 0x2a7fc0 ? 'Samudra Devi' : main === 0xd0452f ? 'Ran Putha' : 'Muhudu Kumari', -2.9, -1.3, 0.3, 0.68, '#fff3c0', 'italic 700 70px Georgia, serif');
  return launch(b, [], 2.2, 320);
}

/** a 12 m sailing yacht */
export function sailBoat(main: number, stripe: number): Airframe {
  const b = new Ship(), T = 0xb78f5c, T2 = 0xa67d4a;
  const side = (_z: number, k: number) => (k < 0.07 ? stripe : k > 0.78 && k < 0.84 ? stripe : k > 0.86 && k < 0.9 ? 0xc9a24a : main);
  const h = hull(b, [[-5.7, 1.22, 1.12, 0.12, 0.76], [-3, 1.78, 1.06, 0.5, 0.82], [0, 1.95, 1.1, 0.7, 0.82], [3, 1.44, 1.22, 0.55, 0.68], [5.2, 0.55, 1.4, 0.22, 0.48], [6.5, 0.03, 1.55, 0.03, 0.3]], 0.1, { side, bottom: 0x7a2a26, rail: 0xa87c48, deck: T, plank: T2, planks: 26, rake: 1.5 }, 38);
  // low cabin with long windows, hatches, handrails and a teak door
  cabin(b, { z0: -1.7, z1: 3.0, w: 1.14, y0: 0.98, y1: 1.62, front: 1.5, back: 0.15, hex: 0xf6f6f3, glass: [0.34, 0.76], posts: 4, e: 3.2, eaves: 0.02 });
  for (const z of [0.0, 3.55]) { b.soft(0.56, 0.05, 0.56, 0, z ? 1.16 : 1.8, z, 0xe9ecec, 0.02); b.pane(new RoundedBoxGeometry(0.46, 0.03, 0.46, 2, 0.012).translate(0, z ? 1.19 : 1.83, z)); }
  b.soft(0.8, 0.07, 0.9, 0, 1.8, -1.15, 0xe9ecec, 0.03); b.of('matte', () => { b.box(0.66, 0.62, 0.06, 0, 1.32, -1.69, T2); for (const y of [1.14, 1.32, 1.5]) b.box(0.56, 0.1, 0.02, 0, y, -1.725, 0x8c6238); });
  b.of('chrome', () => { for (const e of [1, -1]) b.tube([[e * 0.72, 1.74, 1.5], [e * 0.76, 1.84, 1.2], [e * 0.8, 1.84, -0.9], [e * 0.78, 1.74, -1.2]], 0.016, STEEL); });
  // the cockpit: coamings, benches, wheel on its pedestal, winches
  b.soft(0.3, 0.42, 2.9, 1.2, 1.2, -3.2, 0xf4f4f1, 0.08); b.soft(0.3, 0.42, 2.9, -1.2, 1.2, -3.2, 0xf4f4f1, 0.08); b.soft(2.1, 0.4, 0.34, 0, 1.2, -4.75, 0xf4f4f1, 0.08);
  b.of('matte', () => { for (const e of [1, -1]) b.soft(0.44, 0.12, 2.3, e * 0.84, 1.18, -3.1, stripe, 0.05); });
  b.add(new THREE.CylinderGeometry(0.09, 0.14, 0.85, 12).translate(0, 1.4, -3.55), 0xf4f4f1); b.add(new THREE.SphereGeometry(0.13, 14, 8, 0, PI * 2, 0, PI / 2).translate(0, 1.84, -3.5), 0x23282b); wheel(b, 0, 1.72, -3.66, 0.46, 0, 6, STEEL);
  b.of('chrome', () => { for (const e of [1, -1]) for (const z of [-2.2, -3.9]) { b.add(new THREE.CylinderGeometry(0.075, 0.095, 0.17, 14).translate(e * 1.2, 1.49, z), STEEL); b.rod([e * 1.2, 1.59, z], [e * 1.2, 1.6, z + 0.22], 0.014, STEEL); } });
  // mast with spreaders, boom, and the rigging
  b.of('chrome', () => {
    b.add(new THREE.CylinderGeometry(0.065, 0.09, 14.2, 12).scale(1, 1, 1.35).translate(0, 8.5, 0.9), 0xd6dadc); b.add(new THREE.CylinderGeometry(0.06, 0.06, 4.3, 10).rotateX(PI / 2).scale(1, 1.3, 1).translate(0, 2.95, -1.3), 0xd6dadc);
    for (const y of [6.2, 10.6]) b.rod([-0.85 + y * 0.03, y, 0.8], [0.85 - y * 0.03, y, 0.8], 0.028, 0xd6dadc);
    for (const e of [1, -1]) { b.tube([[e * 1.8, 1.12, 0.45], [e * 0.66, 6.2, 0.8], [e * 0.53, 10.6, 0.8], [0, 15.3, 0.9]], 0.011, 0x9aa1a5, false); b.rod([e * 1.75, 1.12, 0.1], [0, 6.1, 0.9], 0.011, 0x9aa1a5); }
    b.rod([0, 1.58, 6.3], [0, 14.6, 0.98], 0.012, 0x9aa1a5); b.rod([0, 1.2, -5.6], [0, 15.4, 0.85], 0.012, 0x9aa1a5); b.rod([0, 1.7, 0.7], [0, 2.9, -0.6], 0.02, 0x9aa1a5); b.rod([0, 2.88, -2.6], [0, 1.84, -1.5], 0.012, 0xe8e6dc);
    b.rod([0, 15.6, 0.9], [0, 16.1, 0.9], 0.01, 0x9aa1a5); b.ring(0, 15.9, 0.9, 0.09, 0.012, 0x9aa1a5);
  });
  // sails cut from panels, with battens; the edge of the front one in the boat's colour
  const sail = (tack: P3, clew: P3, head: P3, belly: number, edge: number, battens: boolean) => {
    const N = 20, M = 10, A = new THREE.Vector3(...tack), B = new THREE.Vector3(...clew), H = new THREE.Vector3(...head);
    const q = (u: number, v: number) => { const p = A.clone().lerp(B, v).lerp(H, u); p.x += belly * sin(PI * v ** 0.8) * sin(PI * min(1, u * 0.85 + 0.12)) * (1 - u * 0.5); p.z -= battens ? 0.5 * sin(PI * u) * v : 0; return p; };
    b.sheet(Array.from({ length: N + 1 }, (_, i) => Array.from({ length: M + 1 }, (_, j) => q(i / N, j / M))), (i, j) => (edge && (j === M - 1 || i === 0) ? edge : i % 4 === 3 ? 0xdcd8cb : i < 2 || i > N - 3 ? 0xe9e5d8 : 0xf8f6ef), () => new THREE.Vector3(1, 0, 0));
    if (battens) for (const u of [0.18, 0.36, 0.54, 0.72]) b.tube(Array.from({ length: 6 }, (_, i) => { const p = q(u, 0.5 + i * 0.1); return [p.x + 0.015, p.y, p.z] as P3; }), 0.014, 0xc9ccc9);
  };
  b.of('cloth', () => { sail([0, 3.06, 0.78], [0, 3.04, -3.35], [0, 14.9, 0.82], 0.75, 0, true); sail([0, 1.8, 6.1], [0.45, 2.0, 0.5], [0, 13.9, 1.2], 0.85, stripe, false); });
  // lifelines all round, pulpit and pushpit, anchor on its roller
  for (const e of [1, -1]) rails(b, [-4.9, -3.3, -1.7, -0.1, 1.5, 3.1, 4.5].map((z) => { const p = h.at(z, 1, e, -0.07); return [p.x, p.y + 0.02, p.z] as P3; }), 0.58, 0.012);
  const bow = [4.5, 5.4, 6.2].map((z) => h.at(z, 1, 1, -0.05)); rails(b, [...bow.map((p) => [max(0.06, p.x), p.y, p.z] as P3), ...[...bow].reverse().map((p) => [-max(0.06, p.x), p.y, p.z] as P3)], 0.62, 0.02);
  rails(b, [[1.5, 1.12, -4.9], [1.16, 1.14, -5.55], [-1.16, 1.14, -5.55], [-1.5, 1.12, -4.9]], 0.62, 0.02);
  b.of('chrome', () => { b.rod([0.1, 1.5, 5.7], [0.1, 1.5, 6.75], 0.03, 0xaab1b5); b.add(new THREE.ConeGeometry(0.16, 0.4, 4).scale(1, 1, 0.3).rotateX(2.5).translate(0.1, 1.38, 6.72), 0xaab1b5); });
  for (const e of [1, -1]) { cleat(b, e * 1.05, 1.16, 3.9); cleat(b, e * 1.2, 1.06, -5.1); fender(b, h, -1.4, e, 1, WHITE); fender(b, h, 1.3, e, 1, WHITE);
    // portlights in the side
    for (const z of [0.4, 1.5, 2.5]) { const p = h.at(z, 0.62, e, 0.006), g = new THREE.SphereGeometry(1, 14, 8).scale(0.02, 0.085, 0.24); b.of('windows', () => b.add(g.translate(p.x, p.y, p.z), 0xffffff)); } }
  b.of('matte', () => b.ring(1.0, 1.55, -5.62, 0.26, 0.07, 0xe8642c, 0)); coil(b, 0.5, 1.13, 4.3, 0.2, 0xe8e2cc);
  b.of('chrome', () => b.rod([-0.6, 1.2, -5.6], [-0.66, 2.7, -5.95], 0.014, STEEL)); flag(b, -0.65, 2.45, -5.95, 0.75, 0.42, [stripe, WHITE, stripe]); flag(b, 0, 15.95, 0.85, 0.7, 0.16, [0xd0352b], true);
  letters(b, h, main === 0xf4f4f1 ? 'Trade Wind' : 'Monsoon', -5.0, -2.8, 0.3, 0.72, main === 0xf4f4f1 ? '#1b2f4a' : '#f4e6c0', 'italic 700 74px Georgia, serif');
  return launch(b, [[-0.35, 1.72, 5.9], [0.35, 1.72, 5.9]], 5.5, 480);
}

/** a 26 m motor yacht */
export function motorYacht(main: number, stripe: number): Airframe {
  const b = new Ship(), W = 0xf7f7f5, T = 0xb08a5a, T2 = 0x9c7746, CUSH = 0xe9e4d8, dark = main !== 0xf6f6f4;
  // a long window low in the side, a thin line under the rail
  const side = (z: number, k: number) => (k < 0.07 ? stripe : k > 0.9 ? W : k > 0.84 ? stripe : z > -6.5 && z < 7 && k > 0.5 && k < 0.7 - 0.02 * max(0, z) ? 0x0e161c : main);
  const h = hull(b, [[-13, 2.75, 1.55, 0.6, 0.9], [-7, 3.15, 1.75, 1.2, 0.9], [0, 3.2, 2.25, 1.5, 0.84], [6, 2.6, 2.85, 1.3, 0.64], [10.5, 1.35, 3.4, 0.8, 0.4], [13.6, 0.04, 3.85, 0.08, 0.25]], 0.35, { side, bottom: 0x1f2f45, rail: W, deck: T, plank: T2, planks: 34, inside: W, rake: 3.1, strake: 0.05, strakeHex: dark ? 0xc9ced1 : 0x2a2f33 }, 44);
  for (const e of [1, -1]) for (const z of [7.6, 8.7, 9.7]) { const p = h.at(z, 0.6, e, 0.005), g = new THREE.SphereGeometry(1, 14, 8).scale(0.03, 0.15, 0.27); b.of('windows', () => b.add(g.rotateY(e * 0.3).translate(p.x, p.y, p.z), 0xffffff)); }
  // the saloon and the wheelhouse over it, each with a visor
  cabin(b, { z0: -8.2, z1: 7.2, w: 2.6, y0: 1.5, y1: 4.05, front: 1.35, back: 0.1, hex: W, glass: [0.4, 0.82], posts: 7, e: 3.4, eaves: 0.16 });
  cabin(b, { z0: -5.4, z1: 3.4, w: 2.2, y0: 4.15, y1: 6.02, front: 1.2, back: 0.25, hex: W, glass: [0.3, 0.8], posts: 4, e: 3.2, eaves: 0.18 });
  // sun roof over the aft deck on slanting struts
  b.soft(4.9, 0.16, 5.0, 0, 4.14, -9.9, W, 0.07); for (const e of [1, -1]) { b.sheet([[new THREE.Vector3(e * 2.35, 1.5, -11.4), new THREE.Vector3(e * 2.35, 1.5, -10.6)], [new THREE.Vector3(e * 2.3, 4.1, -12.0), new THREE.Vector3(e * 2.3, 4.1, -11.5)]], () => W, () => new THREE.Vector3(e, 0, 0)); b.soft(0.12, 2.7, 0.5, e * 2.32, 2.8, -11.4, W, 0.05, 0.2); }
  // flybridge: screen, helm, L-shaped sofa, table, sun pads
  b.soft(3.7, 0.85, 0.3, 0, 6.5, 0.28, W, 0.12); for (const e of [1, -1]) b.soft(0.16, 0.6, 4.4, e * 1.92, 6.42, -2.1, W, 0.07);
  const scr = (u: number, y: number) => new THREE.Vector3(sin(u * 1.1) * 2.05, 6.9 + y * 0.55, -0.55 + cos(u * 1.1) * 1.05 - y * 0.3), U = Array.from({ length: 17 }, (_, i) => i / 8 - 1);
  b.of('clear', () => b.sheet([0, 1].map((y) => U.map((u) => scr(u, y))), () => 0xffffff, () => new THREE.Vector3(0, 0, 1))); b.of('chrome', () => b.tube(U.map((u) => scr(u, 1).toArray() as P3), 0.022, STEEL));
  b.of('matte', () => { b.soft(1.0, 0.24, 0.3, 0, 6.98, 0.12, 0x23272a, 0.06, 0.5); b.soft(3.2, 0.36, 0.7, 0, 6.34, -3.9, CUSH, 0.1); b.soft(3.2, 0.5, 0.18, 0, 6.68, -4.25, CUSH, 0.08, -0.1); b.soft(0.7, 0.36, 1.7, 1.35, 6.34, -2.75, CUSH, 0.1); b.soft(0.9, 0.06, 1.1, 0, 6.62, -2.75, T, 0.03); b.add(new THREE.CylinderGeometry(0.05, 0.12, 0.5, 10).translate(0, 6.35, -2.75), 0x8d9498); });
  wheel(b, 0, 7.02, -0.16, 0.22, -0.5, 4);
  // radar arch leaning back, domes, aerials
  for (const e of [1, -1]) b.tube([[e * 2.0, 6.1, -3.9], [e * 1.9, 7.5, -4.5], [e * 1.5, 8.35, -4.9], [0, 8.55, -5.0]], 0.13, W);
  b.soft(3.0, 0.14, 0.6, 0, 8.5, -4.95, W, 0.06); b.add(new THREE.SphereGeometry(0.4, 20, 14).scale(1, 1.1, 1).translate(0.95, 8.95, -4.95), W); b.add(new THREE.SphereGeometry(0.28, 18, 12).scale(1, 1.1, 1).translate(-1.05, 8.83, -4.95), W); b.add(new THREE.CylinderGeometry(0.09, 0.13, 0.3, 10).translate(0, 8.72, -4.95), W);
  b.of('chrome', () => { for (const x of [-1.45, 1.45]) b.rod([x, 8.5, -5.1], [x * 1.05, 11.2, -5.7], 0.014, STEEL); });
  // foredeck: sun pads, windlass, anchor in its pocket, rails right round
  b.of('matte', () => { for (const x of [-0.55, 0.55]) { b.soft(1.04, 0.16, 2.1, x, h.deck(8.3).y + 0.16, 8.3, CUSH, 0.07); b.soft(0.9, 0.14, 0.34, x, h.deck(8.3).y + 0.3, 7.5, stripe, 0.06); } });
  b.of('chrome', () => { b.add(new THREE.CylinderGeometry(0.14, 0.18, 0.3, 14).translate(0, h.deck(11.2).y + 0.18, 11.2), STEEL); b.rod([0, h.deck(11.2).y + 0.1, 11.3], [0, h.deck(12.6).y + 0.12, 12.7], 0.03, 0x8d9498); for (const e of [1, -1]) { const p = h.at(12, 0.62, e, 0.06); b.add(new THREE.ConeGeometry(0.26, 0.5, 4).scale(0.35, 1, 1).rotateX(PI).translate(p.x, p.y, p.z), 0xaab1b5); b.rod([p.x, p.y, p.z], [p.x, p.y + 0.42, p.z + 0.1], 0.04, 0xaab1b5); } });
  for (const e of [1, -1]) { rails(b, [-7.5, -5, -2.5, 0, 2.5, 5, 7.2, 9.2, 11, 12.5].map((z) => { const p = h.at(z, 1, e, -0.06); return [p.x, p.y + 0.02, p.z] as P3; }), 0.62, 0.024); for (const z of [-7.2, -2, 3.4]) fender(b, h, z, e, 1.9, dark ? 0x23303c : WHITE); for (const z of [-12.2, 6.4, 10.4]) { const p = h.at(z, 1, e, -0.05); cleat(b, p.x, p.y + 0.02, p.z, 1.6); } }
  // the aft deck: sofa, table with chairs, steps down to the platform
  b.of('matte', () => { b.soft(3.4, 0.4, 0.8, 0, 1.42, -12.2, CUSH, 0.12); b.soft(3.4, 0.5, 0.2, 0, 1.78, -12.62, CUSH, 0.09); b.soft(1.9, 0.07, 1.1, 0, 1.92, -10.7, T, 0.03); b.add(new THREE.CylinderGeometry(0.07, 0.22, 0.66, 12).translate(0, 1.55, -10.7), 0x8d9498); for (const x of [-0.6, 0.6]) { b.soft(0.5, 0.1, 0.5, x, 1.68, -9.6, CUSH, 0.04); b.soft(0.5, 0.5, 0.09, x, 1.95, -9.35, CUSH, 0.04, 0.12); b.box(0.06, 0.4, 0.06, x, 1.42, -9.6, 0x8d9498); } for (const x of [-1.3, 0, 1.3]) b.soft(0.5, 0.34, 0.14, x, 1.76, -12.44, stripe, 0.06, -0.2); });
  b.soft(5.0, 0.16, 1.7, 0, 0.34, -13.8, W, 0.06); b.of('matte', () => { for (let i = 0; i < 12; i++) b.box(4.7, 0.012, 0.11, 0, 0.428, -14.5 + i * 0.125, i % 2 ? T : T2); for (const e of [1, -1]) for (let i = 0; i < 3; i++) b.soft(0.8, 0.14, 0.3, e * 2.05, 0.55 + i * 0.3, -13.25 + i * 0.12, T, 0.03); });
  b.of('chrome', () => b.rod([0, 1.6, -12.95], [0, 3.2, -13.5], 0.02, STEEL)); flag(b, 0, 2.9, -13.45, 1.2, 0.7, [stripe, WHITE, stripe]);
  letters(b, h, main === 0x22303c ? 'NIGHT HERON' : stripe === 0x7a2430 ? 'CORAL QUEEN' : 'SERENDIB PEARL', -12.3, -8.2, 0.3, 0.7, dark ? '#e7c77a' : '#1b2f4a', '600 70px Georgia, serif');
  const f = launch(b, [[-2.35, 5.3, 1.2], [2.35, 5.3, 1.2]], 11, 700);
  for (const [x, y, z] of [[0, 4.0, -9], [0, 4.0, -11], [0, 9.3, -4.95]] as P3[]) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), lamp); l.position.set(x, y, z); f.fine!.o.add(l); }
  radar(f, 0, 8.95, -4.95, 1.2);
  return f;
}

let boxes: THREE.MeshStandardMaterial | null = null;
/** the sides of containers: corrugated, doors with their bars at one end, a little rust. Left half: a side; right half: the doors */
function containerMaterial() {
  if (boxes) return boxes;
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const g = c.getContext('2d')!; g.fillStyle = '#e4e4e4'; g.fillRect(0, 0, 512, 128);
  for (let x = 0; x < 256; x += 8) { g.fillStyle = '#b4b4b4'; g.fillRect(x, 0, 2, 128); g.fillStyle = '#ffffff'; g.fillRect(x + 3, 0, 2, 128); }
  g.fillStyle = '#cfcfcf'; g.fillRect(256, 0, 256, 128); g.fillStyle = '#8a8a8a'; g.fillRect(382, 0, 4, 128);
  for (const x of [290, 340, 420, 470]) { g.fillStyle = '#f6f6f6'; g.fillRect(x, 4, 6, 120); g.fillStyle = '#777'; g.fillRect(x + 6, 4, 2, 120); g.fillRect(x - 6, 66, 20, 5); }
  g.fillStyle = '#9a9a9a'; for (const y of [0, 122]) g.fillRect(0, y, 512, 6); for (const x of [0, 250, 256, 506]) g.fillRect(x, 0, 6, 128);
  for (let i = 0; i < 70; i++) { const x = hash(i, 1) * 512, y = hash(i, 2) * 110; g.fillStyle = `rgba(96,58,34,${0.1 + 0.25 * hash(i, 3)})`; g.fillRect(x, y, 1 + 3 * hash(i, 4), 5 + 30 * hash(i, 5)); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return (boxes = new THREE.MeshStandardMaterial({ map: t, vertexColors: true, roughness: 0.62 }));
}

/** a 110 m container ship */
export function cargoShip(main: number, seed: number): Airframe {
  const b = new Ship(), W = 0xeceae2, RUST = 0x7a4a32;
  const side = (_z: number, k: number) => (k < 0.2 ? 0x7a2420 : k < 0.24 || k > 0.95 ? W : main);
  const h = hull(b, [[-55, 7.8, 7.2, 2.5, 0.86], [-42, 9, 6.6, 5, 0.96], [0, 9.1, 6.4, 5.5, 0.98], [30, 9, 6.9, 5.5, 0.9], [45, 6.2, 8.9, 5, 0.56], [52, 3.0, 10.3, 3.4, 0.34], [57.5, 0.1, 11.2, 0.6, 0.2]], 0.9, { side, bottom: 0x7a2420, rail: W, deck: 0x6b4138, inside: 0x8a8f88, rake: 5.5 }, 70);
  // rust runs down from the scuppers in thin streaks that fade out
  const rust = [0.55, 0.35, 0.15].map((q) => new THREE.Color(main).lerp(new THREE.Color(RUST), q).getHex());
  for (const e of [1, -1]) for (let i = 0; i < 26; i++) {
    const z = -52 + i * 3.7 + 3 * hash(i, seed + e), w = 0.07 + 0.16 * hash(i, 7 + e), d = 0.2 + 0.45 * hash(i, seed + 9 * e);
    if (z > 31 && z < 48) continue;
    b.sheet([0, 1, 2, 3].map((j) => [-1, 1].map((q) => h.at(z + q * w * (1 - j * 0.28), 0.94 - (d * j) / 3, e, 0.02))), (j) => rust[j], () => new THREE.Vector3(e, 0, 0));
  }
  // the bulb under the bow, half out of the water
  b.add(new THREE.SphereGeometry(1.7, 20, 14).scale(0.9, 1, 2.3).translate(0, -1.5, 50.5), 0x7a2420);
  // the white block of cabins over the stern, its windows in rows
  for (let i = 0; i < 4; i++) cabin(b, { z0: -50, z1: -41, w: 6.7 - i * 0.2, y0: 5.7 + i * 2.78, y1: 8.4 + i * 2.78, front: 0, back: 0, hex: W, glass: [0.48, 0.74], posts: 11, e: 9, eaves: 0.35 });
  // the bridge, with its wings out to both sides of the ship
  cabin(b, { z0: -48.8, z1: -42.2, w: 6.5, y0: 16.95, y1: 19.7, front: -0.16, back: 0, hex: W, glass: [0.38, 0.86], posts: 8, e: 7, eaves: 0.4 });
  b.box(18.2, 0.16, 3.6, 0, 16.83, -41.1, W); for (const e of [1, -1]) { b.soft(0.9, 1.15, 0.5, e * 8.2, 17.45, -39.75, W, 0.08); b.rod([e * 8.6, 16.75, -41], [e * 6.4, 13.6, -41.4], 0.12, W); }
  rails(b, [[-9, 16.9, -42.8], [-9, 16.9, -39.45], [-4.5, 16.9, -39.45], [0, 16.9, -39.45], [4.5, 16.9, -39.45], [9, 16.9, -39.45], [9, 16.9, -42.8]], 1.05, 0.045);
  // stairs up the back of the block, from deck to deck
  for (let i = 0; i < 4; i++) { const y = 5.7 + i * 2.78, d = i % 2 ? -1 : 1; b.add(new THREE.BoxGeometry(0.9, 0.14, 4.6).rotateX(d * 0.62).translate(7.15, y + 1.4, -45.5), 0x9aa09c); b.box(1.1, 0.1, 1.3, 7.1, y + 2.75, -45.5 - d * 2.3, 0x9aa09c); }
  // funnel with the company's band and its pipes
  b.soft(3.2, 7.6, 4.2, 0, 20.3, -52.2, main, 0.6); b.soft(3.26, 1.5, 4.26, 0, 21.8, -52.2, W, 0.6); b.of('matte', () => { b.soft(3.1, 0.5, 4.0, 0, 24.1, -52.2, 0x23282b, 0.2); for (const [x, z] of [[-0.6, -51.5], [0.6, -51.5], [0, -52.8]]) b.add(new THREE.CylinderGeometry(0.28, 0.28, 1.5, 12).translate(x, 24.7, z), 0x3a3634); });
  b.soft(7, 10.6, 4.6, 0, 11.2, -52.2, W, 0.3);
  // masts, lamps, aerials
  b.rod([0, 19.8, -45], [0, 27.5, -45], 0.2, W); b.box(3.8, 0.2, 0.3, 0, 23.6, -45, W); b.box(2.4, 0.16, 0.3, 0, 25.6, -45, W); for (const e of [1, -1]) { b.rod([e * 1.6, 19.8, -46.6], [0, 24.5, -45], 0.08, W); b.add(new THREE.SphereGeometry(0.7, 18, 12).translate(e * 4.6, 20.9, -46), 0xf7f7f5); b.add(new THREE.CylinderGeometry(0.25, 0.4, 0.6, 10).translate(e * 4.6, 20.1, -46), W); }
  b.rod([0, 9.4, 49], [0, 19.5, 49], 0.2, W); b.box(1.8, 0.16, 0.2, 0, 17.6, 49, W);
  // orange lifeboats on their davits
  for (const e of [1, -1]) { b.add(new THREE.CapsuleGeometry(1.15, 4.4, 6, 16).rotateX(PI / 2).scale(0.95, 1, 1).translate(e * 8.1, 10.6, -46.6), 0xe8591c); b.soft(1.5, 0.8, 2.2, e * 8.1, 11.7, -47.4, 0xe8591c, 0.25); b.of('matte', () => b.add(new THREE.TorusGeometry(1.17, 0.05, 6, 20).scale(0.95, 1, 1).translate(e * 8.1, 10.6, -46.6), 0x23282b)); for (const z of [-49.2, -44.2]) b.tube([[e * 6.8, 9.2, z], [e * 7.1, 12.3, z], [e * 8.2, 13.0, z]], 0.16, W); }
  // on the forecastle: winches, bollards, hatch, anchors hanging in the bow
  b.of('matte', () => { for (const e of [1, -1]) { b.add(new THREE.CylinderGeometry(0.7, 0.7, 1.6, 16).rotateZ(PI / 2).translate(e * 1.7, h.deck(45).y + 0.9, 45.5), 0x4f6a5a); for (const z of [42, 50, -53]) for (const d of [-0.4, 0.4]) { const q = h.deck(z); b.add(new THREE.CylinderGeometry(0.25, 0.25, 0.9, 12).translate(e * max(0.8, q.w - 1.2), q.y + 0.45, z + d), 0x23282b); } const p = h.at(48, 0.66, e, 0.1); b.soft(0.3, 2.0, 0.5, p.x, p.y, p.z, 0x2b2f31, 0.1); b.soft(0.35, 0.5, 2.0, p.x, p.y - 0.9, p.z, 0x2b2f31, 0.12); } });
  for (const e of [1, -1]) rails(b, [-39, -30, -20, -10, 0, 10, 20, 30, 38, 44, 49, 53].map((z) => { const p = h.at(z, 1, e, -0.2); return [p.x, p.y, p.z] as P3; }), 1.0, 0.045);
  // hatch covers, and steel frames between the stacks
  for (let z = -33; z < 42; z += 12.7) b.box(z > 28 ? 10.5 : 15.4, 0.7, 12.2, 0, 6.05 + (z > 28 ? 1.0 : 0), z + 3.17, 0x7f4a3e);
  for (let z = -36.2; z < 30; z += 12.7) { for (const e of [1, -1]) b.rod([e * 7.9, 5.6, z], [e * 7.9, 12.2, z], 0.16, 0xc9a23a); b.box(16, 0.22, 0.5, 0, 12.2, z, 0xc9a23a); }
  // stacks of containers
  const cols = [0xa8322a, 0x2a5a8c, 0x2f7a4a, 0xc77a2a, 0x7a7f82, 0xd8d6cc, 0x8c2f5a, 0x245a5f], list: THREE.BufferGeometry[] = [], col = new THREE.Color();
  let n = seed * 9301 + 7;
  const R = () => (n = (n * 16807) % 2147483647) / 2147483647;
  for (let z = -33; z < 42; z += 6.35) for (let k = 0; k < 6; k++) {
    const x = (k - 2.5) * 2.52;
    if (z > 28 && abs(x) > 5) continue;
    const base = z > 28 ? 8.7 : 7.7, top = 2 + Math.floor(R() * 3) - (z > 30 ? 1 : 0);
    for (let j = 0; j < top; j++) {
      const g = new THREE.BoxGeometry(2.44, 2.54, 6.06), uv = g.getAttribute('uv'), c = new Float32Array(72), age = 0.8 + R() * 0.3;
      // (the first 16 corners are the sides, top and bottom; the last 8 the two ends)
      for (let i = 0; i < uv.count; i++) uv.setX(i, i < 16 ? uv.getX(i) * 0.5 : 0.5 + uv.getX(i) * 0.5);
      col.setHex(cols[Math.floor(R() * cols.length)]).multiplyScalar(age); for (let i = 0; i < 24; i++) col.toArray(c, i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(c, 3)); list.push(g.translate(x, base + j * 2.6, z));
    }
  }
  letters(b, h, ['OCEAN LOTUS', 'LANKA TRADER', 'EASTERN STAR', 'SEA ELEPHANT'][seed % 4], 33, 46, 0.7, 0.92, '#f2f0e8', '700 74px Arial, sans-serif');
  const f = launch(b, [[-9, 17.4, -39.4], [9, 17.4, -39.4]], 34, 1500);
  const g = mergeGeometries(list)!; g.computeBoundingSphere(); g.computeBoundingBox();
  const cargo = new THREE.Mesh(dropAfterUpload(g), containerMaterial()); cargo.castShadow = cargo.receiveShadow = true; f.group.add(cargo);
  for (const [x, y, z] of [[0, 27.6, -45], [0, 19.6, 49], [0, 9, -55]] as P3[]) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), lamp); l.position.set(x, y, z); f.group.add(l); }
  radar(f, 0, 23.95, -44.9, 3.2); radar(f, 0, 25.9, -44.9, 2.2);
  return f;
}
