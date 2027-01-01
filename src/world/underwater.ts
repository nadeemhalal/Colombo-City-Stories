import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { CityData } from '../types';
import type { Environment } from './environment';
import { isLand, type LandMask } from './landmask';
import { WATER_Y, waterKind } from './shore';
import { DEEPEST } from './water';

// Below the surface: a sea floor, the surface seen from underneath, rocks, corals, weed, fish and bubbles, all
// kept round the camera and drawn only while it is under. The map has no depths, so the floor is a guess that
// falls away from the shore; the Beira Lake and the river are shallow and murky, the harbour is dredged.

const CELL = 20, EDGE = 600;
export { waterKind };

/** how deep the water is, everywhere */
/** the floor of the sea so many metres from the shore: a shelf, and then a long slope down to the deep, with no cliff anywhere */
export const seaDepth = (far: number) => Math.min(45, 1.4 + far * 0.026) + 400 * THREE.MathUtils.smoothstep(far, 900, 7200);

export class SeaBed {
  private d: Float32Array;
  private w: number;
  private h: number;
  private x0: number;
  private z0: number;
  /** the same as a picture for the water to be coloured by: the root of the share of DEEPEST */
  readonly tex: THREE.DataTexture;
  readonly box: THREE.Vector4;
  /** shelf: the depth close to a shore, worked out more finely */
  constructor(b: CityData['bounds'], mask: LandMask, private shelf: (x: number, z: number) => { d: number; k: number } | null = () => null) {
    this.x0 = b.minX - EDGE; this.z0 = b.minZ - EDGE;
    const w = (this.w = Math.ceil((b.maxX - b.minX + EDGE * 2) / CELL)), h = (this.h = Math.ceil((b.maxZ - b.minZ + EDGE * 2) / CELL)), N = w * h, D = CELL * 1.4142;
    let d = new Float32Array(N);
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) d[r * w + c] = isLand(mask, this.x0 + (c + 0.5) * CELL, this.z0 + (r + 0.5) * CELL) ? 0 : 1e6;
    const pull = (i: number, j: number, s: number) => { if (d[j] + s < d[i]) d[i] = d[j] + s; };
    for (let r = 1; r < h - 1; r++) for (let c = 1; c < w - 1; c++) { const i = r * w + c; pull(i, i - 1, CELL); pull(i, i - w, CELL); pull(i, i - w - 1, D); pull(i, i - w + 1, D); }
    for (let r = h - 2; r > 0; r--) for (let c = w - 2; c > 0; c--) { const i = r * w + c; pull(i, i + 1, CELL); pull(i, i + w, CELL); pull(i, i + w + 1, D); pull(i, i + w - 1, D); }
    for (let i = 0; i < N; i++) {
      if (!d[i]) continue;
      const far = Math.min(d[i], 4000), k = waterKind(this.x0 + ((i % w) + 0.5) * CELL, this.z0 + (Math.floor(i / w) + 0.5) * CELL);
      d[i] = k === 'river' ? Math.min(5, 1.2 + far * 0.05) : k === 'lake' ? Math.min(2.8, 1.2 + far * 0.03) : k === 'harbour' ? Math.min(15, 4 + far * 0.07) : seaDepth(far);
    }
    // (the outermost cells were left out of the count)
    for (let r = 0; r < h; r++) { d[r * w] = d[r * w + 1]; d[r * w + w - 1] = d[r * w + w - 2]; }
    for (let c = 0; c < w; c++) { d[c] = d[w + c]; d[(h - 1) * w + c] = d[(h - 2) * w + c]; }
    for (let pass = 0; pass < 2; pass++) {
      const o = d.slice();
      for (let r = 1; r < h - 1; r++) for (let c = 1; c < w - 1; c++) { const i = r * w + c; if (d[i]) o[i] = (d[i] * 4 + d[i - 1] + d[i + 1] + d[i - w] + d[i + w]) / 8; }
      d = o;
    }
    this.d = d;
    const px = Uint8Array.from(d, (v) => Math.round(255 * Math.sqrt(Math.min(1, v / DEEPEST))));
    this.tex = new THREE.DataTexture(px, w, h, THREE.RedFormat);
    this.tex.unpackAlignment = 1; this.tex.magFilter = this.tex.minFilter = THREE.LinearFilter; this.tex.needsUpdate = true;
    this.box = new THREE.Vector4(this.x0, this.z0, w * CELL, h * CELL);
  }
  /** metres from the usual water level down to the floor (less than 0 where a beach stands dry) */
  depth(x: number, z: number): number {
    const u = (x - this.x0) / CELL - 0.5, v = (z - this.z0) / CELL - 0.5, c = Math.max(0, Math.min(this.w - 2, Math.floor(u))), r = Math.max(0, Math.min(this.h - 2, Math.floor(v)));
    const a = Math.max(0, Math.min(1, u - c)), b = Math.max(0, Math.min(1, v - r)), i = r * this.w + c, d = this.d;
    let y = (d[i] * (1 - a) + d[i + 1] * a) * (1 - b) + (d[i + this.w] * (1 - a) + d[i + this.w + 1] * a) * b;
    // past the edge it goes on down from there
    const past = Math.hypot(Math.max(0, -u, u - this.w + 1), Math.max(0, -v, v - this.h + 1)) * CELL;
    if (past && y > 6) { let lo = 0, hi = 9000; for (let n = 0; n < 24; n++) { const m = (lo + hi) / 2; if (seaDepth(m) < y) lo = m; else hi = m; } y = seaDepth(lo + past); }
    const s = this.shelf(x, z);
    if (s && s.k >= 1) return s.d;
    // dunes, flattening out towards the shore
    const open = y - Math.min(1, y * 0.12) * 0.55 * (Math.sin(x * 0.09 + Math.sin(z * 0.05) * 2) + Math.sin(z * 0.13 + x * 0.04) * 0.7);
    return s ? s.d * s.k + open * (1 - s.k) : open;
  }
}

