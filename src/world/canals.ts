import * as THREE from 'three';
import type { Flat } from '../types';
import { ribbon, type MeshBuilder } from './geom';
import { shoreUniforms } from './shore';

// The canals. The ground is one flat sheet, so each is drawn as a strip that one looks into: for every dot it is worked
// out whether the eye meets the far wall or the water lying down between the walls.

/** the water lies this far below the street */
const DOWN = 0.95;

/** one canal: the strip one looks into, and a stone rim along both sides of it. canals needs an extra 'aBank' of 3 */
export function digCanal(canals: MeshBuilder, rims: MeshBuilder, p: Flat, w: number) {
  const from = canals.count, { pos } = canals, { data } = canals.extra.aBank;
  ribbon(canals, p, w, 0.041, false);
  // the corners come in pairs, left and right: which way is across, and how far from the middle
  for (let i = from; i < canals.count; i += 2) {
    const dx = pos[i * 3] - pos[i * 3 + 3], dz = pos[i * 3 + 2] - pos[i * 3 + 5], l = Math.hypot(dx, dz) || 1;
    data.push(dx / l, dz / l, 1, dx / l, dz / l, -1);
  }
  ribbon(rims, p, w + 1.3, 0.0375);
}

export function canalMaterial(width: number) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, shoreUniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aBank; varying vec3 vBank; varying vec3 vAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBank = aBank; vAt = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vBank; varying vec3 vAt;
        uniform sampler2D uRippleMap; uniform float uShoreT;
        float cWater = 0.0; vec3 cNormal = vec3(0.0, 1.0, 0.0);`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 ray = vAt - cameraPosition;
          float far = length(ray), half_ = ${(width / 2).toFixed(2)};
          vec2 run = ray.xz / max(-ray.y, 0.02) * ${DOWN.toFixed(2)}; // how far along the ray goes before it is down at the water
          vec2 n = vBank.xy / max(length(vBank.xy), 0.01);
          float a = vBank.z * half_, b = a + dot(run, n);
          float t = abs(b) > half_ ? clamp((sign(b) * half_ - a) / (abs(b - a) > 1e-3 ? b - a : 1e-3), 0.0, 1.0) : 1.0;
          cWater = step(0.999, t);
          vec2 q = vAt.xz + run * t;
          float deep = t * ${DOWN.toFixed(2)}, along = dot(q, vec2(-n.y, n.x));
          float mott = texture2D(uRippleMap, q / 7.0).a;
          // blocks of stone, wet and green towards the water
          float row = floor(deep / 0.24), fine = 1.0 - smoothstep(20.0, 60.0, far);
          float joint = max(1.0 - smoothstep(0.0, 0.025, abs(fract(deep / 0.24) - 0.5) < 0.5 ? min(fract(deep / 0.24), 1.0 - fract(deep / 0.24)) * 0.24 : 1.0), 1.0 - smoothstep(0.0, 0.03, min(fract(along / 0.55 + row * 0.5), 1.0 - fract(along / 0.55 + row * 0.5)) * 0.55));
          vec3 stone = vec3(0.24, 0.225, 0.19) * (0.65 + 0.7 * mott) * (1.0 - 0.45 * joint * fine);
          stone = mix(stone, vec3(0.075, 0.085, 0.04), smoothstep(0.35, 0.8, deep + (mott - 0.5) * 0.3)) * (1.0 - 0.35 * deep);
          vec4 r1 = texture2D(uRippleMap, q / 6.0 + vec2(0.012, 0.007) * uShoreT), r2 = texture2D(uRippleMap, q / 2.3 - vec2(0.02, 0.026) * uShoreT);
          float edge = half_ - min(abs(b), half_);
          vec3 water = mix(vec3(0.05, 0.062, 0.035), vec3(0.03, 0.05, 0.035), mott) * (0.55 + 0.45 * smoothstep(0.0, 1.2, edge));
          // weed along the walls
          water = mix(water, vec3(0.09, 0.14, 0.03), (1.0 - smoothstep(0.1, 0.7, edge)) * smoothstep(0.5, 0.65, texture2D(uRippleMap, q / 11.0).a));
          diffuseColor.rgb = mix(stone, water, cWater);
          vec2 w2 = ((r1.rg - 0.5) * 0.22 + (r2.rg - 0.5) * 0.16) * (1.0 - 0.7 * smoothstep(20.0, 120.0, far));
          cNormal = mix(normalize(vec3(-n.x * sign(b), 0.35, -n.y * sign(b))), normalize(vec3(w2.x, 1.0, w2.y)), cWater);
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.95, 0.1, cWater);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize((viewMatrix * vec4(cNormal, 0.0)).xyz);');
  };
  m.customProgramCacheKey = () => `canal-${width}`;
  return m;
}
