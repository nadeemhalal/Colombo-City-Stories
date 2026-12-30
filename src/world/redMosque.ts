import * as THREE from 'three';
import type { CityData } from '../types';
import type { Collision } from './collision';
import { MeshBuilder } from './geom';
import { addLampLight } from './lamplight';
import { type Frame, frame, lettering, px, pz, rectOf } from './towerKit';

// The Jami Ul-Alfar, the Red Mosque of Pettah (1909): red and white brick in stripes, checks and twisted columns, a clock
// tower between two corner minarets, a row of shops at the north end, and the taller new wing beside and behind.
// It stands on its mapped outline. The look is judged from photographs; no heights are published, so those are by eye.

/** the front on 2nd Cross Street: u runs along it to the south, d inwards */
const A = Math.atan2(0.2666, 0.9638);
const F = frame(972.9, -420.1, Math.sin(A), Math.cos(A), Math.cos(A), -Math.sin(A));
const NAME = 'Jami Ul Alfar Mosque';
let here = false;
/** the doorway under the clock tower stands open: half its width, and where its pointed top begins */
const DOOR = 1, HEAD = 0.14 + 4.9 * 0.62;
/** the way in, looking inwards (u to the left of whoever comes in) */
export const MOSQUE = 'Red Mosque', MOSQUE_DOOR = frame(px(F, 15.5, 0), pz(F, 15.5, 0), -F.ux, -F.uz, F.dx, F.dz);
export const hasRedMosque = () => here;

/** Call before the buildings are built. */
export function prepareRedMosque(city: CityData) {
  for (const b of city.buildings) {
    if (!b.p.length || Math.hypot(b.p[0] - 995, b.p[1] + 405) > 45) continue;
    if (b.n === NAME) { b.model = true; here = true; }
    // a hut mapped in its yard
    else if (Math.hypot(b.p[0] - 990.8, b.p[1] + 407.1) < 1) { b.model = true; b.p = []; }
  }
  const l = city.landmarks.find((q) => q.id === 'redmosque');
  if (here && l) { l.x = px(F, 15.5, -2.2); l.z = pz(F, 15.5, -2.2); }
}

// finishes, drawn in the shader
const PLAIN = 0, STRIPE = 1, CHECK = 2, TWIST = 3, DOME = 4, RAIL = 5, LATTICE = 6, GLASS = 7, WING = 8;
const C = (h: number) => new THREE.Color(h);
const RED = C(0xa9493c), DEEP = C(0x87352b), CREAM = C(0xefe6da), DARK = C(0x23211f), ROOF = C(0x8e867c);

