import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { dropAfterUpload } from '../world/geom';
import { PHONE } from '../ui/device';
import { Body, assemble, fitOut, glareOf, rotor, type Airframe } from './aircraftModels';

// Airliners in the proportions of the ones that fly from Colombo: a wide-body and a narrow-body twin jet, a high-wing
// turboprop, and a single-engined ten-seater. Each hull is one smooth skin with its airline's paint, windows and doors
// drawn on a picture around it; the tail has its own corner of the picture. SriLankan flies in its colours with a
// peacock-like fan of our own drawing; every other airline is made up. Forward is +z, left +x, the main wheels stand at
// z = 0 on the ground.

export type LinerKind = 'wide' | 'narrow' | 'prop' | 'commuter';
export interface Airline { name: string; code: string; short?: string; base: string; belly: string; ink: string; tail: string; art: 'peacock' | 'sun' | 'wave' | 'pearl' | 'peak' | 'palm' | 'bird' | 'stripes'; art2: string; art3?: string; engine: string; reg: string }

export const AIRLINES = {
  srilankan: { name: 'SriLankan', short: 'Airlines', code: 'UL', base: '#f6f6f3', belly: '#1d2f6f', ink: '#1d2f6f', tail: '#f6f3ea', art: 'peacock', art2: '#d6322c', engine: '#f6f6f3', reg: '4R-ALP' },
  taprobane: { name: 'Taprobane', short: 'Airways', code: 'TP', base: '#f7f7f4', belly: '#0d6b68', ink: '#0d6b68', tail: '#0d6b68', art: 'sun', art2: '#f2b63c', engine: '#0d6b68', reg: '4R-TPA' },
  pearl: { name: 'Gulf Pearl', short: 'Airways', code: 'GP', base: '#efeae0', belly: '#c9bfae', ink: '#6a1b34', tail: '#6a1b34', art: 'pearl', art2: '#efe7d6', engine: '#6a1b34', reg: 'A9-GPL' },
  merlion: { name: 'Merlion', short: 'Airways', code: 'MJ', base: '#f5f6f8', belly: '#dfe3ea', ink: '#13254d', tail: '#13254d', art: 'wave', art2: '#e0a93a', art3: '#f5f6f8', engine: '#f5f6f8', reg: '9V-MJA' },
  everpeak: { name: 'Everpeak', short: 'Air', code: 'EK9', base: '#f7f8f9', belly: '#2d6fb5', ink: '#2d6fb5', tail: '#2d6fb5', art: 'peak', art2: '#ffffff', art3: '#f08a2c', engine: '#2d6fb5', reg: '9N-EVP' },
  kokis: { name: 'Kokis Air', code: 'KK', base: '#ffd21f', belly: '#e23b2b', ink: '#c6261b', tail: '#e23b2b', art: 'stripes', art2: '#ffd21f', art3: '#ffffff', engine: '#e23b2b', reg: '4R-KKS' },
  hopper: { name: 'Ceylon Hopper', code: 'CH', base: '#f7f6f2', belly: '#1f8a5b', ink: '#1f6d4b', tail: '#1f8a5b', art: 'palm', art2: '#ffd36a', engine: '#f7f6f2', reg: '4R-HOP' },
  islet: { name: 'Island Link', code: 'IL', base: '#f6f8f9', belly: '#12a0b5', ink: '#0c6d86', tail: '#12a0b5', art: 'bird', art2: '#ffffff', engine: '#12a0b5', reg: '4R-ILK' },
} satisfies Record<string, Airline>;
export type AirlineId = keyof typeof AIRLINES;

type G = THREE.BufferGeometry;
type V3 = [number, number, number];
/** distance from the nose, height of the middle above the axis, half width, half height: in hull radii */
type Ring = [number, number, number, number];
interface Hull { L: number; nose: number; cy: number; w: number; h: number; front: Ring[]; rear: Ring[] }

const JET_NOSE: Ring[] = [[0, -0.33, 0.03, 0.03], [0.1, -0.325, 0.21, 0.19], [0.35, -0.3, 0.41, 0.38], [0.8, -0.24, 0.62, 0.59], [1.45, -0.14, 0.81, 0.79], [2.3, -0.05, 0.94, 0.93], [3.3, 0, 1, 1]];
// from the tail end forwards
const JET_TAIL: Ring[] = [[0, 0.7, 0.1, 0.12], [0.5, 0.65, 0.24, 0.25], [1.7, 0.5, 0.5, 0.46], [3.2, 0.28, 0.77, 0.71], [4.9, 0.08, 0.95, 0.92], [6.6, 0, 1, 1]];
const HULLS: Record<'wide' | 'narrow' | 'prop', Hull> = {
  wide: { L: 63.6, nose: 31.2, cy: 4.85, w: 2.82, h: 2.82, front: JET_NOSE, rear: JET_TAIL },
  narrow: { L: 37.6, nose: 17.6, cy: 3.72, w: 1.98, h: 2.07, front: JET_NOSE, rear: JET_TAIL },
  prop: { L: 27.2, nose: 12.4, cy: 2.35, w: 1.43, h: 1.4, front: [[0, -0.3, 0.03, 0.03], [0.12, -0.3, 0.2, 0.18], [0.6, -0.28, 0.44, 0.4], [1.4, -0.2, 0.68, 0.66], [2.2, -0.08, 0.86, 0.87], [3.1, 0, 0.98, 0.98], [3.9, 0, 1, 1]], rear: [[0, 0.62, 0.07, 0.1], [0.6, 0.56, 0.2, 0.22], [2.4, 0.36, 0.5, 0.5], [4.4, 0.16, 0.8, 0.78], [6.6, 0.02, 0.98, 0.97], [8.2, 0, 1, 1]] },
};

// the picture: the left side of the hull above the right side, then both faces of the fin, an engine, and plain white
const TW = 2048, SIDE = 192, TH = 640, FIN = 256;
const WHITE_UV: [number, number] = [0.94, 1 - (SIDE * 2 + 200) / TH];

