import * as THREE from 'three';
import type { MeshBuilder } from './geom';
import { type Frame, box, face, px, pz } from './towerKit';

// Shapes for Colombo's older buildings, placed in a wall's own frame: arched walls, tiled roofs, columns, balustrades.

type P3 = [number, number, number];
const at = (f: Frame, u: number, y: number, d: number): P3 => [px(f, u, d), y, pz(f, u, d)];
const dir = (f: Frame, u: number, y: number, d: number): P3 => { const l = Math.hypot(u, y, d); return [(f.ux * u + f.dx * d) / l, y / l, (f.uz * u + f.dz * d) / l]; };

/** a tiled roof sloping up from all four sides; vent: little white gables at both ends of the ridge */
export function hipRoof(mb: MeshBuilder, f: Frame, u0: number, u1: number, d0: number, d1: number, y: number, pitch: number, tile: THREE.Color, trim: THREE.Color, over = 0.9, vent = false) {
  u0 -= over; u1 += over; d0 -= over; d1 += over;
  box(mb, f, u0, u1, y - 0.28, y, d0, d1, trim);
  const along = u1 - u0 >= d1 - d0, half = Math.min(u1 - u0, d1 - d0) / 2, rise = half * pitch, um = (u0 + u1) / 2, dm = (d0 + d1) / 2;
  const a: P3 = along ? at(f, u0 + half, y + rise, dm) : at(f, um, y + rise, d0 + half), b: P3 = along ? at(f, u1 - half, y + rise, dm) : at(f, um, y + rise, d1 - half);
  const A = at(f, u0, y, d0), B = at(f, u1, y, d0), C = at(f, u1, y, d1), D = at(f, u0, y, d1);
  const quad = (c: P3[], n: P3) => face(mb, c as [P3, P3, P3, P3], n, tile);
  if (along) {
    quad([A, B, b, a], dir(f, 0, half, -rise)); quad([D, C, b, a], dir(f, 0, half, rise));
    quad([A, D, a, a], dir(f, -rise, half, 0)); quad([B, C, b, b], dir(f, rise, half, 0));
  } else {
    quad([A, D, b, a], dir(f, -rise, half, 0)); quad([B, C, b, a], dir(f, rise, half, 0));
    quad([A, B, a, a], dir(f, 0, half, -rise)); quad([D, C, b, b], dir(f, 0, half, rise));
  }
  if (!vent) return;
  // a gable standing in the front and the back slope, with its own little roof
  const w = half * 0.42, out = half * 0.4, base = y + rise * 0.6, top = y + rise * 1.12;
  for (const s of [-1, 1]) {
    const e = s > 0 ? d1 : d0, d = e - s * out, inn = dm;
    const L = at(f, um - w, base, d), R = at(f, um + w, base, d), T = at(f, um, top, d), Ti = at(f, um, top, inn), n = dir(f, 0, 0, s);
    face(mb, [L, R, T, T], n, trim);
    for (const k of [-1, 1]) face(mb, [at(f, um + k * (w + 0.35), base - 0.12, d + s * 0.3), at(f, um, top + 0.12, d + s * 0.3), [Ti[0], Ti[1] + 0.12, Ti[2]], at(f, um + k * (w + 0.35), base - 0.12, inn)], dir(f, k * (top - base), w, 0), tile);
  }
}

/** a wall with round-headed openings, `thick` deep behind its face at d */
export function archWall(mb: MeshBuilder, f: Frame, u0: number, u1: number, y0: number, y1: number, d: number, thick: number, arches: { u: number; w: number; spring: number }[], col: THREE.Color, inside = col) {
  let from = u0;
  const N = 10;
  for (const { u, w, spring } of arches) {
    const r = w / 2;
    box(mb, f, from, u - r, y0, y1, d - thick, d, col, false);
    for (let i = 0; i < N; i++) {
      const a0 = Math.PI * (1 - i / N), a1 = Math.PI * (1 - (i + 1) / N);
      const x0 = u + Math.cos(a0) * r, x1 = u + Math.cos(a1) * r, h0 = spring + Math.sin(a0) * r, h1 = spring + Math.sin(a1) * r;
      face(mb, [at(f, x0, h0, d), at(f, x1, h1, d), at(f, x1, y1, d), at(f, x0, y1, d)], dir(f, 0, 0, 1), col);
      face(mb, [at(f, x0, h0, d - thick), at(f, x1, h1, d - thick), at(f, x1, y1, d - thick), at(f, x0, y1, d - thick)], dir(f, 0, 0, -1), inside);
      const m = (a0 + a1) / 2;
      face(mb, [at(f, x0, h0, d), at(f, x1, h1, d), at(f, x1, h1, d - thick), at(f, x0, h0, d - thick)], dir(f, -Math.cos(m), -Math.sin(m), 0), inside);
    }
    from = u + r;
  }
  box(mb, f, from, u1, y0, y1, d - thick, d, col, false);
}