export function buildRedMosque(collision: Collision) {
  const group = new THREE.Group(), uNight = { value: 0 };
  group.name = 'red-mosque';
  if (!here) return { group, update(_night: number) {} };
  const L: Frame = { ...F, ox: 0, oz: 0 }, mb = new MeshBuilder(true, { aFin: 3 });
  type V3 = [number, number, number];
  const quad = (c: V3[], n: V3, fin: number, col: THREE.Color, us: number[], vs: number[]) => {
    const b = mb.count;
    c.forEach((v, i) => mb.vert(...v, ...n, col, { aFin: [us[i], vs[i], fin] }));
    for (let i = 1; i + 1 < c.length; i++) mb.triFacing(b, b + i, b + i + 1, ...n);
  };
  /** the four ways a wall can look: a runs along it, o straight out */
  const WALL = {
    w: frame(0, 0, L.ux, L.uz, -L.dx, -L.dz), e: frame(0, 0, L.ux, L.uz, L.dx, L.dz),
    n: frame(0, 0, L.dx, L.dz, -L.ux, -L.uz), s: frame(0, 0, L.dx, L.dz, L.ux, L.uz),
  };
  const at = (W: Frame, a: number, y: number, o: number): V3 => [px(W, a, o), y, pz(W, a, o)];
  const panel = (W: Frame, a0: number, a1: number, y0: number, y1: number, o: number, fin: number, col = CREAM, v0 = y0) =>
    quad([at(W, a0, y0, o), at(W, a1, y0, o), at(W, a1, y1, o), at(W, a0, y1, o)], [W.dx, 0, W.dz], fin, col, [a0, a1, a1, a0], [v0, v0, v0 + y1 - y0, v0 + y1 - y0]);
  const box = (u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, fin = PLAIN, col = RED, v0 = y0, top = col) => {
    panel(WALL.w, u0, u1, y0, y1, -d0, fin, col, v0); panel(WALL.e, u0, u1, y0, y1, d1, fin, col, v0);
    panel(WALL.n, d0, d1, y0, y1, -u0, fin, col, v0); panel(WALL.s, d0, d1, y0, y1, u1, fin, col, v0);
    for (const [y, s] of [[y1, 1], [y0, -1]]) if (y > 0.2) quad([[px(L, u0, d0), y, pz(L, u0, d0)], [px(L, u1, d0), y, pz(L, u1, d0)], [px(L, u1, d1), y, pz(L, u1, d1)], [px(L, u0, d1), y, pz(L, u0, d1)]], [0, s, 0], PLAIN, s > 0 ? top : col, [0, 0, 0, 0], [0, 0, 0, 0]);
  };
  /** a round or many-sided shape standing at (u, d): outline of [radius, height]; the finish runs round it in metres (domes: in ribs) */
  const turned = (u: number, d: number, line: [number, number][], seg: number, fin = PLAIN, col = RED, flat = seg <= 8) => {
    const x = px(L, u, d), z = pz(L, u, d), turn = Math.atan2(L.dx, L.dz) + (flat ? Math.PI / seg : 0);
    let v = 0;
    const R = Math.max(...line.map((q) => q[0]));
    for (let i = 0; i + 1 < line.length; i++) {
      const [r0, y0] = line[i], [r1, y1] = line[i + 1], len = Math.hypot(r1 - r0, y1 - y0) || 1, nr = (y1 - y0) / len, ny = (r0 - r1) / len;
      const v0 = fin === DOME ? v : y0, v1 = fin === DOME ? v + len : y1;
      v += len;
      for (let s = 0; s < seg; s++) {
        const a = [s, s + 1].map((k) => (k / seg) * Math.PI * 2 + turn), m = (a[0] + a[1]) / 2, U = a.map((q) => (fin === DOME ? ((q - turn) / Math.PI) * 4 : (q - turn) * R));
        const b = mb.count, n: V3 = [Math.sin(m) * nr, ny, Math.cos(m) * nr];
        for (const [k, r, y, vv] of [[0, r0, y0, v0], [1, r0, y0, v0], [1, r1, y1, v1], [0, r1, y1, v1]]) {
          const q = flat ? m : a[k];
          mb.vert(x + Math.sin(a[k]) * r, y, z + Math.cos(a[k]) * r, Math.sin(q) * nr, ny, Math.cos(q) * nr, col, { aFin: [U[k], vv, fin] });
        }
        if (r0 > 0) mb.triFacing(b, b + 1, b + 2, ...n);
        if (r1 > 0) mb.triFacing(b, b + 2, b + 3, ...n);
        if (r0 <= 0) mb.triFacing(b, b + 2, b + 3, ...n);
      }
    }
  };
  const crescent = (u: number, d: number, y: number, r: number) => {
    const b = mb.count, N = 9;
    for (let i = 0; i <= N; i++) {
      r *= i ? 1 : 1.5; const t = (i / N - 0.5) * 4.2, a = t - Math.PI / 2, k = Math.cos((i / N - 0.5) * Math.PI) * 0.42;
      for (const q of [r, r * (1 - k)]) mb.vert(px(L, u + Math.cos(a) * q, d), y + r + Math.sin(a) * q, pz(L, u + Math.cos(a) * q, d), -L.dx, 0, -L.dz, CREAM, { aFin: [0, 0, PLAIN] });
    }
    for (let i = 0; i < N; i++) { const k = b + i * 2; mb.tri(k, k + 1, k + 2); mb.tri(k + 1, k + 3, k + 2); }
  };
  /** an onion dome with ribs, its flower and its crescent; y is where it springs from */
  const onion = (u: number, d: number, y: number, r: number, seg = 24) => {
    const line: [number, number][] = [];
    for (const [a, b] of [[0.9, 0], [1.02, 0.14], [1.1, 0.4], [1.11, 0.66], [1.03, 0.94], [0.85, 1.2], [0.6, 1.4], [0.34, 1.55], [0.2, 1.68]]) line.push([a * r, y + b * r]);
    turned(u, d, line, seg, DOME, CREAM);
    turned(u, d, [[0.93 * r, y - 0.02], [1.03 * r, y + 0.1 * r], [0.98 * r, y + 0.02 * r]], seg, PLAIN, CREAM);
    turned(u, d, [[0.2 * r, y + 1.68 * r], [0.38 * r, y + 1.82 * r], [0.15 * r, y + 1.86 * r], [0.1 * r, y + 2.1 * r], [0.17 * r, y + 2.18 * r], [0.17 * r, y + 2.26 * r], [0, y + 2.36 * r]], 8, PLAIN, RED, false);
    crescent(u, d, y + 2.34 * r, 0.13 * r);
  };
  /** a little turret: striped shaft, collar, ball and crescent */
  const turret = (u: number, d: number, y: number, r: number, h: number) => {
    turned(u, d, [[r, y], [r, y + h]], 8, STRIPE);
    turned(u, d, [[r, y + h], [r * 1.35, y + h + 0.12], [r * 1.35, y + h + 0.24], [r * 0.8, y + h + 0.3]], 8, PLAIN, RED);
    const t = y + h + 0.3;
    turned(u, d, [[r * 0.75, t], [r * 1.12, t + r * 0.55], [r * 1.05, t + r * 1.05], [r * 0.5, t + r * 1.6], [r * 0.14, t + r * 2], [r * 0.2, t + r * 2.2], [0, t + r * 2.5]], 10, PLAIN, RED, false);
    crescent(u, d, t + r * 2.4, r * 0.28);
  };
  const column = (u: number, d: number, y0: number, y1: number, r: number) => {
    turned(u, d, [[r * 1.5, y0], [r * 1.5, y0 + 0.3], [r * 1.15, y0 + 0.42]], 8, PLAIN, CREAM);
    turned(u, d, [[r, y0 + 0.4], [r * 0.95, y1 - 0.75]], 14, TWIST);
    turned(u, d, [[r * 1.05, y1 - 0.75], [r * 1.2, y1 - 0.68], [r * 1.05, y1 - 0.6], [r * 1.5, y1 - 0.15], [r * 1.6, y1]], 10, PLAIN, DEEP, false);
  };
  /** mouldings round a block, one over the other, with brackets under them on the sides that are seen */
  const cornice = (u0: number, u1: number, d0: number, d1: number, y: number, out: number, sides = 'w', step = 0.62) => {
    box(u0 - out * 0.4, u1 + out * 0.4, y, y + 0.2, d0 - out * 0.4, d1 + out * 0.4, PLAIN, DEEP);
    box(u0 - out, u1 + out, y + 0.2, y + 0.42, d0 - out, d1 + out);
    // (a mould runs round a block, the middle of it is roof)
    if (u1 - u0 > 6) quad([[px(L, u0, d0), y + 0.45, pz(L, u0, d0)], [px(L, u1, d0), y + 0.45, pz(L, u1, d0)], [px(L, u1, d1), y + 0.45, pz(L, u1, d1)], [px(L, u0, d1), y + 0.45, pz(L, u0, d1)]], [0, 1, 0], PLAIN, ROOF, [0, 0, 0, 0], [0, 0, 0, 0]);
    const teeth = (W: Frame, a0: number, a1: number, o: number) => {
      const n = Math.max(1, Math.round((a1 - a0) / step));
      for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n; panel(W, a - 0.09, a + 0.09, y - 0.45, y, o + out * 0.45, PLAIN, CREAM); quad([at(W, a - 0.09, y - 0.45, o), at(W, a - 0.09, y - 0.45, o + out * 0.45), at(W, a - 0.09, y, o + out * 0.45), at(W, a - 0.09, y, o)], [-W.ux, 0, -W.uz], PLAIN, RED, [0, 0, 0, 0], [0, 0, 0, 0]); quad([at(W, a + 0.09, y - 0.45, o), at(W, a + 0.09, y - 0.45, o + out * 0.45), at(W, a + 0.09, y, o + out * 0.45), at(W, a + 0.09, y, o)], [W.ux, 0, W.uz], PLAIN, RED, [0, 0, 0, 0], [0, 0, 0, 0]); }
    };
    if (sides.includes('w')) teeth(WALL.w, u0 + 0.1, u1 - 0.1, -d0);
    if (sides.includes('n')) teeth(WALL.n, d0 + 0.1, d1 - 0.1, -u0);
    if (sides.includes('s')) teeth(WALL.s, d0 + 0.1, d1 - 0.1, u1);
  };
  /** a round-headed gable with checks inside */
  const gable = (W: Frame, a: number, y: number, r: number, o: number) => {
    const N = 10, arc = (q: number, oo: number) => Array.from({ length: N + 1 }, (_, i) => { const t = (i / N) * Math.PI; return at(W, a + Math.cos(t) * q, y + Math.sin(t) * q, oo); });
    const inner = arc(r * 0.72, o + 0.05), rim = arc(r * 0.72, o + 0.2), outer = arc(r, o + 0.2), back = arc(r, o - 0.45);
    quad(inner, [W.dx, 0, W.dz], CHECK, CREAM, inner.map((_, i) => a + Math.cos((i / N) * Math.PI) * r * 0.72), inner.map((p) => p[1]));
    for (let i = 0; i < N; i++) {
      const t = ((i + 0.5) / N) * Math.PI, z4 = [0, 0, 0, 0];
      quad([rim[i], rim[i + 1], outer[i + 1], outer[i]], [W.dx, 0, W.dz], PLAIN, RED, z4, z4);
      quad([outer[i], outer[i + 1], back[i + 1], back[i]], [W.ux * Math.cos(t), Math.sin(t), W.uz * Math.cos(t)], PLAIN, RED, z4, z4);
    }
  };
  /** a pointed arch: glass or a dark doorway, in a red and a white band */
  const arch = (W: Frame, a: number, y: number, w: number, h: number, o: number, door = false) => {
    const N = 8, line = (g: number): [number, number][] => {
      const half = w / 2 + g, spring = h * 0.62, rise = h - spring + g * 1.5, out: [number, number][] = [[-half, 0]];
      for (let i = 0; i <= N * 2; i++) { const t = i / N - 1, k = 1 - Math.abs(t), s = Math.sign(t); out.push([s * half * (Math.cos((k * Math.PI) / 2) ** 0.75) * (1 - 0.07 * Math.abs(Math.sin(k * Math.PI * 3))), spring + rise * (0.72 * Math.sin((k * Math.PI) / 2) + 0.28 * k ** 4)]); }
      out.push([half, 0]);
      return out;
    };
    const bands = [line(0), line(0.13), line(0.3)], put = (l: [number, number][], oo: number) => l.map(([x, yy]) => at(W, a + x, y + yy, oo));
    // from the middle of the sill: the outline is not a convex shape
    const g = put(bands[0], o + 0.03), ga = bands[0], mid = at(W, a, y + (door ? h * 0.62 : 0), o + 0.03);
    // (a doorway is only filled above its head: below that you walk in)
    for (let i = door ? 1 : 0; i + 1 < g.length - (door ? 1 : 0); i++) quad([mid, g[i], g[i + 1]], [W.dx, 0, W.dz], door ? PLAIN : GLASS, door ? DARK : CREAM, [0, ga[i][0], ga[i + 1][0]], [0, ga[i][1], ga[i + 1][1]]);
    for (const [k, col, oo] of [[0, RED, 0.1], [1, CREAM, 0.07]] as const) {
      const p = put(bands[k], o + oo), q = put(bands[k + 1], o + oo);
      for (let i = 0; i + 1 < p.length; i++) quad([p[i], p[i + 1], q[i + 1], q[i]], [W.dx, 0, W.dz], PLAIN, col, [0, 0, 0, 0], [0, 0, 0, 0]);
    }
    if (!door) { panel(W, a - w / 2 - 0.3, a + w / 2 + 0.3, y - 0.16, y, o + 0.16, PLAIN, CREAM); quad([at(W, a - w / 2 - 0.3, y, o), at(W, a + w / 2 + 0.3, y, o), at(W, a + w / 2 + 0.3, y, o + 0.16), at(W, a - w / 2 - 0.3, y, o + 0.16)], [0, 1, 0], PLAIN, CREAM, [0, 0, 0, 0], [0, 0, 0, 0]); }
  };
  const clock = (u: number, d: number, y: number, r: number, turn: number) => {
    // on a side of the eight-sided tower, turned from the street front
    const c = Math.cos(turn), s = Math.sin(turn), W = frame(px(L, u, d), pz(L, u, d), L.ux * c + L.dx * s, L.uz * c + L.dz * s, -L.dx * c + L.ux * s, -L.dz * c + L.uz * s);
    const disc = (q: number, o: number, col: THREE.Color) => { const p = Array.from({ length: 20 }, (_, i) => { const t = (i / 20) * Math.PI * 2; return at(W, Math.cos(t) * q, y + Math.sin(t) * q, o); }); quad(p, [W.dx, 0, W.dz], PLAIN, col, p.map(() => 0), p.map(() => 0)); };
    const o = r + 0;
    return { W, face(size: number) {
      disc(size * 1.22, o + 0.05, RED); disc(size, o + 0.09, CREAM);
      for (let i = 0; i < 12; i++) { const t = (i / 12) * Math.PI * 2, x = Math.sin(t) * size * 0.82, yy = y + Math.cos(t) * size * 0.82; panel(W, x - 0.035, x + 0.035, yy - 0.06, yy + 0.06, o + 0.11, PLAIN, DARK); }
      const hand = (t: number, len: number, wide: number) => { const dx = Math.sin(t), dy = Math.cos(t), p: V3[] = [[-dy * wide, dx * wide], [dy * wide, -dx * wide], [dx * len, dy * len]].map(([x, yy]) => at(W, x, y + yy, o + 0.13)); quad(p, [W.dx, 0, W.dz], PLAIN, DARK, [0, 0, 0], [0, 0, 0]); };
      hand(-0.95, size * 0.5, 0.05); hand(1.05, size * 0.76, 0.035);
    } };
  };

  // ---------- the mosque of 1909 ----------
  const U0 = 6.5, U1 = 24.5, MID = 15.5, FLOOR = 6, TOP = 12;
  // (no walls across the rooms inside: behind the clock tower and at the back they begin above the ceiling)
  const IN = FLOOR - 0.3, V0 = MID - 2.8, V1 = MID + 2.8;
  panel(WALL.n, 0.9, 16, 0, TOP, -U0, STRIPE); panel(WALL.s, 0.9, 16, 0, TOP, U1, STRIPE); panel(WALL.e, U0, U1, IN, TOP, 16, STRIPE);
  for (const [p, q, y] of [[U0, V0, 0], [V0, V1, IN], [V1, U1, 0]]) panel(WALL.w, p, q, y, TOP, -0.9, STRIPE);
  box(U0 - 0.05, V0, 0, 0.7, 0.82, 0.95, PLAIN, DEEP); box(V1, U1 + 0.05, 0, 0.7, 0.82, 0.95, PLAIN, DEEP);
  cornice(U0, U1, 0.9, 16, FLOOR - 0.2, 0.3, 'n'); cornice(U0, U1, 0.9, 16, TOP, 0.55, 'wn');
  // the parapet
  for (const [a, b, c, d] of [[U0, U1, 0.6, 0.95], [U0, U1, 15.65, 16], [U0, U0 + 0.35, 0.95, 15.65], [U1 - 0.35, U1, 0.95, 15.65]]) { box(a, b, TOP + 0.4, TOP + 1.8, c, d, STRIPE); box(a - 0.08, b + 0.08, TOP + 1.8, TOP + 1.98, c - 0.08, d + 0.08); }
  // the north side, above the shops
  for (const d of [6.2, 11.2]) {
    panel(WALL.n, d - 1.7, d + 1.7, 8.8, 11, -U0 + 0.03, CHECK);
    arch(WALL.n, d, 7, 1.3, 3.2, -U0 + 0.05);
    gable(WALL.n, d, TOP + 0.42, 0.8, -U0 + 0.1);
  }
  for (const d of [8.7, 14.4]) { box(U0 - 0.12, U0, FLOOR, TOP, d - 0.35, d + 0.35, PLAIN, CREAM); turret(U0 + 0.2, d, TOP + 1.9, 0.3, 0.9); }
  // corner towers, each with its minaret
  for (const u of [8, 23]) {
    box(u - 1.15, u + 1.15, 0, TOP, 0.4, 3.2, STRIPE);
    panel(WALL.w, u - 0.62, u + 0.62, 1.6, 4.9, -0.36, CHECK); panel(WALL.w, u - 0.62, u + 0.62, 7.4, 10.6, -0.36, CHECK);
    for (const a of [-1.15, 1.15]) for (const d of [0.3, 2.9]) { column(u + a, d, 0.5, FLOOR - 0.2, 0.33); column(u + a, d, FLOOR + 0.25, TOP - 0.1, 0.31); box(u + a - 0.5, u + a + 0.5, 0, 0.5, d - 0.5, d + 0.5, STRIPE); }
    cornice(u - 1.5, u + 1.5, -0.05, 3.3, FLOOR - 0.2, 0.3, 'wns', 0.5);
    box(u - 1.5, u + 1.5, TOP - 0.1, TOP + 0.7, -0.05, 3.3, STRIPE); cornice(u - 1.5, u + 1.5, -0.05, 3.3, TOP + 0.7, 0.45, 'wns', 0.5);
    const y = TOP + 1.12;
    gable(WALL.w, u, y, 1.2, 0.15); gable(WALL.n, 1.6, y, 1.2, -u + 1.6); gable(WALL.s, 1.6, y, 1.2, u + 1.6);
    turned(u, 1.6, [[1.08, y], [1.02, 17.4]], 8, STRIPE);
    turned(u, 1.6, [[1.02, 17.2], [1.4, 17.55], [1.4, 17.75], [0.95, 17.8]], 8);
    turned(u, 1.6, [[0.95, 17.8], [0.95, 19.4]], 8, STRIPE);
    for (let i = 0; i < 8; i++) { const t = (i / 8) * Math.PI * 2, W = frame(px(L, u, 1.6), pz(L, u, 1.6), Math.cos(t) * L.ux + Math.sin(t) * L.dx, Math.cos(t) * L.uz + Math.sin(t) * L.dz, Math.sin(t) * L.ux - Math.cos(t) * L.dx, Math.sin(t) * L.uz - Math.cos(t) * L.dz); panel(W, -0.17, 0.17, 18.05, 19.15, 0.92, PLAIN, DARK); }
    turned(u, 1.6, [[0.95, 19.3], [1.42, 19.75], [1.42, 19.95], [0.9, 20]], 8);
    turned(u, 1.6, [[0.95, 20], [1.24, 20.4], [1.28, 20.95], [1.05, 21.5], [0.7, 21.75]], 20, DOME, CREAM);
    turned(u, 1.6, [[0.7, 21.75], [0.8, 21.95], [0.62, 22.05], [0, 23.7]], 8, PLAIN, RED);
    for (const a of [-1.35, 1.35]) turret(u + a, 0.2, y, 0.24, 0.55);
  }
  // the bays between, a window on each floor and a turret on top
  for (const u of [11, 20]) {
    for (const [y, h] of [[1.5, 3.4], [7.2, 3.6]]) { panel(WALL.w, u - 1.3, u + 1.3, y + h * 0.55, y + h + 0.5, -0.86, CHECK); arch(WALL.w, u, y, 1.25, h, -0.84); }
    for (const a of [-1.35, 1.35]) { column(u + a, 0.55, 0.5, FLOOR - 0.2, 0.27); column(u + a, 0.55, FLOOR + 0.25, TOP - 0.05, 0.25); box(u + a - 0.4, u + a + 0.4, 0, 0.5, 0.15, 0.95, STRIPE); }
    cornice(u - 1.6, u + 1.6, 0.35, 0.95, FLOOR - 0.2, 0.25, 'w', 0.5);
    gable(WALL.w, u, TOP + 0.42, 0.95, -0.35); turret(u, 0.95, TOP + 1.3, 0.42, 2.3);
  }
  // the clock tower
  {
    const a = MID - 2.8, b = MID + 2.8, d0 = -0.4, d1 = 5.2, mid = 2.4, T = 14.2;
    for (const [p, q, y] of [[a, MID - DOOR, 0], [MID - DOOR, MID + DOOR, HEAD], [MID + DOOR, b, 0]]) panel(WALL.w, p, q, y, T, -d0, TWIST, RED);
    panel(WALL.e, a, b, IN, T, d1, TWIST, RED); panel(WALL.n, d0, d1, 0, T, -a, TWIST, RED); panel(WALL.s, d0, d1, 0, T, b, TWIST, RED);
    for (const [q, r] of [[a - 0.1, MID - 1.35], [MID + 1.35, b + 0.1]]) box(q, r, 0, 0.9, d0 - 0.1, d0 + 0.02, PLAIN, DEEP);
    box(MID - 1.35, MID + 1.35, 0, 0.14, d0 - 0.75, d0, PLAIN, CREAM);
    for (const [p, q, y] of [[MID - 1.75, MID - DOOR, 0], [MID - DOOR, MID + DOOR, HEAD], [MID + DOOR, MID + 1.75, 0]]) panel(WALL.w, p, q, y, 5.7, 0.44, STRIPE); panel(WALL.w, MID - 1.55, MID + 1.55, 6.5, 13.3, 0.44, CHECK);
    arch(WALL.w, MID, 0.14, 2, 4.9, 0.46, true); arch(WALL.w, MID, 7, 1.7, 4.6, 0.46);
    panel(WALL.w, MID - 0.55, MID + 0.55, 12.2, 13.1, 0.47, LATTICE);
    for (const W of [WALL.n, WALL.s]) { const o = W === WALL.n ? -a : b; panel(W, 1.3, 3.5, 12.4, 13.4, o + 0.04, CHECK); }
    for (const u of [a + 0.35, b - 0.35]) { column(u, d0 - 0.15, 0.9, FLOOR - 0.2, 0.3); column(u, d0 - 0.15, FLOOR + 0.25, T - 0.1, 0.28); }
    cornice(a, b, d0, d1, FLOOR - 0.2, 0.4, 'wns', 0.5); cornice(a, b, d0, d1, T, 0.6, 'wns', 0.5);
    for (const u of [a + 0.2, b - 0.2]) for (const d of [d0 + 0.2, d1 - 0.2]) turret(u, d, T + 0.42, 0.36, 1.5);
    for (const W of [WALL.w, WALL.n, WALL.s]) gable(W, W === WALL.w ? MID : mid, T + 0.42, 1, W === WALL.w ? -d0 - 0.1 : W === WALL.n ? -a - 0.1 : b - 0.1);
    turned(MID, mid, [[2.85, T + 0.4], [2.75, 20]], 8, STRIPE);
    const ap = 2.77 * Math.cos(Math.PI / 8);
    for (let i = -2; i <= 2; i++) { const k = clock(MID, mid, 18.1, ap, (i * Math.PI) / 4); if (i % 2 === 0) k.face(0.72); else arch(k.W, 0, 15.6, 0.85, 3.2, ap); if (i % 2 === 0) panel(k.W, -0.5, 0.5, 15.7, 16.7, ap + 0.05, LATTICE); }
    turned(MID, mid, [[2.75, 19.7], [2.95, 20], [2.95, 20.2], [3.4, 20.35], [3.4, 20.6], [2.6, 20.66]], 8);
    for (let i = 0; i < 24; i++) { const t = (i / 24) * Math.PI * 2; turned(MID + Math.sin(t) * 2.92, mid + Math.cos(t) * 2.92, [[0.1, 19.75], [0.14, 20.3]], 4, PLAIN, CREAM); }
    onion(MID, mid, 20.66, 2.75, 40);
  }

  // ---------- the shops at the north end, with a terrace over them ----------
  {
    const a = -2.6, H = 4.6;
    box(a, U0, 0, H, 1.3, 14.6, STRIPE, CREAM, 0, ROOF);
    cornice(a, U0 - 0.1, 0.75, 14.6, H, 0.3, 'wn'); box(a, U0, 3.3, H, 0.8, 1.3, CHECK); 
    box(a, U0, H + 0.42, H + 1.35, 0.7, 0.95, RAIL, CREAM, 0); box(a, a + 0.25, H + 0.42, H + 1.35, 0.95, 14.6, RAIL, CREAM, 0);
    for (let i = 0; i <= 3; i++) {
      const u = a + 0.3 + (i * (U0 - 0.6 - a)) / 3;
      box(u - 0.3, u + 0.3, 0, H, 0.65, 1.3, STRIPE); box(u - 0.32, u + 0.32, H + 0.42, H + 1.55, 0.6, 1.1, STRIPE);
      turned(u, 0.85, [[0.12, H + 1.55], [0.3, H + 1.85], [0.2, H + 2.05], [0, H + 2.3]], 8, PLAIN, RED, false);
      if (i === 3) continue;
      const m = u + (U0 - 0.6 - a) / 6, w = (U0 - 0.6 - a) / 6 - 0.36, tint = [0x2f6a4f, 0x27557e, 0xb98a2a][i];
      panel(WALL.w, m - w, m + w, 0, 2.6, -1.27, PLAIN, C([0x4a4d50, 0x2b2a28, 0x3d4a44][i]));
      box(m - w, m + w, 2.62, 3.34, 0.72, 0.8, PLAIN, C(tint));
      // goods hung and stacked at the door
      for (let k = 0; k < 5; k++) box(m - w + 0.1 + k * w * 0.4, m - w + 0.05 + (k + 0.8) * w * 0.4, 0, 0.5 + ((k * 7 + i * 3) % 5) * 0.16, 0.95, 1.27, PLAIN, C([0xc9a227, 0x3d6fa5, 0xb23a48, 0xe3dccb, 0x4f8a5b][(k + i) % 5]));
      const s = lettering(['TEXTILES', 'THREADS', 'BAGS & BELTS'][i], 0.4, 0xfff6dc, WALL.w, m, 2.98, -0.7);
      group.add(s);
    }
    for (const d of [4.6, 8.2, 11.8]) { panel(WALL.n, d - 1.3, d + 1.3, 0, 2.7, -a + 0.04, PLAIN, C(0x2a2724));
      box(a - 0.09, a, 2.7, 2.86, d - 1.38, d + 1.38, PLAIN, C(0x2f6a4f)); for (const k of [-1.38, -0.05, 1.28]) box(a - 0.09, a, 0, 2.7, d + k, d + k + 0.1, PLAIN, C(0x2f6a4f));
      // cards of buttons, ribbons and thread, shelf over shelf
      for (let i = 0; i < 24; i++) { const k = -1.22 + (i % 6) * 0.42 + (i % 6 > 2 ? 0.1 : 0), y = 0.25 + Math.floor(i / 6) * 0.6; panel(WALL.n, d + k, d + k + 0.33, y, y + 0.42, -a + 0.07, PLAIN, C([0xc9a227, 0x3d6fa5, 0xb23a48, 0xe3dccb, 0x4f8a5b, 0xd98a4a, 0x8f5fa3][(i * 5 + Math.round(d)) % 7])); }
      box(a - 0.12, a, 0, H, d + 1.5, d + 2.1, STRIPE); }
  }

  // ---------- the new wing: a taller tower on the street, and the prayer halls behind ----------
  {
    const a = 25.6, b = 31.4, d0 = 0.2, d1 = 6, m = 28.5, mid = 3.1, T = 25;
    box(U1, a, 0, 13, 1.4, 16, STRIPE, CREAM, 0, ROOF);
    box(a, b, 0, T, d0, d1, TWIST);
    [0.4, 5.8, 10.6, 15.4, 20.2].forEach((y, i) => {
      const h = i ? 3.5 : 4.4;
      for (const W of [WALL.w, WALL.n, WALL.s]) {
        if (W !== WALL.w && y < 14) continue;
        const c = W === WALL.w ? m : mid, o = W === WALL.w ? -d0 : W === WALL.n ? -a : b;
        panel(W, c - 1.7, c + 1.7, y + 0.1, y + 4.2, o + 0.04, i % 2 ? CHECK : STRIPE); arch(W, c, y + 0.35, i ? 1.35 : 1.9, h, o + 0.06, !i);
      }
      if (i) cornice(a, b, d0, d1, y - 0.42, 0.32, 'wns', 0.55);
      for (const u of [a + 0.3, b - 0.3]) column(u, d0 - 0.1, y + 0.02, y + (i ? 4.3 : 4.95), 0.27);
      if (i === 2 || i === 4) { box(a - 0.2, b + 0.2, y, y + 0.16, d0 - 1, d0); box(a - 0.2, b + 0.2, y + 0.16, y + 1.05, d0 - 1, d0 - 0.85, RAIL, CREAM, 0); }
    });
    cornice(a, b, d0, d1, T, 0.6, 'wns', 0.5);
    for (const u of [a + 0.2, b - 0.2]) for (const d of [d0 + 0.2, d1 - 0.2]) turret(u, d, T + 0.42, 0.32, 1.2);
    turned(m, mid, [[2.6, T + 0.4], [2.55, 30.4]], 8, STRIPE);
    const ap = 2.57 * Math.cos(Math.PI / 8);
    for (let i = 0; i < 8; i++) arch(clock(m, mid, 0, ap, (i * Math.PI) / 4).W, 0, 26, 0.85, 3.4, ap);
    turned(m, mid, [[2.55, 30.1], [3.2, 30.7], [3.2, 30.95], [2.5, 31]], 8);
    onion(m, mid, 31, 2.65, 40);
  }
  const hall: [number, number][] = [[1.2, 16], [25.6, 16], [25.6, 6], [31.6, 6], [30, 16], [27.6, 31.8], [44.4, 34.5], [41.9, 50.3], [-0.1, 43.5]], H = 20;
  {
    // which way round the outline runs decides which side of a wall is out
    let area = 0;
    hall.forEach(([u, d], i) => { const [q, r] = hall[(i + 1) % hall.length]; area += u * r - q * d; });
    let run = 0;
    hall.forEach(([u, d], i) => {
      const [q, r] = hall[(i + 1) % hall.length], w = Math.hypot(q - u, r - d), nu = ((r - d) / w) * Math.sign(area), nd = (-(q - u) / w) * Math.sign(area);
      const n: V3 = [L.ux * nu + L.dx * nd, 0, L.uz * nu + L.dz * nd], P = (k: number, y: number, o: number): V3 => { const uu = u + (q - u) * k + nu * o, dd = d + (r - d) * k + nd * o; return [px(L, uu, dd), y, pz(L, uu, dd)]; };
      const strip = (y0: number, y1: number, o: number, fin: number, col = RED, v0 = y0) => quad([P(0, y0, o), P(1, y0, o), P(1, y1, o), P(0, y1, o)], n, fin, col, [run, run + w, run + w, run], [v0, v0, v0 + y1 - y0, v0 + y1 - y0]);
      if (i) strip(0, H, 0, WING, CREAM); else strip(6, H, 0, WING, CREAM, 6); strip(H - 1.1, H - 0.2, 0.12, LATTICE); strip(H - 0.2, H + 0.1, 0.35, PLAIN); strip(H + 0.1, H + 1.1, 0, RAIL, CREAM, 0);
      quad([P(0, H + 0.1, 0.35), P(1, H + 0.1, 0.35), P(1, H + 0.1, 0), P(0, H + 0.1, 0)], [0, 1, 0], PLAIN, RED, [0, 0, 0, 0], [0, 0, 0, 0]);
      quad([P(0, H - 1.1, 0.12), P(1, H - 1.1, 0.12), P(1, H - 1.1, 0), P(0, H - 1.1, 0)], [0, -1, 0], PLAIN, RED, [0, 0, 0, 0], [0, 0, 0, 0]);
      run += Math.round(w / 3.2) * 3.2;
    });
    const roof = (l: [number, number][]) => quad(l.map(([u, d]) => [px(L, u, d), H, pz(L, u, d)] as V3), [0, 1, 0], PLAIN, ROOF, l.map(() => 0), l.map(() => 0));
    roof([[25.6, 6], [31.6, 6], [30, 16], [25.6, 16]]); roof([[1.2, 16], [30, 16], [27.6, 31.8], [0.5, 31.8]]); roof([[0.5, 31.8], [27.6, 31.8], [44.4, 34.5], [41.9, 50.3], [-0.1, 43.5]]);
    // a small domed tower on the north corner of the roof
    box(2.4, 7, H, 24, 17.4, 22, STRIPE); cornice(2.4, 7, 17.4, 22, 24, 0.45, 'wn');
    for (const W of [WALL.w, WALL.n]) arch(W, W === WALL.w ? 4.7 : 19.7, H + 0.7, 1.2, 2.7, W === WALL.w ? -17.36 : -2.36);
    for (const u of [2.6, 6.8]) for (const d of [17.6, 21.8]) turret(u, d, 24.4, 0.26, 0.7);
    turned(4.7, 19.7, [[1.8, 24.4], [1.75, 27.7]], 8, STRIPE);
    for (let i = 0; i < 8; i++) arch(clock(4.7, 19.7, 0, 0, (i * Math.PI) / 4).W, 0, 24.9, 0.6, 2.3, 1.77 * Math.cos(Math.PI / 8));
    turned(4.7, 19.7, [[1.75, 27.5], [2.2, 27.95], [2.2, 28.15], [1.7, 28.2]], 8);
    onion(4.7, 19.7, 28.2, 1.85, 28);
  }

  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = uNight;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aFin; varying vec3 vFin;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFin = aFin;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vFin; uniform float uNight; float gLit;
      float run1(float x, float P, float h) { x += h; float n = floor(x / P); return n * 2.0 * h + min(x - n * P, 2.0 * h); }
      float ln(float x, float P, float h, float w) { return clamp((run1(x + w * 0.5, P, h) - run1(x - w * 0.5, P, h)) / w, 0.0, 1.0); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        // how much of each dot is red brick, averaged over what the dot covers
        vec2 p = vFin.xy, w = max(fwidth(p), vec2(0.0015));
        int fin = int(vFin.z + 0.5);
        vec3 red = vec3(0.397, 0.067, 0.045), white = vec3(0.855, 0.79, 0.70);
        float r = -1.0; gLit = 0.0;
        if (fin == ${STRIPE}) r = ln(p.y, 0.64, 0.16, w.y);
        else if (fin == ${CHECK}) { float a = ln(p.x, 0.42, 0.105, w.x), b = ln(p.y, 0.42, 0.105, w.y); r = a + b - 2.0 * a * b; }
        else if (fin == ${TWIST}) { float row = floor(p.y / 0.16); r = mix(ln(p.x + row * 0.135, 0.56, 0.14, w.x), 0.5, smoothstep(0.08, 0.24, w.y)); }
        else if (fin == ${DOME}) {
          float a = ln(p.x * 6.0, 2.0, 0.5, w.x * 6.0), b = ln(p.y, 0.84, 0.21, w.y);
          r = max(0.92 * (a + b - 2.0 * a * b), ln(p.x, 1.0, 0.075, w.x));
        }
        else if (fin == ${RAIL}) {
          float bar = ln(p.x, 0.3, 0.085, w.x), solid = max(1.0 - smoothstep(0.12 - w.y, 0.12 + w.y, p.y), smoothstep(0.76 - w.y, 0.76 + w.y, p.y));
          diffuseColor.rgb = mix(mix(vec3(0.05, 0.012, 0.01), white * 0.9, bar), red, solid);
        }
        else if (fin == ${LATTICE}) r = 1.0 - clamp(ln(p.x + p.y, 0.5, 0.07, w.x + w.y) + ln(p.x - p.y, 0.5, 0.07, w.x + w.y), 0.0, 1.0);
        else if (fin == ${GLASS}) {
          float bar = max(ln(p.x, 0.42, 0.03, w.x), ln(p.y, 0.7, 0.03, w.y));
          diffuseColor.rgb = mix(vec3(0.02, 0.03, 0.03), red * 0.5, bar); gLit = 1.0 - bar;
        }
        else if (fin == ${WING}) {
          // rows of pointed windows, one to a bay on each floor
          float x = abs(fract(p.x / 3.2) - 0.5) * 3.2, y = mod(p.y, 3.8), e = max(w.x, w.y), top = 2.75 - 0.95 * pow(clamp(x / 0.62, 0.0, 1.0), 1.6);
          float d = max(x - 0.62, max(0.8 - y, y - top)), far = smoothstep(0.35, 1.2, e);
          float in1 = 1.0 - smoothstep(-e, e, d), in2 = 1.0 - smoothstep(-e, e, d - 0.2), band = ln(p.y, 3.8, 0.16, w.y);
          float s = ln(p.y, 0.64, 0.16, w.y), a = ln(p.x, 0.42, 0.105, w.x), b = ln(p.y, 0.42, 0.105, w.y);
          r = mix(s, a + b - 2.0 * a * b, step(1.6, y) * step(y, 3.3)); r = max(max(r, in2), band);
          diffuseColor.rgb = mix(mix(white, red, r), vec3(0.02, 0.03, 0.03), mix(in1, 0.16, far)); gLit = mix(in1, 0.16, far) * step(0.45, fract(sin(dot(floor(p / vec2(3.2, 3.8)), vec2(41.3, 289.1))) * 43758.5)); r = -1.0;
        }
        if (r >= 0.0) diffuseColor.rgb = mix(white, red, r);
        // no two bricks quite the same, and rain marks down the walls
        float near = 1.0 - smoothstep(0.02, 0.12, max(w.x, w.y));
        diffuseColor.rgb *= 1.0 - 0.13 * near * fract(sin(dot(floor(p / vec2(0.21, 0.08)), vec2(12.9898, 78.233))) * 43758.5453) - 0.07 * (0.5 + 0.5 * sin(p.x * 1.7 + sin(p.x * 4.1 + p.y * 0.35) * 1.3));
      }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif (int(vFin.z + 0.5) == 7) roughnessFactor = 0.25;')
      // floodlit from the street, brighter higher up where no lamp reaches
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uNight * (diffuseColor.rgb * vec3(1.0, 0.82, 0.6) * 0.2 + vec3(1.0, 0.72, 0.4) * gLit * 0.3);');
  };
  mat.customProgramCacheKey = () => 'red-mosque';
  addLampLight(mat);
  const m = new THREE.Mesh(mb.build(), mat);
  m.castShadow = m.receiveShadow = true;
  group.add(m);
  group.position.set(F.ox, 0, F.oz);

  // ---------- what you bump into ----------
  const solid = (u0: number, u1: number, d0: number, d1: number, h: number, y0 = 0) => collision.addPolygon(rectOf(L, u0, u1, d0, d1, F.ox, F.oz), undefined, h, y0);
  solid(U0, U1, 0.85, 16, TOP + 1.9); solid(-2.6, U0, 0.7, 14.6, 5.9); solid(U1, 25.6, 1.4, 16, 13);
  for (const u of [8, 23]) { solid(u - 1.6, u + 1.6, -0.15, 3.3, TOP + 1.1); solid(u - 1.3, u + 1.3, 0.3, 2.9, 23, TOP + 1); }
  solid(MID - 2.9, MID + 2.9, -0.6, 5.2, 14.6); solid(MID - 2.9, MID + 2.9, -0.5, 5.3, 25.5, 14.6);
  solid(25.5, 31.5, 0, 6, 25.4); solid(25.8, 31.2, 0.4, 5.8, 35.5, 25.4); solid(2.4, 7, 17.4, 22, 31, H);
  collision.addPolygon(hall.flatMap(([u, d]) => [px(F, u, d), pz(F, u, d)]), undefined, H + 1);
  return { group, update(night: number) { uNight.value = night; } };
}
