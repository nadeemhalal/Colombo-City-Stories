import * as THREE from 'three';

// Street-lamp light in the world instead of on the screen. Every lamp's pool of light is painted once
// into a city-wide texture (a light map, about 2.5 m per texel). Materials that opt in sample it at
// their world position and add sodium-orange light to their diffuse lighting, so the road, pavement,
// walls, cars and people under a lamp are lit, with no extra lights and no screen-space glow.

const M_PER_PX = 2.5;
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
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'lighter';
  // one soft pool sprite, stamped at every lamp
  const r = Math.ceil(POOL_R / (sx / w));
  // red for the lamps in the streets, green for the ones up on the raised roads
  const [street, deck] = ['255,0,0', '0,255,0'].map((rgb) => {
  const spr = document.createElement('canvas');
  spr.width = spr.height = r * 2;
  const sg = spr.getContext('2d')!;
  const grd = sg.createRadialGradient(r, r, 0, r, r, r);
  grd.addColorStop(0, `rgba(${rgb},0.85)`);
  grd.addColorStop(0.3, `rgba(${rgb},0.55)`);
  grd.addColorStop(0.65, `rgba(${rgb},0.18)`);
  grd.addColorStop(1, `rgba(${rgb},0)`);
  sg.fillStyle = grd;
  sg.fillRect(0, 0, r * 2, r * 2);
  return spr;
  });
  for (const l of heads) {
    const px = ((l.x - bounds.minX) / sx) * w, pz = ((l.z - bounds.minZ) / sz) * h;
    g.drawImage((l.y ?? 0) > 3 ? deck : street, px - r, pz - r);
  }
  const tex = new THREE.CanvasTexture(c);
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
 * strength scales the effect (e.g. lower for tree leaves); gloss adds the lamps' reflections, drawn out towards you.
 */
export function addLampLight<T extends THREE.MeshStandardMaterial>(mat: T, strength = 1, gloss = 0): T {
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey !== baseKey ? mat.customProgramCacheKey.bind(mat) : null;
  const prevSrc = prev.toString();
  mat.onBeforeCompile = (sh, r) => {
    prev.call(mat, sh, r);
    Object.assign(sh.uniforms, lampUniforms);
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
        uniform float uLampOn;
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
          reflectedLight.directDiffuse += material.diffuseColor * lampCol * lamp * uLampOn * ${(4.3 * strength).toFixed(2)} * (1.0 - 0.65 * smoothstep(0.08, 0.7, albedo));
          ${gloss ? `{
          vec3 vw = normalize(vLampW - cameraPosition), nw = normalize(mix(vec3(0.0, 1.0, 0.0), (vec4(normal, 0.0) * viewMatrix).xyz, 0.4)), rw = reflect(vw, nw);
          vec2 hit = vLampW.xz + rw.xz * min(7.0 / max(rw.y, 0.02), 90.0);
          float shine = texture2D(uLampMap, (hit - uLampBounds.xy) / uLampBounds.zw).r * 1.18;
          shine *= shine; shine *= shine * shine;
          reflectedLight.directSpecular += uLampColor * shine * uLampOn * (0.05 + 0.95 * pow(1.0 - max(dot(-vw, nw), 0.0), 4.0)) * ${(3.2 * gloss).toFixed(2)};
          }` : ''}
        }`);
  };
  mat.customProgramCacheKey = () => (prevKey ? prevKey() : prevSrc) + '|lamp' + gloss;
  mat.needsUpdate = true;
  return mat;
}
