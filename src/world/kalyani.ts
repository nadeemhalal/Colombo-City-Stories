import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { CityData, Flat } from '../types';
import type { Collision } from './collision';
import { type DeckLine, type Decks, SLAB, WALLED, deckHeight } from './decks';
import { MeshBuilder } from './geom';
import { surfaceMaterial } from './ground';
import { RoadIndex } from './roads';
import { addLampLight } from './lamplight';

// The Golden Gate Kalyani: a cable-stayed road bridge over the Kelani, opened in 2021. Two pairs of white
// masts whose legs sweep under the deck in one curve and end in a beak, golden cables down both edges, and at
// night a wash of pink, purple and blue. Built from its photographs; the plan of the roads is the map's.

const TOP = 0.07; // the road surface, as on the streets
const CONCRETE = new THREE.Color(0xbdb9ae), PALE = new THREE.Color(0xd6d3ca), SHADE = new THREE.Color(0x9c988e), WHITE = new THREE.Color(0xf0eee8);
/** the towers, in metres along the northbound road, one on each bank; and the cables' spacing along the deck */
const TOWERS = [742, 918], CABLES = 10, FIRST = 20, STEP = 7.4;
const MAST = 25; // above the deck

type V3 = [number, number, number];

function quad(mb: MeshBuilder, a: V3, b: V3, c: V3, d: V3, nx: number, ny: number, nz: number, col?: THREE.Color) {
  const v = [a, b, c, d].map((p) => mb.vert(p[0], p[1], p[2], nx, ny, nz, col));
  mb.triFacing(v[0], v[1], v[2], nx, ny, nz);
  mb.triFacing(v[0], v[2], v[3], nx, ny, nz);
}

/** a place on a road's own deck, seen from above */
function inside(l: DeckLine, x: number, z: number): boolean {
  for (let i = 0; i + 1 < l.x.length; i++) {
    if (Math.abs(l.x[i] - x) > 16 || Math.abs(l.z[i] - z) > 16) continue;
    const dx = l.x[i + 1] - l.x[i], dz = l.z[i + 1] - l.z[i], t = Math.max(0, Math.min(1, ((x - l.x[i]) * dx + (z - l.z[i]) * dz) / (dx * dx + dz * dz || 1)));
    if (Math.hypot(x - l.x[i] - dx * t, z - l.z[i] - dz * t) < l.half) return true;
  }
  return false;
}

/** sideways direction (to the left of travel) at every point, stretched at the bends so the edges stay parallel */
function sides(l: DeckLine): { x: number; z: number }[] {
  return l.x.map((_, i) => {
    const seg = (k: number) => { const dx = l.x[k + 1] - l.x[k], dz = l.z[k + 1] - l.z[k], d = Math.hypot(dx, dz) || 1; return { x: dz / d, z: -dx / d }; };
    const a = seg(Math.max(0, i - 1)), b = seg(Math.min(l.x.length - 2, i)), m = { x: a.x + b.x, z: a.z + b.z }, d = Math.hypot(m.x, m.z) || 1;
    m.x /= d; m.z /= d;
    const k = Math.min(1.5, 1 / Math.max(0.5, m.x * b.x + m.z * b.z));
    return { x: m.x * k, z: m.z * k };
  });
}

export interface Kalyani { group: THREE.Group; update(t: number, night: number): void }

