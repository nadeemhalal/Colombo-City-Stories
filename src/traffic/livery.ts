import * as THREE from 'three';

// Police and ambulance colours, laid over the ordinary car, SUV and van: the paint is cut along straight
// lines and recoloured, letters are laid on the doors, and a light bar goes on the roof.

type Part = THREE.BufferGeometry;
type P2 = [number, number];
type Cut = { axis: 1 | 2; at: number };

export const POLICE_BLUE = 0x17337f, JEEP_BLUE = 0x141f45, GREEN = 0x0c8a45, ORANGE = 0xd8431f;
const WHITE = 0xf3f4f2, DARK = 0x1c1e22;

/** where the lamps are on each kind's roof: height, distance forward, how far apart (left red, right blue; or both blue) */
export interface Bar { y: number; z: number; w: number; left: number; right: number }
export const BARS: Record<string, Bar> = {};

/** letters as thick strokes on a grid 4 wide and 6 high; `true` closes the stroke */
const LETTERS: Record<string, [number, ...[P2[], boolean?][]]> = {
  P: [4, [[[0, 0], [0, 6], [3.1, 6], [4, 5.1], [4, 3.5], [3.1, 2.6], [0, 2.6]]]],
  O: [4, [[[1, 0], [3, 0], [4, 1], [4, 5], [3, 6], [1, 6], [0, 5], [0, 1]], true]],
  L: [3.4, [[[0, 6], [0, 0], [3.6, 0]]]],
  I: [0, [[[0, 0], [0, 6]]]],
  C: [4, [[[4, 1.4], [4, 1], [3, 0], [1, 0], [0, 1], [0, 5], [1, 6], [3, 6], [4, 5], [4, 4.6]]]],
  E: [3.6, [[[3.7, 0], [0, 0], [0, 6], [3.7, 6]]], [[[0, 3], [3.2, 3]]]],
  A: [4.4, [[[0, 0], [2.2, 6], [4.4, 0]]], [[[0.8, 1.9], [3.6, 1.9]]]],
  M: [5, [[[0, 0], [0, 6], [2.5, 1.8], [5, 6], [5, 0]]]],
  B: [4, [[[0, 0], [3.1, 0], [4, 0.8], [4, 2.3], [3.1, 3.1], [3.7, 3.9], [3.7, 5.2], [2.9, 6], [0, 6]], true], [[[0, 3.1], [3.1, 3.1]]]],
  U: [4, [[[0, 6], [0, 1], [1, 0], [3, 0], [4, 1], [4, 6]]]],
  N: [4, [[[0, 0], [0, 6], [4, 0], [4, 6]]]],
  1: [1.4, [[[0, 4.7], [1.4, 6], [1.4, 0]]]],
  9: [4, [[[0.7, 0], [3, 0], [4, 1], [4, 5], [3, 6], [1, 6], [0, 5], [0, 3.6], [1, 2.7], [4, 2.7]]]],
  0: [4, [[[1, 0], [3, 0], [4, 1], [4, 5], [3, 6], [1, 6], [0, 5], [0, 1]], true]],
};
/** triangles of a word, `h` high, centred on 0, reading along +u */
function word(text: string, h: number, thick = 1.25): number[] {
  const out: number[] = [], k = h / (6 + thick), t = thick / 2;
  let width = -1.3;
  for (const c of text) width += LETTERS[c][0] + thick + 1.3 - 0.35;
  let x = -width / 2 + t;
  for (const c of text) {
    const [w, ...strokes] = LETTERS[c];
    for (const [pts, closed] of strokes) {
      const n = pts.length, edge = (i: number): P2 => {
        const a = pts[(i + n) % n], b = pts[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      };
      // both sides of the stroke at every corner
      const side = pts.map((p, i): [P2, P2] => {
        const first = !closed && i === 0, last = !closed && i === n - 1, d0 = first ? edge(0) : edge(i - 1), d1 = last ? edge(n - 2) : edge(i);
        const mx = -(d0[1] + d1[1]), my = d0[0] + d1[0], l = Math.hypot(mx, my) || 1, m = Math.min(1.9, 1 / Math.max(0.3, (mx / l) * -d0[1] + (my / l) * d0[0]));
        const e = first ? -t : last ? t : 0, px = p[0] + d0[0] * e * 0.98, py = p[1] + d0[1] * e * 0.98;
        return [[px + (mx / l) * t * m, py + (my / l) * t * m], [px - (mx / l) * t * m, py - (my / l) * t * m]];
      });
      for (let i = 0; i < (closed ? n : n - 1); i++) {
        const [a, b] = side[i], [c2, d] = side[(i + 1) % n], q = (p: P2) => [(x + p[0]) * k, (p[1] - 3) * k];
        out.push(...q(b), ...q(d), ...q(c2), ...q(b), ...q(c2), ...q(a));
      }
    }
    x += w + thick + 0.95;
  }
  return out;
}

interface Look {
  /** where the paint is cut, and what colour a piece of it becomes (null: stays) */
  cuts: Cut[]; paint(x: number, y: number, z: number, nx: number, ny: number, nz: number): number | null;
  /** words on both sides: text, height, colour, middle (y, z); `front`: on the bonnet or above the windscreen instead */
  words: { t: string; h: number; c: number; y: number; z: number }[];
  bar: { z: number; w: number; left: number; right: number };
  /** a raised roof: from z0 to z1, h high */
  loft?: { z0: number; z1: number; h: number; w: number; c: number; nose: number };
}
const RED = 0xe01818, BLUE = 0x1c48e8;
const LOOKS: Record<string, Look> = {
  policecar: { cuts: [], paint: () => WHITE, words: [{ t: 'POLICE', h: 0.27, c: POLICE_BLUE, y: 0.71, z: -0.02 }], bar: { z: -0.12, w: 1.08, left: RED, right: BLUE } },
  policejeep: { cuts: [], paint: () => JEEP_BLUE, words: [{ t: 'POLICE', h: 0.2, c: WHITE, y: 0.98, z: 0.1 }], bar: { z: 0.35, w: 1.1, left: RED, right: BLUE } },
  ambulance: {
    // green sweeping down from the bonnet along the sills, and round the back
    cuts: [{ axis: 2, at: 1.42 }, { axis: 2, at: -2.02 }, { axis: 1, at: 0.7 }, { axis: 1, at: 0.76 }, { axis: 1, at: 1.98 }],
    paint: (_x, y, z) => (z > 1.42 && y < 1.98 ? GREEN : y < 0.7 ? GREEN : y < 0.76 ? 0x3a3f9a : z < -2.02 && y < 1.98 ? GREEN : WHITE),
    words: [{ t: 'AMBULANCE', h: 0.21, c: ORANGE, y: 0.95, z: -0.55 }, { t: '1990', h: 0.24, c: 0xf4f6f5, y: 1.5, z: -1.5 }],
    bar: { z: 0.9, w: 1.05, left: BLUE, right: BLUE }, loft: { z0: -2.1, z1: 1.0, h: 0.34, w: 1.42, c: WHITE, nose: 0.42 },
  },
};

/** the ordinary shape in a service's colours; `g` is left as it was */
export function livery(name: string, src: Part): Part {
  const L = LOOKS[name], g = src.index ? src.toNonIndexed() : src.clone(), names = Object.keys(g.attributes);
  const size = Object.fromEntries(names.map((n) => [n, g.attributes[n].itemSize])), from = Object.fromEntries(names.map((n) => [n, g.attributes[n]]));
  const out: Record<string, number[]> = Object.fromEntries(names.map((n) => [n, []]));
  type V = Record<string, number[]>;
  const vert = (i: number): V => Object.fromEntries(names.map((n) => [n, Array.from({ length: size[n] }, (_, k) => from[n].getComponent(i, k))]));
  const mix = (a: V, b: V, t: number): V => Object.fromEntries(names.map((n) => [n, a[n].map((v, k) => v + (b[n][k] - v) * t)]));
  const col = new THREE.Color(), rgb = (hex: number) => { col.setHex(hex); return [col.r, col.g, col.b]; };
  const N = from.position.count;
  for (let i = 0; i < N; i += 3) {
    let polys: V[][] = [[vert(i), vert(i + 1), vert(i + 2)]];
    const paint = polys[0].every((v) => v.color[0] + v.color[1] + v.color[2] > 2.99);
    if (paint) for (const c of L.cuts) {
      const next: V[][] = [];
      for (const p of polys) for (const s of [1, -1]) {
        const keep: V[] = [];
        p.forEach((a, k) => {
          const b = p[(k + 1) % p.length], da = (a.position[c.axis] - c.at) * s, db = (b.position[c.axis] - c.at) * s;
          if (da >= 0) keep.push(a);
          if ((da > 1e-6 && db < -1e-6) || (da < -1e-6 && db > 1e-6)) keep.push(mix(a, b, da / (da - db)));
        });
        if (keep.length > 2 && keep.some((v) => (v.position[c.axis] - c.at) * s > 1e-6)) next.push(keep);
      }
      polys = next;
    }
    for (const p of polys) {
      let hex: number | null = null;
      if (paint) {
        const m = [0, 1, 2].map((k) => p.reduce((q, v) => q + v.position[k], 0) / p.length), n = p[0].normal;
        hex = L.paint(m[0], m[1], m[2], n[0], n[1], n[2]);
      }
      for (let k = 1; k + 1 < p.length; k++) for (const v of [p[0], p[k], p[k + 1]]) for (const n of names) out[n].push(...(n === 'color' && hex !== null ? rgb(hex) : v[n]));
    }
  }
  const pos = from.position;
  /** the outermost point of the side at (y, z), or the top at (x, z) */
  const probe = (axis: 0 | 1, u: number, z: number): number => {
    let best = -Infinity;
    const o = axis === 0 ? 1 : 0;
    for (let i = 0; i < N; i += 3) {
      const au = pos.getComponent(i, o) - u, av = pos.getZ(i) - z, bu = pos.getComponent(i + 1, o) - u, bv = pos.getZ(i + 1) - z, cu = pos.getComponent(i + 2, o) - u, cv = pos.getZ(i + 2) - z;
      const a = bu * cv - bv * cu, b = cu * av - cv * au, c = au * bv - av * bu, s = a + b + c;
      if (Math.abs(s) < 1e-9 || (a < 0 || b < 0 || c < 0) && (a > 0 || b > 0 || c > 0)) continue;
      best = Math.max(best, (a * pos.getComponent(i, axis) + b * pos.getComponent(i + 1, axis) + c * pos.getComponent(i + 2, axis)) / s);
    }
    return best;
  };
  const tri = (p: number[][], n: number[], hex: number, surf: number[]) => {
    const c = rgb(hex);
    for (const q of p) for (const a of names) out[a].push(...(a === 'position' ? q : a === 'normal' ? n : a === 'color' ? c : a === 'aSurf' ? surf : Array(size[a]).fill(0)));
  };
  for (const w of L.words) {
    const flat = word(w.t, w.h), half = flat.reduce((m, v, i) => (i % 2 ? m : Math.max(m, Math.abs(v))), 0);
    // the side of the body under the word: read at a few places, and in between
    const at = [-1, 0, 1].map((a) => [-1, 0, 1].map((b) => probe(0, w.y + (b * w.h) / 2, w.z + a * half * 0.9)));
    const mid = at[1][1];
    const lie = (y: number, z: number) => {
      const a = Math.min(1.999, Math.max(0, (z - w.z) / (half * 0.9) + 1)), b = Math.min(1.999, Math.max(0, (y - w.y) / (w.h / 2) + 1)), i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j;
      const f = (q: number) => (Math.abs(q - mid) < 0.12 ? q : mid);
      return (f(at[i][j]) * (1 - u) + f(at[i + 1][j]) * u) * (1 - v) + (f(at[i][j + 1]) * (1 - u) + f(at[i + 1][j + 1]) * u) * v + 0.014;
    };
    for (const s of [1, -1]) for (let i = 0; i < flat.length; i += 6) {
      // read from outside: along -z on the left side (+x), along +z on the right
      const p = [0, 2, 4].map((k) => { const z = w.z - s * flat[i + k], y = w.y + flat[i + k + 1]; return [s * lie(y, z), y, z]; });
      const [a, b, c] = p, nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
      tri(nx * s > 0 ? p : [a, c, b], [s, 0, 0], w.c, [0, -0.1, 0]);
    }
  }
  const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, hex: number, surf = [0, -0.2, 0], slope = 0) => {
    const v = (x: number, y: number, z: number) => [x ? x1 : x0, y ? y1 : y0, z ? z1 - (y ? slope : 0) : z0];
    const f = (n: number[], ...q: number[][]) => { tri([q[0], q[1], q[2]], n, hex, surf); tri([q[0], q[2], q[3]], n, hex, surf); };
    f([0, 0, 1], v(0, 0, 1), v(1, 0, 1), v(1, 1, 1), v(0, 1, 1)); f([0, 0, -1], v(1, 0, 0), v(0, 0, 0), v(0, 1, 0), v(1, 1, 0));
    f([1, 0, 0], v(1, 0, 1), v(1, 0, 0), v(1, 1, 0), v(1, 1, 1)); f([-1, 0, 0], v(0, 0, 0), v(0, 0, 1), v(0, 1, 1), v(0, 1, 0));
    f([0, 1, 0], v(0, 1, 1), v(1, 1, 1), v(1, 1, 0), v(0, 1, 0));
  };
  let top = Math.max(probe(1, 0, L.bar.z), probe(1, 0.3, L.bar.z)), bz = L.bar.z;
  if (L.loft) {
    const { z0, z1, h, w, c, nose } = L.loft, y = Math.min(probe(1, w / 2 - 0.02, (z0 + z1) / 2), probe(1, 0, z1 - 0.1));
    box(-w / 2, w / 2, y - 0.06, y + h, z0, z1, c, [0, -0.2, 0], nose);
    box(-w / 2 - 0.006, w / 2 + 0.006, y + h * 0.35, y + h * 0.62, z0 + 0.12, z1 - nose, GREEN);
    top = y + h; bz = z1 - nose - 0.22;
  }
  const { w, left, right } = L.bar;
  box(-w / 2, w / 2, top, top + 0.035, bz - 0.13, bz + 0.13, DARK);
  box(0.09, w / 2 - 0.02, top + 0.035, top + 0.13, bz - 0.11, bz + 0.11, left, [0, -0.35, 0]);
  box(-w / 2 + 0.02, -0.09, top + 0.035, top + 0.13, bz - 0.11, bz + 0.11, right, [0, -0.35, 0]);
  box(-0.09, 0.09, top + 0.035, top + 0.12, bz - 0.09, bz + 0.09, 0xd8dade);
  BARS[name] = { y: top + 0.085, z: bz, w: w * 0.27, left, right };
  const made = new THREE.BufferGeometry();
  made.userData = src.userData;
  for (const n of names) made.setAttribute(n, new THREE.BufferAttribute(new Float32Array(out[n]), size[n]));
  made.computeBoundingSphere();
  return made;
}
