import * as THREE from 'three';
import type { Flat } from '../types';

/** Once the graphics chip has its copy of a shape that never changes, drop ours: phones have little memory. */
export function dropAfterUpload(g: THREE.BufferGeometry): THREE.BufferGeometry {
  for (const a of [...Object.values(g.attributes), g.index]) {
    if (!(a instanceof THREE.BufferAttribute)) continue;
    a.onUpload(() => { a.array = new (a.array.constructor as Uint16ArrayConstructor)(0); });
  }
  return g;
}

/** Corners that are alike in everything are stored once, and normals and colours in fewer bytes: about a third of the memory. Position, normal and colour only. */
export function packed(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const P = g.getAttribute('position').array, N = g.getAttribute('normal').array, C = g.getAttribute('color').array, n = P.length / 3;
  const nor = new Int8Array(n * 4), col = new Uint16Array(n * 4), pos = new Float32Array(n * 3), ids = new Uint32Array(n), bits = new Int32Array(pos.buffer);
  let size = 1; while (size < n * 2) size *= 2;
  const table = new Int32Array(size).fill(-1);
  let m = 0;
  for (let i = 0; i < n; i++) {
    // written at the end of the list, and left there if it is not in it already
    for (let k = 0; k < 3; k++) { pos[m * 3 + k] = Math.round(P[i * 3 + k] * 1e4) / 1e4 + 0; nor[m * 4 + k] = Math.round(N[i * 3 + k] * 127); col[m * 4 + k] = Math.round(Math.min(1, Math.max(0, C[i * 3 + k])) * 65535); }
    col[m * 4 + 3] = 65535;
    let h = 7;
    for (let k = 0; k < 3; k++) { h = Math.imul(h ^ bits[m * 3 + k], 0x9e3779b1); h ^= h >>> 15; h = Math.imul(h ^ (nor[m * 4 + k] * 65536 + col[m * 4 + k]), 0x85ebca6b); h ^= h >>> 13; }
    let s = (h >>> 0) & (size - 1);
    for (; ; s = (s + 1) & (size - 1)) {
      const q = table[s];
      if (q < 0) { table[s] = ids[i] = m++; break; }
      let same = true;
      for (let k = 0; k < 3 && same; k++) same = bits[q * 3 + k] === bits[m * 3 + k] && nor[q * 4 + k] === nor[m * 4 + k] && col[q * 4 + k] === col[m * 4 + k];
      if (same) { ids[i] = q; break; }
    }
  }
  const from = g.index ? g.index.array : null, count = from ? from.length : n, idx = m > 65535 ? new Uint32Array(count) : new Uint16Array(count);
  for (let i = 0; i < count; i++) idx[i] = ids[from ? from[i] : i];
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', new THREE.BufferAttribute(pos.slice(0, m * 3), 3)); o.setAttribute('normal', new THREE.BufferAttribute(nor.slice(0, m * 4), 4, true)); o.setAttribute('color', new THREE.BufferAttribute(col.slice(0, m * 4), 4, true));
  return o.setIndex(new THREE.BufferAttribute(idx, 1));
}

/** Accumulates triangles for one merged BufferGeometry. */
export class MeshBuilder {
  pos: number[] = [];
  nor: number[] = [];
  idx: number[] = [];
  col: number[] | null;
  extra: Record<string, { size: number; data: number[] }> = {};

  constructor(withColor = false, extra: Record<string, number> = {}) {
    this.col = withColor ? [] : null;
    for (const [k, size] of Object.entries(extra)) this.extra[k] = { size, data: [] };
  }
  get count() { return this.pos.length / 3; }
  private built = false;

  vert(x: number, y: number, z: number, nx = 0, ny = 1, nz = 0, c?: THREE.Color, ex?: Record<string, number[]>) {
    const n = this.pos.push(x, y, z);
    this.nor.push(nx, ny, nz);
    if (this.col && c) this.col.push(c.r, c.g, c.b);
    if (ex) for (const k in ex) { const to = this.extra[k].data; for (const v of ex[k]) to.push(v); }
    return n / 3 - 1;
  }
  tri(a: number, b: number, c: number) { this.idx.push(a, b, c); }