function piece(p: number[], uv: number[] | null, idx: number[], col: (i: number) => THREE.Color): G {
  const g = new THREE.BufferGeometry(), n = p.length / 3, c = new Float32Array(n * 3), t = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { const q = col(i); c.set([q.r, q.g, q.b], i * 3); t[i * 2] = uv ? uv[i * 2] : WHITE_UV[0]; t[i * 2 + 1] = uv ? uv[i * 2 + 1] : WHITE_UV[1]; }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(t, 2));
  return g;
}
const C = (h: number) => new THREE.Color(h), WHITE = C(0xffffff);
/** a ready-made shape in one colour */
function plain(g: G, hex: number): G {
  const n = g.getAttribute('position').count, c = C(hex), a = new Float32Array(n * 3), t = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { a.set([c.r, c.g, c.b], i * 3); t.set(WHITE_UV, i * 2); }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.setAttribute('uv', new THREE.BufferAttribute(t, 2));
  return g.index ? g : (g.setIndex([...Array(n).keys()]), g);
}

/** the rings of a hull from nose to tail in metres: [distance, middle, half width, half height] */
function rings(h: Hull): Ring[] {
  const m = ([d, y, w, k]: Ring, tail: boolean): Ring => [tail ? h.L - d * h.w : d * h.w, y * h.h, w * h.w, k * h.h];
  return [...h.front.map((r) => m(r, false)), ...[...h.rear].reverse().map((r) => m(r, true))];
}
function skin(h: Hull): G[] {
  const st = rings(h), K = 5, SEG = 18, all: Ring[] = [];
  for (let i = 0; i + 1 < st.length; i++) {
    const long = st[i + 1][0] - st[i][0] > h.w * 8, n = long ? 2 : K, q = (k: number) => st[Math.max(0, Math.min(st.length - 1, k))];
    for (let k = 0; k < n; k++) {
      const t = k / n;
      all.push([st[i][0] + (st[i + 1][0] - st[i][0]) * t, ...[1, 2, 3].map((c) => {
        if (long) return st[i][c];
        const [a, b, e, f] = [q(i - 1)[c], q(i)[c], q(i + 1)[c], q(i + 2)[c]];
        return 0.5 * (2 * b + (e - a) * t + (2 * a - 5 * b + 4 * e - f) * t * t + (3 * b - a - 3 * e + f) * t * t * t);
      })] as Ring);
    }
  }
  all.push(st[st.length - 1]);
  return [1, -1].map((s) => {
    const p: number[] = [], uv: number[] = [], idx: number[] = [];
    all.forEach(([d, y, w, k]) => {
      for (let j = 0; j <= SEG; j++) {
        const a = (j / SEG) * Math.PI;
        p.push(s * Math.sin(a) * w, h.cy + y + Math.cos(a) * k, h.nose - d);
        uv.push(s > 0 ? d / h.L : 1 - d / h.L, 1 - ((s > 0 ? 0 : SIDE) + 1 + (a / Math.PI) * (SIDE - 2)) / TH);
      }
    });
    for (let r = 0; r + 1 < all.length; r++) for (let j = 0; j < SEG; j++) {
      const a = r * (SEG + 1) + j, b = a + SEG + 1;
      if (s > 0) idx.push(a, a + 1, b, a + 1, b + 1, b); else idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    const g = piece(p, uv, idx, () => WHITE), n = g.getAttribute('normal') as THREE.BufferAttribute;
    // the two halves meet without a crease along the back and the belly
    all.forEach((_, r) => { for (const j of [0, SEG]) { const i = r * (SEG + 1) + j, l = Math.hypot(n.getY(i), n.getZ(i)) || 1; n.setXYZ(i, 0, n.getY(i) / l, n.getZ(i) / l); } });
    return g;
  });
}

const SECT = [0, 0.012, 0.045, 0.11, 0.125, 0.3, 0.5, 0.69, 0.705, 0.86, 1];
const thick = (t: number) => 5 * (0.2969 * Math.sqrt(t) - 0.126 * t - 0.3516 * t * t + 0.2843 * t ** 3 - 0.1036 * t ** 4);
/** sections from root to tip: [x, y, z of the leading edge, chord, thickness]; upright: a fin, with its paint from the picture */
function foil(sec: [number, number, number, number, number][], cut = 4, tone: [number, number, number] = [0xd4d8db, 0xb9bfc4, 0xa7aeb4], fin?: { y0: number; y1: number; z0: number; z1: number }): G[] {
  const [lead, body, flap] = tone.map(C), line = C(0x6e757b), rows: [number, number, number, number, number][] = [];
  for (let i = 0; i + 1 < sec.length; i++) for (let k = 0; k < cut; k++) rows.push(sec[i].map((v, c) => v + (sec[i + 1][c] - v) * (k / cut)) as [number, number, number, number, number]);
  rows.push(sec[sec.length - 1]);
  const N = SECT.length, out: G[] = [];
  for (const s of [1, -1]) {
    const p: number[] = [], uv: number[] = [], idx: number[] = [], cols: THREE.Color[] = [];
    for (const [x, y, z, c, h] of rows) for (const t of SECT) {
      const o = thick(t) * h * s, Z = z - t * c;
      p.push(x + (fin ? o : 0), y + (fin ? 0 : o), Z);
      cols.push(fin ? WHITE : t < 0.115 ? lead : t > 0.68 && t < 0.71 ? line : t > 0.7 ? flap : body);
      if (fin) {
        const fx = (fin.z0 - Z) / (fin.z0 - fin.z1), fy = (y - fin.y0) / (fin.y1 - fin.y0), X = s > 0 ? fx * FIN : FIN * 2 - fx * FIN;
        uv.push(Math.min(FIN * 2 - 1, Math.max(1, X)) / TW, 1 - (SIDE * 2 + (1 - fy) * (FIN - 2) + 1) / TH);
      }
    }
    for (let r = 0; r + 1 < rows.length; r++) for (let j = 0; j + 1 < N; j++) {
      const a = r * N + j, b = a + N, flip = fin ? s < 0 : (rows[1][0] > rows[0][0]) !== s > 0;
      if (flip) idx.push(a, a + 1, b, a + 1, b + 1, b); else idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    out.push(piece(p, fin ? uv : null, idx, (i) => cols[i]));
  }
  // the tip is closed with a flat cap
  const e = rows[rows.length - 1], p: number[] = [], idx: number[] = [];
  for (const t of SECT) for (const s of [1, -1]) { const o = thick(t) * e[4] * s; p.push(e[0] + (fin ? o : 0), e[1] + (fin ? 0 : o), e[2] - t * e[3]); }
  for (let j = 0; j + 1 < N; j++) { const a = j * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2, a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  out.push(piece(p, null, idx, () => (fin ? C(0xe8e8e6) : lead)));
  return out;
}
const flipX = (g: G) => { const q = g.clone(), p = q.getAttribute('position') as THREE.BufferAttribute, n = q.getAttribute('normal') as THREE.BufferAttribute, i = q.index!; for (let k = 0; k < p.count; k++) { p.setX(k, -p.getX(k)); n.setX(k, -n.getX(k)); } for (let k = 0; k < i.count; k += 3) { const a = i.getX(k); i.setX(k, i.getX(k + 1)); i.setX(k + 1, a); } return q; };

/** a turned shape along z: [z, radius] from front to back; ink: from the engine's corner of the picture */
function turned(prof: [number, number][], at: V3, hex: number | null, seg = 28, inside = false): G {
  const p: number[] = [], uv: number[] = [], idx: number[] = [], z0 = prof[0][0], z1 = prof[prof.length - 1][0];
  for (const [z, r] of prof) for (let k = 0; k <= seg; k++) {
    const a = (k / seg) * Math.PI * 2;
    p.push(at[0] + Math.sin(a) * r, at[1] + Math.cos(a) * r, at[2] + z);
    uv.push((FIN * 2 + 6 + (Math.abs((k / seg) * 2 - 1)) * 500) / TW, 1 - (SIDE * 2 + 4 + ((z0 - z) / (z0 - z1 || 1)) * 120) / TH);
  }
  for (let r = 0; r + 1 < prof.length; r++) for (let k = 0; k < seg; k++) { const a = r * (seg + 1) + k, b = a + seg + 1; if (inside) idx.push(a, b, a + 1, a + 1, b, b + 1); else idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const c = hex === null ? WHITE : C(hex);
  return piece(p, hex === null ? uv : null, idx, () => c);
}
/** jet engine hung under a wing: cowling, bright lip, fan and hot end */
function engine(x: number, y: number, z: number, r: number, l: number): G[] {
  const at: V3 = [x, y, z], out = [
    turned([[0, r * 0.86], [-l * 0.03, r * 0.95], [-l * 0.12, r * 1.02], [-l * 0.35, r * 1.05], [-l * 0.6, r], [-l * 0.78, r * 0.84]], at, null),
    turned([[-l * 0.05, r * 0.8], [l * 0.012, r * 0.83], [l * 0.012, r * 0.87], [-l * 0.035, r * 0.965]], at, 0xd9dde0),
    turned([[-l * 0.04, r * 0.8], [-l * 0.2, r * 0.8]], at, 0x55595d, 28, true),
    turned([[-l * 0.62, r * 0.62], [-l * 0.8, r * 0.56], [-l * 0.98, r * 0.4]], at, 0x8d8a84), turned([[-l * 0.9, r * 0.26], [-l * 1.12, r * 0.04]], at, 0x5e5a55),
    turned([[-l * 0.775, r * 0.84], [-l * 0.74, r * 0.5]], at, 0x2b2c2e, 28, true),
  ];
  // the fan: twisted blades around a nose cone
  const p: number[] = [], idx: number[] = [], cols: THREE.Color[] = [], F = 22;
  for (let i = 0; i < F; i++) {
    const a = (i / F) * Math.PI * 2, b = a + (0.95 / F) * Math.PI * 2, n = p.length / 3;
    for (const [q, rr, dz] of [[a, 0.24, 0.05], [b, 0.24, -0.03], [a + 0.12, 0.79, 0.04], [b + 0.12, 0.79, -0.06]]) p.push(x + Math.sin(q) * r * rr, y + Math.cos(q) * r * rr, z - l * 0.17 + dz * r);
    idx.push(n, n + 1, n + 2, n + 1, n + 3, n + 2); const t = C(i % 2 ? 0x3c4044 : 0x4b5055); cols.push(t, t, t, t);
  }
  out.push(piece(p, null, idx, (i) => cols[i]));
  out.push(turned([[-l * 0.19, r * 0.8], [-l * 0.195, 0.01]], at, 0x0d0e0f), turned([[-l * 0.07, 0.01], [-l * 0.12, r * 0.16], [-l * 0.185, r * 0.25]], at, 0xb9bec2, 16));
  return out;
}
/** pylon between an engine and the wing */
const pylon = (x: number, y0: number, y1: number, z0: number, z1: number, w: number): G[] => {
  const g = new THREE.BoxGeometry(w, 1, 1, 1, 1, 4), p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) { const t = p.getZ(i) + 0.5, top = p.getY(i) > 0; p.setXYZ(i, x + p.getX(i) * (1 - 0.7 * Math.abs(t - 0.5)), top ? y1 : y0 + (y1 - y0) * 0.75 * (1 - t) ** 2, z1 + (z0 - (top ? (z0 - z1) * 0.1 : 0) - z1) * t); }
  g.computeVertexNormals();
  return [plain(g, 0xc6cbcf)];
};
const bar = (a: V3, b: V3, r: number, hex: number): G => {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), g = new THREE.CylinderGeometry(r, r, A.distanceTo(B), 10);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()));
  const m = A.add(B).multiplyScalar(0.5);
  return plain(g.translate(m.x, m.y, m.z), hex);
};
const wheel = (x: number, z: number, r: number, w: number): G[] => [
  plain(new THREE.CylinderGeometry(r, r, w, 22).rotateZ(Math.PI / 2).translate(x, r, z), 0x1b1c1d),
  plain(new THREE.CylinderGeometry(r * 0.52, r * 0.52, w * 1.06, 16).rotateZ(Math.PI / 2).translate(x, r, z), 0xb4b9bd), plain(new THREE.CylinderGeometry(r * 0.16, r * 0.16, w * 1.2, 8).rotateZ(Math.PI / 2).translate(x, r, z), 0x5a5e62)];
