import * as THREE from 'three';
import type { CityData } from '../types';
import { buildLandMask, paintLines, waterBlocks, type LandMask } from './landmask';
import { buildSlope, INLAND, REACH, SHORE_GLSL, shoreDepth, shoreUniforms, SLOPE, WATER_Y, waterKind } from './shore';
import { GIANT_GLSL, giantAt } from './bigWaves';
import { surfaceMaterial } from './ground';
import { addLampLight } from './lamplight';

// The sea, harbour, river and lakes. One sheet of water that follows the camera, fine-meshed close by. Where the
// shore is open to the ocean, swells rise as they come in, break, and wash up the beach; sheltered water stays calm.

export { WATER_Y };
const RES = 5; // metres: size of a shore cell
/** how high the wash runs up an open beach above still water */
const WASH = 0.27;

/** for every 5 m of the map: distance from the shore, how open to the ocean it is, where piers and bridges stand, and how steeply the ground goes in */
export function shoreMap(city: CityData, full: LandMask) {
  const b = { minX: full.minX, minZ: full.minZ, maxX: full.minX + full.w * full.res, maxZ: full.minZ + full.h * full.res };
  // the natural shore: swells run on past the piers
  const m = buildLandMask(b, RES, city.coast, city.water, [], city.land), { w, h } = m, N = w * h, k = RES / full.res;
  const solid = new Uint8Array(N), col = Int32Array.from({ length: w }, (_, c) => Math.min(full.w - 1, Math.floor((c + 0.5) * k)));
  for (let r = 0, i = 0; r < h; r++) for (let c = 0, from = Math.min(full.h - 1, Math.floor((r + 0.5) * k)) * full.w; c < w; c++, i++) solid[i] = full.data[from + col[c]] >> 7;

  // chamfer distances, to land and to water
  // (only near a shore: further off it makes no difference how far it is. Squares of 16 cells: with water in or
  // beside them for the land, with land no more than two away for the water, which is looked at further out)
  const { bw, near } = waterBlocks(w, h, m.data), dry = new Uint8Array(near.length);
  for (let r = 0; r < h; r++) {
    const row = m.data.subarray(r * w, (r + 1) * w), at = ((r >> 4) + 1) * bw + 1;
    for (let c = row.indexOf(255); c >= 0;) { dry[at + (c >> 4)] = 1; const n = ((c >> 4) + 1) << 4; c = n < w ? row.indexOf(255, n) : -1; }
  }
  const beside = (from: Uint8Array) => {
    const to = new Uint8Array(from.length);
    for (let k = bw + 1; k < from.length - bw - 1; k++) if (from[k]) for (let q = -bw; q <= bw; q += bw) for (let i = k + q - 1; i <= k + q + 1; i++) to[i] = 1;
    return to;
  };
  const byLand = beside(beside(dry));
  const far = 200, dist = (land: boolean, on: Uint8Array) => {
    const d = new Float32Array(N);
    for (let i = 0; i < N; i++) d[i] = m.data[i] > 127 === land ? 0 : far;
    const D = RES * 1.4142;
    for (let r = 0; r < h; r++) for (let c = 0, at = ((r >> 4) + 1) * bw + 1; c < w; c++) {
      if (!(c & 15) && !on[at + (c >> 4)]) { c += 15; continue; }
      const i = r * w + c;
      let v = d[i];
      if (!v) continue;
      let q: number;
      if (c && (q = d[i - 1] + RES) < v) v = q;
      if (r) { if ((q = d[i - w] + RES) < v) v = q; if (c && (q = d[i - w - 1] + D) < v) v = q; if (c < w - 1 && (q = d[i - w + 1] + D) < v) v = q; }
      d[i] = v;
    }
    for (let r = h - 1; r >= 0; r--) for (let c = w - 1, at = ((r >> 4) + 1) * bw + 1; c >= 0; c--) {
      if (!on[at + (c >> 4)]) { c &= ~15; continue; }
      const i = r * w + c;
      let v = d[i];
      if (!v) continue;
      let q: number;
      if (c < w - 1 && (q = d[i + 1] + RES) < v) v = q;
      if (r < h - 1) { if ((q = d[i + w] + RES) < v) v = q; if (c < w - 1 && (q = d[i + w + 1] + D) < v) v = q; if (c && (q = d[i + w - 1] + D) < v) v = q; }
      d[i] = v;
    }
    return d;
  };
  const toLand = dist(true, byLand), toWater = dist(false, near);
  let sd = new Float32Array(N);
  for (let i = 0; i < N; i++) sd[i] = toLand[i] ? toLand[i] - RES / 2 : -(toWater[i] - RES / 2);
  // only the cells near a shore are worked on below: further inland nothing can reach, further out nothing is kept
  const some = new Int32Array(N);
  let found = 0;
  for (let r = 1; r < h - 1; r++) for (let i = r * w + 1, e = i + w - 2; i < e; i++) { const v = sd[i]; if (v <= REACH + 10 && v >= -INLAND - 45) some[found++] = i; }
  const strip = some.subarray(0, found);
  // round off the steps of the cells (from one copy into the other and back: elsewhere the two are the same)
  for (let pass = 0, o = sd.slice(); pass < 2; pass++) {
    for (const i of strip) {
      if (sd[i] > REACH + 10 || sd[i] < -INLAND - 10) { o[i] = sd[i]; continue; }
      o[i] = (sd[i] * 4 + (sd[i - 1] + sd[i + 1] + sd[i - w] + sd[i + w]) * 2 + sd[i - w - 1] + sd[i - w + 1] + sd[i + w - 1] + sd[i + w + 1]) / 16;
    }
    [sd, o] = [o, sd];
  }

  // open to the ocean: nothing in the way to the west, south-west or north-west, as far as the map goes
  const walls = m.data.slice();
  paintLines({ ...m, data: walls }, city.piers.filter((q) => !q.open).concat(city.roads.filter((r) => !r.up)).map((q) => ({ w: Math.max(12, q.w), p: q.p })));
  const ways = new Uint8Array(N), sweep = (dr: number) => {
    // row by row, the one each looks at first; the open cells of a row go no further than one past those of the row before
    let f = new Uint8Array(w), last = new Uint8Array(w), end = w;
    for (let n = 0; n < h; n++) {
      const r = dr > 0 ? h - 1 - n : n, i0 = r * w, q = r + dr, edge = q < 0 || q >= h;
      if (!dr) { for (let c = 0; c < w && walls[i0 + c] < 128; c++) ways[i0 + c]++; continue; }
      const to = edge ? w : Math.min(w, end + 1);
      f.fill(0);
      end = 0;
      for (let c = 0; c < to; c++) if (walls[i0 + c] < 128 && (edge || !c || last[c - 1])) { f[c] = 1; ways[i0 + c]++; end = c + 1; }
      [f, last] = [last, f];
    }
  };
  sweep(0); sweep(1); sweep(-1);
  let ex = new Float32Array(N);
  const open = Float32Array.of(0, 1 / 1.5, 1, 1), openAs = open.map((v) => Math.round(v * 255));
  for (let i = 0; i < N; i++) ex[i] = open[ways[i]];
  // carry it a few steps inland and no further (lake banks stay quiet), for the wash up the beach, and soften it
  for (let pass = 0, o = ex.slice(); pass < 5; pass++) {
    for (const i of strip) {
      if (sd[i] > REACH) continue;
      const v = ex[i], a = ex[i - 1], e = ex[i + 1], n = ex[i - w], s = ex[i + w];
      if (m.data[i] > 127 || solid[i]) { let t = v > a ? v : a; if (e > t) t = e; if (n > t) t = n; o[i] = s > t ? s : t; }
      else o[i] = (v * 2 + a + e + n + s) / 6;
    }
    [ex, o] = [o, ex];
  }
  // a beach by the sea, a bank by a lake or the river, a quay in the harbour. On land the gentlest of those near by
  let steep = new Uint8Array(N).fill(255);
  for (let r = 0, i = 0; r < h; r++) {
    let sea = m.data[i] < 128;
    for (let c = 0; c < w; c++, i++) {
      if (m.data[i] > 127) { sea = false; continue; }
      if (sea || ex[i] > 0.05) steep[i] = 0;
      else if (sd[i] < REACH) steep[i] = waterKind(b.minX + (c + 0.5) * RES, b.minZ + (r + 0.5) * RES) === 'harbour' ? 255 : 128;
    }
  }
  for (let pass = 0, o = steep.slice(); pass < 5; pass++) {
    for (const i of strip) if (m.data[i] > 127) o[i] = Math.min(steep[i], steep[i - 1], steep[i + 1], steep[i - w], steep[i + w]);
    [steep, o] = [o, steep];
  }
  const data = new Uint8Array(N * 4);
  for (let i = 0; i < N; i++) {
    const v = sd[i];
    data[i * 4] = v >= REACH ? 255 : v <= -INLAND ? 0 : Math.min(255, Math.round(((v + INLAND) / REACH) * 255));
    data[i * 4 + 1] = openAs[ways[i]];
    data[i * 4 + 2] = solid[i] && m.data[i] < 128 && sd[i] > 6 ? 255 : 0;
    data[i * 4 + 3] = steep[i];
  }
  // (only along the shore has it changed since)
  for (const i of strip) data[i * 4 + 1] = Math.round(ex[i] * 255);
  const tex = new THREE.DataTexture(data, w, h);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return { tex, data, w, h, box: new THREE.Vector4(b.minX, b.minZ, w * RES, h * RES) };
}

