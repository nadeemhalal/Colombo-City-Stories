import * as THREE from 'three';
import { bakeNoise, noiseTexture } from './noise';

// Fair-weather clouds over the sea: heaps of cumulus lit from the side the sun is on, with thin streaks high above
// them, orange from below at sunset and faintly lit by the city at night. Read from one baked picture.

export const skyUniforms = {
  uCloud: { value: null as THREE.Texture | null },
  uDrift: { value: new THREE.Vector2() },
  uSunCol: { value: new THREE.Color(1, 1, 1) },
  uCover: { value: 0.5 },
  /** 0 fair .. 1 closed over with rain clouds */
  uOver: { value: 0 },
};

export const CLOUD_GLSL = /* glsl */ `
  uniform sampler2D uCloud; uniform vec2 uDrift; uniform vec3 uSunCol; uniform float uCover, uOver;
  float heap(vec2 q) {
    float big = texture2D(uCloud, q * 0.23).g;
    float puff = texture2D(uCloud, q).r;
    return puff * 0.62 + big * 0.55 + uCover - 1.0;
  }
  /** rgb: how much sun and how much sky light the cloud gives back, z the thin high streaks; a: how solid */
  vec4 clouds(vec3 dir, vec3 sun) {
    float up = max(dir.y, 0.0) + 0.09;
    vec2 q = dir.xz / up * 0.16 + uDrift;
    float d = heap(q);
    d -= (1.0 - texture2D(uCloud, q * 4.3 + 0.37).r) * 0.13;
    float solid = smoothstep(0.0, 0.16, d);
    // how much cloud lies between here and the sun
    vec2 to = normalize(sun.xz + 1e-4) * 0.028 * (1.1 - 0.7 * clamp(sun.y, 0.0, 1.0));
    float thick = max(heap(q + to), 0.0) + 0.6 * max(heap(q + to * 2.4), 0.0) + d * 0.35;
    float lit = exp(-thick * 3.4);
    vec2 h = dir.xz / (up + 0.08) * vec2(0.05, 0.16) + uDrift * 0.6;
    float streak = smoothstep(0.52, 0.95, texture2D(uCloud, h).g * 0.75 + texture2D(uCloud, h * 3.1).r * 0.35) * 0.4;
    float rise = smoothstep(0.0, 0.1, dir.y);
    return vec4(lit, 0.55 + 0.45 * lit, streak * rise, solid * rise);
  }`;

export function bakeClouds() {
  if (!skyUniforms.uCloud.value) skyUniforms.uCloud.value = noiseTexture(512, bakeNoise(512, 6, 5, 4711, true), bakeNoise(512, 4, 3, 977));
  return skyUniforms.uCloud.value;
}

/** put these clouds in the place of the ones in three.js's sky */
export function cloudySky(m: THREE.ShaderMaterial) {
  bakeClouds();
  Object.assign(m.uniforms, skyUniforms);
  const a = m.fragmentShader.indexOf('// Clouds'), b = m.fragmentShader.indexOf('gl_FragColor = vec4( texColor, 1.0 );');
  if (a < 0 || b < 0) { console.warn('sky shader changed: using its own clouds'); return; }
  m.fragmentShader = m.fragmentShader.slice(0, a).replace('void main()', `${CLOUD_GLSL}\nvoid main()`) + /* glsl */ `
    if (direction.y > 0.0) {
      vec4 cl = clouds(direction, vSunDirection);
      vec3 sky = Lin * 0.04, sunlit = uSunCol * 1.15;
      float toSun = clamp(cosTheta, 0.0, 1.0);
      vec3 body = sky * 0.55 + sunlit * (cl.x * 0.95 + 0.1);
      // bright rims towards the sun
      body += sunlit * pow(toSun, 9.0) * (1.0 - cl.w) * cl.x * 2.6;
      texColor = mix(texColor, texColor * 0.6 + sunlit * (0.5 + 1.2 * pow(toSun, 6.0)), cl.z);
      // far ones melt into the haze
      texColor = mix(texColor, mix(texColor, body, smoothstep(0.02, 0.26, direction.y)), cl.w);
    }
    ` + m.fragmentShader.slice(b);
}
