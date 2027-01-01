import * as THREE from 'three';
import { WATER_Y } from './shore';

// Far out, a few minutes by speedboat, mountains of water roll in from the open ocean: ridges hundreds of metres high and
// kilometres long that rise slowly, come on for a while and sink back before they reach the shipping. From the
// beach they are a dark line on the horizon; from the edge of the map they fill the sky, and a boat can ride up one face and down the other.

/** where they rise and where they are gone again (x; the west is out to sea), metres */
const FROM = -10000, TO = -6300;
const RIDGES = 3, PERIOD = 360, LONG = 9500, TALL = 540, MID = 1400;
/** from the crest to the foot: the face in front, and the longer slope behind */
const FACE = 1100, BACK = 1200, ROUND = 60;
/** east of here there are none */
const CALM = TO + FACE + 200;
/** how far west boats and swimmers may go: through the waves and out to the other side */
export const OCEAN_WEST = -12500;

const S = THREE.MathUtils.smoothstep;
/** how high the giant waves stand over the sea at a place. The same as the shaders work out below */
export function giantAt(x: number, z: number, t: number): number {
  if (x > CALM) return 0;
  let most = 0;
  for (let k = 0; k < RIDGES; k++) {
    const q = t / PERIOD + k / RIDGES, age = q - Math.floor(q), live = S(age, 0, 0.15) * (1 - S(age, 0.8, 1));
    const u = x - (FROM + (TO - FROM) * age + 150 * Math.sin(z * 0.0004 + k * 1.7)), a = (Math.sqrt(u * u + ROUND * ROUND) - ROUND) / (u > 0 ? FACE : BACK);
    if (a >= 1 || !live) continue;
    const bump = 0.5 + 0.36 * Math.sin(z * 0.00042 + k * 2.1) + 0.1 * Math.sin(z * 0.0017 + k * 4.7 + t * 0.01) + 0.04 * Math.sin(z * 0.006 + k);
    most = Math.max(most, TALL * live * (0.72 + 0.28 * bump) * (1 - S(Math.abs(z - MID) / LONG, 0.75, 1)) * (1 - a) ** 1.7);
  }
  return most;
}
/** (wants uTime) ridgeAt: x the height of one of them, y how close to its crest, 0 to 1 */
export const GIANT_GLSL = /* glsl */ `
  float ridgeCrest(float z, float k, float age) { return mix(${FROM}.0, ${TO}.0, age) + 150.0 * sin(z * 0.0004 + k * 1.7); }
  vec2 ridgeAt(vec2 p, float k) {
    float age = fract(uTime / ${PERIOD}.0 + k / ${RIDGES}.0), live = smoothstep(0.0, 0.15, age) * (1.0 - smoothstep(0.8, 1.0, age));
    float u = p.x - ridgeCrest(p.y, k, age), a = (sqrt(u * u + ${ROUND * ROUND}.0) - ${ROUND}.0) / (u > 0.0 ? ${FACE}.0 : ${BACK}.0);
    float bump = 0.5 + 0.36 * sin(p.y * 0.00042 + k * 2.1) + 0.1 * sin(p.y * 0.0017 + k * 4.7 + uTime * 0.01) + 0.04 * sin(p.y * 0.006 + k);
    float h = ${TALL}.0 * live * (0.72 + 0.28 * bump) * (1.0 - smoothstep(0.75, 1.0, abs(p.y - ${MID}.0) / ${LONG}.0));
    return vec2(h * pow(clamp(1.0 - a, 1e-4, 1.0), 1.7) * step(a, 1.0), live * exp(-abs(u) / 30.0));
  }
  vec2 giant(vec2 p) {
    if (p.x > ${CALM}.0) return vec2(0.0);
    vec2 a = ridgeAt(p, 0.0), b = ridgeAt(p, 1.0), c = ridgeAt(p, 2.0);
    return max(a, max(b, c));
  }`;

