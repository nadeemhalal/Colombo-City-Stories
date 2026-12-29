import * as THREE from 'three';
import { PHONE } from '../ui/device';
import { skyUniforms } from './clouds';

// Colombo's showers: now and then the sky closes over, it pours for a couple of minutes, and the streets stay wet
// for a while after. How wet they are is one number that the ground, walls and vehicles read.

export const wet = {
  /** 0 dry .. 1 streaming */
  uWet: { value: 0 },
  /** how hard it is raining now */
  uRain: { value: 0 },
  uRainT: { value: 0 },
};

const DROPS = PHONE ? 700 : 1700, BOX = 26, HIGH = 16;

export class Weather {
  /** 0 clear .. 1 a closed grey sky */
  cloud = 0;
  /** set to 0..1 to hold the weather there (tests, story scenes); null lets it take its course */
  hold: number | null = null;
  mesh: THREE.Mesh;
  /** seconds until it changes, and whether it is raining */
  private next = 420 + Math.random() * 420;
  private raining = false;
  private at = { value: new THREE.Vector3() };
  private near = { value: 0.6 };
  private lit = { value: new THREE.Color() };

  constructor(scene: THREE.Scene) {
    // each drop is a thin upright strip; where it is follows from the clock alone, wrapped into a box round the camera
    const pos = new Float32Array(DROPS * 4 * 3), seed = new Float32Array(DROPS * 4 * 4), idx: number[] = [];
    for (let i = 0; i < DROPS; i++) {
      const r = [Math.random(), Math.random(), Math.random(), Math.random()];
      for (let k = 0; k < 4; k++) { pos.set([k & 1 ? 1 : -1, k >> 1, 0], (i * 4 + k) * 3); seed.set(r, (i * 4 + k) * 4); }
      const a = i * 4;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    g.setIndex(idx);
    const m = new THREE.ShaderMaterial({
      uniforms: { ...wet, uAt: this.at, uNear: this.near, uLit: this.lit },
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec4 aSeed; uniform vec3 uAt; uniform float uRainT, uRain, uNear; varying float vA; varying vec2 vQ;
        void main() {
          vec3 fall = vec3(1.1, -(10.0 + 3.0 * aSeed.w), 0.5), size = vec3(${BOX}.0, ${HIGH}.0, ${BOX}.0);
          vec3 p = aSeed.xyz * size + fall * uRainT;
          p = mod(p - uAt + size * 0.5, size) - size * 0.5 + uAt;
          vec3 to = p - cameraPosition; float d = length(to);
          vec3 up = -normalize(fall), side = normalize(cross(up, to));
          // never thinner than the screen can show
          p += side * position.x * max(0.0035, d * 0.0007) + up * position.y * (0.35 + 0.3 * aSeed.w);
          vA = step(aSeed.w, uRain) * smoothstep(uNear + 0.8, uNear + 2.0, d) * (1.0 - smoothstep(8.0, 13.0, d)) * step(0.0, p.y);
          vQ = position.xy;
          gl_Position = vA > 0.0 ? projectionMatrix * viewMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uLit; varying float vA; varying vec2 vQ;
        void main() { gl_FragColor = vec4(uLit, vA * 0.3 * (1.0 - abs(vQ.x) * 0.6) * smoothstep(0.0, 0.3, vQ.y) * smoothstep(1.0, 0.6, vQ.y)); }`,
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.name = 'rain';
    scene.add(this.mesh);
  }

  /** covered: under water or under a roof, where no drops fall; near: how close to the eye they may come */
  update(dt: number, cam: THREE.Vector3, horizon: THREE.Color, night: number, covered: boolean, near: number) {
    if ((this.next -= dt) < 0) { this.raining = !this.raining; this.next = this.raining ? 110 + Math.random() * 80 : 600 + Math.random() * 600; }
    const want = this.hold ?? (this.raining ? 1 : 0), quick = this.hold !== null;
    const go = (v: number, to: number, up: number, down: number) => (quick ? to : v < to ? Math.min(to, v + dt / up) : Math.max(to, v - dt / down));
    this.cloud = go(this.cloud, want, 22, 40);
    // the sky closes first, then it starts; the streets take a minute and a half to dry
    wet.uRain.value = go(wet.uRain.value, this.cloud > 0.75 ? want : 0, 10, 8);
    wet.uWet.value = go(wet.uWet.value, wet.uRain.value > 0.15 ? 1 : 0, 14, 90);
    wet.uRainT.value = (wet.uRainT.value + dt) % 520;
    skyUniforms.uOver.value = this.cloud;
    this.at.value.copy(cam);
    this.near.value = near;
    this.lit.value.copy(horizon).multiplyScalar(1.1 - 0.25 * night).addScalar(0.12 * night);
    this.mesh.visible = wet.uRain.value > 0.01 && !covered;
  }
}

/** for plain materials lying in the open: darker and shining when wet. The reflection pass reads the shine from alpha */
export function addWet<T extends THREE.MeshStandardMaterial>(m: T, shine = 0.35): T {
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (sh, r) => {
    prev.call(m, sh, r);
    sh.uniforms.uWet = wet.uWet;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uWet;')
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.3, uWet); diffuseColor.rgb *= 1.0 - 0.3 * uWet;`)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        gl_FragColor.a = 1.0 - uWet * ${shine.toFixed(2)};`);
  };
  m.customProgramCacheKey = () => `${key()}|wet`;
  return m;
}