export function buildKalyani(city: CityData, decks: Decks, collision: Collision): Kalyani {
  const group = new THREE.Group();
  group.name = 'kalyani';
  let cables: THREE.MeshStandardMaterial | null = null;
  const uNight = { value: 0 }, uTime = { value: 0 };
  if (!decks.lines.length) return { group, update: () => {} };

  const road = new MeshBuilder(), marks = new MeshBuilder(), body = new MeshBuilder(true);
  const roads = decks.lines.slice();
  const north = roads.filter((l) => l.road!.n === 'Golden Gate Kalyani' && l.s[l.s.length - 1] > 900).sort((a, b) => b.s[b.s.length - 1] - a.s[a.s.length - 1]);

  // the strip between the two carriageways, wherever they run side by side
  const median = (a: DeckLine, b: DeckLine) => {
    let run: DeckLine | null = null;
    const end = () => { if (run && run.x.length > 1) decks.add(run); run = null; };
    for (let i = 0; i < a.x.length; i++) {
      let bd = 17, qx = 0, qz = 0, qy = 0;
      for (let k = 0; k + 1 < b.x.length; k++) {
        const dx = b.x[k + 1] - b.x[k], dz = b.z[k + 1] - b.z[k], l2 = dx * dx + dz * dz, t = ((a.x[i] - b.x[k]) * dx + (a.z[i] - b.z[k]) * dz) / l2;
        if (t < 0 || t > 1) continue;
        const x = b.x[k] + dx * t, z = b.z[k] + dz * t, d = Math.hypot(a.x[i] - x, a.z[i] - z);
        if (d < bd) { bd = d; qx = x; qz = z; qy = b.y[k] + (b.y[k + 1] - b.y[k]) * t; }
      }
      if (bd >= 17 || Math.abs(qy - a.y[i]) > 0.8) { end(); continue; }
      run ??= { road: null, half: 0, x: [], z: [], y: [], s: [] };
      // drawn over a hair of both roads; the walkable strip is as wide as its widest place
      const n = run.x.length, x = (a.x[i] + qx) / 2, z = (a.z[i] + qz) / 2;
      run.s.push(n ? run.s[n - 1] + Math.hypot(x - run.x[n - 1], z - run.z[n - 1]) : 0);
      run.x.push(x); run.z.push(z); run.y.push((a.y[i] + qy) / 2);
      run.half = Math.max(run.half, bd / 2 - Math.min(a.half, b.half) + 0.3, 0.8);
    }
    end();
  };
  if (north.length > 1) {
    median(north[0], north[1]);
    // on down the far side, where it becomes the expressway
    const on = roads.filter((l) => /Expressway/.test(l.road!.n ?? ''));
    if (on.length === 2) median(on[0], on[1]);
  }
  // and between the two halves of a flyover
  for (const a of roads) for (const b of roads) if (a.road!.t && a.road!.o && a.road!.n && a !== b && a.road!.n === b.road!.n && a.x[0] < b.x[0]) median(a, b);
  /** where a ramp is still on the ground, its paint stops on the asphalt of the streets */
  const streets = new RoadIndex(city.roads, (r) => !r.up && r.t <= 5);

  // ---------------------------------------------------------------- decks
  for (const l of decks.lines) {
    const n = l.x.length, S = sides(l), H = l.half;
    const P = (i: number, u: number, dy: number, abs = false): V3 => [l.x[i] + S[i].x * u, abs ? dy : l.y[i] + dy, l.z[i] + S[i].z * u];
    if (!l.road) {
      // a low kerb down the middle, and concrete out to the two roads
      for (let i = 0; i + 1 < n; i++) {
        quad(body, P(i, -H, TOP + 0.012), P(i, H, TOP + 0.012), P(i + 1, H, TOP + 0.012), P(i + 1, -H, TOP + 0.012), 0, 1, 0, SHADE);
        quad(body, P(i, -0.42, 0.34), P(i, 0.42, 0.34), P(i + 1, 0.42, 0.34), P(i + 1, -0.42, 0.34), 0, 1, 0, PALE);
        for (const k of [1, -1]) quad(body, P(i, 0.42 * k, 0.34), P(i + 1, 0.42 * k, 0.34), P(i + 1, 0.42 * k, TOP), P(i, 0.42 * k, TOP), S[i].x * k, 0, S[i].z * k, CONCRETE);
        if (l.y[i] > WALLED) quad(body, P(i, -H, -0.4), P(i, H, -0.4), P(i + 1, H, -0.4), P(i + 1, -H, -0.4), 0, -1, 0, SHADE);
      }
      continue;
    }
    const W = l.road.w / 2;
    /** the edge runs on into another road at the same height: no parapet, no line */
    const beside = (i: number, u: number) => { const p = P(i, u, 0); return roads.some((q) => q !== l && inside(q, p[0], p[2])); };
    const joins = (i: number, u: number) => { const p = P(i, u, 0); return decks.level(p[0], p[2], l.y[i], 0.9, 0.9, l) !== null; };
    for (let i = 0; i + 1 < n; i++) {
      const j = i + 1, y = (l.y[i] + l.y[j]) / 2;
      quad(road, P(i, -H, TOP), P(i, H, TOP), P(j, H, TOP), P(j, -H, TOP), 0, 1, 0);
      if (y > WALLED) {
        // a box girder with the edges cut away underneath
        quad(body, P(i, -H * 0.6, -SLAB), P(i, H * 0.6, -SLAB), P(j, H * 0.6, -SLAB), P(j, -H * 0.6, -SLAB), 0, -1, 0, SHADE);
        for (const k of [1, -1]) {
          quad(body, P(i, H * k, TOP), P(j, H * k, TOP), P(j, H * k, -0.5), P(i, H * k, -0.5), S[i].x * k, 0, S[i].z * k, PALE);
          quad(body, P(i, H * k, -0.5), P(j, H * k, -0.5), P(j, H * k * 0.6, -SLAB), P(i, H * k * 0.6, -SLAB), S[i].x * k * 0.55, -0.83, S[i].z * k * 0.55, CONCRETE);
        }
      } else if (y > 0.12) for (const k of [1, -1]) quad(body, P(i, H * k, TOP), P(j, H * k, TOP), P(j, H * k, -0.2, true), P(i, H * k, -0.2, true), S[i].x * k, 0, S[i].z * k, CONCRETE);
      if ((l.y[i] > WALLED) !== (l.y[j] > WALLED)) {
        // where the ground under the ramp stops
        const k = l.y[i] > WALLED ? i : j, o = k === i ? j : i, dx = l.x[k] - l.x[o], dz = l.z[k] - l.z[o], d = Math.hypot(dx, dz) || 1;
        quad(body, P(k, -H, 0), P(k, H, 0), P(k, H, -0.2, true), P(k, -H, -0.2, true), dx / d, 0, dz / d, CONCRETE);
      }
      for (const k of [1, -1]) {
        const m = W * k - 0.25 * k, open = joins(i, (H + 0.35) * k) || joins(j, (H + 0.35) * k);
        const flat = l.y[i] < 0.3 && [m, m + 0.5 * k].some((u) => [i, j].some((q) => { const p = P(q, u, 0); return streets.on(p[0], p[2], -0.1); }));
        if (!flat && (!open || !(beside(i, (H + 0.1) * k) || beside(j, (H + 0.1) * k)))) quad(marks, P(i, m - 0.07, TOP + 0.02), P(i, m + 0.07, TOP + 0.02), P(j, m + 0.07, TOP + 0.02), P(j, m - 0.07, TOP + 0.02), 0, 1, 0);
        if (open || y < 0.45) continue;
        // concrete parapet with a steel rail along the top
        const a = H * k, b = (H - 0.28) * k;
        // closed off where it begins or ends
        for (const [q, o, was] of [[i, j, i - 1], [j, i, j + 1]] as const) {
          const gone = was < 0 || was >= n || (l.y[was] + l.y[q]) / 2 < 0.45 || joins(was, (H + 0.35) * k);
          if (!gone) continue;
          const dx = l.x[q] - l.x[o], dz = l.z[q] - l.z[o], d = Math.hypot(dx, dz) || 1;
          quad(body, P(q, a, 0.72), P(q, b, 0.72), P(q, b, 0), P(q, a, 0), dx / d, 0, dz / d, PALE);
        }
        quad(body, P(i, a, 0.72), P(j, a, 0.72), P(j, a, 0), P(i, a, 0), S[i].x * k, 0, S[i].z * k, PALE);
        quad(body, P(i, b, 0.72), P(j, b, 0.72), P(j, b, 0), P(i, b, 0), -S[i].x * k, 0, -S[i].z * k, PALE);
        quad(body, P(i, a, 0.72), P(j, a, 0.72), P(j, b, 0.72), P(i, b, 0.72), 0, 1, 0, PALE);
        quad(body, P(i, a, 1.08), P(j, a, 1.08), P(j, a, 0.99), P(i, a, 0.99), S[i].x * k, 0, S[i].z * k, SHADE);
        quad(body, P(i, a - 0.08 * k, 1.08), P(j, a - 0.08 * k, 1.08), P(j, a - 0.08 * k, 0.99), P(i, a - 0.08 * k, 0.99), -S[i].x * k, 0, -S[i].z * k, SHADE);
        quad(body, P(i, a, 1.08), P(j, a, 1.08), P(j, a - 0.08 * k, 1.08), P(i, a - 0.08 * k, 1.08), 0, 1, 0, SHADE);
      }
    }
    // dashes between the two lanes
    if (l.road.w > 8 || !l.road.o) for (let s = 2; s + 3 < l.s[n - 1]; s += 8) {
      const at = (d: number, u: number): V3 => {
        let i = 0; while (i + 2 < n && l.s[i + 1] < d) i++;
        const t = (d - l.s[i]) / (l.s[i + 1] - l.s[i] || 1), a = P(i, u, TOP + 0.02), b = P(i + 1, u, TOP + 0.02);
        return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
      };
      const e = at(s + 1.5, 0);
      if (e[1] < 0.4 && streets.on(e[0], e[2], -0.3)) continue;
      quad(marks, at(s, -0.07), at(s, 0.07), at(s + 3, 0.07), at(s + 3, -0.07), 0, 1, 0);
    }
  }

  // ---------------------------------------------------------------- the towers
  const A = north[0], B = north[1];
  /** the middle of the whole bridge, `s` metres along the northbound road: place, direction of travel, left, half its width, height */
  const mid = (s: number) => {
    let i = 0; while (i + 2 < A.x.length && A.s[i + 1] < s) i++;
    const len = A.s[i + 1] - A.s[i], t = (s - A.s[i]) / len, tx = (A.x[i + 1] - A.x[i]) / len, tz = (A.z[i + 1] - A.z[i]) / len;
    const x = A.x[i] + tx * len * t, z = A.z[i] + tz * len * t, lx = tz, lz = -tx;
    // straight across to the other road
    let u = 0, bd = 1e9;
    for (let k = 0; k + 1 < B.x.length; k++) {
      const ax = B.x[k] - x, az = B.z[k] - z, bx = B.x[k + 1] - x, bz = B.z[k + 1] - z, a = ax * tx + az * tz, b = bx * tx + bz * tz;
      if (a === b || a * b > 0) continue;
      const q = a / (a - b), across = (ax + (bx - ax) * q) * lx + (az + (bz - az) * q) * lz;
      if (Math.abs(across) < bd) { bd = Math.abs(across); u = across; }
    }
    return { x: x + (lx * u) / 2, z: z + (lz * u) / 2, tx, tz, lx, lz, half: Math.abs(u) / 2 + A.half, y: deckHeight(A, s) };
  };
  const steel: THREE.BufferGeometry[] = [], white: THREE.BufferGeometry[] = [];
  const spots: { x: number; z: number }[] = [];
  if (A && B) for (const s0 of TOWERS) {
    const c = mid(s0), y = c.y, h = c.half, m4 = new THREE.Matrix4();
    // drawn across the road (u) and up (v), then given its thickness along it
    const half = (k: 1 | -1, sh: THREE.Shape) => {
      const T = y + MAST, a = h + 0.55, o = h + 3;
      if (k === 1) {
        // from the middle of the foot: out, up the leg, the beak, and down the inside
        sh.lineTo(h * 0.72, -1.5);
        sh.bezierCurveTo(h * 1.02, -0.6, o + 0.2, y * 0.42, o + 0.1, y + 1);
        sh.lineTo(o - 0.35, T - 7);
        sh.bezierCurveTo(o - 0.4, T - 3.2, o + 0.5, T - 1.2, o + 2.4, T + 0.6);
        sh.bezierCurveTo(o - 0.2, T + 0.9, a + 0.1, T - 0.6, a, T - 4.5);
        sh.lineTo(a, y - 0.4);
        sh.bezierCurveTo(a - 0.1, y - 2.6, h * 0.86, y - SLAB - 1, h * 0.6, y - SLAB - 1.05);
      } else {
        sh.lineTo(-h * 0.6, y - SLAB - 1.05);
        sh.bezierCurveTo(-h * 0.86, y - SLAB - 1, -a + 0.1, y - 2.6, -a, y - 0.4);
        sh.lineTo(-a, T - 4.5);
        sh.bezierCurveTo(-a - 0.1, T - 0.6, -o + 0.2, T + 0.9, -o - 2.4, T + 0.6);
        sh.bezierCurveTo(-o - 0.5, T - 1.2, -o + 0.4, T - 3.2, -o + 0.35, T - 7);
        sh.lineTo(-o - 0.1, y + 1);
        sh.bezierCurveTo(-o - 0.2, y * 0.42, -h * 1.02, -0.6, -h * 0.72, -1.5);
        sh.lineTo(0, -1.5);
      }
    };
    const sh = new THREE.Shape();
    sh.moveTo(0, -1.5);
    half(1, sh); half(-1, sh);
    const g = new THREE.ExtrudeGeometry(sh, { depth: 3.4, bevelEnabled: true, bevelThickness: 0.3, bevelSize: 0.22, bevelSegments: 2, curveSegments: 14 });
    g.translate(0, 0, -1.7);
    // wider along the road at the bottom than at the top
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * (1.45 - 0.62 * THREE.MathUtils.clamp((p.getY(i) + 1) / (y + MAST), 0, 1)));
    g.computeVertexNormals();
    m4.makeBasis(new THREE.Vector3(c.lx, 0, c.lz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-c.tx, 0, -c.tz)).setPosition(c.x, 0, c.z);
    // (left, up, back) is a right-handed frame only if left x up = back
    if (m4.determinant() < 0) m4.makeBasis(new THREE.Vector3(c.lx, 0, c.lz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(c.tx, 0, c.tz)).setPosition(c.x, 0, c.z);
    g.applyMatrix4(m4);
    g.deleteAttribute('uv');
    white.push(g);
    const rect = (u0: number, u1: number, d: number): Flat => [[u0, -d], [u1, -d], [u1, d], [u0, d]].flatMap(([u, e]) => [c.x + c.lx * u + c.tx * e, c.z + c.lz * u + c.tz * e]);
    collision.addPolygon(rect(-h * 0.85, h * 0.85, 2.3), undefined, y - SLAB - 1);
    for (const k of [1, -1]) collision.addPolygon(rect(...([(h + 0.5) * k, (h + 3) * k].sort((a, b) => a - b) as [number, number]), 2.2), undefined, y + MAST - 1);
    spots.push({ x: c.x, z: c.z });

    // the cables: from the mast out to the edges of the deck, over the river and back to the bank
    const from = new THREE.Vector3(), to = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), v = new THREE.Vector3();
    for (const way of [1, -1]) for (let i = 0; i < CABLES; i++) {
      const e = mid(s0 + way * (FIRST + i * STEP));
      for (const k of [1, -1]) {
        from.set(c.x + c.lx * (h + 1.1) * k + c.tx * way * 1.2, y + 8.5 + i * 1.32, c.z + c.lz * (h + 1.1) * k + c.tz * way * 1.2);
        to.set(e.x + e.lx * (e.half + 0.12) * k, e.y - 0.1, e.z + e.lz * (e.half + 0.12) * k);
        v.subVectors(to, from);
        const len = v.length();
        const cyl = new THREE.CylinderGeometry(0.1, 0.1, len, 6, 1, true);
        cyl.applyMatrix4(m4.compose(from.clone().addScaledVector(v, 0.5), q.setFromUnitVectors(up, v.normalize()), new THREE.Vector3(1, 1, 1)));
        cyl.deleteAttribute('uv');
        steel.push(cyl);
        // the anchor on the edge of the deck
        const box = new THREE.BoxGeometry(0.5, 1.1, 0.8).toNonIndexed();
        box.applyMatrix4(m4.makeRotationY(Math.atan2(e.tx, e.tz)).setPosition(to.x, e.y - 0.35, to.z));
        const bp = box.getAttribute('position'), bn = box.getAttribute('normal'), base = body.count;
        for (let q = 0; q < bp.count; q++) body.vert(bp.getX(q), bp.getY(q), bp.getZ(q), bn.getX(q), bn.getY(q), bn.getZ(q), PALE);
        for (let q = 0; q < bp.count; q += 3) body.tri(base + q, base + q + 1, base + q + 2);
      }
    }
  }

  // ---------------------------------------------------------------- piers
  const boxes = roads.map((l) => [Math.min(...l.x) - 60, Math.max(...l.x) + 60, Math.min(...l.z) - 60, Math.max(...l.z) + 60]);
  const below = city.roads.filter((r) => !r.up).map((r) => ({ p: r.p, w: r.w / 2 + (r.t < 6 ? 1.9 : 0.4) })).concat(city.rails.map((p) => ({ p, w: 2.6 }))).filter(({ p }) => boxes.some((b) => { for (let i = 0; i < p.length; i += 2) if (p[i] > b[0] && p[i] < b[1] && p[i + 1] > b[2] && p[i + 1] < b[3]) return true; return false; }));
  // every piece of them, by the squares it may matter in
  const SQ = 40, squares = new Map<number, [Flat, number, number][]>(), sq = (a: number, b: number) => (a + 5000) * 10000 + b + 5000;
  for (const { p, w } of below) for (let i = 0; i + 3 < p.length; i += 2)
    for (let a = Math.floor((Math.min(p[i], p[i + 2]) - 12) / SQ); a <= Math.floor((Math.max(p[i], p[i + 2]) + 12) / SQ); a++)
      for (let b = Math.floor((Math.min(p[i + 1], p[i + 3]) - 12) / SQ); b <= Math.floor((Math.max(p[i + 1], p[i + 3]) + 12) / SQ); b++) { const k = sq(a, b), l = squares.get(k); if (l) l.push([p, w, i]); else squares.set(k, [[p, w, i]]); }
  const clear = (x: number, z: number, r: number) => {
    for (const [p, w, i] of squares.get(sq(Math.floor(x / SQ), Math.floor(z / SQ))) ?? []) {
      const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1];
      if (Math.min(p[i], p[i + 2]) > x + 12 || Math.max(p[i], p[i + 2]) < x - 12 || Math.min(p[i + 1], p[i + 3]) > z + 12 || Math.max(p[i + 1], p[i + 3]) < z - 12) continue;
      const t = THREE.MathUtils.clamp(((x - p[i]) * dx + (z - p[i + 1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      if (Math.hypot(x - p[i] - dx * t, z - p[i + 1] - dz * t) < w + r) return false;
    }
    return true;
  };
  const piers: { x: number; z: number }[] = [];
  for (const l of roads) {
    const L = l.s[l.s.length - 1];
    for (let s = 14; s < L - 4; s += 30) for (const o of [0, 3, -3, 6, -6, 9, -9]) {
      const d = s + o;
      let i = 0; while (i + 2 < l.x.length && l.s[i + 1] < d) i++;
      const t = (d - l.s[i]) / (l.s[i + 1] - l.s[i] || 1), x = l.x[i] + (l.x[i + 1] - l.x[i]) * t, z = l.z[i] + (l.z[i + 1] - l.z[i]) * t, y = deckHeight(l, d), r = l.half > 4 ? 1.05 : 0.8;
      if (y < WALLED + 0.6) break;
      // none in the river, where the cables do the work
      if (spots.length === 2) {
        const mx = (spots[0].x + spots[1].x) / 2, mz = (spots[0].z + spots[1].z) / 2;
        if (Math.hypot(x - mx, z - mz) < 88 + 12 || spots.some((q) => Math.hypot(x - q.x, z - q.z) < 22)) break;
      }
      if (!clear(x, z, r) || piers.some((q) => Math.hypot(q.x - x, q.z - z) < 7) || decks.level(x, z, 0, y - 2, 0) !== null || collision.pointBlocked(x, 1, z)) continue;
      const tx = (l.x[i + 1] - l.x[i]) / (l.s[i + 1] - l.s[i] || 1), tz = (l.z[i + 1] - l.z[i]) / (l.s[i + 1] - l.s[i] || 1);
      const post = new THREE.CylinderGeometry(r, r, y - SLAB, 12, 1, true).toNonIndexed().translate(0, (y - SLAB) / 2, 0);
      const cap = new THREE.CylinderGeometry(l.half * 0.62, r, 1.5, 4, 1).rotateY(Math.PI / 4).toNonIndexed().scale(1.2, 1, 0.42).translate(0, y - SLAB - 0.7, 0);
      const m = new THREE.Matrix4().makeRotationY(Math.atan2(tx, tz)).setPosition(x, 0, z);
      for (const g of [post, cap]) {
        g.computeVertexNormals(); g.applyMatrix4(m);
        const gp = g.getAttribute('position'), gn = g.getAttribute('normal'), base = body.count;
        for (let k = 0; k < gp.count; k++) body.vert(gp.getX(k), gp.getY(k), gp.getZ(k), gn.getX(k), gn.getY(k), gn.getZ(k), CONCRETE);
        for (let k = 0; k < gp.count; k += 3) body.tri(base + k, base + k + 1, base + k + 2);
      }
      collision.addCircle(x, z, r, y - SLAB);
      piers.push({ x, z });
      break;
    }
  }

  // ---------------------------------------------------------------- materials
  const add = (g: THREE.BufferGeometry, m: THREE.Material, name: string, cast = true) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = cast; mesh.receiveShadow = true; mesh.name = name;
    group.add(mesh);
  };
  // (in squares, as the flyovers are far apart)
  const part = (mb: MeshBuilder, m: THREE.Material, name: string, cast = true) => { for (const g of mb.tiles(700)) add(g, m, name, cast); };
  part(road, addLampLight(surfaceMaterial('asphalt', { color: 0x545250, roughness: 0.88 })), 'kalyani-road');
  part(marks, addLampLight(new THREE.MeshStandardMaterial({ color: 0xe6e4da, roughness: 0.7 })), 'kalyani-lines', false);
  part(body, addLampLight(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })), 'kalyani-deck');
  if (white.length) {
    const mast = new THREE.MeshStandardMaterial({ color: WHITE, roughness: 0.75 });
    // floodlit after dark: pink at the top through purple to blue at the foot, drifting slowly
    mast.onBeforeCompile = (sh) => {
      sh.uniforms.uNight = uNight; sh.uniforms.uTime = uTime;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vUp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvUp = position.y;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vUp; uniform float uNight, uTime;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          {
            float k = clamp((vUp - 4.0) / 30.0 + 0.16 * sin(uTime * 0.35 + vUp * 0.05), 0.0, 1.0);
            vec3 wash = k < 0.5 ? mix(vec3(0.05, 0.10, 0.95), vec3(0.36, 0.06, 0.85), k * 2.0) : mix(vec3(0.36, 0.06, 0.85), vec3(0.95, 0.08, 0.42), k * 2.0 - 1.0);
            // from lamps at the foot of the masts and on the deck: brightest near them, and on the faces turned to them
            float pool = 0.35 + 0.75 * exp(-abs(vUp - 13.0) * 0.12) + 0.25 * smoothstep(26.0, 34.0, vUp);
            vec3 wn = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
            float face = 0.45 + 0.55 * abs(dot(wn, normalize(vec3(0.66, 0.0, -0.75))));
            totalEmissiveRadiance += wash * uNight * pool * face * 0.62;
          }`);
    };
    add(mergeGeometries(white.map((g) => (g.index ? g.toNonIndexed() : g)))!, mast, 'kalyani-towers');
    const cable = new THREE.MeshStandardMaterial({ color: 0xe3b32c, roughness: 0.45, metalness: 0.15, emissive: 0xffd9a0, emissiveIntensity: 0 });
    cables = cable;
    // from far off they stay about a pixel and a half wide, so they don't break up into dots
    cable.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed += normalize(normal) * max(0.0, length((modelViewMatrix * vec4(position, 1.0)).xyz) * 0.0011 - 0.1);`);
    };
    add(mergeGeometries(steel)!, cable, 'kalyani-cables');
    // on the map
    city.landmarks.push({ id: 'kalyani', n: 'Golden Gate Kalyani', info: 'The new Kelani Bridge, a cable-stayed crossing opened in 2021. Its towers light up at night.', x: spots[0].x, z: spots[0].z, osm: true });
  }
  return {
    group,
    update(t, night) { uTime.value = t; uNight.value = night; if (cables) cables.emissiveIntensity = night * 0.22; },
  };
}