/** a glass pane, flat or round-headed; `id` picks which windows are lit at night */
export function pane(glass: MeshBuilder, f: Frame, u: number, w: number, y0: number, y1: number, d: number, id: number, arch = false) {
  const r = w / 2, a = id * 10 + 5, n = dir(f, 0, 0, 1), top = arch ? y1 - r : y1;
  face(glass, [at(f, u - r, y0, d), at(f, u + r, y0, d), at(f, u + r, top, d), at(f, u - r, top, d)], n, undefined, [a - r, a + r, a + r, a - r]);
  if (arch) for (let i = 0; i < 8; i++) {
    const p = (Math.PI * i) / 8, q = (Math.PI * (i + 1)) / 8;
    face(glass, [at(f, u, top, d), at(f, u + Math.cos(p) * r, top + Math.sin(p) * r, d), at(f, u + Math.cos(q) * r, top + Math.sin(q) * r, d), at(f, u + Math.cos(q) * r, top + Math.sin(q) * r, d)], n, undefined, [a, a + Math.cos(p) * r, a + Math.cos(q) * r, a + Math.cos(q) * r]);
  }
}

/** sloping cloth over a window */
export function awning(mb: MeshBuilder, f: Frame, u: number, w: number, y: number, d: number, col: THREE.Color, drop = 0.55, out = 0.6) {
  const r = w / 2;
  face(mb, [at(f, u - r, y, d), at(f, u + r, y, d), at(f, u + r, y - drop, d + out), at(f, u - r, y - drop, d + out)], dir(f, 0, out, drop), col);
  face(mb, [at(f, u - r, y - drop, d + out), at(f, u + r, y - drop, d + out), at(f, u + r, y - drop - 0.18, d + out), at(f, u - r, y - drop - 0.18, d + out)], dir(f, 0, 0, 1), col);
  for (const s of [-1, 1]) face(mb, [at(f, u + s * r, y, d), at(f, u + s * r, y - drop, d + out), at(f, u + s * r, y - drop, d), at(f, u + s * r, y - drop, d)], dir(f, s, 0, 0), col);
}

/** stone railing: two rails, balusters, and a post every few metres */
export function balustrade(mb: MeshBuilder, f: Frame, u0: number, u1: number, y: number, d: number, col: THREE.Color) {
  box(mb, f, u0, u1, y, y + 0.14, d - 0.14, d + 0.14, col, false);
  box(mb, f, u0, u1, y + 0.82, y + 1, d - 0.16, d + 0.16, col);
  const bays = Math.max(1, Math.round((u1 - u0) / 4)), w = (u1 - u0) / bays;
  for (let i = 0; i <= bays; i++) box(mb, f, u0 + i * w - 0.24, u0 + i * w + 0.24, y, y + 1.08, d - 0.2, d + 0.2, col, false);
  const n = Math.round((u1 - u0) / 0.42);
  for (let i = 0; i < n; i++) { const u = u0 + ((i + 0.5) * (u1 - u0)) / n; box(mb, f, u - 0.07, u + 0.07, y + 0.14, y + 0.82, d - 0.07, d + 0.07, col, false); }
}

/** a round column with a base and a capital */
export function column(mb: MeshBuilder, f: Frame, u: number, d: number, y0: number, y1: number, r: number, col: THREE.Color) {
  const x = px(f, u, d), z = pz(f, u, d), S = 10;
  box(mb, f, u - r * 1.35, u + r * 1.35, y0, y0 + 0.4, d - r * 1.35, d + r * 1.35, col, false);
  box(mb, f, u - r * 1.4, u + r * 1.4, y1 - 0.45, y1, d - r * 1.3, d + r * 1.3, col);
  const b = mb.count;
  for (let i = 0; i <= S; i++) { const a = (i / S) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); mb.vert(x + c * r, y0 + 0.4, z + s * r, c, 0, s, col); mb.vert(x + c * r * 0.86, y1 - 0.45, z + s * r * 0.86, c, 0, s, col); }
  for (let i = 0; i < S; i++) { const a = ((i + 0.5) / S) * Math.PI * 2, k = b + i * 2, n: P3 = [Math.cos(a), 0, Math.sin(a)]; mb.triFacing(k, k + 1, k + 2, ...n); mb.triFacing(k + 1, k + 3, k + 2, ...n); }
}