const COMMON = /* glsl */ `
  uniform float uTime, uLight, uDensity, uTop;
  uniform vec3 uWater;
  uniform sampler2D uRipple;
  varying vec3 vW;`;
/** light falls off on the way down, and the way to the eye fills up with the colour of the water */
const FINISH = /* glsl */ `
  float down = max(uTop - vW.y, 0.0);
  col *= uLight * mix(vec3(1.0), exp(-down * vec3(0.12, 0.03, 0.022)), 1.0);
  col = mix(uWater, col, exp(-uDensity * distance(cameraPosition, vW)));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;

const hash = (a: number, b: number, c = 0) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };
const tint = (g: THREE.BufferGeometry, f: (x: number, y: number, z: number) => [number, number, number]) => {
  const p = g.getAttribute('position'), c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) c.set(f(p.getX(i), p.getY(i), p.getZ(i)), i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.deleteAttribute('uv');
  return g.index ? g.toNonIndexed() : g;
};
function rockShape() {
  const g = new THREE.IcosahedronGeometry(1, 1), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) { const k = 0.75 + 0.45 * hash(Math.round(p.getX(i) * 50), Math.round(p.getY(i) * 50), Math.round(p.getZ(i) * 50)); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.65, p.getZ(i) * k); }
  g.computeVertexNormals();
  return tint(g, (_x, y) => { const k = 0.5 + 0.3 * y; return [0.42 * k + 0.05, 0.4 * k + 0.06, 0.34 * k + 0.04]; });
}
function coralShape() {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, lean = 0.25 + 0.5 * hash(i, 3), len = 0.5 + 0.5 * hash(i, 5);
    parts.push(tint(new THREE.CylinderGeometry(0.045, 0.1, len, 5).translate(0, len / 2, 0).rotateZ(lean).rotateY(a), (_x, y) => [0.65 + y * 0.4, 0.65 + y * 0.4, 0.65 + y * 0.4]));
    parts.push(tint(new THREE.IcosahedronGeometry(0.1, 0).translate(0, len, 0).rotateZ(lean).rotateY(a), () => [1.1, 1.1, 1.1]));
  }
  return mergeGeometries(parts);
}
function weedShape() {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const h = 0.6 + 0.5 * hash(i, 9), x = (hash(i, 1) - 0.5) * 0.5, z = (hash(i, 2) - 0.5) * 0.5, g = new THREE.PlaneGeometry(0.1, h, 1, 4), p = g.getAttribute('position');
    for (let k = 0; k < p.count; k++) p.setX(k, p.getX(k) * (1 - 0.75 * (p.getY(k) / h + 0.5)));
    parts.push(tint(g.translate(0, h / 2, 0).rotateY(i * 1.1).translate(x, 0, z), (_x, y) => [0.1 + y * 0.12, 0.26 + y * 0.25, 0.08]));
  }
  return mergeGeometries(parts);
}
function fishShape() {
  const body = new THREE.SphereGeometry(0.5, 8, 6).scale(0.22, 0.46, 1), tail = new THREE.BufferGeometry(), fin = new THREE.BufferGeometry();
  tail.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.42, 0, 0.26, -0.78, 0, -0.26, -0.78], 3));
  fin.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.18, 0.15, 0, 0.36, -0.12, 0, 0.14, -0.25], 3));
  for (const g of [tail, fin]) { g.setAttribute('normal', new THREE.Float32BufferAttribute([1, 0.4, 0, 1, 0.4, 0, 1, 0.4, 0], 3)); }
  const paint = (_x: number, y: number, z: number): [number, number, number] => { const k = (Math.abs(z - 0.2) < 0.07 || Math.abs(z + 0.12) < 0.06 ? 0.45 : 1) * (y > 0.1 ? 0.75 : y < -0.08 ? 1.25 : 1); return [k, k, k]; };
  return mergeGeometries([tint(body, paint), tint(tail, () => [0.8, 0.8, 0.8]), tint(fin, () => [0.7, 0.7, 0.7])]);
}

const SPAN = 57, STEP = 3, YARD = 7, HALF = 6, SCHOOLS = 6, EACH = 16, MOST_WALLS = 3000;
const CORALS = [0xd8604f, 0xe39a3b, 0xb45fa8, 0xe8c9a0, 0x5fa7a0], FISH = [0xf2c230, 0x3b8fd6, 0xc9d3d8, 0xf08030, 0x6fd0c0, 0xd6dbe0];

export class Underwater {
  group = new THREE.Group();
  /** the camera is under the surface now */
  active = false;
  private u;
  private bed: THREE.Mesh;
  private rocks: THREE.InstancedMesh;
  private corals: THREE.InstancedMesh;
  private weeds: THREE.InstancedMesh;
  private fish: THREE.InstancedMesh;
  private bubbles: THREE.InstancedMesh;
  private walls: THREE.Mesh;
  private at = '';
  private yard = '';
  private schools = Array.from({ length: SCHOOLS }, (_, i) => ({ x: 1e9, y: 0, z: 0, h: i, v: 1, size: 0.3 }));
  private air = Array.from({ length: 28 }, () => ({ x: 0, y: 0, z: 0, r: 0, t: 0 }));
  private nextBubble = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler(0, 0, 0, 'YXZ');
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();

  constructor(private scene: THREE.Scene, private sea: SeaBed, private mask: LandMask, ripple: THREE.Texture) {
    this.group.name = 'underwater';
    const u = (this.u = { uTime: { value: 0 }, uLight: { value: 1 }, uDensity: { value: 0.04 }, uTop: { value: WATER_Y }, uWater: { value: new THREE.Color() }, uRipple: { value: ripple } });
    const vs = (body: string) => `#include <common>
      #include <logdepthbuf_pars_vertex>
      ${COMMON}
      varying vec3 vN, vC;
      void main() {
        ${body}
        gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
        #include <logdepthbuf_vertex>
      }`;
    const fs = (body: string) => `#include <common>
      #include <logdepthbuf_pars_fragment>
      ${COMMON}
      varying vec3 vN, vC;
      /** bright net of light thrown on the floor by the waves */
      float net(vec2 p) {
        float a = texture2D(uRipple, p / 9.0 + vec2(0.02, 0.013) * uTime).b, b = texture2D(uRipple, p.yx / 11.0 - vec2(0.017, 0.022) * uTime).b;
        return min(a, b);
      }
      void main() {
        #include <logdepthbuf_fragment>
        ${body}
        ${FINISH}
      }`;
    const sand = new THREE.ShaderMaterial({ uniforms: u, vertexShader: vs('vW = (modelMatrix * vec4(position, 1.0)).xyz; vN = normal; vC = vec3(1.0);'), fragmentShader: fs(`
        vec4 r = texture2D(uRipple, vW.xz / 31.0), f = texture2D(uRipple, vW.xz / 3.7);
        float ridge = sin(vW.x * 5.0 + vW.z * 2.0 + r.a * 14.0) * 0.5 + 0.5;
        vec3 n = normalize(vN);
        vec3 col = mix(vec3(0.5, 0.42, 0.28), vec3(0.72, 0.63, 0.44), r.a) * (0.72 + 0.16 * ridge + 0.4 * (f.r - 0.5)) * (0.55 + 0.45 * n.y);
        col += vec3(0.75, 0.9, 0.8) * net(vW.xz) * 1.1 * exp(-(uTop - vW.y) * 0.13);`) });
    const life = new THREE.ShaderMaterial({ uniforms: u, side: THREE.DoubleSide, vertexColors: true, vertexShader: vs(`
        vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
        #ifdef SWAY
        w.xz += vec2(sin(uTime * 1.3 + w.x + w.z), cos(uTime * 1.0 + w.x)) * 0.22 * position.y * position.y;
        #endif
        vW = w.xyz; vN = normalize(mat3(instanceMatrix) * normal); vC = color * instanceColor;`), fragmentShader: fs(`
        vec3 n = normalize(vN);
        vec3 col = vC * (0.5 + 0.5 * (n.y * 0.5 + 0.5)) + vC * net(vW.xz + vW.y) * max(n.y, 0.0) * 0.9 * exp(-(uTop - vW.y) * 0.13);`) });
    const sway = life.clone();
    sway.uniforms = u; sway.defines = { SWAY: 1 };
    const stone = new THREE.ShaderMaterial({ uniforms: u, side: THREE.DoubleSide, vertexShader: vs('vW = (modelMatrix * vec4(position, 1.0)).xyz; vN = normal; vC = vec3(1.0);'), fragmentShader: fs(`
        vec2 q = vec2(vW.x + vW.z, vW.y);
        float row = floor(q.y / 0.7), x = q.x / 1.4 + 0.5 * mod(row, 2.0);
        vec2 f = abs(vec2(fract(x), fract(q.y / 0.7)) - 0.5);
        vec3 col = vec3(0.3, 0.31, 0.26) * (0.75 + 0.5 * texture2D(uRipple, q / 5.0).a + 0.35 * (texture2D(uRipple, q / 1.7).r - 0.5));
        col *= (0.8 + 0.2 * fract(sin(floor(x) * 12.9 + row * 78.2) * 43758.5)) * (1.0 - 0.45 * max(smoothstep(0.46, 0.5, f.x), smoothstep(0.42, 0.5, f.y)));
        col += vec3(0.4, 0.5, 0.45) * net(q) * 0.7 * exp(-(uTop - vW.y) * 0.13);`) });
    this.walls = new THREE.Mesh(new THREE.BufferGeometry(), stone);
    this.walls.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MOST_WALLS * 18), 3));
    this.walls.geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(MOST_WALLS * 18), 3));
    // the surface from below: the sky through a round window overhead, a dark mirror outside it
    const roof = new THREE.ShaderMaterial({ uniforms: u, side: THREE.DoubleSide, vertexShader: vs('vW = (modelMatrix * vec4(position, 1.0)).xyz; vN = normal; vC = vec3(1.0);'), fragmentShader: `#include <common>
      #include <logdepthbuf_pars_fragment>
      ${COMMON}
      void main() {
        #include <logdepthbuf_fragment>
        vec2 p = vW.xz;
        vec2 g = (texture2D(uRipple, p / 23.0 + vec2(0.02, 0.013) * uTime).rg + texture2D(uRipple, p.yx / 9.0 - vec2(0.03, 0.02) * uTime).gr - 1.0);
        vec3 v = normalize(vW - cameraPosition);
        float up = clamp(v.y + dot(g, v.xz) * 0.9 + (g.x + g.y) * 0.25, 0.0, 1.0), window = smoothstep(0.55, 0.78, up);
        float net = texture2D(uRipple, p / 6.0 + g * 0.5 + 0.01 * uTime).b;
        vec3 col = mix(uWater * 1.25, uLight * vec3(0.55, 0.95, 1.0), window) + uLight * vec3(0.5, 0.7, 0.65) * net * (0.12 + 0.4 * window);
        col = mix(uWater, col, exp(-uDensity * distance(cameraPosition, vW)));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
    const n = SPAN, g = new THREE.PlaneGeometry(1, 1, n - 1, n - 1).rotateX(-Math.PI / 2);
    this.bed = new THREE.Mesh(g, sand);
    const top = new THREE.Mesh(new THREE.PlaneGeometry(700, 700).rotateX(-Math.PI / 2), roof);
    top.name = 'surface';
    const many = (geo: THREE.BufferGeometry, mat: THREE.Material, count: number) => {
      const m = new THREE.InstancedMesh(geo, mat, count);
      m.setColorAt(0, new THREE.Color(1, 1, 1));
      for (let i = 0; i < count; i++) { m.setMatrixAt(i, this.m.makeScale(0, 0, 0)); m.setColorAt(i, new THREE.Color(1, 1, 1)); }
      return m;
    };
    const plots = (HALF * 2 + 1) ** 2;
    this.rocks = many(rockShape(), life, plots); this.corals = many(coralShape(), life, plots); this.weeds = many(weedShape(), sway, plots * 2);
    this.fish = many(fishShape(), life, SCHOOLS * EACH); this.bubbles = many(tint(new THREE.IcosahedronGeometry(1, 1), () => [1.5, 1.7, 1.7]), life, this.air.length);
    const c = new THREE.Color();
    for (let i = 0; i < SCHOOLS * EACH; i++) this.fish.setColorAt(i, c.setHex(FISH[Math.floor(i / EACH)]));
    this.group.add(this.bed, this.walls, top, this.rocks, this.corals, this.weeds, this.fish, this.bubbles);
    for (const o of this.group.children) o.frustumCulled = false;
  }

  floorY(x: number, z: number) { return WATER_Y - this.sea.depth(x, z); }

  /** the sea floor and what grows on it, round (x, z) */
  private lay(x: number, z: number) {
    const cx = Math.round(x / STEP) * STEP, cz = Math.round(z / STEP) * STEP, key = `${cx},${cz}`;
    if (key !== this.at) {
      this.at = key;
      const p = this.bed.geometry.getAttribute('position') as THREE.BufferAttribute, nor = this.bed.geometry.getAttribute('normal') as THREE.BufferAttribute, mid = (SPAN - 1) / 2;
      for (let j = 0, i = 0; j < SPAN; j++) for (let k = 0; k < SPAN; k++, i++) p.setXYZ(i, cx + (k - mid) * STEP, this.floorY(cx + (k - mid) * STEP, cz + (j - mid) * STEP), cz + (j - mid) * STEP);
      for (let j = 0, i = 0; j < SPAN; j++) for (let k = 0; k < SPAN; k++, i++) {
        const y = (a: number, b: number) => p.getY(Math.max(0, Math.min(SPAN - 1, b)) * SPAN + Math.max(0, Math.min(SPAN - 1, a)));
        this.p.set((y(k - 1, j) - y(k + 1, j)) / (2 * STEP), 1, (y(k, j - 1) - y(k, j + 1)) / (2 * STEP)).normalize();
        nor.setXYZ(i, this.p.x, this.p.y, this.p.z);
      }
      p.needsUpdate = nor.needsUpdate = true;
    }
    const gx = Math.floor(x / YARD), gz = Math.floor(z / YARD), plot = `${gx},${gz}`;
    if (plot === this.yard) return;
    this.yard = plot;
    this.quays(x, z);
    const c = new THREE.Color(), counts = { r: 0, c: 0, w: 0 };
    const put = (m: THREE.InstancedMesh, i: number, px: number, pz: number, size: number, turn: number, sink: number, col: THREE.Color) => {
      m.setMatrixAt(i, this.m.compose(this.p.set(px, this.floorY(px, pz) - sink, pz), this.q.setFromEuler(this.e.set(0, turn, 0)), this.s.setScalar(size)));
      m.setColorAt(i, col);
    };
    for (let a = -HALF; a <= HALF; a++) for (let b = -HALF; b <= HALF; b++) {
      const i = gx + a, j = gz + b, h = (k: number) => hash(i, j, k), px = (i + h(1)) * YARD, pz = (j + h(2)) * YARD, d = this.sea.depth(px, pz), kind = waterKind(px, pz);
      if (d < 1.3) continue;
      // reefs come in patches
      const reef = kind === 'sea' && Math.sin(px * 0.021) + Math.sin(pz * 0.027 + px * 0.01) > -0.2;
      if (h(3) < (reef ? 0.6 : 0.22)) put(this.rocks, counts.r++, px, pz, Math.min(d * 0.4, 0.35 + 1.5 * h(4) ** 2), h(5) * 6, 0.12, c.setScalar(0.8 + 0.5 * h(6)));
      if (reef && d < 22 && h(7) < 0.75) put(this.corals, counts.c++, px + 1.6 * (h(8) - 0.5) * 2, pz + 1.7 * (h(9) - 0.5) * 2, 0.5 + 0.8 * h(10), h(11) * 6, 0.05, c.setHex(CORALS[Math.floor(h(12) * CORALS.length)]));
      for (const k of [0, 1]) if (h(13 + k) < (reef ? 0.5 : 0.35)) put(this.weeds, counts.w++, px + (h(15 + k) - 0.5) * 6, pz + (h(17 + k) - 0.5) * 6, Math.min(d * 0.6, 0.6 + 0.9 * h(19 + k)), h(21 + k) * 6, 0.02, c.setRGB(1, 0.85 + 0.4 * h(23), 0.9));
    }
    for (const [m, n] of [[this.rocks, counts.r], [this.corals, counts.c], [this.weeds, counts.w]] as const) { m.count = n; m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true; }
  }

  /** stone under the piers and along the sea walls, where the land drops straight into deeper water */
  private quays(x: number, z: number) {
    const { res, minX, minZ, w, h, data } = this.mask, c0 = Math.floor((x - minX) / res), r0 = Math.floor((z - minZ) / res), R = Math.ceil(55 / res);
    const p = this.walls.geometry.getAttribute('position') as THREE.BufferAttribute, nor = this.walls.geometry.getAttribute('normal') as THREE.BufferAttribute;
    let n = 0;
    for (let r = Math.max(1, r0 - R); r < Math.min(h - 1, r0 + R); r++) for (let c = Math.max(1, c0 - R); c < Math.min(w - 1, c0 + R); c++) {
      if (data[r * w + c] <= 127) continue;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (data[(r + b) * w + c + a] > 127 || n >= MOST_WALLS) continue;
        const mx = minX + (c + 0.5 + a / 2) * res, mz = minZ + (r + 0.5 + b / 2) * res, d = this.sea.depth(mx, mz);
        if (d < 1.2) continue;
        const ux = (b * res) / 2, uz = (a * res) / 2, lo = WATER_Y - d - 1, hi = 0, i = n++ * 6;
        [[-1, lo], [1, lo], [1, hi], [-1, lo], [1, hi], [-1, hi]].forEach(([s, y], k) => { p.setXYZ(i + k, mx + ux * s, y, mz + uz * s); nor.setXYZ(i + k, a, 0, b); });
      }
    }
    this.walls.geometry.setDrawRange(0, n * 6);
    p.needsUpdate = nor.needsUpdate = true;
  }

  private swim(dt: number, t: number, cam: THREE.Vector3, top: number, me: THREE.Vector3 | null) {
    this.schools.forEach((s, k) => {
      if (Math.hypot(s.x - cam.x, s.z - cam.z) > 38) {
        // a new school, coming out of the haze
        const a = Math.random() * 6.283, r = 17 + Math.random() * 14, x = cam.x + Math.cos(a) * r, z = cam.z + Math.sin(a) * r, d = this.sea.depth(x, z);
        if (d < 1.6) { s.x = 1e9; } else { s.x = x; s.z = z; s.h = Math.atan2(-Math.cos(a), -Math.sin(a)) + (Math.random() - 0.5) * 1.2; s.v = 0.7 + Math.random() * 0.8; s.size = Math.min(d * 0.12, 0.25 + 0.35 * Math.random()); s.y = top - d + Math.min(d - 0.8, 0.7 + Math.random() * 3.5); }
      }
      // away from the swimmer, and never up the beach
      let fast = 1;
      if (me) { const d = Math.hypot(s.x - me.x, s.z - me.z); if (d < 4) { s.h = Math.atan2(s.x - me.x, s.z - me.z); fast = 2.6; } }
      s.h += Math.sin(t * 0.3 + k * 2) * 0.25 * dt;
      const nx = s.x + Math.sin(s.h) * s.v * fast * dt, nz = s.z + Math.cos(s.h) * s.v * fast * dt, floor = this.floorY(nx, nz);
      if (s.x < 1e8) { if (top - floor < 1.4) s.h += 2.5 * dt; else { s.x = nx; s.z = nz; } s.y += (Math.min(top - 0.5, Math.max(floor + 0.6, s.y)) - s.y) * Math.min(1, dt * 2); }
      for (let i = 0; i < EACH; i++) {
        const o = hash(i, k) * 6.283, spread = 0.7 + s.size * 5, wag = Math.sin(t * 7 + i * 1.7) * 0.16;
        this.p.set(s.x + Math.cos(o + t * 0.12) * spread * hash(i, k, 2), Math.min(top - 0.25, s.y + (hash(i, k, 3) - 0.5) * spread * 0.7 + 0.08 * Math.sin(t + i)), s.z + Math.sin(o + t * 0.12) * spread * hash(i, k, 4));
        const size = s.x > 1e8 ? 0 : s.size * (0.8 + 0.4 * hash(i, k, 5));
        this.fish.setMatrixAt(k * EACH + i, this.m.compose(this.p, this.q.setFromEuler(this.e.set(0, s.h + wag, 0)), this.s.setScalar(size)));
      }
    });
    this.fish.instanceMatrix.needsUpdate = true;
  }

  private breathe(dt: number, t: number, top: number, me: THREE.Vector3 | null) {
    if (me && (this.nextBubble -= dt) <= 0) {
      // in short bursts
      this.nextBubble = Math.sin(t * 1.6) > 0.35 ? 0.09 : 0.5;
      const b = this.air.reduce((a, q) => (q.t < a.t ? q : a));
      b.x = me.x + (Math.random() - 0.5) * 0.2; b.y = me.y + 0.1; b.z = me.z + (Math.random() - 0.5) * 0.2; b.r = 0.018 + Math.random() * 0.035; b.t = 9;
    }
    this.air.forEach((b, i) => {
      if (b.t > 0) { b.t -= dt; b.y += (1.1 + b.r * 9) * dt; b.x += Math.sin(t * 5 + i) * 0.12 * dt; if (b.y > top) b.t = 0; }
      this.bubbles.setMatrixAt(i, this.m.compose(this.p.set(b.x, b.y, b.z), this.q.identity(), this.s.setScalar(b.t > 0 ? b.r : 0)));
    });
    this.bubbles.instanceMatrix.needsUpdate = true;
  }

  /** once a frame after the daylight is set. top: how high the water stands at the camera; me: the swimmer's head while under */
  update(dt: number, t: number, cam: THREE.Vector3, top: number, overWater: boolean, env: Environment, me: THREE.Vector3 | null, warm: boolean) {
    this.active = overWater && cam.y < top - 0.05;
    this.group.visible = this.active || warm;
    env.sky.visible = env.nightSky.visible = !this.active;
    this.scene.background = this.active ? this.u.uWater.value : null;
    if (!this.group.visible) return;
    const kind = waterKind(cam.x, cam.z), murk = kind === 'lake' || kind === 'river', light = Math.max(0.1, 1 - env.night * 0.88), u = this.u;
    u.uTime.value = t; u.uTop.value = top; u.uLight.value = light * 1.25;
    u.uDensity.value = murk ? 0.16 : kind === 'harbour' ? 0.07 : 0.034;
    if (murk) u.uWater.value.setRGB(0.1, 0.15, 0.06); else if (kind === 'harbour') u.uWater.value.setRGB(0.03, 0.2, 0.19); else u.uWater.value.setRGB(0.012, 0.25, 0.36);
    u.uWater.value.multiplyScalar(light * Math.exp(-Math.max(0, top - cam.y) * 0.028));
    if (this.active) { env.fog.color.copy(u.uWater.value); env.fog.density = u.uDensity.value * 1.1; }
    this.group.getObjectByName('surface')!.position.set(cam.x, top, cam.z);
    this.lay(cam.x, cam.z);
    this.swim(dt, t, cam, top, me);
    this.breathe(dt, t, top, me);
  }
}
