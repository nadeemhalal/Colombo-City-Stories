import * as THREE from 'three';
import type { MeshBuilder } from './geom';
import { type Kit, type RGB, surface } from './interiorKit';
import { type Frame, px, pz } from './towerKit';

// Shapes that are more than boxes, for the grand old buildings: arches, round columns, bowls and slanted things.
// The same tools draw indoors (lit by the room's lamps) and outdoors.

export type P3 = [number, number, number];
/** takes a flat shape: its corners as (u, y, d), the way it faces, its colour, and whether it glows by itself */
export type Put = (pts: P3[], n: P3, col: RGB, glow?: number) => void;

/** indoors: lit by the lamps of the room */
export const inRoom = (k: Kit): Put => (pts, n, col, glow = 0) => {
  const b = k.b, i0 = b.mb.count, [nu, nd] = k.dir(n[0], n[2]), w = b.N(nu, n[1], nd), c = new THREE.Color();
  for (const [u, y, d] of pts) { const [U, D] = k.map(u, d), p = b.P(U, y, D); b.mb.vert(p[0], p[1], p[2], w[0], w[1], w[2], c.copy(col).multiplyScalar(glow || b.shade(U, y, D, nu, n[1], nd)), { aTile: [surface(col, 0, 1, glow)] }); }
  for (let i = 1; i + 1 < pts.length; i++) b.mb.triFacing(i0, i0 + i, i0 + i + 1, ...w);
};
/** outdoors, in the axes of a site */
export const onSite = (mb: MeshBuilder, f: Frame): Put => (pts, n, col) => {
  const i0 = mb.count, w: P3 = [f.ux * n[0] + f.dx * n[2], n[1], f.uz * n[0] + f.dz * n[2]];
  for (const [u, y, d] of pts) mb.vert(px(f, u, d), y, pz(f, u, d), ...w, col);
  for (let i = 1; i + 1 < pts.length; i++) mb.triFacing(i0, i0 + i, i0 + i + 1, ...w);
};
/** the same tools at a spot, turned by any angle: the new d axis looks along (sin a, cos a) */
export const turnedTo = (put: Put, u: number, d: number, a: number): Put => {
  const s = Math.sin(a), c = Math.cos(a), t = (x: number, z: number): [number, number] => [x * c + z * s, -x * s + z * c];
  return (pts, n, col, glow) => put(pts.map(([x, y, z]) => { const [q, r] = t(x, z); return [u + q, y, d + r]; }), [t(n[0], n[2])[0], n[1], t(n[0], n[2])[1]], col, glow);
};

export function carver(put: Put) {
  const box = (u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, col: RGB, glow = 0) => {
    put([[u0, y0, d0], [u1, y0, d0], [u1, y1, d0], [u0, y1, d0]], [0, 0, -1], col, glow); put([[u0, y0, d1], [u1, y0, d1], [u1, y1, d1], [u0, y1, d1]], [0, 0, 1], col, glow);
    put([[u0, y0, d0], [u0, y0, d1], [u0, y1, d1], [u0, y1, d0]], [-1, 0, 0], col, glow); put([[u1, y0, d0], [u1, y0, d1], [u1, y1, d1], [u1, y1, d0]], [1, 0, 0], col, glow);
    put([[u0, y1, d0], [u1, y1, d0], [u1, y1, d1], [u0, y1, d1]], [0, 1, 0], col, glow); if (y0 > 0.3) put([[u0, y0, d0], [u1, y0, d0], [u1, y0, d1], [u0, y0, d1]], [0, -1, 0], col, glow);
  };
  /** a round shape standing at (u, d): outline of [radius, height]; the colour may change with each step of it */
  const round = (u: number, d: number, line: [number, number][], seg: number, col: RGB | ((i: number, s: number) => RGB), glow = 0) => {
    for (let i = 0; i + 1 < line.length; i++) {
      const [r0, y0] = line[i], [r1, y1] = line[i + 1], l = Math.hypot(r1 - r0, y1 - y0) || 1, nr = (y1 - y0) / l, ny = (r0 - r1) / l;
      for (let s = 0; s < seg; s++) {
        const a = (s / seg) * Math.PI * 2, b = ((s + 1) / seg) * Math.PI * 2, m = (a + b) / 2, at = (q: number, r: number, y: number): P3 => [u + Math.sin(q) * r, y, d + Math.cos(q) * r];
        const pts = [at(a, r0, y0), at(b, r0, y0), at(b, r1, y1), at(a, r1, y1)];
        put(r0 <= 0 ? [pts[0], pts[2], pts[3]] : r1 <= 0 ? pts.slice(0, 3) : pts, [Math.sin(m) * nr, ny, Math.cos(m) * nr], typeof col === 'function' ? col(i, s) : col, glow);
      }
    }
  };
  /** a piece of wall from u - half to u + half with a round-headed opening r wide on each side of u; it springs from y */
  const arch = (u: number, half: number, r: number, y: number, top: number, d0: number, d1: number, wall: RGB, stones: [RGB, RGB], w = 0.3, N = 14) => {
    const R = Math.min(r + w, half - 0.01, top - y - 0.02), at = (i: number, q: number, d: number): P3 => { const t = (i / N) * Math.PI; return [u - Math.cos(t) * q, y + Math.sin(t) * q, d]; };
    for (const [d, s] of [[d0, -1], [d1, 1]] as const) {
      for (let i = 0; i < N; i++) {
        put([at(i, r, d), at(i + 1, r, d), at(i + 1, R, d), at(i, R, d)], [0, 0, s], stones[i % 2]);
        const a = at(i, R, d), b = at(i + 1, R, d);
        put([a, b, [b[0], top, d], [a[0], top, d]], [0, 0, s], wall);
      }
      for (const q of [-1, 1]) put([[u + q * R, y, d], [u + q * half, y, d], [u + q * half, top, d], [u + q * R, top, d]], [0, 0, s], wall);
    }
    for (let i = 0; i < N; i++) { const t = ((i + 0.5) / N) * Math.PI; put([at(i, r, d0), at(i + 1, r, d0), at(i + 1, r, d1), at(i, r, d1)], [Math.cos(t), -Math.sin(t), 0], stones[i % 2]); }
  };
  return { put, box, round, arch };
}