const block = (w: number, h: number, l: number, x: number, y: number, z: number, hex: number): G => plain(new THREE.BoxGeometry(w, h, l).translate(x, y, z), hex);
const blob = (w: number, h: number, l: number, x: number, y: number, z: number, hex: number): G => plain(new THREE.SphereGeometry(1, 24, 14).scale(w, h, l).translate(x, y, z), hex);

interface Shape { body: G; gear: G; glow: [V3, V3]; tail: V3; back: number; door: V3; size: number; probes: V3[]; props?: V3[] }
/** the airframes are shared by all aircraft of a kind: only the paint differs */
const shapes = new Map<string, Shape>();
function join(l: G[]) { const g = mergeGeometries(l)!; for (const q of l) q.dispose(); g.computeBoundingSphere(); g.computeBoundingBox(); return dropAfterUpload(g); }

function jetShape(kind: 'wide' | 'narrow'): Shape {
  const H = HULLS[kind], W = kind === 'wide', b: G[] = [...skin(H)], g: G[] = [];
  const both = (l: G[]) => { for (const q of l) b.push(q, flipX(q)); };
  if (W) {
    // wing with a kink behind the engines, bent up towards the tips
    both(foil([[1.4, 3.2, 10.6, 12.2, 1.5], [2.7, 3.35, 9.6, 10.8, 1.35], [9.4, 4.05, 4.6, 7.4, 0.85], [19, 5.1, -1.3, 5, 0.52], [28.6, 6.5, -7.2, 2.6, 0.24]], 4));
    both(foil([[28.6, 6.5, -7.2, 2.6, 0.24], [29.5, 7.1, -8.3, 1.9, 0.16], [29.95, 8.5, -9.5, 0.9, 0.09]], 3, [0xe6e8ea, 0xdfe2e4, 0xdfe2e4]));
    both([...engine(9.37, 2.62, 10.8, 1.55, 6.6), ...pylon(9.37, 3.5, 4.5, 9.2, 1.4, 0.55)]);
    both(foil([[0.9, 6, -22.4, 6.2, 0.62], [9.7, 7, -28.4, 2.2, 0.2]], 4));
    b.push(...foil([[0, 7.05, -18.2, 9.2, 0.75], [0, 8.4, -20.4, 7.6, 0.66], [0, 16.8, -27.4, 3.1, 0.3]], 4, undefined, { y0: 7.05, y1: 16.8, z0: -18.2, z1: -30.6 }));
    b.push(blob(2.55, 1.35, 11.5, 0, 2.75, 1, 0xd3d7da));
    for (const x of [6.4, 13.4, 17.6]) both([blob(0.24, 0.3, 2.3, x, 3.55 + (x - 6) * 0.105, -1.9 - (x - 6) * 0.33, 0xb4babf)]);
    b.push(block(0.06, 0.45, 0.7, 0, 7.85, 14, 0xe2e4e5), block(0.06, 0.4, 0.6, 0, 7.85, 2, 0xe2e4e5), blob(0.55, 0.3, 2.6, 0, 7.72, -3, 0xeceded));
    for (const s of [1, -1]) {
      g.push(bar([s * 3.5, 3.4, 0.5], [s * 5.34, 1.0, 0], 0.26, 0xc7ccd0), bar([s * 5.34, 3.6, 0.2], [s * 5.34, 0.7, 0], 0.2, 0xd8dcdf), bar([s * 5.34, 0.68, 1], [s * 5.34, 0.68, -1], 0.13, 0x9aa0a5), block(0.08, 1.9, 1.5, s * 6.0, 2.6, 0, 0xe6e8ea));
      for (const dz of [1, -1]) for (const dx of [0.7, -0.7]) g.push(...wheel(s * 5.34 + dx, dz, 0.68, 0.5));
      g.push(...wheel(s * 0.36, 25.3, 0.5, 0.36));
    }
    g.push(bar([0, 2.6, 25.6], [0, 0.5, 25.3], 0.15, 0xd8dcdf), bar([0, 1.6, 25.4], [0, 2.4, 23.6], 0.08, 0xb0b5b9), block(0.06, 0.7, 2, 0.6, 1.95, 25.6, 0xeceeef), block(0.06, 0.7, 2, -0.6, 1.95, 25.6, 0xeceeef));
    return { body: join(b), gear: join(g), glow: [[29.4, 6.9, -7.6], [-29.4, 6.9, -7.6]], tail: [0, 5.9, -32.4], back: 7.9, door: [2.8, 4.4, 23.6], size: 26, probes: [[0, 4.5, 31], [29.5, 7, -8], [-29.5, 7, -8], [0, 16, -29], [0, 6, -31], [9.4, 2.4, 9], [-9.4, 2.4, 9]] };
  }
  both(foil([[0.9, 2.45, 5.9, 7.3, 0.95], [1.95, 2.55, 5.2, 6.3, 0.85], [5.75, 2.95, 3.0, 4.1, 0.5], [11, 3.5, 0.1, 2.9, 0.32], [16.6, 4.15, -2.95, 1.7, 0.17]], 4));
  both(foil([[16.6, 4.15, -2.95, 1.7, 0.17], [17.15, 4.6, -3.55, 1.35, 0.12], [17.5, 6.4, -4.75, 0.6, 0.06]], 3, [0xf0f1f1, 0xf0f1f1, 0xf0f1f1]));
  both([...engine(5.75, 1.72, 6.5, 1.08, 4.4), ...pylon(5.75, 2.4, 3.12, 5.5, 0.4, 0.36)]);
  both(foil([[0.6, 4.55, -13.6, 4, 0.42], [6.2, 5.2, -17.3, 1.4, 0.14]], 4));
  b.push(...foil([[0, 5.35, -10.6, 7, 0.52], [0, 6.5, -12.7, 5.3, 0.46], [0, 11.75, -17, 2.0, 0.2]], 4, undefined, { y0: 5.35, y1: 11.75, z0: -10.6, z1: -19.1 }));
  b.push(blob(1.75, 0.95, 6.6, 0, 2.15, 0.5, 0xd3d7da));
  for (const x of [3.7, 8.4, 11.8]) both([blob(0.16, 0.21, 1.4, x, 2.5 + (x - 3.7) * 0.105, -1.5 - (x - 3.7) * 0.2, 0xb4babf)]);
  b.push(block(0.05, 0.34, 0.5, 0, 5.95, 8, 0xe2e4e5), block(0.05, 0.3, 0.45, 0, 5.95, -2, 0xe2e4e5));
  for (const s of [1, -1]) {
    g.push(bar([s * 2.6, 2.6, 0.3], [s * 3.8, 0.6, 0], 0.15, 0xc7ccd0), bar([s * 3.8, 2.6, 0.1], [s * 3.8, 0.58, 0], 0.14, 0xd8dcdf), block(0.06, 1.3, 1, s * 4.45, 1.9, 0, 0xe6e8ea));
    for (const dx of [0.46, -0.46]) g.push(...wheel(s * 3.8 + dx, 0, 0.58, 0.4));
    g.push(...wheel(s * 0.25, 12.6, 0.38, 0.22));
  }
  g.push(bar([0, 2.1, 12.8], [0, 0.4, 12.6], 0.1, 0xd8dcdf), bar([0, 1.3, 12.7], [0, 2, 11.4], 0.05, 0xb0b5b9), block(0.05, 0.5, 1.4, 0.42, 1.55, 12.8, 0xeceeef), block(0.05, 0.5, 1.4, -0.42, 1.55, 12.8, 0xeceeef));
  return { body: join(b), gear: join(g), glow: [[17.1, 4.5, -3.3], [-17.1, 4.5, -3.3]], tail: [0, 5, -20], back: 5.95, door: [2.0, 3.4, 12.6], size: 16.5, probes: [[0, 3.4, 17.4], [17.2, 4.8, -3.6], [-17.2, 4.8, -3.6], [0, 11.4, -18], [0, 4.8, -19.6], [5.75, 1.9, 5], [-5.75, 1.9, 5]] };
}
function propShape(): Shape {
  const H = HULLS.prop, b: G[] = [...skin(H)], g: G[] = [];
  const both = (l: G[]) => { for (const q of l) b.push(q, flipX(q)); };
  both(foil([[0, 3.92, 1.5, 2.6, 0.45], [4.2, 3.95, 1.5, 2.6, 0.43], [13.4, 4.25, 0.95, 1.5, 0.2]], 5));
  b.push(blob(1.05, 0.55, 3.3, 0, 3.6, 0.1, 0xeef0f0), blob(0.95, 0.75, 3.1, 1.05, 1.2, -0.1, 0xeef0f0), blob(0.95, 0.75, 3.1, -1.05, 1.2, -0.1, 0xeef0f0));
  // engines under the high wing
  both([turned([[0, 0.36], [-0.5, 0.52], [-1.5, 0.6], [-3.2, 0.52], [-5, 0.16]], [4.05, 3.62, 3.4], null), blob(0.24, 0.16, 0.7, 4.05, 3.1, 2.9, 0x2a2c2e), turned([[-0.3, 0.13], [-1, 0.12]], [4.5, 3.72, 0.2], 0x4a443f, 12)]);
  b.push(...foil([[0, 3.6, -8.6, 4.8, 0.42], [0, 4.7, -10.4, 3.5, 0.38], [0, 7.5, -12, 2.4, 0.3]], 4, undefined, { y0: 3.6, y1: 7.5, z0: -8.6, z1: -14.4 }));
  both(foil([[0, 7.55, -12.3, 2.1, 0.26], [3.7, 7.6, -12.9, 1.2, 0.13]], 4));
  b.push(block(0.04, 0.3, 0.4, 0, 3.85, 6, 0xe2e4e5), blob(0.5, 0.35, 1.6, 0, 3.7, -4.5, 0xeceded));
  for (const s of [1, -1]) { for (const dx of [0.22, -0.22]) g.push(...wheel(s * 2.05 + dx, 0, 0.43, 0.24)); g.push(bar([s * 1.5, 1.2, 0], [s * 2.05, 0.43, 0], 0.09, 0xd8dcdf), ...wheel(s * 0.17, 10.7, 0.28, 0.15)); }
  g.push(bar([0, 1.4, 10.8], [0, 0.3, 10.7], 0.07, 0xd8dcdf));
  return { body: join(b), gear: join(g), glow: [[13.4, 4.25, 0.7], [-13.4, 4.25, 0.7]], tail: [0, 3.4, -14.9], back: 3.85, door: [1.45, 1.6, -7.4], size: 11.5, probes: [[0, 2.2, 12.2], [13.3, 4.2, 0.4], [-13.3, 4.2, 0.4], [0, 7.4, -13.4], [0, 3.2, -14.6]], props: [[4.05, 3.62, 3.62], [-4.05, 3.62, 3.62]] };
}