  /** Adds a triangle and flips its winding if the geometric normal disagrees with the wanted normal. */
  triFacing(a: number, b: number, c: number, wx: number, wy: number, wz: number) {
    const p = this.pos;
    const ax = p[a * 3], ay = p[a * 3 + 1], az = p[a * 3 + 2];
    const e1x = p[b * 3] - ax, e1y = p[b * 3 + 1] - ay, e1z = p[b * 3 + 2] - az;
    const e2x = p[c * 3] - ax, e2y = p[c * 3 + 1] - ay, e2z = p[c * 3 + 2] - az;
    const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    if (nx * wx + ny * wy + nz * wz < 0) this.idx.push(a, c, b);
    else this.idx.push(a, b, c);
  }

  /** the same as build, cut into squares `size` metres across that share their points, so that only those in view are drawn */
  tiles(size: number): THREE.BufferGeometry[] {
    const p = this.pos, idx = this.idx, wide = this.count > 65535, whole = this.build(), by = new Map<number, number[]>();
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i], k = Math.floor(p[a * 3] / size) * 1000000 + Math.floor(p[a * 3 + 2] / size);
      let l = by.get(k);
      if (!l) by.set(k, (l = []));
      l.push(a, idx[i + 1], idx[i + 2]);
    }
    return [...by.values()].map((l) => {
      const g = new THREE.BufferGeometry(), b = new THREE.Box3(), v = new THREE.Vector3();
      for (const [n, a] of Object.entries(whole.attributes)) g.setAttribute(n, a);
      g.setIndex(wide ? new THREE.Uint32BufferAttribute(l, 1) : new THREE.Uint16BufferAttribute(l, 1));
      // (their own bounds: the shared points reach across the whole city)
      for (const i of l) b.expandByPoint(v.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]));
      g.boundingBox = b;
      b.getBoundingSphere((g.boundingSphere = new THREE.Sphere()));
      return dropAfterUpload(g);
    });
  }

  /** once only: the lists it was collected in are let go, or they stay for good with whatever still refers to this */
  build(): THREE.BufferGeometry {
    if (this.built) console.warn('shape built twice: the second one is empty');
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    if (this.col) g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    for (const [k, e] of Object.entries(this.extra)) g.setAttribute(k, new THREE.Float32BufferAttribute(e.data, e.size));
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    this.built = true;
    this.pos = []; this.nor = []; this.idx = [];
    if (this.col) this.col = [];
    for (const e of Object.values(this.extra)) e.data = [];
    return dropAfterUpload(g);
  }
}

/** Flat ribbon along a polyline with mitred joints and round end caps. */
export function ribbon(mb: MeshBuilder, p: Flat, width: number, y: number, caps = true, offset = 0) {
  const n = p.length / 2;
  if (n < 2) return;
  const half = width / 2;
  const left: number[] = [];
  for (let i = 0; i < n; i++) {
    // segment normals (left side = (-dz, dx))
    let nx = 0, nz = 0;
    const segN = (a: number, b: number) => {
      const dx = p[b * 2] - p[a * 2], dz = p[b * 2 + 1] - p[a * 2 + 1];
      const l = Math.hypot(dx, dz) || 1;
      return [-dz / l, dx / l];
    };
    let n0: number[] | null = null, n1: number[] | null = null;
    if (i > 0) n0 = segN(i - 1, i);
    if (i < n - 1) n1 = segN(i, i + 1);
    if (n0 && n1) {
      nx = n0[0] + n1[0]; nz = n0[1] + n1[1];
      const l = Math.hypot(nx, nz);
      if (l < 1e-3) { nx = n1[0]; nz = n1[1]; }
      else {
        nx /= l; nz /= l;
        const d = nx * n1[0] + nz * n1[1];
        const m = Math.min(1 / Math.max(d, 0.25), 3);
        nx *= m; nz *= m;
      }
    } else { const s = (n0 ?? n1)!; nx = s[0]; nz = s[1]; }
    const cx = p[i * 2] + nx * offset, cz = p[i * 2 + 1] + nz * offset;
    left.push(
      mb.vert(cx + nx * half, y, cz + nz * half),
      mb.vert(cx - nx * half, y, cz - nz * half),
    );
  }
  for (let i = 0; i < n - 1; i++) {
    const a = left[i * 2], b = left[i * 2 + 1], c = left[i * 2 + 2], d = left[i * 2 + 3];
    mb.triFacing(a, b, c, 0, 1, 0);
    mb.triFacing(b, d, c, 0, 1, 0);
  }
  if (caps && offset === 0) {
    disc(mb, p[0], p[1], half, y);
    disc(mb, p[(n - 1) * 2], p[(n - 1) * 2 + 1], half, y);
  }
}

