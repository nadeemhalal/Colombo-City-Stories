import * as THREE from 'three';
import { PHONE } from '../ui/device';

// Street-lamp light in the world instead of on the screen. Every lamp's pool of light is painted once
// into a city-wide texture (a light map, 2.5 m per texel, 4 on a phone). Materials that opt in sample it at
// their world position and add sodium-orange light to their diffuse lighting, so the road, pavement,
// walls, cars and people under a lamp are lit, with no extra lights and no screen-space glow.

const M_PER_PX = PHONE ? 4 : 2.5;
const POOL_R = 15; // metres
const SODIUM = new THREE.Color(1.0, 0.62, 0.3);

export const lampUniforms = {
  uLampMap: { value: null as THREE.Texture | null },
  uLampBounds: { value: new THREE.Vector4(0, 0, 1, 1) }, // minX, minZ, sizeX, sizeZ
  uLampOn: { value: 0 },
  uLampColor: { value: SODIUM.clone() },
};

/** Paint the light map from lamp head positions. */
export function buildLampMap(bounds: { minX: number; maxX: number; minZ: number; maxZ: number }, heads: { x: number; z: number; y?: number }[]) {
  const sx = bounds.maxX - bounds.minX, sz = bounds.maxZ - bounds.minZ;
  const w = Math.min(4096, Math.ceil(sx / M_PER_PX)), h = Math.min(4096, Math.ceil(sz / M_PER_PX));
  // two bytes a dot, painted straight into them: a canvas takes four, and stays in memory beside the graphics chip's copy
  const px = new Uint8Array(w * h * 2), kx = w / sx, kz = h / sz;
  const pool = (t: number) => (t < 0.3 ? 0.85 + ((0.55 - 0.85) * t) / 0.3 : t < 0.65 ? 0.55 + ((0.18 - 0.55) * (t - 0.3)) / (0.65 - 0.3) : t < 1 ? 0.18 + ((0 - 0.18) * (t - 0.65)) / (1 - 0.65) : 0);
  for (const l of heads) {
    const u = (l.x - bounds.minX) * kx, v = (l.z - bounds.minZ) * kz, ch = (l.y ?? 0) > 3 ? 1 : 0; // the streets, and up on the raised roads
    const i0 = Math.max(0, Math.floor(u - POOL_R * kx)), i1 = Math.min(w, u + POOL_R * kx), j1 = Math.min(h, v + POOL_R * kz);
    for (let j = Math.max(0, Math.floor(v - POOL_R * kz)); j < j1; j++) {
      const ez = (j + 0.5 - v) / kz;
      for (let i = i0; i < i1; i++) {
        const ex = (i + 0.5 - u) / kx, d = Math.sqrt(ex * ex + ez * ez) / POOL_R;
        if (d >= 1) continue;
        const at = (j * w + i) * 2 + ch;
        // where two pools meet they close in on full brightness: added up, they burn white patches into the road
        px[at] += Math.round((255 - px[at]) * pool(d));
      }
    }
  }
  const tex = new THREE.DataTexture(px, w, h, THREE.RGFormat);
  tex.unpackAlignment = 1;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  tex.onUpdate = () => { tex.image = { data: new Uint8Array(0), width: w, height: h }; };
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.flipY = false;
  lampUniforms.uLampMap.value = tex;
  lampUniforms.uLampBounds.value.set(bounds.minX, bounds.minZ, sx, sz);
}

const baseKey = THREE.Material.prototype.customProgramCacheKey;

/**
 * Make a standard material pick up lamp light. Keeps any onBeforeCompile the material already has.
 * strength scales the effect (e.g. lower for tree leaves).
 */
export function addLampLight<T extends THREE.MeshStandardMaterial>(mat: T, strength = 1): T {
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey !== baseKey ? mat.customProgramCacheKey.bind(mat) : null;
  const prevSrc = prev.toString();
  mat.onBeforeCompile = (sh, r) => {
    prev.call(mat, sh, r);
    Object.assign(sh.uniforms, lampUniforms, { uLampK: { value: 4.3 * strength } }); // (not written into the shader: materials that differ only in this share one)
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vLampW;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        {
          vec4 lw = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
          lw = instanceMatrix * lw;
          #endif
          vLampW = (modelMatrix * lw).xyz;
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vLampW;
        uniform sampler2D uLampMap;
        uniform vec4 uLampBounds;
        uniform float uLampOn, uLampK;
        uniform vec3 uLampColor;`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        if (uLampOn > 0.0) {
          vec2 luv = (vLampW.xz - uLampBounds.xy) / uLampBounds.zw;
          vec2 pools = texture2D(uLampMap, luv).rg;
          float lamp = pools.r;
          // light comes from heads about 7 m up: strongest on the ground, fading up the walls
          lamp *= 1.0 - smoothstep(3.0, 11.0, vLampW.y);
          // the raised roads have whiter lamps of their own, which don't reach the street below
          float high = pools.g * smoothstep(2.0, 4.0, vLampW.y) * (1.0 - smoothstep(18.0, 22.0, vLampW.y))
            * smoothstep(-0.25, 0.05, dot(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
          vec3 lampCol = mix(uLampColor, vec3(0.8, 0.86, 0.95), high / max(high + lamp, 1e-3));
          lamp = max(lamp, high);
          lamp *= 0.55 + 0.45 * max(dot(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), 0.0);
          // dark asphalt needs the full boost to read; pale walls and white vehicles get less so they don't glare
          float albedo = dot(material.diffuseColor, vec3(0.2126, 0.7152, 0.0722));
          reflectedLight.directDiffuse += material.diffuseColor * lampCol * lamp * uLampOn * uLampK * (1.0 - 0.65 * smoothstep(0.08, 0.7, albedo));
        }`);
  };
  mat.customProgramCacheKey = () => (prevKey ? prevKey() : prevSrc) + '|lamp';
  mat.needsUpdate = true;
  return mat;
}
