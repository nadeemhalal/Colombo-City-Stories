import * as THREE from 'three';
import { AREA_KINDS, type CityData, type Road } from '../types';
import type { Collision } from './collision';
import { addLampLight, wearNoise } from './lamplight';
import { isLand, type LandMask } from './landmask';
import { bakeNoise } from './noise';
import { pettahSpots } from './pettah';
import { RoadIndex } from './roads';

// What grows where. The land between the mapped things is a mix of grass, bare earth and worn paving: green around
// trees and gardens, paved where the buildings stand close. The same map colours the ground (in ground.ts) and
// says where the tufts of grass around the player stand.

const PX = 6; // metres per dot
const N = 256;
const noise = bakeNoise(N, 5, 4, 1301);

export const greenUniforms = {
  uGreen: { value: null as THREE.Texture | null },
  uGreenBox: { value: new THREE.Vector4(0, 0, 1, 1) },
  uGround: wearNoise,
};
/** x: grass, y: paving */
export const GREEN_GLSL = /* glsl */ `
  uniform sampler2D uGreen, uGround; uniform vec4 uGreenBox;
  vec2 growth(vec2 w) {
    float g = texture2D(uGreen, (w - uGreenBox.xy) / uGreenBox.zw).r;
    float n = texture2D(uGround, w / 90.0).r * 0.6 + texture2D(uGround, w / 19.0).r * 0.4;
    return vec2(smoothstep(0.44, 0.58, g + (n - 0.5) * 0.9), 1.0 - smoothstep(0.2, 0.3, g + (n - 0.5) * 0.35));
  }`;

export class Growth {
  private w: number; private h: number; private d: Uint8Array;
  private minX: number; private minZ: number;
  constructor(city: CityData) {
    const B = city.bounds;
    this.minX = B.minX; this.minZ = B.minZ;
    const w = (this.w = Math.ceil((B.maxX - B.minX) / PX)), h = (this.h = Math.ceil((B.maxZ - B.minZ) / PX));
    const px = new Float32Array(w * h).fill(128);
    // soft round dabs of `to`, `a` strong in the middle: a canvas is slow at a hundred thousand small pictures
    const small = [4, 0, 0.16], big = [8, 0, 0.42], tree = [4, 255, 0.3];
    const put = ([R, to, a]: number[], x: number, z: number) => {
      const u = (x - B.minX) / PX, v = (z - B.minZ) / PX;
      const i0 = Math.max(0, Math.floor(u - R)), i1 = Math.min(w, u + R), j1 = Math.min(h, v + R);
      for (let j = Math.max(0, Math.floor(v - R)); j < j1; j++) {
        const dy = j + 0.5 - v;
        for (let i = i0, at = j * w + i0; i < i1; i++, at++) {
          const dx = i + 0.5 - u, q = dx * dx + dy * dy;
          if (q >= R * R) continue;
          const f = Math.sqrt(q) / R;
          px[at] += (to - px[at]) * a * (f < 0.5 ? 1 - 0.8 * f : 1.2 * (1 - f));
        }
      }
    };
    for (const b of city.buildings) {
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (let i = 0; i < b.p.length; i += 2) { x0 = Math.min(x0, b.p[i]); x1 = Math.max(x1, b.p[i]); z0 = Math.min(z0, b.p[i + 1]); z1 = Math.max(z1, b.p[i + 1]); }
      put((x1 - x0) * (z1 - z0) > 420 || b.h > 13 ? big : small, (x0 + x1) / 2, (z0 + z1) / 2);
    }
    for (let i = 0; i < city.trees.length; i += 4) put(tree, city.trees[i], city.trees[i + 1]);
    // nothing grows in the trodden streets of Pettah and Fort
    const spots = pettahSpots(city, 9);
    for (let i = 0; i < spots.length; i += 2) put([5, 0, 0.8], spots[i], spots[i + 1]);
    const d = (this.d = new Uint8Array(w * h));
    for (let i = 0; i < d.length; i++) d[i] = Math.round(px[i]);
    const t = new THREE.DataTexture(d, w, h, THREE.RedFormat);
    t.unpackAlignment = 1; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
    greenUniforms.uGreen.value = t;
    greenUniforms.uGreenBox.value.set(B.minX, B.minZ, w * PX, h * PX);
  }
  private static tap(d: ArrayLike<number>, w: number, h: number, u: number, v: number, wrap: boolean) {
    const x = u * w - 0.5, y = v * h - 0.5, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const at = (i: number, j: number) => d[(wrap ? (j % h + h) % h : Math.max(0, Math.min(h - 1, j))) * w + (wrap ? (i % w + w) % w : Math.max(0, Math.min(w - 1, i)))];
    return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
  }
  /** the grass half of growth() above */
  grass(x: number, z: number) {
    const g = Growth.tap(this.d, this.w, this.h, (x - this.minX) / (this.w * PX), (z - this.minZ) / (this.h * PX), false) / 255;
    const n = Growth.tap(noise, N, N, x / 90, z / 90, true) * 0.6 + Growth.tap(noise, N, N, x / 19, z / 19, true) * 0.4;
    return THREE.MathUtils.smoothstep(g + (n - 0.5) * 0.9, 0.44, 0.58);
  }
}