// ---------- the paint ----------
/** rows of windows, doors and so on: distances from the nose */
const PLAN = {
  wide: { win: [[7.6, 14.4], [16.2, 27.4], [29, 41.6], [43.4, 53.4]], gap: 0.53, h: 0.13, size: [0.3, 0.42], doors: [6.6, 15.3, 42.5, 54.6], titles: 13.5, tall: 1.75, pilot: 1.42 },
  narrow: { win: [[6.6, 15.6], [16.9, 30.6]], gap: 0.53, h: 0.15, size: [0.25, 0.36], doors: [5, 16.1, 31.8], titles: 9.6, tall: 1.2, pilot: 1 },
  prop: { win: [[4.8, 19.4]], gap: 0.76, h: 0.2, size: [0.28, 0.38], doors: [3.9, 20.2], titles: 9.4, tall: 0.75, pilot: 0.76 },
} as const;
const STEP = PHONE ? 0.5 : 0.75;
const pictures = new Map<string, { map: THREE.CanvasTexture; glow: THREE.CanvasTexture }>();

function art(g: CanvasRenderingContext2D, a: Airline) {
  // on a square 256 wide, the front edge of the fin to the left
  const S = FIN;
  g.fillStyle = a.tail; g.fillRect(0, 0, S, S);
  if (a.art === 'peacock') {
    // a fan of feathers sweeping up and back from the foot of the fin
    const F: [string, number][] = [['#1b4f9c', -0.18], ['#16836b', 0.1], ['#7cb342', 0.36], ['#f4b63a', 0.6], ['#ef7a24', 0.84], ['#d6322c', 1.08]];
    F.forEach(([c, t], i) => {
      g.save(); g.translate(96, 252); g.rotate(-0.62 + t * 0.98); g.beginPath(); g.moveTo(0, 0);
      const L = 214 - Math.abs(i - 2.2) * 9; g.bezierCurveTo(-30, -L * 0.4, -26, -L * 0.86, 8, -L); g.bezierCurveTo(34, -L * 0.8, 26, -L * 0.36, 0, 0); g.fillStyle = c; g.fill();
      g.beginPath(); g.ellipse(6, -L * 0.8, 9, 16, 0.1, 0, 7); g.fillStyle = '#fff6da'; g.fill(); g.beginPath(); g.ellipse(6, -L * 0.8, 5, 9, 0.1, 0, 7); g.fillStyle = '#1d2f6f'; g.fill();
      g.restore();
    });
    g.fillStyle = '#1d2f6f'; g.beginPath(); g.moveTo(0, 256); g.quadraticCurveTo(120, 214, 256, 246); g.lineTo(256, 256); g.fill();
  } else if (a.art === 'sun') {
    g.fillStyle = a.art2; g.beginPath(); g.arc(150, 120, 46, 0, 7); g.fill();
    for (let i = 0; i < 16; i++) { g.save(); g.translate(150, 120); g.rotate((i / 16) * 6.283); g.beginPath(); g.moveTo(-6, -54); g.lineTo(0, -86); g.lineTo(6, -54); g.fill(); g.restore(); }
  } else if (a.art === 'pearl') {
    for (let i = 5; i >= 0; i--) { g.globalAlpha = 0.25 + 0.15 * (5 - i); g.fillStyle = a.art2; g.beginPath(); g.arc(152 + i * 5, 128 - i * 5, 26 + i * 15, 0, 7); g.fill(); }
    g.globalAlpha = 1;
  } else if (a.art === 'wave') {
    [a.art2, a.art3!, a.art2].forEach((c, i) => { g.strokeStyle = c; g.lineWidth = 17 - i * 3; g.beginPath(); g.moveTo(-10, 232 - i * 46); g.bezierCurveTo(80, 176 - i * 46, 130, 250 - i * 46, 270, 128 - i * 46); g.stroke(); });
  } else if (a.art === 'peak') {
    g.fillStyle = a.art3!; g.beginPath(); g.arc(176, 82, 30, 0, 7); g.fill();
    g.fillStyle = a.art2; g.beginPath(); g.moveTo(20, 226); g.lineTo(108, 92); g.lineTo(142, 142); g.lineTo(170, 112); g.lineTo(252, 226); g.fill();
    g.fillStyle = a.tail; g.beginPath(); g.moveTo(108, 128); g.lineTo(128, 158); g.lineTo(110, 150); g.lineTo(94, 164); g.lineTo(88, 158); g.fill();
  } else if (a.art === 'palm') {
    g.strokeStyle = a.art2; g.lineWidth = 11; g.lineCap = 'round'; g.beginPath(); g.moveTo(120, 240); g.quadraticCurveTo(126, 160, 156, 106); g.stroke();
    for (const t of [-2.7, -2.1, -1.4, -0.7, -0.1, 0.5]) { g.beginPath(); g.moveTo(156, 106); g.quadraticCurveTo(156 + Math.cos(t) * 48, 106 + Math.sin(t) * 48 - 14, 156 + Math.cos(t) * 82, 106 + Math.sin(t) * 66 + 22); g.lineWidth = 9; g.stroke(); }
  } else if (a.art === 'bird') {
    g.fillStyle = a.art2; g.beginPath(); g.moveTo(36, 150); g.quadraticCurveTo(110, 92, 150, 140); g.quadraticCurveTo(176, 78, 240, 66); g.quadraticCurveTo(196, 110, 176, 176); g.quadraticCurveTo(140, 158, 120, 172); g.quadraticCurveTo(96, 146, 36, 150); g.fill();
  } else {
    [a.art2, a.art3!, a.art2, a.art3!].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.moveTo(40 + i * 56, 256); g.lineTo(66 + i * 56, 256); g.lineTo(206 + i * 56, 0); g.lineTo(180 + i * 56, 0); g.fill(); });
  }
}

