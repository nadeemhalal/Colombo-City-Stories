import type { CityData, Flat, Road } from '../types';
import type { Decks } from './decks';
import { type MeshBuilder, disc } from './geom';
import { PAVEMENTS } from './landmask';

// Draws the streets as one connected surface. Pieces of the map that carry straight on are joined into one long
// carriageway whose width changes gently, corners between streets are rounded, and kerbs and paint stop wherever
// another street's asphalt begins.

const TARMAC = 0.07, PAINT = 0.085, KERB = 0.13;
const MOTORWAY = 0, SECONDARY = 3, RESIDENTIAL = 5, SERVICE = 6;
const CELL = 24;

interface Way { r: Road; p: Flat; half: number }
interface End { w: number; e: 0 | 1 }
/** a run of streets that carry on into each other */
interface Chain {
  x: number[]; z: number[]; h: number[]; s: number[];
  /** the piece of the map each stretch comes from */
  way: number[];
  nx: number[]; nz: number[];
  closed: boolean;
}
/** convex piece of asphalt: a x + b z <= c on every side */
interface Slab { chain: number; seg: number; service: boolean; a: number[]; b: number[]; c: number[]; x0: number; x1: number; z0: number; z1: number; /** the last search it was met in */ met: number }
interface Arm { ux: number; uz: number; half: number; len: number; r: Road }
type Gap = [number, number];

export interface Paint { pave: MeshBuilder; asphalt: MeshBuilder; kerbs: MeshBuilder; marks: MeshBuilder }