const CELL = 10, PER = 210;
const LAWN = new Set(['grass', 'park', 'wood', 'cemetery']);

/** tufts of real grass around the player, each cell worked out as it comes near */
export class Grass {
  mesh: THREE.InstancedMesh;
  private cells = new Map<string, Float32Array>();
  private at = '';
  private reach = 0;
  private feet: RoadIndex;
  private rails: RoadIndex;
  private canals: RoadIndex;
  private areas = new Map<string, { p: number[]; size: number; lawn: boolean }[]>();
  private u = { uAt: { value: new THREE.Vector3() }, uWindT: { value: 0 } };

  constructor(city: CityData, private growth: Growth, private tarmac: RoadIndex, private collision: Collision, private mask: LandMask, private indoors: (x: number, z: number) => boolean, private sand: (x: number, z: number) => boolean = () => false) {
    this.feet = new RoadIndex(city.roads, (r) => r.t === 7);
    this.canals = new RoadIndex(city.waterways.map(({ p, w }) => ({ p, w: w + 1.3, t: 5 }) as unknown as Road));
    this.rails = new RoadIndex([...city.rails, ...(city.trains?.routes ?? [])].map((p) => ({ p, w: 3.9, t: 5 }) as unknown as Road));
    for (const a of city.areas) {
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (let i = 0; i < a.p.length; i += 2) { x0 = Math.min(x0, a.p[i]); x1 = Math.max(x1, a.p[i]); z0 = Math.min(z0, a.p[i + 1]); z1 = Math.max(z1, a.p[i + 1]); }
      const q = { p: a.p, size: (x1 - x0) * (z1 - z0), lawn: LAWN.has(AREA_KINDS[a.k]) };
      for (let i = Math.floor(x0 / 100); i <= Math.floor(x1 / 100); i++) for (let j = Math.floor(z0 / 100); j <= Math.floor(z1 / 100); j++) { const k = `${i},${j}`, l = this.areas.get(k); if (l) l.push(q); else this.areas.set(k, [q]); }
    }
    // a tuft: nine leaning blades, dark at the foot and light at the tip
    const pos: number[] = [], col: number[] = [], nor: number[] = [];
    for (let b = 0; b < 9; b++) {
      const a = b * 2.4, r = 0.03 + (b % 3) * 0.05, h = 0.6 + ((b * 37) % 10) * 0.045, w = 0.017, lean = 0.12 + ((b * 53) % 10) * 0.022, cx = Math.cos(a), cz = Math.sin(a), x = cx * r, z = cz * r;
      const P = [[x - cz * w, 0, z + cx * w], [x + cz * w, 0, z - cx * w], [x + cx * lean * 0.35 + cz * w * 0.8, h * 0.55, z + cz * lean * 0.35 - cx * w * 0.8], [x + cx * lean * 0.35 - cz * w * 0.8, h * 0.55, z + cz * lean * 0.35 + cx * w * 0.8], [x + cx * lean, h, z + cz * lean]];
      for (const i of [0, 1, 2, 0, 2, 3, 3, 2, 4]) { pos.push(...P[i]); const t = P[i][1] / h; col.push(0.42 + 0.7 * t, 0.42 + 0.62 * t, 0.42 + 0.35 * t); nor.push(cx * 0.25, 1, cz * 0.25); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    const m = new THREE.MeshStandardMaterial({ color: 0x7c8c4a, vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.u);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uAt; uniform float uWindT;').replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          vec2 root = instanceMatrix[3].xz, off = root - uAt.xy;
          // they shrink away at the edge of the ring, and bend from the player's feet
          float d = length(off), t = position.y;
          transformed *= 1.0 - smoothstep(uAt.z * 0.72, uAt.z, d);
          transformed.xz += t * t * 0.16 * vec2(sin(uWindT * 1.7 + root.x * 0.35 + root.y * 0.2), 0.6 * sin(uWindT * 2.3 + root.y * 0.4));
          transformed.y *= 1.0 - 0.6 * (1.0 - smoothstep(0.2, 0.7, d));
        }`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    };
    m.customProgramCacheKey = () => 'tuft';
    this.mesh = new THREE.InstancedMesh(g, addLampLight(m, 0.7), 14000);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.receiveShadow = true;
    this.mesh.setColorAt(0, new THREE.Color());
    this.mesh.name = 'grass';
  }

  private cell(cx: number, cz: number): Float32Array {
    const out: number[] = [];
    let s = Math.abs((cx * 73856093) ^ (cz * 19349663)) % 2147483646 + 1;
    const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const near = this.areas.get(`${Math.floor((cx * CELL) / 100)},${Math.floor((cz * CELL) / 100)}`) ?? [], y = 0;
    for (let i = 0; i < PER; i++) {
      const x = (cx + r()) * CELL, z = (cz + r()) * CELL, k = r(), v = r(), a = r() * 6.28;
      let on: { size: number; lawn: boolean } | null = null;
      for (const q of near) {
        if (on && on.size <= q.size) continue;
        let n = false;
        for (let m = 0, j = q.p.length - 2; m < q.p.length; j = m, m += 2) if (q.p[m + 1] > z !== q.p[j + 1] > z && x < ((q.p[j] - q.p[m]) * (z - q.p[m + 1])) / (q.p[j + 1] - q.p[m + 1]) + q.p[m]) n = !n;
        if (n) on = q;
      }
      if (on ? !on.lawn : this.growth.grass(x, z) < 0.35 + 0.6 * k) continue;
      if (!isLand(this.mask, x, z) || this.tarmac.on(x, z, 2) || this.feet.on(x, z, 0.25) || this.rails.on(x, z, 0.3) || this.canals.on(x, z, 0.3) || this.sand(x, z) || this.collision.pointBlocked(x, 0.04, z) || this.indoors(x, z)) continue;
      const size = on ? 0.13 + 0.1 * k * k : 0.2 + 0.3 * k * k * k, c = Math.cos(a) * size, n = Math.sin(a) * size;
      // the turned and scaled frame, then a colour
      out.push(c, 0, -n, 0, 0, size * (0.8 + 0.4 * v), 0, 0, n, 0, c, 0, x, y, z, 1, 0.8 + 0.4 * v, 0.88 + 0.2 * k, 0.75 + 0.3 * k);
    }
    return new Float32Array(out);
  }

  /** reach: how far out, in metres (0: none) */
  update(x: number, z: number, t: number, reach: number) {
    this.mesh.visible = reach > 0;
    if (!reach) return;
    this.u.uAt.value.set(x, z, reach); this.u.uWindT.value = t;
    const R = Math.ceil(reach / CELL), cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), key = `${cx},${cz}`;
    if (key === this.at && reach === this.reach) return;
    // the nearest few that are missing, then all of them at once
    const want: [number, string, number, number][] = [];
    for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) if (Math.hypot(i, j) <= R + 0.5) want.push([Math.hypot(i, j), `${cx + i},${cz + j}`, cx + i, cz + j]);
    want.sort((a, b) => a[0] - b[0]);
    let made = 0, missing = false;
    for (const [, k, i, j] of want) if (!this.cells.has(k)) { if (made++ < 3) this.cells.set(k, this.cell(i, j)); else { missing = true; break; } }
    if (!missing) { this.at = key; this.reach = reach; } else if (made % 2 && this.mesh.count) return;
    const M = this.mesh.instanceMatrix.array as Float32Array, C = this.mesh.instanceColor!.array as Float32Array, cap = M.length / 16;
    let n = 0;
    for (const [, k] of want) {
      const d = this.cells.get(k);
      if (d) for (let i = 0; i < d.length && n < cap; i += 19, n++) { for (let q = 0; q < 16; q++) M[n * 16 + q] = d[i + q]; for (let q = 0; q < 3; q++) C[n * 3 + q] = d[i + 16 + q]; }
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = this.mesh.instanceColor!.needsUpdate = true;
    if (this.cells.size > 900) { const keep = new Set(want.map((w) => w[1])); for (const k of this.cells.keys()) if (!keep.has(k)) this.cells.delete(k); }
  }
}