function picture(kind: 'wide' | 'narrow' | 'prop', id: AirlineId) {
  const key = kind + id, had = pictures.get(key);
  if (had) return had;
  const a: Airline = AIRLINES[id], H = HULLS[kind], P = PLAN[kind];
  const canvas = () => { const c = document.createElement('canvas'); c.width = TW * STEP; c.height = TH * STEP; const g = c.getContext('2d')!; g.scale(STEP, STEP); return [c, g] as const; };
  const [c, g] = canvas(), [c2, n] = canvas();
  g.fillStyle = '#fff'; g.fillRect(0, 0, TW, TH); n.fillStyle = '#000'; n.fillRect(0, 0, TW, TH);
  const m = TW / H.L, my = SIDE / (Math.PI * H.h); // picture dots per metre along and around the hull
  for (const s of [0, 1]) {
    g.save(); g.beginPath(); g.rect(0, s * SIDE, TW, SIDE); g.clip(); g.translate(0, s * SIDE); n.save(); n.translate(0, s * SIDE);
    // x of a distance from the nose, y of a height in hull radii
    const X = (d: number) => (s ? TW - d * m : d * m), Y = (h: number) => (Math.acos(Math.max(-1, Math.min(1, h))) / Math.PI) * SIDE;
    g.fillStyle = a.base; g.fillRect(0, 0, TW, SIDE);
    // the belly colour rises towards the tail
    g.fillStyle = a.belly; g.beginPath(); g.moveTo(X(-1), SIDE + 2); g.lineTo(X(0), Y(-0.9)); g.bezierCurveTo(X(H.L * 0.1), Y(-0.46), X(H.L * 0.5), Y(-0.5), X(H.L * 0.72), Y(-0.36)); g.quadraticCurveTo(X(H.L * 0.9), Y(0.2), X(H.L * 0.97), 0); g.lineTo(X(H.L + 1), 0); g.lineTo(X(H.L + 1), SIDE + 2); g.fill();
    if (id === 'kokis' || a.art === 'sun' || a.art === 'wave') { g.strokeStyle = a.art2; g.lineWidth = 5; g.beginPath(); g.moveTo(X(0), Y(-0.86)); g.bezierCurveTo(X(H.L * 0.1), Y(-0.4), X(H.L * 0.5), Y(-0.43), X(H.L * 0.72), Y(-0.28)); g.quadraticCurveTo(X(H.L * 0.89), Y(0.28), X(H.L * 0.955), 0); g.stroke(); }
    // skin joints, very faint
    g.strokeStyle = 'rgba(60,70,80,0.1)'; g.lineWidth = 1.2;
    for (let d = 4 * P.pilot; d < H.L - 3; d += H.w * 1.6) { g.beginPath(); g.moveTo(X(d), 0); g.lineTo(X(d), SIDE); g.stroke(); }
    // windows
    const [ww, wh] = P.size;
    for (const [d0, d1] of P.win) for (let d = d0; d < d1; d += P.gap) {
      const x = X(d) - (ww * m) / 2, y = Y(P.h) - (wh * my) / 2;
      g.fillStyle = 'rgba(120,130,138,0.5)'; g.beginPath(); g.roundRect(x - 1.5, y - 1.5, ww * m + 3, wh * my + 3, 5); g.fill();
      g.fillStyle = '#151d24'; g.beginPath(); g.roundRect(x, y, ww * m, wh * my, 4); g.fill();
      if ((Math.round(d * 7.3) * 7919) % 10 < 8) { n.fillStyle = '#ffdca6'; n.beginPath(); n.roundRect(x, y, ww * m, wh * my, 4); n.fill(); }
    }
    // doors, with a sill of bare metal
    P.doors.forEach((d, i) => {
      const big = kind !== 'prop', small = kind === 'narrow' && i === 1, w = (small ? 0.55 : 0.95) * m, y0 = Y(small ? 0.42 : big ? 0.6 : 0.62), y1 = Y(small ? -0.04 : -0.24);
      g.strokeStyle = 'rgba(52,60,68,0.75)'; g.lineWidth = 2.2; g.beginPath(); g.roundRect(X(d) - w / 2, y0, w, y1 - y0, 5); g.stroke();
      g.fillStyle = '#151d24'; g.beginPath(); g.roundRect(X(d) - w * 0.16, Y(P.h) - 6, w * 0.32, 11, 3); g.fill();
      if (!small) { g.fillStyle = '#9aa1a6'; g.fillRect(X(d) - w / 2, y1, w, 3); }
    });
    if (s) for (const [d, w] of kind === 'wide' ? [[11.4, 2.7], [46, 2.7]] : kind === 'narrow' ? [[8.6, 1.8], [25, 1.8]] : [[3.1, 1.2]]) { g.strokeStyle = 'rgba(200,205,210,0.45)'; g.lineWidth = 2; g.beginPath(); g.roundRect(X(d) - (w * m) / 2, Y(-0.38), w * m, Y(-0.82) - Y(-0.38), 5); g.stroke(); }
    // the pilots' windows: two in front, two at the side
    const k = P.pilot, deg = (v: number) => (v / 180) * SIDE, poly = (q: [number, number][]) => { g.beginPath(); q.forEach(([d, v], i) => (i ? g.lineTo(X(d * k), deg(v)) : g.moveTo(X(d * k), deg(v)))); g.closePath(); g.fillStyle = '#10171d'; g.fill(); };
    poly([[1.52, 3], [1.4, 42], [1.66, 60], [2.5, 47], [2.52, 3]]); poly([[1.76, 63], [2.6, 50.5], [3.18, 50], [3.0, 73], [2.2, 74]]); poly([[3.3, 50.5], [4.02, 56], [3.86, 73], [3.13, 73]]);
    g.fillStyle = 'rgba(120,150,170,0.35)'; g.beginPath(); g.moveTo(X(1.62 * k), deg(8)); g.lineTo(X(2.3 * k), deg(8)); g.lineTo(X(1.9 * k), deg(30)); g.lineTo(X(1.56 * k), deg(30)); g.fill();
    // the name, large, over the windows
    const T = P.tall * my, size = id === 'kokis' ? T * 1.6 : T; g.textBaseline = 'middle'; g.fillStyle = a.ink; g.textAlign = 'center';
    g.font = `italic 700 ${size}px "Trebuchet MS", "Segoe UI", sans-serif`;
    const tw = g.measureText(a.name).width, half = tw / 2, x = X(P.titles + half / m), y = Y(0.6);
    // (letters are drawn a little wide, as the hull curves away above the windows)
    g.save(); g.translate(x, id === 'kokis' ? Y(0.62) : y); g.scale(m / my > 1.2 ? 1.1 : 1, 1); g.fillText(a.name, 0, 0); g.restore();
    if (a.short) { g.font = `400 ${T * 0.5}px "Trebuchet MS", "Segoe UI", sans-serif`; const q = g.measureText(a.short).width; g.fillText(a.short, X(P.titles + (half * 2 * 1.1 + q / 2 + 14) / m), Y(0.55)); }
    g.font = `600 ${0.42 * my}px "Segoe UI", sans-serif`; g.fillStyle = '#3c454d'; g.fillText(a.reg, X(H.L * 0.815), Y(0.12));
    g.restore(); n.restore();
  }
  // the fin, one face the mirror image of the other
  g.save(); g.translate(0, SIDE * 2); g.beginPath(); g.rect(0, 0, FIN, FIN); g.clip(); art(g, a); g.restore();
  g.save(); g.translate(FIN * 2, SIDE * 2); g.scale(-1, 1); g.beginPath(); g.rect(0, 0, FIN, FIN); g.clip(); art(g, a); g.restore();
  g.strokeStyle = 'rgba(40,48,56,0.35)'; g.lineWidth = 2.5; for (const q of [0.7 * FIN, FIN * 2 - 0.7 * FIN]) { g.beginPath(); g.moveTo(q, SIDE * 2 + 60); g.lineTo(q + (q < FIN ? 40 : -40), SIDE * 2); g.moveTo(q, SIDE * 2 + 60); g.lineTo(q - (q < FIN ? 12 : -12), SIDE * 2 + FIN); g.stroke(); }
  // an engine: its cowling from the top round to the bottom
  g.fillStyle = a.engine; g.fillRect(FIN * 2, SIDE * 2, 520, 132);
  g.strokeStyle = 'rgba(30,36,42,0.35)'; g.lineWidth = 2; for (const y of [30, 74]) { g.beginPath(); g.moveTo(FIN * 2, SIDE * 2 + y); g.lineTo(FIN * 2 + 520, SIDE * 2 + y); g.stroke(); }
  const make = (q: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(q); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.onUpdate = () => { q.width = q.height = 0; t.onUpdate = null; }; return t; };
  const out = { map: make(c), glow: make(c2) };
  pictures.set(key, out);
  return out;
}