export class BigWaves {
  readonly mesh: THREE.Mesh;
  constructor(ripple: THREE.Texture, water: { uSunDir: THREE.IUniform; uSunColor: THREE.IUniform; uSkyColor: THREE.IUniform; uFogColor: THREE.IUniform; uFogDensity: THREE.IUniform; uTime: THREE.IUniform; uMid: THREE.IUniform }) {
    // across: from the foot in front (-1) over the crest (0) to the foot behind (1), closer together towards the crest
    const A = 30, B = 110, n = (A + 1) * (B + 1), pos = new Float32Array(n * RIDGES * 3), idx: number[] = [];
    for (let k = 0, o = 0; k < RIDGES; k++) {
      const base = k * n;
      for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++, o += 3) { const s = (i / A) * 2 - 1; pos[o] = Math.sign(s) * Math.abs(s) ** 1.4; pos[o + 1] = k; pos[o + 2] = (j / B) * 2 - 1; }
      for (let j = 0; j < B; j++) for (let i = 0; i < A; i++) { const a = base + j * (A + 1) + i, b = a + A + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx);
    const u = { uTime: water.uTime, uMid: water.uMid, uRipple: { value: ripple }, uSunDir: water.uSunDir, uSunColor: water.uSunColor, uSkyColor: water.uSkyColor, uFogColor: water.uFogColor, uFogDensity: water.uFogDensity };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: u, transparent: true,
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        uniform float uTime;
        varying vec3 vW, vN; varying vec2 vQ; varying float vUp;
        ${GIANT_GLSL}
        void main() {
          float k = position.y, age = fract(uTime / ${PERIOD}.0 + k / ${RIDGES}.0);
          vec2 q = vec2(0.0, ${MID}.0 + position.z * ${LONG}.0);
          // (a little past the foot on either side)
          float u = position.x < 0.0 ? -position.x * ${FACE + ROUND}.0 : -position.x * ${BACK + ROUND}.0;
          q.x = ridgeCrest(q.y, k, age) + u;
          float h = ridgeAt(q, k).x, d = 6.0;
          vN = normalize(vec3(ridgeAt(q - vec2(d, 0.0), k).x - ridgeAt(q + vec2(d, 0.0), k).x, 2.0 * d, ridgeAt(q - vec2(0.0, d), k).x - ridgeAt(q + vec2(0.0, d), k).x));
          vec3 p = vec3(q.x, ${WATER_Y} + h + 0.8, q.y);
          vW = p; vQ = vec2(-u / (u > 0.0 ? 420.0 : 800.0), p.z); vUp = h / ${TALL}.0;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_fragment>
        uniform float uTime, uFogDensity;
        uniform vec2 uMid;
        uniform vec3 uSunDir, uSunColor, uSkyColor, uFogColor;
        uniform sampler2D uRipple;
        varying vec3 vW, vN; varying vec2 vQ; varying float vUp;
        void main() {
          #include <logdepthbuf_fragment>
          float dist = distance(cameraPosition, vW);
          // smaller waves ride over its face, drawn out sideways; three sizes of them, the fine ones gone in the distance
          float fine = 1.0 - smoothstep(900.0, 3200.0, dist);
          vec2 q = vec2(vW.z + vW.y * 0.25, vW.y * 1.0);
          vec4 r1 = texture2D(uRipple, q / vec2(1500.0, 620.0) + vec2(0.0, uTime * 0.003)), r2 = texture2D(uRipple, q / vec2(430.0, 170.0) + vec2(0.3, uTime * 0.009)), r3 = texture2D(uRipple, q / vec2(120.0, 46.0) + vec2(0.7, uTime * 0.03));
          vec2 tilt = (r1.rg - 0.5) * 0.9 + (r2.rg - 0.5) * 0.7 + (r3.rg - 0.5) * 0.6 * fine;
          vec3 n = normalize(vN + vec3(0.0, tilt.y, tilt.x));
          vec3 v = (cameraPosition - vW) / max(dist, 1.0);
          float day = clamp(dot(uSkyColor, vec3(0.333)) * 1.1, 0.02, 1.0), fres = 0.03 + 0.97 * pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 5.0);
          float noise = r1.a * 0.4 + r2.a * 0.35 + r3.a * 0.25;
          // the water is thin at the top, and the light comes through it green
          float top = smoothstep(-0.4, -0.02, vQ.x) * (1.0 - smoothstep(0.0, 0.3, vQ.x));
          vec3 col = mix(vec3(0.008, 0.026, 0.046), vec3(0.05, 0.145, 0.175), top * top * top * (0.4 + 0.6 * noise)) * day * (0.75 + 0.5 * max(dot(n, uSunDir), 0.0));
          col = mix(col, uSkyColor * 0.8, clamp(fres * 0.7 + 0.22 * max(n.y, 0.0) * (0.4 + noise), 0.0, 0.7));
          // it breaks only here and there, in a thin white line along the crest with spray falling from it
          float line = smoothstep(-0.055, -0.01, vQ.x + (noise - 0.5) * 0.06) * (1.0 - smoothstep(0.01, 0.05, vQ.x));
          float breaks = smoothstep(0.42, 0.62, texture2D(uRipple, vec2(vW.z / 5200.0, uTime * 0.002)).a);
          float fall = smoothstep(-0.22, -0.03, vQ.x) * (1.0 - smoothstep(0.0, 0.05, vQ.x)) * smoothstep(0.45, 0.75, noise) * 0.35;
          col = mix(col, vec3(0.85, 0.92, 0.95) * day, clamp((line * 0.85 + fall) * (0.45 + 0.55 * breaks) * smoothstep(0.1, 0.4, vUp), 0.0, 0.9));
          // mist at its foot
          col = mix(col, uFogColor, 0.35 * (1.0 - smoothstep(0.0, 0.16, vUp)));
          // they stand out of the haze that hides everything else this far away
          float fog = 1.0 - exp(-pow(uFogDensity * dist * 0.4, 2.0));
          // (the sky behind them shows through, whatever its colour just now)
          float a = (1.0 - clamp(fog, 0.0, 0.8)) * smoothstep(0.0, 0.05, vUp) * (1.0 - smoothstep(7100.0, 8900.0, dist));
          // close by, the sheet of water itself is lifted to their height (see water.ts)
          a *= smoothstep(220.0, 340.0, max(abs(vW.x - uMid.x), abs(vW.z - uMid.y)));
          if (a < 0.01) discard;
          gl_FragColor = vec4(col, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -0.5; // over the sheet of water, which dips under them further off
    this.mesh.name = 'big-waves';
  }
  /** only drawn from where the open sea is less than the far plane away */
  update(cam: THREE.Vector3, under: boolean) {
    this.mesh.visible = !under && cam.x < 1500;
  }
}
