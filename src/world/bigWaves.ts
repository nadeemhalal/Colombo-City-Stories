import * as THREE from 'three';
import { WATER_Y } from './shore';

// Far out, past where any boat goes, mountains of water roll in from the open ocean: ridges hundreds of metres high and
// kilometres long that rise slowly, come on for a while and sink back before they reach the shipping. From the
// beach they are a dark line on the horizon; from the edge of the map they fill the sky.

/** where they rise and where they are gone again (x; the west is out to sea), metres */
const FROM = -8300, TO = -7050;
const RIDGES = 3, PERIOD = 210, LONG = 9500, TALL = 540;

export class BigWaves {
  readonly mesh: THREE.Mesh;
  private u;
  constructor(ripple: THREE.Texture, water: { uSunDir: THREE.IUniform; uSunColor: THREE.IUniform; uSkyColor: THREE.IUniform; uFogColor: THREE.IUniform; uFogDensity: THREE.IUniform }, midZ: number) {
    // across: from the foot in front (-1) over the crest (0) to the foot behind (1), closer together towards the crest
    const A = 30, B = 110, n = (A + 1) * (B + 1), pos = new Float32Array(n * RIDGES * 3), idx: number[] = [];
    for (let k = 0, o = 0; k < RIDGES; k++) {
      const base = k * n;
      for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++, o += 3) { const s = (i / A) * 2 - 1; pos[o] = Math.sign(s) * Math.abs(s) ** 1.4; pos[o + 1] = k; pos[o + 2] = (j / B) * 2 - 1; }
      for (let j = 0; j < B; j++) for (let i = 0; i < A; i++) { const a = base + j * (A + 1) + i, b = a + A + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx);
    const u = (this.u = { uTime: { value: 0 }, uRipple: { value: ripple }, uMidZ: { value: midZ }, uSunDir: water.uSunDir, uSunColor: water.uSunColor, uSkyColor: water.uSkyColor, uFogColor: water.uFogColor, uFogDensity: water.uFogDensity });
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: u, transparent: true,
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        uniform float uTime, uMidZ;
        varying vec3 vW, vN; varying vec2 vQ; varying float vUp;
        float bump(float z, float k) { return 0.5 + 0.36 * sin(z * 0.00042 + k * 2.1) + 0.1 * sin(z * 0.0017 + k * 4.7 + uTime * 0.01) + 0.04 * sin(z * 0.006 + k); }
        vec3 at(float s, float k, float e) {
          float age = fract(uTime / ${PERIOD}.0 + k / ${RIDGES}.0), z = uMidZ + e * ${LONG}.0;
          float live = smoothstep(0.0, 0.3, age) * (1.0 - smoothstep(0.78, 1.0, age));
          float h = ${TALL}.0 * live * (0.72 + 0.28 * bump(z, k)) * (1.0 - smoothstep(0.75, 1.0, abs(e)));
          // a steep hollow face in front, a long slope behind
          float y = s < 0.0 ? pow(1.0 + s, 2.3) : pow(1.0 - s, 1.7);
          float x = mix(${FROM}.0, ${TO}.0, age) + 150.0 * sin(z * 0.0004 + k * 1.7) - s * (s < 0.0 ? 420.0 : 800.0) + 70.0 * y * y;
          return vec3(x, ${WATER_Y} - 1.0 + h * y, z);
        }
        void main() {
          vec3 p = at(position.x, position.y, position.z);
          float d = 0.02;
          vec3 a = at(min(position.x + d, 1.0), position.y, position.z) - at(max(position.x - d, -1.0), position.y, position.z);
          vec3 b = at(position.x, position.y, position.z + d) - at(position.x, position.y, position.z - d);
          vec3 c = cross(a, b);
          vN = normalize(c + vec3(0.0, 1e-4, 0.0)); if (vN.y < 0.0) vN = -vN;
          vW = p; vQ = vec2(position.x, p.z); vUp = (p.y - ${WATER_Y}) / ${TALL}.0;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_fragment>
        uniform float uTime, uFogDensity;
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
          if (a < 0.01) discard;
          gl_FragColor = vec4(col, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -2; // before the sea in front of it
    this.mesh.name = 'big-waves';
  }
  /** only drawn from where the open sea is less than the far plane away */
  update(t: number, cam: THREE.Vector3, under: boolean) {
    this.u.uTime.value = t;
    this.mesh.visible = !under && cam.x < 1500;
  }
}