/** how brightly the cabins shine, set with the time of day */
const lit: THREE.MeshStandardMaterial[] = [];
/** how dark it is outside, for the landing lights */
export let dusk = 0;
export function setCabinLight(night: number) { dusk = night; for (const m of lit) m.emissiveIntensity = night * 1.1; }
const red = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.2, 0.15) }), green = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 2.6, 0.5) }), white = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 5, 5) });

export function airliner(kind: 'wide' | 'narrow' | 'prop', id: AirlineId): Airframe {
  let s = shapes.get(kind);
  if (!s) shapes.set(kind, (s = kind === 'prop' ? propShape() : jetShape(kind)));
  const pic = picture(kind, id), paint = new THREE.MeshStandardMaterial({ map: pic.map, vertexColors: true, roughness: 0.34, metalness: 0.08, emissive: 0xffffff, emissiveMap: pic.glow, emissiveIntensity: 0, side: THREE.DoubleSide });
  lit.push(paint);
  const group = new THREE.Group(), mesh = new THREE.Mesh(s.body, paint), gear = new THREE.Mesh(s.gear, paint);
  mesh.castShadow = mesh.receiveShadow = gear.castShadow = true;
  group.add(mesh, gear);
  const f: Airframe = { group, spinners: [], discs: [], blades: [], flame: null, paint, probes: s.probes, size: s.size, gear, strobes: [] };
  const k = kind === 'wide' ? 0.16 : 0.11, dot = new THREE.SphereGeometry(k, 8, 6), put = (at: V3, m: THREE.Material) => { const l = new THREE.Mesh(dot, m); l.position.set(...at); group.add(l); return l; };
  put(s.glow[0], red); put(s.glow[1], green); put(s.tail, white);
  f.strobes!.push(put([s.glow[0][0], s.glow[0][1], s.glow[0][2] - 0.6], white), put([s.glow[1][0], s.glow[1][1], s.glow[1][2] - 0.6], white), put([0, s.back, 2], red));
  f.glare = glareOf(0, s.probes[0][1] - 1.5, s.probes[0][2] + 1, s.size * 0.6);
  group.add(f.glare);
  for (const p of s.props ?? []) rotor(f, p, 'z', 6, 1.95, 0.3, 1.7, 0x25282b);
  return f;
}