/** the deepest the picture of the depths goes, in metres */
export const DEEPEST = 500;
const shallow = () => { const t = new THREE.DataTexture(new Uint8Array(4), 1, 1); t.needsUpdate = true; return t; };

/** tiling noise: slopes of small waves (rg), a lace of foam (b), broad blotches (a) */
function rippleTexture() {
  const N = 256, H = new Float32Array(N * N), B = new Float32Array(N * N), lace = new Float32Array(N * N).fill(9);
  let seed = 4211;
  const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const add = (o: Float32Array, cells: number, amp: number) => {
    const g = Array.from({ length: cells * cells }, R), s = N / cells;
    // (the same along every row)
    const A = new Uint8Array(N), B = new Uint8Array(N), P = new Float64Array(N);
    for (let x = 0; x < N; x++) { const u = x / s, i = Math.floor(u), a = u - i; A[x] = i % cells; B[x] = (i + 1) % cells; P[x] = a * a * (3 - 2 * a); }
    for (let y = 0; y < N; y++) {
      const j = A[y] * cells, k = B[y] * cells, q = P[y];
      for (let x = 0; x < N; x++) {
        const m = A[x], n = B[x], p = P[x];
        o[y * N + x] += amp * ((g[j + m] * (1 - p) + g[j + n] * p) * (1 - q) + (g[k + m] * (1 - p) + g[k + n] * p) * q);
      }
    }
  };
  add(H, 8, 1); add(H, 16, 0.6); add(H, 32, 0.34); add(H, 64, 0.16);
  add(B, 4, 0.6); add(B, 8, 0.4);
  // foam gathers in a net: the edges between cells
  const P = Float64Array.from({ length: 180 }, () => R() * N), across = new Float64Array(90);
  for (let y = 0; y < N; y++) {
    for (let p = 0; p < 90; p++) { const d = Math.abs(P[p * 2 + 1] - y), e = d < N - d ? d : N - d; across[p] = e * e; }
    for (let x = 0; x < N; x++) {
      let a = 1e18, b = 1e18; // the two nearest, squared
      for (let p = 0; p < 90; p++) {
        if (across[p] >= b) continue;
        let d = P[p * 2] - x;
        if (d < 0) d = -d;
        if (d > N - d) d = N - d;
        d = d * d + across[p];
        if (d < a) { b = a; a = d; } else if (d < b) b = d;
      }
      lace[y * N + x] = Math.max(0, 1 - (Math.sqrt(b) - Math.sqrt(a)) / 7) ** 1.4;
    }
  }
  const data = new Uint8Array(N * N * 4), c8 = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, r = y * N + ((x + 1) % N), d = ((y + 1) % N) * N + x;
    data[i * 4] = c8(0.5 + (H[r] - H[i]) * 3.2); data[i * 4 + 1] = c8(0.5 + (H[d] - H[i]) * 3.2);
    data[i * 4 + 2] = c8(lace[i] * 0.75 + (H[i] / 2.1) * 0.35); data[i * 4 + 3] = c8(B[i]);
  }
  const t = new THREE.DataTexture(data, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

const SURF = /* glsl */ `
  uniform sampler2D uShore, uRipple;
  uniform vec4 uBox;
  uniform float uTime;
  uniform vec3 uCalm[4];
  ${SHORE_GLSL}
  /** x: metres out from the shore (negative on land), y: open to the ocean, z: a pier or bridge, w: how steep the ground goes in */
  vec4 shoreAt(vec2 p) {
    vec4 s = textureLod(uShore, (p - uBox.xy) / uBox.zw, 0.0);
    float sd = s.x * ${REACH}.0 - ${INLAND}.0;
    // past the edges of the map there is no picture of the shore: the sea and the rivers just go on
    vec2 o = max(uBox.xy - p, p - uBox.xy - uBox.zw);
    float out1 = max(o.x, o.y);
    return vec4(out1 > 0.0 ? max(sd, 1.0) + out1 : sd, s.y, s.z, s.w);
  }
  /** place in the train of waves: whole part = which wave, fraction = 0 at its foot, front face first */
  float train(vec2 p, float sd) {
    float wob = textureLod(uRipple, p / 900.0, 0.0).a - 0.5;
    return (sd + wob * 46.0) / 27.0 + uTime * 0.125;
  }
  /** each wave is taller in some places than in others */
  float strength(vec2 p, float n) {
    return 0.25 + 0.75 * smoothstep(0.32, 0.62, textureLod(uRipple, p / 420.0 + vec2(n * 0.137, n * 0.071), 0.0).a);
  }
  float shape(float f) { return f < 0.2 ? smoothstep(0.0, 0.2, f) : pow(1.0 - (f - 0.2) / 0.8, 2.6); }
  float swell(vec2 p, vec4 s) {
    if (s.y < 0.02 || s.x > 108.0 || s.x < -8.0) return 0.0;
    float x = train(p, s.x);
    float rise = smoothstep(108.0, 40.0, s.x) * smoothstep(4.0, 30.0, s.x);
    return rise * s.y * strength(p, floor(x)) * shape(fract(x)) * 1.3;
  }
  /** no breakers through the decks of boats */
  float calm(vec2 p) {
    float k = 1.0;
    for (int i = 0; i < 4; i++) k *= smoothstep(uCalm[i].z, uCalm[i].z * 2.2 + 1.0, distance(p, uCalm[i].xy));
    return k;
  }
  /** the tongue of water running up the beach and draining back */
  float wash(vec2 p, vec4 s) {
    if (s.y < 0.02 || s.x > 40.0) return 0.0;
    float x0 = train(p, 7.0), g0 = fract(x0);
    return s.y * (1.0 - smoothstep(14.0, 40.0, s.x)) * (${WASH} * strength(p, floor(x0)) * smoothstep(0.02, 0.3, g0) * (1.0 - smoothstep(0.34, 1.0, g0)) + 0.05 * (textureLod(uRipple, p / 23.0, 0.0).a - 0.5));
  }
  /** far out the whole sea heaves, slowly */
  uniform sampler2D uDepth;
  uniform vec4 uDepthBox;
  float depthAt(vec2 p) { float d = textureLod(uDepth, (p - uDepthBox.xy) / uDepthBox.zw, 0.0).r; return d * d * ${DEEPEST}.0; }
  ${GIANT_GLSL}
  float ocean(vec2 p, float deep) {
    return smoothstep(8.0, 60.0, deep) * (0.55 * sin(p.x * 0.068 + p.y * 0.021 + uTime * 0.72) + 0.38 * sin(p.x * 0.047 - p.y * 0.06 + uTime * 0.61));
  }
`;

/** offsets of the grid lines from the middle: 2 m steps close by, then ever wider out to the horizon */
function gridLines() {
  const half: number[] = [];
  let x = 0, step = 2;
  while (x < 20000) { half.push(x); if (x >= 130) step *= 1.28; x += step; }
  half.push(20000);
  return [...half.slice(1).reverse().map((v) => -v), ...half];
}

export function buildWater(city: CityData, mask: LandMask) {
  const shore = shoreMap(city, mask), ripple = rippleTexture();
  shoreUniforms.uShoreMap.value = shore.tex; shoreUniforms.uShoreBox.value.copy(shore.box); shoreUniforms.uRippleMap.value = ripple;
  const slope = buildSlope(addLampLight(surfaceMaterial('shore', { color: 0xd9c99b, roughness: 1 }), 0.8));
  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunColor: { value: new THREE.Color(1, 1, 1) },
    uSkyColor: { value: new THREE.Color(0.6, 0.75, 0.9) },
    uDeep: { value: new THREE.Color(0x0e3a4a) },
    uShallow: { value: new THREE.Color(0x3f8f86) },
    uSand: { value: new THREE.Color(0xa8946a) },
    uFogColor: { value: new THREE.Color(0.8, 0.85, 0.9) },
    uFogDensity: { value: 0.0003 },
    uShore: { value: shore.tex }, uRipple: { value: ripple }, uBox: { value: shore.box },
    uDepth: { value: shallow() as THREE.Texture }, uDepthBox: { value: new THREE.Vector4(0, 0, 1, 1) }, uSlope: { value: 1 }, uMid: { value: new THREE.Vector2() },
    uCalm: { value: [0, 1, 2, 3].map(() => new THREE.Vector3(1e6, 1e6, 1)) },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true,
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vWorld, vGiant;
      ${SURF}
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        float near = 1.0 - smoothstep(95.0, 128.0, max(abs(position.x), abs(position.z)));
        vec4 s = shoreAt(wp.xz);
        // under piers and bridges it keeps its usual level
        float under = 1.0 - smoothstep(0.02, 0.3, s.z);
        wp.y += wash(wp.xz, s) * under;
        if (near > 0.0) wp.y += near * (swell(wp.xz, s) * calm(wp.xz) * under + ocean(wp.xz, depthAt(wp.xz)));
        // the giant waves: here round the camera, further off they have a mesh of their own (bigWaves.ts)
        vGiant = vec3(0.0);
        float lifted = 1.0 - smoothstep(350.0, 700.0, max(abs(position.x), abs(position.z)));
        if (lifted > 0.0 && wp.x < -4000.0) {
          vec2 h = giant(wp.xz);
          vGiant = vec3(giant(wp.xz + vec2(3.0, 0.0)).x - giant(wp.xz - vec2(3.0, 0.0)).x, giant(wp.xz + vec2(0.0, 3.0)).x - giant(wp.xz - vec2(0.0, 3.0)).x, 0.0) / 6.0;
          vGiant.z = h.y * smoothstep(20.0, 120.0, h.x);
          wp.y += h.x * lifted;
        }
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform vec3 uSunDir, uSunColor, uSkyColor, uDeep, uShallow, uSand, uFogColor;
      uniform float uFogDensity;
      uniform float uSlope;
      uniform vec2 uMid;
      varying vec3 vWorld, vGiant;
      ${SURF}
      vec2 wave(vec2 p, vec2 d, float k, float a, float s) {
        float ph = dot(p, d) * k + uTime * s;
        return d * (a * k * cos(ph));
      }
      void main() {
        #include <logdepthbuf_fragment>
        vec2 p = vWorld.xz;
        vec4 s = shoreAt(p);
        float sd = s.x, ex = s.y;
        float f = 0.0, n0 = 0.0, st = 0.0;
        // how much water there is between here and the ground under it
        float D = vWorld.y - (${WATER_Y.toFixed(2)} - shoreDepth(sd, s.w));
        // round the camera the ground is really there; further off it is painted into the water
        float there = uSlope * (1.0 - smoothstep(${SLOPE - 50}.0, ${SLOPE - 10}.0, max(abs(p.x - uMid.x), abs(p.y - uMid.y))));
        if (D <= 0.0 && there > 0.99) discard;

        float dist = length(cameraPosition - vWorld);
        float open = 0.22 + 0.78 * ex;
        vec2 g = vec2(0.0);
        g += wave(p, normalize(vec2(1.0, 0.3)), 0.06, 0.35, 1.1) * open;
        g += wave(p, normalize(vec2(0.8, -0.6)), 0.11, 0.18, 1.6) * open;
        g += wave(p, normalize(vec2(-0.3, 1.0)), 0.23, 0.06, 2.3) * open;
        // chop: small waves of many sizes, sliding over each other
        vec4 r1 = texture2D(uRipple, p / 61.0 + vec2(0.012, 0.008) * uTime);
        vec4 r2 = texture2D(uRipple, p.yx / 23.0 + vec2(-0.021, 0.017) * uTime);
        vec4 r3 = texture2D(uRipple, p / 7.3 + vec2(0.05, -0.04) * uTime);
        float patchy = texture2D(uRipple, p / 1700.0 + uTime * 0.0006).a;
        float chop = (0.45 + 0.9 * patchy) * mix(0.55, 1.0, ex);
        g += ((r1.rg - 0.5) * 0.3 + (r2.gr - 0.5) * 0.34 + (r3.rg - 0.5) * 0.3) * chop;

        g += vGiant.xy;
        float foam = smoothstep(0.35, 1.0, vGiant.z * 0.8 + (r2.a - 0.5) * 1.1 + (r3.a - 0.5) * 0.7) * 0.75, front = 0.0;
        if (ex > 0.02 && sd < 108.0) {
          // slope of the incoming swells
          float h = swell(p, s), e = 0.9;
          vec2 px = p + vec2(e, 0.0), pz = p + vec2(0.0, e);
          g += vec2(swell(px, shoreAt(px)) - h, swell(pz, shoreAt(pz)) - h) / e;
          float x = train(p, sd);
          f = fract(x); n0 = floor(x); st = strength(p, n0);
          float broken = smoothstep(70.0, 42.0, sd + (r1.a - 0.5) * 34.0) * ex * smoothstep(0.28, 0.62, st);
          // white water on the breaking face, a torn trail behind it, and lace left floating near the beach
          front = broken * smoothstep(0.02, 0.1, f) * (1.0 - smoothstep(0.2, 0.3, f)) * smoothstep(8.0, 18.0, sd);
          float trail = broken * step(0.1, f) * pow(1.0 - f, 2.2);
          // stretched and torn by the chop, so that it never looks like a pattern
          vec2 q = p + (r1.rg - 0.5) * 7.0 + (r2.rg - 0.5) * 4.0 + (r3.rg - 0.5) * 0.9;
          float fine = texture2D(uRipple, q / 5.1 + vec2(0.006, -0.004) * uTime).b;
          float net = texture2D(uRipple, q / 14.0 + vec2(0.004, 0.006) * uTime).b * (0.55 + 0.9 * texture2D(uRipple, p / 37.0 - 0.003 * uTime).a);
          foam = front * (0.3 + 0.8 * fine + 0.5 * net) + smoothstep(1.0 - trail * 0.9, 1.25 - trail * 0.9, net * 0.6 + fine * 0.55) * smoothstep(0.02, 0.25, trail);
          float lace = ex * (1.0 - smoothstep(0.15, 1.1, D));
          foam += smoothstep(1.02 - lace * 0.5, 1.3 - lace * 0.5, net * 0.55 + fine * 0.5) * smoothstep(0.02, 0.3, lace);
          // the white hem of each wave on the sand
          foam += 0.9 * (1.0 - smoothstep(0.012, 0.07, D)) * smoothstep(0.25, 0.7, fine + net * 0.4) * ex;
        }
        // a few white horses further out
        // (torn streaks at odd angles to each other, so that they never fall into rows)
        vec2 h1 = vec2(dot(p, vec2(0.83, 0.55)), dot(p, vec2(-0.55, 0.83))), h2 = vec2(dot(p, vec2(0.96, -0.27)), dot(p, vec2(0.27, 0.96)));
        float horse = texture2D(uRipple, h1 / vec2(67.0, 191.0) + 0.006 * uTime).a * 0.45 + texture2D(uRipple, h2 / vec2(19.0, 53.0) - 0.012 * uTime).a * 0.3 + r3.a * 0.25;
        foam += smoothstep(0.66, 0.92, horse + (patchy - 0.5) * 0.35) * 0.4 * smoothstep(60.0, 110.0, sd) * ex * (1.0 - smoothstep(300.0, 1200.0, dist));
        foam = clamp(foam, 0.0, 1.0);

        vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
        vec3 v = normalize(cameraPosition - vWorld);
        n = normalize(mix(n, vec3(0.0, 1.0, 0.0), clamp(dist / 5000.0, 0.0, 0.8)));
        float fres = 0.02 + 0.98 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
        vec3 r = reflect(-v, n);
        float day = 0.35 + 0.65 * max(uSunDir.y, 0.05);
        float spec = pow(max(dot(r, normalize(uSunDir)), 0.0), 180.0) * step(0.0, uSunDir.y);
        // paler over the shallows, and nearly black where the floor is out of reach; the face of a wave glows green
        float deep = depthAt(p), still = smoothstep(0.2, 0.5, s.w);
        vec3 body = mix(uDeep, uShallow, (1.0 - still) * exp(-max(sd, 0.0) / 60.0) * (0.8 + 0.4 * patchy));
        body = mix(body, vec3(0.045, 0.075, 0.05), still * 0.8);
        body = mix(body, vec3(0.004, 0.022, 0.05), smoothstep(14.0, 140.0, deep));
        body *= 0.85 + 0.3 * patchy;
        float light = clamp(dot(uSkyColor, vec3(0.333)) * 0.75 + max(uSunDir.y, 0.0) * 0.45, 0.02, 1.1);
        body += uShallow * front * 0.25 * light;
        vec3 col = mix(body * day * clamp(light * 1.6, 0.05, 1.0), uSkyColor, fres) + uSunColor * spec * 2.5;
        // clear at the edge, where the ground shows through it, and thicker the further the eye has to go through it
        float thick = 1.0 - exp(-max(D, 0.0) / clamp(v.y, 0.3, 1.0) * mix(0.85, 2.6, still));
        float edge = smoothstep(0.0, 0.035, D), a = 1.0 - (1.0 - thick) * (1.0 - fres);
        // (what shines on top is as bright over the sand as over the deep)
        col = mix(col, uSkyColor, fres * (1.0 - thick) * 0.8);
        col = mix(col, vec3(0.93, 0.97, 0.98) * light * (0.82 + 0.18 * n.y + 0.25 * g.x), foam * 0.92);
        a = mix(a, 1.0, foam * 0.92) * edge;
        vec3 floorC = 1.35 * mix(mix(vec3(0.6, 0.49, 0.29), vec3(0.16, 0.13, 0.085), still), vec3(0.3), smoothstep(0.7, 1.0, s.w)) * mix(1.0, 0.6, smoothstep(-0.28, -0.16, D)) * day * clamp(light * 1.6, 0.05, 1.0);
        col = mix(col, mix(floorC, col, a), 1.0 - there);
        a = mix(1.0, a, there);
        float fog = 1.0 - exp(-pow(uFogDensity * dist, 2.0));
        col = mix(col, uFogColor, fog);
        if (a < 0.01) discard;
        gl_FragColor = vec4(col, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const L = gridLines(), n = L.length, pos = new Float32Array(n * n * 3), idx = new Uint32Array((n - 1) * (n - 1) * 6);
  for (let j = 0, o = 0; j < n; j++) for (let i = 0; i < n; i++, o += 3) { pos[o] = L[i]; pos[o + 2] = L[j]; }
  for (let j = 0, o = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + n; idx.set([a, b, a + 1, a + 1, b, b + 1], o); o += 6; }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = WATER_Y;
  mesh.frustumCulled = false;
  mesh.renderOrder = -1; // before everything else see-through
  mesh.name = 'water';

  /** how deep it is anywhere (set by main once it is known) */
  let bed: (x: number, z: number) => number = () => 0;
  const setDepth = (sea: { tex: THREE.Texture; box: THREE.Vector4; depth(x: number, z: number): number }) => { uniforms.uDepth.value = sea.tex; uniforms.uDepthBox.value.copy(sea.box); bed = (x, z) => sea.depth(x, z); };
  /** how far the heave of the open sea lifts the water here, for things afloat */
  const heave = (x: number, z: number) => {
    const k = THREE.MathUtils.smoothstep(bed(x, z), 8, 60), t = uniforms.uTime.value;
    return k && k * (0.55 * Math.sin(x * 0.068 + z * 0.021 + t * 0.72) + 0.38 * Math.sin(x * 0.047 - z * 0.06 + t * 0.61));
  };
  const giant = (x: number, z: number) => giantAt(x, z, uniforms.uTime.value);
  /** the same, and the giant waves far out */
  const lift = (x: number, z: number) => heave(x, z) + giant(x, z);
  /** the lie of the land just here: metres out, how open, how steep; null past the edges of the map */
  const lie = (x: number, z: number) => {
    const X = (x - shore.box.x) / RES - 0.5, Z = (z - shore.box.y) / RES - 0.5, c = Math.floor(X), r = Math.floor(Z), a = X - c, b = Z - r;
    if (c < 0 || r < 0 || c + 1 >= shore.w || r + 1 >= shore.h) return null;
    const q = (k: number) => { const at = (m: number, n: number) => shore.data[((r + n) * shore.w + c + m) * 4 + k] / 255; return (at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b) + (at(0, 1) * (1 - a) + at(1, 1) * a) * b; };
    return { sd: q(0) * REACH - INLAND, open: q(1), steep: q(3), under: q(2) };
  };
  /** how deep it is near a shore (less than 0: dry beach); null further out */
  const shelf = (x: number, z: number) => { const n = lie(x, z); return n && n.sd < REACH - INLAND - 1 ? { d: shoreDepth(n.sd, n.steep), k: 1 - THREE.MathUtils.smoothstep(n.sd, 70, 105) } : null; };
  // the same waves as in the shader above, for a swimmer to ride on
  const looked = new THREE.Vector2(1e9, 1e9);
  const blot = (u: number, v: number) => {
    const d = ripple.image.data as Uint8Array, x = u * 256 - 0.5, y = v * 256 - 0.5, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j;
    const q = (m: number, n: number) => d[(((j + n) & 255) * 256 + ((i + m) & 255)) * 4 + 3] / 255;
    return (q(0, 0) * (1 - a) + q(1, 0) * a) * (1 - b) + (q(0, 1) * (1 - a) + q(1, 1) * a) * b;
  };
  const level = (x: number, z: number) => {
    const s = lie(x, z);
    if (!s) return lift(x, z);
    const S = THREE.MathUtils.smoothstep, { sd, open } = s, under = 1 - S(s.under, 0.02, 0.3);
    let y = 0;
    if (open >= 0.02 && sd < 40) {
      const n = (7 + (blot(x / 900, z / 900) - 0.5) * 46) / 27 + uniforms.uTime.value * 0.125, w = Math.floor(n), f = n - w;
      y = open * (1 - S(sd, 14, 40)) * (WASH * (0.25 + 0.75 * S(blot(x / 420 + w * 0.137, z / 420 + w * 0.071), 0.32, 0.62)) * S(f, 0.02, 0.3) * (1 - S(f, 0.34, 1)) + 0.05 * (blot(x / 23, z / 23) - 0.5));
    }
    if (open >= 0.02 && sd <= 108 && sd >= -8) {
      const n = (sd + (blot(x / 900, z / 900) - 0.5) * 46) / 27 + uniforms.uTime.value * 0.125, w = Math.floor(n), f = n - w;
      const calm = uniforms.uCalm.value.reduce((k, v) => k * S(Math.hypot(x - v.x, z - v.y), v.z, v.z * 2.2 + 1), 1);
      y += (1 - S(sd, 40, 108)) * S(sd, 4, 30) * open * (0.25 + 0.75 * S(blot(x / 420 + w * 0.137, z / 420 + w * 0.071), 0.32, 0.62)) * (f < 0.2 ? S(f, 0, 0.2) : (1 - (f - 0.2) / 0.8) ** 2.6) * 1.3 * calm;
    }
    return y * under + lift(x, z);
  };
  /** keep the fine part of the sheet round the camera; `afloat`: hulls near it as x, z, radius */
  const follow = (cam: THREE.Vector3, afloat: { x: number; z: number; r: number }[]) => {
    mesh.position.x = Math.round(cam.x / 2) * 2; mesh.position.z = Math.round(cam.z / 2) * 2;
    slope.position.copy(mesh.position).setY(0); uniforms.uMid.value.set(mesh.position.x, mesh.position.z);
    shoreUniforms.uShoreT.value = uniforms.uTime.value;
    // the sloping ground is only drawn with a shore in sight
    if (Math.hypot(cam.x - looked.x, cam.z - looked.y) > 12) {
      looked.set(cam.x, cam.z);
      let any = false;
      for (let i = -12; i <= 12 && !any; i++) for (let j = -12; j <= 12 && !any; j++) { const n = lie(cam.x + i * 20, cam.z + j * 20); any = !!n && n.sd > -INLAND + 1 && n.sd < 60; }
      slope.userData.on = any; uniforms.uSlope.value = any ? 1 : 0;
    }
    slope.visible = slope.userData.on && mesh.visible;
    const near = afloat.sort((a, b) => (a.x - cam.x) ** 2 + (a.z - cam.z) ** 2 - (b.x - cam.x) ** 2 - (b.z - cam.z) ** 2);
    uniforms.uCalm.value.forEach((v, i) => { const q = near[i]; if (q) v.set(q.x, q.z, q.r); else v.set(1e6, 1e6, 1); });
  };
  /** the beach above the water, where nothing grows */
  const sandy = (x: number, z: number) => { const n = lie(x, z); return !!n && n.sd > -8 && n.open > 0.2 && n.steep < 0.4; };
  return { mesh, slope, sandy, uniforms, heave, giant, lift, level, follow, shelf, setDepth };
}