export function disc(mb: MeshBuilder, x: number, z: number, r: number, y: number, seg = 10) {
  const c = mb.vert(x, y, z);
  const first = mb.count;
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    mb.vert(x + Math.cos(a) * r, y, z + Math.sin(a) * r);
  }
  for (let i = 0; i < seg; i++) mb.triFacing(c, first + i, first + ((i + 1) % seg), 0, 1, 0);
}

/** Dashed centre line along a polyline. */
export function dashes(mb: MeshBuilder, p: Flat, width: number, y: number, dash: number, gap: number) {
  let carry = 0;
  for (let i = 0; i < p.length / 2 - 1; i++) {
    const ax = p[i * 2], az = p[i * 2 + 1], bx = p[i * 2 + 2], bz = p[i * 2 + 3];
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 0.01) continue;
    const ux = (bx - ax) / L, uz = (bz - az) / L;
    let s = carry;
    while (s < L) {
      const e = Math.min(s + dash, L);
      if (e - s > 0.3) ribbon(mb, [ax + ux * s, az + uz * s, ax + ux * e, az + uz * e], width, y, false);
      s += dash + gap;
    }
    carry = s - L;
  }
}

/** Flat polygon (with holes) at height y. */
export function flatPolygon(mb: MeshBuilder, outer: Flat, holes: Flat[] | undefined, y: number, c?: THREE.Color) {
  const toV = (f: Flat) => {
    const v: THREE.Vector2[] = [];
    for (let i = 0; i < f.length; i += 2) v.push(new THREE.Vector2(f[i], f[i + 1]));
    return v;
  };
  const contour = toV(outer);
  const hs = (holes ?? []).map(toV);
  let tris: number[][];
  try { tris = THREE.ShapeUtils.triangulateShape(contour, hs); } catch { return; }
  const base = mb.count;
  for (const v of [contour, ...hs].flat()) mb.vert(v.x, y, v.y, 0, 1, 0, c);
  for (const t of tris) mb.triFacing(base + t[0], base + t[1], base + t[2], 0, 1, 0);
}

/**
 * Instances split into square chunks so the frustum culls the ones off screen.
 * `place(i, m4)` writes the matrix of item i; `color(i, c)` (optional) its colour.
 */
export function chunkedInstances<T extends { x: number; z: number }>(
  items: T[], geo: THREE.BufferGeometry, mat: THREE.Material, chunk: number,
  place: (item: T, m4: THREE.Matrix4) => void, color?: (item: T, c: THREE.Color) => void,
): THREE.InstancedMesh[] {
  const groups = new Map<string, T[]>();
  for (const it of items) {
    const k = `${Math.floor(it.x / chunk)},${Math.floor(it.z / chunk)}`;
    let g = groups.get(k);
    if (!g) groups.set(k, (g = []));
    g.push(it);
  }
  const out: THREE.InstancedMesh[] = [];
  const m4 = new THREE.Matrix4(), c = new THREE.Color();
  for (const list of groups.values()) {
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((it, i) => {
      place(it, m4);
      mesh.setMatrixAt(i, m4);
      if (color) { color(it, c); mesh.setColorAt(i, c); }
    });
    mesh.computeBoundingSphere();
    out.push(mesh);
  }
  return out;
}

/** Hide the chunk meshes in a group whose bounding sphere lies further than `radius` from (x,z). */
/** hide a group's meshes further than `radius` from (x, z); with `shadowRadius`, only those within it cast shadows */
/**
 * For a large group that never moves and gets nothing more: its places are worked out once instead of every picture.
 * Three.js goes through all of them each time, also through what can't be seen, and the city has thousands.
 */
export function still<T extends THREE.Object3D>(group: T): T {
  group.updateMatrixWorld(true);
  group.updateMatrixWorld = () => {};
  return group;
}

/** the same, but only for as long as it is hidden */
export function stillWhenHidden<T extends THREE.Object3D>(group: T): T {
  const go = group.updateMatrixWorld;
  group.updateMatrixWorld = function () { if (this.visible) go.call(this, true); };
  return group;
}

export function cullByDistance(group: THREE.Object3D, x: number, z: number, radius: number, shadowRadius?: number) {
  for (const m of group.children) {
    const s = (m as THREE.InstancedMesh).boundingSphere ?? (m as THREE.Mesh).geometry?.boundingSphere;
    if (!s) continue;
    const d = Math.hypot(s.center.x - x, s.center.z - z) - s.radius;
    m.visible = d < radius;
    if (shadowRadius !== undefined) m.castShadow = d < shadowRadius;
  }
}