/** a ten-seat aeroplane with one turboprop engine */
export function commuter(main: number, stripe: number): Airframe {
  const b = new Body();
  b.loft([[4.9, 1.62, 0.2, 0.2], [4.6, 1.62, 0.42, 0.4], [3.6, 1.62, 0.6, 0.56, 2.5], [2.6, 1.7, 0.74, 0.7, 2.8], [1.9, 1.86, 0.8, 0.88, 2.9], [0.4, 1.9, 0.81, 0.92, 3], [-2.6, 1.88, 0.78, 0.88, 2.9], [-4.6, 1.98, 0.5, 0.6, 2.4], [-6.8, 2.14, 0.2, 0.3], [-7.6, 2.2, 0.04, 0.12]],
    (z, y, a) => {
      const top = Math.min(a, 6.283 - a);
      if (z < 2.62 && z > 1.78 && y > 2.06 && top < 1.3 && top > 0.04) return null;
      if (top > 0.5 && top < 1.55 && y > 1.96 && y < 2.46) { if (z < 1.6 && z > 0.8) return null; if (z < 0.5 && z > -3.4 && (((z % 0.78) + 0.78) % 0.78) < 0.52) return null; }
      const s = 1.5 + Math.max(0, -z - 2) * 0.16;
      return y < s - 0.12 ? stripe : y < s && y > s - 0.07 ? 0xf2b63c : main;
    }, 120, 40);
  b.loft([[2.6, 0.86, 0.1, 0.05], [2, 0.8, 0.52, 0.24, 3], [-1.8, 0.8, 0.52, 0.24, 3], [-2.8, 0.92, 0.2, 0.08]], () => stripe, 20, 20); // baggage under the floor
  for (const s of [1, -1]) {
    b.wing([s * 0.4, 2.78, 1.4, 1.98, 0.28], [s * 3.6, 2.94, 1.35, 1.9, 0.25], main); b.wing([s * 3.6, 2.94, 1.35, 1.9, 0.25], [s * 7.9, 3.2, 1.05, 1.15, 0.14], main, stripe);
    b.tube([[s * 0.74, 1.1, 0.7], [s * 3.6, 2.84, 0.65]], 0.07, main, false);
    b.wing([s * 0.1, 2.3, -6, 1.35, 0.13], [s * 3, 2.3, -6.4, 0.85, 0.08], main, stripe);
    b.tube([[s * 0.6, 1.1, -0.1], [s * 1.3, 0.62, -0.1], [s * 1.68, 0.36, -0.1]], 0.075, 0xd8dadb); b.wheel(s * 1.76, -0.1, 0.36, 0.24);
    b.box(0.03, 1.25, 0.03, s * 0.8, 1.9, -3.55, 0x5c6468);
    b.tube([[s * 0.5, 1.42, 3.9], [s * 0.68, 1.2, 3.2]], 0.09, 0x55504a, false);
  }
  b.wing([0, 2.3, -5.3, 2.1, 0.16], [0, 4.55, -6.6, 1, 0.09], stripe, main);
  b.tube([[0, 1.2, 3.5], [0, 0.32, 3.7]], 0.06, 0xb8bcc0, false); b.wheel(0, 3.72, 0.3, 0.18);
  b.add(new THREE.SphereGeometry(0.22, 18, 12).scale(1, 1, 1.6).translate(0, 1.62, 5.02), 0xd4d8db);
  b.box(0.42, 0.14, 0.06, 0, 1.36, 4.88, 0x16181a);
  b.tube([[7.2, 3.1, 1.2], [7.2, 3.1, 1.9]], 0.02, 0x9aa0a5, false);
  const f = assemble(b, [[7.9, 3.22, 0.7], [-7.9, 3.22, 0.7]]);
  rotor(f, [0, 1.62, 5.12], 'z', 3, 1.3, 0.24, 2.2, 0x2a2c2e);
  f.probes = [[0, 1.6, 5.2], [7.9, 3.2, 0.4], [-7.9, 3.2, 0.4], [0, 4.4, -7], [0, 0.9, 0]];
  f.size = 6.4;
  fitOut(f, [[7.92, 3.24, 0.4], [-7.92, 3.24, 0.4]], [0, 4.66, -7.1], [0, 1.3, 5.3], { text: '4R-CIA', a: [0.6, -4.3], b: [0.36, -5.7], y: 2.02, h: 0.36, ink: '#1a2430' });
  return f;
}

/** where one gets in: the first door on the left, in the aircraft's own space */
export const doorOf = (k: LinerKind): V3 => (k === 'commuter' ? [0.8, 1.2, 1.2] : (shapes.get(k)?.door ?? (k === 'wide' ? [2.8, 4.4, 23.6] : k === 'narrow' ? [2.0, 3.4, 12.6] : [1.45, 1.6, -7.4])));
export const noseOf = (k: LinerKind) => (k === 'commuter' ? 5.2 : HULLS[k].nose);