export function layStreets(city: CityData, decks: Decks | null, out: Paint) {
  const key = (x: number, z: number) => Math.round(x * 10 + 200000) * 1000000 + Math.round(z * 10 + 200000);
  const ways: Way[] = [];
  for (const r of city.roads) {
    if (r.up || r.t > SERVICE) continue;
    const p: Flat = [];
    for (let i = 0; i < r.p.length; i += 2) if (!p.length || Math.hypot(r.p[i] - p[p.length - 2], r.p[i + 1] - p[p.length - 1]) > 0.05) p.push(r.p[i], r.p[i + 1]);
    if (p.length >= 4) ways.push({ r, p, half: r.w / 2 });
  }

  // ---------------------------------------------------------------- what meets where
  const ends = new Map<number, End[]>(), arms = new Map<number, Arm[]>();
  const arm = (k: number, a: Arm) => { const l = arms.get(k); if (l) l.push(a); else arms.set(k, [a]); };
  ways.forEach((w, id) => {
    const p = w.p, n = p.length;
    for (let i = 0; i < n; i += 2) {
      const k = key(p[i], p[i + 1]);
      if (i === 0 || i === n - 2) { const e: End = { w: id, e: i === 0 ? 0 : 1 }, l = ends.get(k); if (l) l.push(e); else ends.set(k, [e]); }
      for (const j of [i - 2, i + 2]) if (j >= 0 && j < n) {
        const dx = p[j] - p[i], dz = p[j + 1] - p[i + 1], len = Math.hypot(dx, dz);
        arm(k, { ux: dx / len, uz: dz / len, half: w.half, len, r: w.r });
      }
    }
  });
  const leaving = (e: End) => {
    const p = ways[e.w].p, n = p.length, a = e.e ? n - 2 : 0, b = e.e ? n - 4 : 2, dx = p[b] - p[a], dz = p[b + 1] - p[a + 1], l = Math.hypot(dx, dz);
    return [dx / l, dz / l];
  };
  const kind = (r: Road) => (r.t === MOTORWAY ? 0 : r.t === SERVICE ? 2 : 1);
  // each end carries on into the straightest road of its own kind
  const link = new Map<number, End>();
  for (const [k, l] of ends) {
    if (l.length < 2) continue;
    const plain = arms.get(k)!.length === 2, pairs: { a: End; b: End; v: number }[] = [];
    for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
      const A = ways[l[i].w].r, B = ways[l[j].w].r;
      if (kind(A) !== kind(B)) continue;
      const u = leaving(l[i]), v = leaving(l[j]), straight = -(u[0] * v[0] + u[1] * v[1]);
      if (straight < (plain ? -0.1 : 0.72)) continue;
      pairs.push({ a: l[i], b: l[j], v: straight - Math.abs(A.t - B.t) * 0.08 - (!A.o !== !B.o ? 0.1 : 0) - Math.abs(A.w - B.w) * 0.01 });
    }
    const used = new Set<End>();
    for (const q of pairs.sort((a, b) => b.v - a.v)) if (!used.has(q.a) && !used.has(q.b)) { used.add(q.a); used.add(q.b); link.set(q.a.w * 2 + q.a.e, q.b); link.set(q.b.w * 2 + q.b.e, q.a); }
  }

  // ---------------------------------------------------------------- the long carriageways
  const chains: Chain[] = [], done = new Uint8Array(ways.length);
  /** half the width where a street meets the next one: the narrower of the two */
  const meet = (w: number, e: 0 | 1) => { const o = link.get(w * 2 + e); return o ? Math.min(ways[w].half, ways[o.w].half) : ways[w].half; };
  for (let first = 0; first < ways.length; first++) {
    if (done[first]) continue;
    // back to where the run begins
    let w = first, e: 0 | 1 = 0, closed = false;
    for (let o = link.get(w * 2 + e); o; o = link.get(w * 2 + e)) {
      w = o.w; e = o.e ? 0 : 1;
      if (w === first) { closed = true; break; }
    }
    const c: Chain = { x: [], z: [], h: [], s: [], way: [], nx: [], nz: [], closed };
    // `e` is the end it starts from
    for (;;) {
      done[w] = 1;
      const W = ways[w], n = W.p.length / 2, pts: { x: number; z: number; s: number }[] = [];
      for (let i = 0, s = 0; i < n; i++) {
        const q = e ? n - 1 - i : i;
        if (i) s += Math.hypot(W.p[q * 2] - pts[pts.length - 1].x, W.p[q * 2 + 1] - pts[pts.length - 1].z);
        pts.push({ x: W.p[q * 2], z: W.p[q * 2 + 1], s });
      }
      const L = pts[n - 1].s, far = (e ? 0 : 1) as 0 | 1, h0 = meet(w, e), h1 = meet(w, far);
      const t0 = Math.min(L * 0.45, Math.max(4, (W.half - h0) * 10)), t1 = Math.min(L * 0.45, Math.max(4, (W.half - h1) * 10));
      const at = (s: number) => Math.min(h0 + (W.half - h0) * Math.min(1, s / t0), h1 + (W.half - h1) * Math.min(1, (L - s) / t1));
      const cut = [...(h0 < W.half ? [t0] : []), ...(h1 < W.half ? [L - t1] : [])];
      for (let i = 0; i + 1 < n; i++) for (const s of cut) if (s > pts[i].s + 0.5 && s < pts[i + 1].s - 0.5) {
        const f = (s - pts[i].s) / (pts[i + 1].s - pts[i].s);
        pts.splice(i + 1, 0, { x: pts[i].x + (pts[i + 1].x - pts[i].x) * f, z: pts[i].z + (pts[i + 1].z - pts[i].z) * f, s });
        break;
      }
      pts.forEach((q, i) => {
        if (i === 0 && c.x.length) return;
        if (c.x.length) { c.way.push(w); c.s.push(c.s[c.s.length - 1] + Math.hypot(q.x - c.x[c.x.length - 1], q.z - c.z[c.z.length - 1])); } else c.s.push(0);
        c.x.push(q.x); c.z.push(q.z); c.h.push(at(q.s));
      });
      const o = link.get(w * 2 + far);
      if (!o || done[o.w]) break;
      w = o.w; e = o.e;
    }
    // sideways at each point, to the left of travel, stretched so that the edges stay parallel round a bend
    const n = c.x.length, seg = (i: number) => { const dx = c.x[i + 1] - c.x[i], dz = c.z[i + 1] - c.z[i], l = Math.hypot(dx, dz) || 1; return [dz / l, -dx / l]; };
    for (let i = 0; i < n; i++) {
      const a = i > 0 ? seg(i - 1) : closed ? seg(n - 2) : seg(0), b = i < n - 1 ? seg(i) : closed ? seg(0) : seg(n - 2);
      let x = a[0] + b[0], z = a[1] + b[1];
      const l = Math.hypot(x, z);
      if (l < 0.05) { x = b[0]; z = b[1]; } else { x /= l; z /= l; const m = Math.min(2, 1 / Math.max(0.3, x * b[0] + z * b[1])); x *= m; z *= m; }
      c.nx.push(x); c.nz.push(z);
    }
    chains.push(c);
  }

  // ---------------------------------------------------------------- all the asphalt, by place
  const grid = new Map<number, Slab[]>();
  const slab = (pts: Flat, chain: number, seg: number, service: boolean) => {
    const n = pts.length / 2, q: Slab = { chain, seg, service, a: [], b: [], c: [], x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity, met: 0 };
    let mx = 0, mz = 0;
    for (let i = 0; i < n; i++) { const x = pts[i * 2], z = pts[i * 2 + 1]; mx += x / n; mz += z / n; q.x0 = Math.min(q.x0, x); q.x1 = Math.max(q.x1, x); q.z0 = Math.min(q.z0, z); q.z1 = Math.max(q.z1, z); }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, x = pts[i * 2], z = pts[i * 2 + 1], dx = pts[j * 2] - x, dz = pts[j * 2 + 1] - z, l = Math.hypot(dx, dz);
      if (l < 1e-4) continue;
      let a = dz / l, b = -dx / l, c = a * x + b * z;
      if (a * mx + b * mz > c) { a = -a; b = -b; c = -c; }
      q.a.push(a); q.b.push(b); q.c.push(c);
    }
    for (let x = Math.floor(q.x0 / CELL); x <= Math.floor(q.x1 / CELL); x++) for (let z = Math.floor(q.z0 / CELL); z <= Math.floor(q.z1 / CELL); z++) {
      const k = (x + 5000) * 10000 + z + 5000, l = grid.get(k);
      if (l) l.push(q); else grid.set(k, [q]);
    }
  };
  const round = (x: number, z: number, r: number, chain: number, seg: number, service: boolean) => {
    const p: Flat = [];
    for (let i = 0; i < 10; i++) p.push(x + Math.cos((i / 10) * Math.PI * 2) * r, z + Math.sin((i / 10) * Math.PI * 2) * r);
    slab(p, chain, seg, service);
  };
  const { pave, asphalt, kerbs, marks } = out;
  chains.forEach((c, id) => {
    const r = ways[c.way[0]].r, service = r.t === SERVICE, n = c.x.length, side = r.t === MOTORWAY || service ? 0 : PAVEMENTS / 2;
    const strip = (mb: MeshBuilder, extra: number, y: number) => {
      const v: number[] = [];
      for (let i = 0; i < n; i++) for (const k of [1, -1]) v.push(mb.vert(c.x[i] + c.nx[i] * (c.h[i] + extra) * k, y, c.z[i] + c.nz[i] * (c.h[i] + extra) * k));
      for (let i = 0; i + 1 < n; i++) { mb.triFacing(v[i * 2], v[i * 2 + 1], v[i * 2 + 2], 0, 1, 0); mb.triFacing(v[i * 2 + 1], v[i * 2 + 3], v[i * 2 + 2], 0, 1, 0); }
    };
    if (side) strip(pave, side, 0.04);
    strip(asphalt, 0, TARMAC);
    for (let i = 0; i + 1 < n; i++) slab([
      c.x[i] + c.nx[i] * c.h[i], c.z[i] + c.nz[i] * c.h[i], c.x[i + 1] + c.nx[i + 1] * c.h[i + 1], c.z[i + 1] + c.nz[i + 1] * c.h[i + 1],
      c.x[i + 1] - c.nx[i + 1] * c.h[i + 1], c.z[i + 1] - c.nz[i + 1] * c.h[i + 1], c.x[i] - c.nx[i] * c.h[i], c.z[i] - c.nz[i] * c.h[i],
    ], id, i, service);
    // its two ends are round, but never stick out through the far side of the street it runs into
    if (!c.closed) for (const i of [0, n - 1]) {
      const other = arms.get(key(c.x[i], c.z[i]))?.filter((a) => a.r !== ways[c.way[i ? n - 2 : 0]].r) ?? [];
      const q = other.length ? Math.min(c.h[i], Math.max(...other.map((a) => a.half))) : c.h[i];
      if (side) disc(pave, c.x[i], c.z[i], q + side, 0.04);
      disc(asphalt, c.x[i], c.z[i], q, TARMAC);
      round(c.x[i], c.z[i], q, id, i ? n - 2 : 0, service);
    }
  });
  // the round ends of lanes, and the feet of the ramps, which are part of the street until they climb
  const stops = city.ends ?? [];
  for (let i = 0; i < stops.length; i += 3) {
    const r = stops[i + 2] / 2 + 0.9;
    disc(pave, stops[i], stops[i + 1], r + 1.3, 0.04, 20); disc(asphalt, stops[i], stops[i + 1], r, 0.0705, 20);
    round(stops[i], stops[i + 1], r, -1, 0, false);
  }
  for (const l of decks?.lines ?? []) if (l.road) for (let i = 0; i + 1 < l.x.length; i++) {
    if (Math.max(l.y[i], l.y[i + 1]) > 0.3) continue;
    const dx = l.x[i + 1] - l.x[i], dz = l.z[i + 1] - l.z[i], d = Math.hypot(dx, dz) || 1, sx = (dz / d) * l.half, sz = (-dx / d) * l.half;
    slab([l.x[i] + sx, l.z[i] + sz, l.x[i + 1] + sx, l.z[i + 1] + sz, l.x[i + 1] - sx, l.z[i + 1] - sz, l.x[i] - sx, l.z[i] - sz], -1, 0, false);
  }

  // ---------------------------------------------------------------- rounded corners
  const corner = (x: number, z: number, A: Arm, B: Arm) => {
    // from A round to B, anticlockwise as seen from above; the corner lies between A's near edge and B's
    const cos = A.ux * B.ux + A.uz * B.uz, sin = A.ux * -B.uz + A.uz * B.ux;
    if (sin < 0.35 || cos > 0.82) return;
    // where the two kerb lines meet, measured along each street
    const a = (B.half + A.half * cos) / sin, b = (A.half + B.half * cos) / sin, tan = Math.sqrt((1 - cos) / (1 + cos));
    let R = Math.min(A.r.t <= SECONDARY && B.r.t <= SECONDARY ? 4.5 : 3, 3.6 / Math.max(0.35, 1 / Math.sin(Math.atan(tan)) - 1) / 1.6);
    R = Math.min(R, (A.len * 0.9 - a) * tan, (B.len * 0.9 - b) * tan);
    if (R < 0.8) return;
    const T = R / tan, lx = A.uz, lz = -A.ux;
    const px = x + A.ux * a + lx * A.half, pz = z + A.uz * a + lz * A.half;
    const ax = px + A.ux * T, az = pz + A.uz * T, bx = px + B.ux * T, bz = pz + B.uz * T, ox = ax + lx * R, oz = az + lz * R;
    const N = 5, arc: Flat = [];
    const a0 = Math.atan2(az - oz, ax - ox);
    let da = Math.atan2(bz - oz, bx - ox) - a0;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    for (let i = 0; i <= N; i++) { const q = a0 + (da * i) / N; arc.push(Math.cos(q), Math.sin(q)); }
    const base = asphalt.vert(px - (A.ux + B.ux) * 0.4, TARMAC, pz - (A.uz + B.uz) * 0.4), v: number[] = [], k: number[] = [];
    for (let i = 0; i <= N; i++) {
      v.push(asphalt.vert(ox + arc[i * 2] * R, TARMAC, oz + arc[i * 2 + 1] * R));
      for (const q of [R, R - 0.22]) k.push(kerbs.vert(ox + arc[i * 2] * q, KERB, oz + arc[i * 2 + 1] * q));
    }
    for (let i = 0; i < N; i++) {
      asphalt.triFacing(base, v[i], v[i + 1], 0, 1, 0);
      kerbs.triFacing(k[i * 2], k[i * 2 + 1], k[i * 2 + 2], 0, 1, 0); kerbs.triFacing(k[i * 2 + 1], k[i * 2 + 3], k[i * 2 + 2], 0, 1, 0);
    }
    slab([px - (A.ux + B.ux) * 0.4, pz - (A.uz + B.uz) * 0.4, ax + lx * 0.25, az + lz * 0.25, bx - B.uz * 0.25, bz + B.ux * 0.25], -1, 0, false);
  };
  /** which places have how many streets, for the paint */
  const joints = new Map<number, { t: number; half: number; n: number; lights: boolean }>(), sig = city.signals ?? [];
  for (const [k, l] of arms) {
    const main = l.filter((a) => a.r.t <= RESIDENTIAL);
    if (main.length < 3) continue;
    joints.set(k, { t: Math.min(...main.map((a) => a.r.t)), half: Math.max(...main.map((a) => a.half)), n: main.length, lights: false });
    const x = Math.floor(k / 1000000) / 10 - 20000, z = (k % 1000000) / 10 - 20000;
    // (where there are lights a zebra crossing comes first, see streetFurniture.ts)
    for (let i = 0; i < sig.length; i += 2) if (Math.abs(sig[i] - x) < 35 && Math.abs(sig[i + 1] - z) < 35) { joints.get(k)!.lights = true; break; }
    if (l.some((a) => a.r.t === MOTORWAY)) continue;
    const by = main.map((a) => ({ a, q: Math.atan2(-a.uz, a.ux) })).sort((p, q) => p.q - q.q);
    // (not where something else already fills the corner)
    by.forEach(({ a }, i) => { const b = by[(i + 1) % by.length].a; if (!l.some((o) => o.r.t === SERVICE && between(a, o, b))) corner(x, z, a, b); });
  }
  function between(a: Arm, o: Arm, b: Arm) {
    const f = (q: Arm) => (Math.atan2(-q.uz, q.ux) - Math.atan2(-a.uz, a.ux) + Math.PI * 4) % (Math.PI * 2);
    return f(o) < f(b);
  }

  // ---------------------------------------------------------------- kerbs and paint, cut away on other streets
  let search = 0;
  /** the parts of a line that lie on asphalt other than its own */
  const covered = (ax: number, az: number, bx: number, bz: number, chain: number, seg: number, n: number, grow: number, ok?: (q: Slab) => boolean): Gap[] => {
    const gaps: Gap[] = [], x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), z0 = Math.min(az, bz), z1 = Math.max(az, bz);
    search++;
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) for (const q of grid.get((i + 5000) * 10000 + j + 5000) ?? []) {
      if (q.x0 > x1 || q.x1 < x0 || q.z0 > z1 || q.z1 < z0 || q.met === search) continue;
      if (q.chain === chain && (Math.abs(q.seg - seg) < 2 || (chains[chain].closed && Math.abs(q.seg - seg) >= n - 2))) continue;
      q.met = search;
      if (ok && !ok(q)) continue;
      let t0 = 0, t1 = 1;
      for (let k = 0; k < q.a.length && t0 < t1; k++) {
        const d0 = q.a[k] * ax + q.b[k] * az - q.c[k] - grow, d1 = q.a[k] * bx + q.b[k] * bz - q.c[k] - grow;
        if (d0 > 0 && d1 > 0) { t1 = -1; break; }
        if (d0 > 0) t0 = Math.max(t0, d0 / (d0 - d1)); else if (d1 > 0) t1 = Math.min(t1, d0 / (d0 - d1));
      }
      if (t1 > t0) gaps.push([t0, t1]);
    }
    return gaps.sort((p, q) => p[0] - q[0]);
  };
  /** what is left between the gaps */
  const rest = (gaps: Gap[], least: number): Gap[] => {
    const o: Gap[] = [];
    let at = 0;
    for (const [a, b] of gaps) { if (a - at > least) o.push([at, a]); at = Math.max(at, b); }
    if (1 - at > least) o.push([at, 1]);
    return o;
  };
  /** a strip along a street, `off` from its middle (or from its edge, with k = +1 left, -1 right) */
  const along = (mb: MeshBuilder, c: Chain, id: number, i: number, a: number, b: number, w: number, y: number, prev: number[] | null): number[] => {
    const u = [a, b].map((o, j) => { const q = i + j; return [c.x[q] + c.nx[q] * o, c.z[q] + c.nz[q] * o]; });
    const len = Math.hypot(u[1][0] - u[0][0], u[1][1] - u[0][1]);
    if (len < 0.05) return prev ?? [];
    let last: number[] = [];
    for (const [f, t] of rest(covered(u[0][0], u[0][1], u[1][0], u[1][1], id, i, c.x.length, w === 0.22 ? 0.03 : -0.05, (q) => w === 0.22 || !q.service), Math.min(0.6, 0.25 / len))) {
      const v: number[] = [];
      for (const [g, end] of [[f, 0], [t, 1]] as const) {
        if (g === 0 && !end && prev?.length) { v.push(...prev); continue; }
        const nx = c.nx[i] + (c.nx[i + 1] - c.nx[i]) * g, nz = c.nz[i] + (c.nz[i + 1] - c.nz[i]) * g, x = u[0][0] + (u[1][0] - u[0][0]) * g, z = u[0][1] + (u[1][1] - u[0][1]) * g;
        v.push(mb.vert(x + (nx * w) / 2, y, z + (nz * w) / 2), mb.vert(x - (nx * w) / 2, y, z - (nz * w) / 2));
      }
      mb.triFacing(v[0], v[1], v[2], 0, 1, 0); mb.triFacing(v[1], v[3], v[2], 0, 1, 0);
      last = t === 1 ? [v[2], v[3]] : [];
    }
    return last;
  };

  chains.forEach((c, id) => {
    const n = c.x.length, L = c.s[n - 1], R = (i: number) => ways[c.way[i]].r;
    if (R(0).t === SERVICE) return;
    for (const k of [1, -1]) {
      let kerb: number[] | null = null, line: number[] | null = null;
      for (let i = 0; i + 1 < n; i++) {
        const r = R(i);
        if (r.t !== MOTORWAY) kerb = along(kerbs, c, id, i, (c.h[i] + 0.11) * k, (c.h[i + 1] + 0.11) * k, 0.22, KERB, kerb);
        if (r.t <= 2 && r.w >= 6.4) line = along(marks, c, id, i, (c.h[i] - 0.4) * k, (c.h[i + 1] - 0.4) * k, 0.14, PAINT, line); else line = null;
      }
    }
    // ---- the paint between the lanes: none through a junction with a street at least as big
    const zones: Gap[] = [];
    const place = (d: number) => { let i = 0, j = n - 1; while (j - i > 1) { const m = (i + j) >> 1; if (c.s[m] <= d) i = m; else j = m; } return i; };
    for (let i = 0; i < n; i++) {
      const j = joints.get(key(c.x[i], c.z[i]));
      if (!j) continue;
      const r = R(Math.min(i, n - 2)), end = !c.closed && (i === 0 || i === n - 1);
      let reach = 0, side = false;
      for (const a of arms.get(key(c.x[i], c.z[i]))!) {
        if (a.r.t > RESIDENTIAL) continue;
        // (the street itself, before and after)
        const cs = Math.max(...[i - 1, i].filter((q) => q >= 0 && q + 1 < n).map((q) => { const dx = c.x[q + 1] - c.x[q], dz = c.z[q + 1] - c.z[q], l = Math.hypot(dx, dz) || 1; return Math.abs(a.ux * dx + a.uz * dz) / l; }));
        if (cs > 0.97) continue;
        if (end || a.r.t < r.t || (a.r.t === r.t && j.n > 3)) { side = true; reach = Math.max(reach, a.half / Math.max(0.35, Math.sqrt(1 - cs * cs))); }
      }
      if (!side) continue;
      if (j.lights) reach += 1.3;
      zones.push([c.s[i] - reach - 1.2, c.s[i] + reach + 1.2]);
      // a line to stop at, on the way in
      if (r.t > 4 || r.t === MOTORWAY || j.t > SECONDARY) continue;
      for (const way of [1, -1]) {
        // way +1: coming up along the run
        const d = c.s[i] - way * (reach + 1.4);
        if (d < 1 || d > L - 1 || (way > 0 ? i === 0 : i === n - 1)) continue;
        const q = place(d), rr = R(q), fw = forward(c.way[q], c, q);
        if (rr.o && rr.o * fw !== way) continue;
        const f = (d - c.s[q]) / (c.s[q + 1] - c.s[q] || 1), h = c.h[q] + (c.h[q + 1] - c.h[q]) * f - 0.45, x = c.x[q] + (c.x[q + 1] - c.x[q]) * f, z = c.z[q] + (c.z[q + 1] - c.z[q]) * f;
        const dl = Math.hypot(c.x[q + 1] - c.x[q], c.z[q + 1] - c.z[q]) || 1, tx = (c.x[q + 1] - c.x[q]) / dl, tz = (c.z[q + 1] - c.z[q]) / dl, u0 = rr.o ? -h : 0.12 * way, u1 = h * way;
        // (left of the way they are going)
        const A = [x + tz * u0, z - tx * u0], B = [x + tz * u1, z - tx * u1];
        if (rr.o && way < 0) { A[0] = x + tz * h; A[1] = z - tx * h; }
        if (covered(A[0], A[1], B[0], B[1], id, q, n, 0, (s) => !s.service).length) continue;
        const v = [[A, -0.16], [B, -0.16], [B, 0.16], [A, 0.16]].map(([p, o]) => marks.vert((p as number[])[0] + tx * (o as number), PAINT, (p as number[])[1] + tz * (o as number)));
        marks.triFacing(v[0], v[1], v[2], 0, 1, 0); marks.triFacing(v[0], v[2], v[3], 0, 1, 0);
      }
    }
    const stripe = (d0: number, d1: number, off: (i: number, f: number) => number, w: number) => {
      for (let i = place(d0); i + 1 < n && c.s[i] < d1; i++) {
        const l = c.s[i + 1] - c.s[i];
        if (l < 0.02) continue;
        const f0 = Math.max(0, (d0 - c.s[i]) / l), f1 = Math.min(1, (d1 - c.s[i]) / l);
        if (f1 - f0 < 1e-3) continue;
        const v: number[] = [];
        for (const f of [f0, f1]) {
          const nx = c.nx[i] + (c.nx[i + 1] - c.nx[i]) * f, nz = c.nz[i] + (c.nz[i + 1] - c.nz[i]) * f, x = c.x[i] + (c.x[i + 1] - c.x[i]) * f, z = c.z[i] + (c.z[i + 1] - c.z[i]) * f, o = off(i, f);
          v.push(marks.vert(x + nx * (o + w / 2), PAINT, z + nz * (o + w / 2)), marks.vert(x + nx * (o - w / 2), PAINT, z + nz * (o - w / 2)));
        }
        marks.triFacing(v[0], v[1], v[2], 0, 1, 0); marks.triFacing(v[1], v[3], v[2], 0, 1, 0);
      }
    };
    const clear = (a: number, b: number) => {
      for (const [p, q] of zones) if (a < q && b > p) return false;
      const i = place((a + b) / 2), f = (d: number) => { const j = place(d), g = (d - c.s[j]) / (c.s[j + 1] - c.s[j] || 1); return [c.x[j] + (c.x[j + 1] - c.x[j]) * g, c.z[j] + (c.z[j + 1] - c.z[j]) * g]; };
      const A = f(a), B = f(b), t = R(i).t;
      // nor where a bigger street, or a ramp, lies across it
      return !covered(A[0], A[1], B[0], B[1], id, i, n, -0.2, (s) => !s.service && (s.chain < 0 ? !stops.length || !lane(s) : ways[chains[s.chain].way[Math.min(s.seg, chains[s.chain].way.length - 1)]].r.t < t)).length;
    };
    for (let d = 1.5; d + 3 < L; d += 8) {
      const i = place(d + 1.5), r = R(i), h = c.h[i];
      if (r.t > SECONDARY || !clear(d, d + 3)) continue;
      const half = (j: number, f: number) => c.h[j] + (c.h[j + 1] - c.h[j]) * f;
      if (r.o) { if (h >= 4) stripe(d, d + 3, () => 0, 0.15); }
      else if (h >= 5.5) for (const k of [1, -1]) stripe(d, d + 3, (j, f) => (half(j, f) / 2) * k, 0.15);
      else stripe(d, d + 3, () => 0, 0.15);
    }
    // two solid lines down the middle of the widest
    for (let d = 1.5; d < L - 1; d += 8) {
      const i = place(d), r = R(i), to = Math.min(L, d + 8);
      if (r.t <= SECONDARY && !r.o && c.h[i] >= 5.5 && c.h[place(to - 0.1)] >= 5.5 && clear(d, to)) for (const k of [1, -1]) stripe(d, to, () => 0.16 * k, 0.12);
    }
  });
  /** a turning circle, rather than a corner or a ramp */
  function lane(s: Slab) { return s.a.length > 6; }
  /** does the run go the way the map drew this street? */
  function forward(w: number, c: Chain, q: number) {
    const p = ways[w].p, dx = c.x[q + 1] - c.x[q], dz = c.z[q + 1] - c.z[q], mx = (c.x[q] + c.x[q + 1]) / 2, mz = (c.z[q] + c.z[q + 1]) / 2;
    let bd = Infinity, k = 1;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const ex = p[i + 2] - p[i], ez = p[i + 3] - p[i + 1], t = Math.max(0, Math.min(1, ((mx - p[i]) * ex + (mz - p[i + 1]) * ez) / (ex * ex + ez * ez || 1))), d = Math.hypot(mx - p[i] - ex * t, mz - p[i + 1] - ez * t);
      if (d < bd) { bd = d; k = ex * dx + ez * dz > 0 ? 1 : -1; }
    }
    return k;
  }
}
