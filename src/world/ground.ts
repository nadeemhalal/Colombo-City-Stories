import * as THREE from 'three';
import { addLampLight } from './lamplight';
import { wet } from './weather';
import type { CityData } from '../types';
import { MeshBuilder, ribbon, flatPolygon } from './geom';
import { layStreets } from './carriageways';
import type { Decks } from './decks';
import { AROUND, type LandMask } from './landmask';
import { NORTH } from './airportSite';
import { GREEN_GLSL, greenUniforms } from './greenery';
import { SURFACE_GLSL, TILE, useTextures, type SurfaceTexture } from './surfaceTextures';
import { ROAD_TYPES, AREA_KINDS } from '../types';
import { wildMask } from './outline';

/** Land plane cut out by the land mask (sea and lakes show the water plane underneath). */
export function buildGround(city: CityData, mask: LandMask): THREE.Mesh {
  const { minX, minZ } = mask;
  const W = mask.w * mask.res, H = mask.h * mask.res;
  const margin = AROUND;
  // A grid, not one big sheet: across a triangle kilometres wide the graphics chip places the texture and
  // shadows inexactly, and they shake as the camera moves. The outermost ring of cells is the margin.
  const CELL = 200;
  // (more of them to the north, under the airport)
  const nx = Math.ceil(W / CELL), nz = Math.ceil(H / CELL), N = Math.ceil((minZ - NORTH.minZ) / CELL) + 2;
  const geo = new THREE.PlaneGeometry(1, 1, nx + 2, nz + 2 + N);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.getAttribute('position');
  const line = (i: number, n: number, min: number, size: number) =>
    i === 0 ? min - margin : i === n + 2 ? min + size + margin : min + ((i - 1) / n) * size;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(i, line(i % (nx + 3), nx, minX, W), 0, ((r) => (r === 0 ? minZ - margin : r <= N ? minZ - (N + 1 - r) * CELL : line(r - N, nz, minZ, H)))(Math.floor(i / (nx + 3))));
  }
  geo.computeBoundingSphere();
  // uv maps the mask rectangle to [0,1]; outside it the texture clamps to its edge
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) - minX) / W, (pos.getZ(i) - minZ) / H);

  // one byte a cell, straight from the mask: four would take 70 MB, twice over
  const tex = new THREE.DataTexture(mask.data, mask.w, mask.h, THREE.RedFormat);
  tex.unpackAlignment = 1;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;

  const mat = surfaceMaterial('dirt', { color: 0x8f8574, roughness: 1, alphaMap: tex, alphaTest: 0.5 }), far = mask.far;
  if (far) {
    // past the edges of the map, the country around it
    const t = new THREE.DataTexture(far.data, far.w, far.h, THREE.RedFormat);
    t.unpackAlignment = 1;
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    aroundUniforms.uFar.value = t;
    aroundUniforms.uFarBox.value.set(far.minX, far.minZ, far.w * far.res, far.h * far.res);
    const g = wildMask(), wild = new THREE.DataTexture(g.data, g.w, g.h, THREE.RedFormat);
    wild.unpackAlignment = 1;
    wild.magFilter = wild.minFilter = THREE.LinearFilter;
    wild.needsUpdate = true;
    aroundUniforms.uWild.value = wild;
    aroundUniforms.uWildBox.value.set(g.minX, g.minZ, g.w * g.res, g.h * g.res);
  }
  const mesh = new THREE.Mesh(geo, addLampLight(mat, 0.8));
  mesh.receiveShadow = true;
  mesh.name = 'ground';
  void city;
  return mesh;
}

const aroundUniforms = { uFar: { value: null as THREE.Texture | null }, uFarBox: { value: new THREE.Vector4(0, 0, 1, 1) }, uWild: { value: null as THREE.Texture | null }, uWildBox: { value: new THREE.Vector4(0, 0, 1, 1) } };

// Photo textures laid out in world space, plus broad stains and patches in the shader.
type Surface = 'asphalt' | 'pavement' | 'grass' | 'dirt' | 'footway' | 'paint';
export function surfaceMaterial(kind: Surface, params: THREE.MeshStandardMaterialParameters) {
  const m = new THREE.MeshStandardMaterial(params);
  const KIND = { asphalt: 0, pavement: 1, grass: 2, dirt: 3, footway: 4, paint: 5 }[kind];
  const main: SurfaceTexture = kind === 'asphalt' || kind === 'paint' ? 'asphalt' : kind === 'pavement' ? 'pavement' : kind === 'grass' ? 'grass' : 'sand';
  const lay = (t: SurfaceTexture, chroma: number) => `surf(tex_${t}, nor_${t}, vRel.xz * vec2(1.0, -1.0), cameraPosition.xz * vec2(1.0, -1.0), gdx, gdy, ${TILE[t].toFixed(1)}, ${chroma.toFixed(2)});`;
  m.onBeforeCompile = (sh) => {
    const samplers = useTextures(sh.uniforms, kind === 'grass' ? ['grass', 'sand'] : kind === 'dirt' ? ['grass', 'sand', 'pavement'] : [main]);
    if (kind === 'dirt') Object.assign(sh.uniforms, greenUniforms, aroundUniforms);
    Object.assign(sh.uniforms, wet);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWorldP; varying vec3 vRel;`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vWorldP = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vRel = vWorldP - cameraPosition;`);
    sh.fragmentShader = sh.fragmentShader
      // (the land picture has only a red channel; three.js looks at the green one)
      .replace('#include <alphamap_fragment>', kind === 'dirt' ? 'vec2 mapUv = abs(vAlphaMapUv - 0.5); diffuseColor.a *= max(mapUv.x, mapUv.y) < 0.5 ? texture2D(alphaMap, vAlphaMapUv).r : texture2D(uFar, (vWorldP.xz - uFarBox.xy) / uFarBox.zw).r;' : '#include <alphamap_fragment>')
      .replace('#include <common>', `#include <common>
        varying vec3 vWorldP; varying vec3 vRel;
        uniform float uWet, uRain, uRainT;
        ${kind === 'dirt' ? 'uniform sampler2D uFar, uWild; uniform vec4 uFarBox, uWildBox;' : ''}
        float gShine = 0.0; vec2 gRing = vec2(0.0); // how mirror-like the water on it is, and the rings of drops falling in
        ${samplers}
        ${SURFACE_GLSL}
        ${kind === 'dirt' ? GREEN_GLSL : ''}
        float sh21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float sn(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(sh21(i), sh21(i + vec2(1, 0)), f.x), mix(sh21(i + vec2(0, 1)), sh21(i + vec2(1, 1)), f.x), f.y);
        }
        float fbm(vec2 p) { return sn(p) * 0.55 + sn(p * 2.1 + 3.7) * 0.28 + sn(p * 4.3 + 9.1) * 0.17; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec2 w = vWorldP.xz;
          float big = fbm(w * 0.045);
          float mid = fbm(w * 0.35);
          vec2 gdx = dFdx(vRel.xz) * vec2(1.0, -1.0), gdy = dFdy(vRel.xz) * vec2(1.0, -1.0);
          ${kind === 'grass' ? `// this one mesh holds lawns, sand and paved squares: only the green ones are grass
          if (diffuseColor.g > diffuseColor.r * 1.05) { ${lay('grass', 0.55)} } else { ${lay('sand', 0.6)} }` : kind === 'dirt' ? `
          // bare earth, worn paving where the buildings stand close, and grass
          vec2 grow = growth(w);
          // open plots green over in this climate; only paths and yards stay bare
          grow.x = max(grow.x, 0.92 * smoothstep(0.32, 0.46, 0.75 * sn(w * 0.11 + 60.0) + 0.25 * mid) * (1.0 - smoothstep(0.05, 0.4, grow.y)));
          // past the edge of the city: fields and woods
          float wild = smoothstep(0.25, 0.75, texture2D(uWild, (w - uWildBox.xy) / uWildBox.zw).r + (sn(w * 0.02) - 0.5) * 0.5);
          grow = mix(grow, vec2(0.97, 0.0), wild);
          vec3 land = mix(vec3(1.0), mix(vec3(0.5, 0.66, 0.5), vec3(1.25, 1.2, 0.9), smoothstep(0.42, 0.56, sn(w * 0.0065 + 8.0) * 0.7 + big * 0.3)), wild);
          vec3 mixC = vec3(0.0), mixN = vec3(0.0);
          float gr = grow.x, pv = grow.y * (1.0 - gr), er = 1.0 - gr - pv;
          if (er > 0.01) { ${lay('sand', 0.7)}
            vec3 e = mix(diffuseColor.rgb, vec3(0.62, 0.42, 0.3), smoothstep(0.5, 0.8, big) * 0.35) * (0.86 + 0.25 * mid);
            mixC += e * sCol * er; mixN += sNor * er; }
          if (gr > 0.01) { ${lay('grass', 0.55)}
            mixC += mix(vec3(0.155, 0.19, 0.072), vec3(0.29, 0.255, 0.13), smoothstep(0.5, 0.85, big) * 0.6) * (0.8 + 0.4 * mid) * land * sCol * gr; mixN += sNor * gr; }
          if (pv > 0.01) { ${lay('pavement', 0.5)}
            mixC += vec3(0.3, 0.285, 0.255) * (0.72 + 0.35 * big + 0.12 * mid) * sCol * pv; mixN += sNor * pv; }
          diffuseColor.rgb = mixC; sNor = normalize(mixN); sCol = vec3(1.0);` : lay(main, 0.7)}
          diffuseColor.rgb *= sCol;
          ${KIND === 0 ? `
          // asphalt: patched and faded, with darker oil and tar seams
          diffuseColor.rgb *= 0.82 + 0.3 * big;
          float patchy = smoothstep(0.56, 0.72, fbm(w * 0.12 + 4.0 + 0.6 * vec2(mid, big)));
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.72, patchy * 0.45);
          float seam = 1.0 - smoothstep(0.0, 0.04, abs(sn(w * 0.05) - 0.5));
          diffuseColor.rgb *= 1.0 - 0.18 * seam;
          float px = max(length(gdx), length(gdy));
          if (px < 0.12) {
            float seen = 1.0 - smoothstep(0.03, 0.12, px);
            // cracks where it is old, following each other like crazy paving
            float old = smoothstep(0.5, 0.64, fbm(w * 0.075 + 31.0)) * smoothstep(0.35, 0.6, sn(w * 0.6 + 3.0));
            if (old > 0.01) {
              vec2 q = w * 1.9 + 0.5 * vec2(sn(w * 5.0), sn(w * 5.0 + 17.0)), c = floor(q); float d1 = 9.0, d2 = 9.0;
              for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
                vec2 k = c + vec2(i, j); float d = length(k + vec2(sh21(k), sh21(k + 41.0)) - q);
                if (d < d1) { d2 = d1; d1 = d; } else d2 = min(d2, d);
              }
              diffuseColor.rgb *= 1.0 - seen * old * 0.55 * (1.0 - smoothstep(0.0, 0.035 + px * 2.0, d2 - d1)) * (0.4 + 0.6 * sn(w * 2.3));
            }
            // relaid pieces: fresh black tar with a hard edge
            float re = fbm(w * 0.19 + 77.0 + 0.12 * mid);
            float fresh = smoothstep(0.655, 0.665, re);
            diffuseColor.rgb *= 1.0 - seen * (0.14 * fresh + 0.1 * (1.0 - smoothstep(0.0, 0.006, abs(re - 0.66))));
            // oil drips, and a manhole here and there
            vec2 oc = floor(w / 2.7), of = w - (oc + 0.25 + 0.5 * vec2(sh21(oc), sh21(oc + 9.0))) * 2.7;
            float oil = step(0.72, sh21(oc + 4.0)) * (1.0 - smoothstep(0.05, 0.42, length(of) * (0.8 + 0.6 * mid)));
            diffuseColor.rgb *= 1.0 - 0.5 * oil * seen;
            vec2 mc = floor(w / 23.0), mf = w - (mc + 0.2 + 0.6 * vec2(sh21(mc + 2.0), sh21(mc + 5.0))) * 23.0;
            float md = length(mf);
            if (md < 0.42 && sh21(mc + 8.0) > 0.35) {
              float bars = step(0.5, fract(mf.x * 9.0 + 0.5 * step(0.5, fract(mf.y * 9.0))));
              diffuseColor.rgb = mix(diffuseColor.rgb, md > 0.36 ? vec3(0.17, 0.165, 0.155) : vec3(0.085, 0.08, 0.075) * (0.7 + 0.5 * bars), seen);
            }
          }` : ''}
          ${KIND === 5 ? `
          // road paint: worn through in places, grey with tyre dirt
          if (smoothstep(0.3, 0.95, fbm(w * 1.7 + 5.0)) * 0.75 + 0.5 * sn(w * 13.0) > 0.86 + 0.25 * sn(w * 0.09)) discard;
          diffuseColor.rgb *= 0.66 + 0.4 * big;` : ''}
          ${KIND === 1 ? `
          // pavement: grimy in places
          diffuseColor.rgb *= 0.84 + 0.22 * big;` : ''}
          ${KIND === 2 ? `
          // grass: patchy greens with dry, sunburnt areas
          vec3 dry = vec3(0.62, 0.58, 0.36) * dot(diffuseColor.rgb, vec3(0.6));
          float isGreen = step(diffuseColor.r * 1.05, diffuseColor.g);
          diffuseColor.rgb = mix(diffuseColor.rgb, dry * 1.4, smoothstep(0.55, 0.85, big) * 0.6 * isGreen);
          // worn through to the earth where feet pass most, in ragged patches with thin grass around them
          float bare = smoothstep(0.64, 0.8, fbm(w * 0.085 + 21.0) * 0.72 + sn(w * 1.3) * 0.2 + sn(w * 5.1 + 7.0) * 0.1);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.33, 0.255, 0.17) * (0.55 + 1.2 * dot(sCol, vec3(0.16))), bare * 0.75 * isGreen);
          diffuseColor.rgb *= 0.8 + 0.38 * mid;` : ''}
          ${KIND === 4 ? `
          diffuseColor.rgb *= 0.9 + 0.2 * mid;` : ''}
          if (uWet > 0.0) {
            // rain darkens it all, and stands in the hollows
            float lie = ${KIND === 2 ? '0.0' : KIND === 3 ? '(1.0 - gr) * smoothstep(0.52, 0.6, fbm(w * 0.3 + 12.0))' : `smoothstep(${KIND === 0 || KIND === 5 ? '0.5, 0.6' : '0.58, 0.68'}, fbm(w * 0.17 + 12.0) + 0.05 * (mid - 0.5)) * smoothstep(0.1, 0.8, uWet)`};
            diffuseColor.rgb *= 1.0 - uWet * (${KIND === 2 ? '0.2' : '0.42'} + 0.12 * lie);
            gShine = uWet * mix(${KIND === 2 ? '0.0' : KIND === 3 ? '0.12' : KIND === 1 || KIND === 4 ? '0.42' : '0.62'}, 0.96, lie);
            sNor.xy *= 1.0 - 0.7 * uWet; sNor.xy *= 1.0 - lie;
            float rd = length(vRel);
            if (uRain > 0.0 && rd < 22.0) for (int k = 0; k < 2; k++) {
              vec2 q = w * 2.6 + float(k) * 7.3, c = floor(q), f = fract(q) - 0.5;
              float t = fract(uRainT * 1.4 + sh21(c)), e = floor(uRainT * 1.4 + sh21(c));
              f -= (vec2(sh21(c + e), sh21(c + e + 3.0)) - 0.5) * 0.5;
              float d = length(f), ring = (1.0 - smoothstep(0.0, 0.05, abs(d - t * 0.3))) * (1.0 - t);
              gRing += f / max(d, 1e-3) * ring * uRain * (1.0 - smoothstep(8.0, 22.0, rd)) * (0.25 + 0.75 * lie);
            }
            sNor.xy += gRing * 0.4;
          }
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.16, gShine);`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        #ifdef USE_ENVMAP
        radiance *= 1.0 + 3.0 * gShine;
        #endif`)
      // the reflection pass (post.ts) reads the shine back from here
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        gl_FragColor.a = 1.0 - clamp(gShine - 0.25 * length(gRing), 0.0, 0.98);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize((viewMatrix * vec4(sNor.x, sNor.z, -sNor.y, 0.0)).xyz);`);
  };
  m.customProgramCacheKey = () => `surface-${kind}`;
  return m;
}

const AREA_COLORS: Record<string, number> = {
  grass: 0x717f48, park: 0x64783f, wood: 0x4d6335, sand: 0xd9c99b, paved: 0xa39d90, pitch: 0x68874a, cemetery: 0x77805a,
};

/** Parks, grass, sand, plazas, roads, pavements, lane markings, rail lines, canals, piers. */
export function buildSurfaces(city: CityData, decks: Decks | null = null): THREE.Group {
  const g = new THREE.Group();
  g.name = 'surfaces';
  const details = new THREE.Group();
  details.name = 'surface-details';
  g.add(details);

  // areas (vertex coloured)
  const areaMb = new MeshBuilder(true);
  const col = new THREE.Color();
  for (const a of city.areas) {
    const kind = AREA_KINDS[a.k];
    col.setHex(AREA_COLORS[kind] ?? 0x888888);
    // areas overlap (a lawn inside a park): smaller ones lie a hair above bigger ones, as two surfaces
    // at the same height flicker in stripes
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < a.p.length; i += 2) {
      minX = Math.min(minX, a.p[i]); maxX = Math.max(maxX, a.p[i]);
      minZ = Math.min(minZ, a.p[i + 1]); maxZ = Math.max(maxZ, a.p[i + 1]);
    }
    const size = Math.log2(Math.max(1, (maxX - minX) * (maxZ - minZ))); // about 5 (a verge) to 22 (a big park)
    const y = 0.012 + 0.018 * (1 - THREE.MathUtils.clamp((size - 4) / 19, 0, 1));
    flatPolygon(areaMb, a.p, a.holes, kind === 'paved' ? y + 0.006 : y, col);
  }

  const pave = new MeshBuilder();
  const asphalt = new MeshBuilder();
  const foot = new MeshBuilder();
  const marks = new MeshBuilder();
  const kerbs = new MeshBuilder();
  for (const r of city.roads) if (ROAD_TYPES[r.t] === 'footway' && !r.up) ribbon(foot, r.p, r.w, 0.045);
  layStreets(city, decks, { pave, asphalt, kerbs, marks });

  const ballast = new MeshBuilder();
  const steel = new MeshBuilder();
  for (const rl of [...city.rails, ...(city.trains?.routes ?? [])]) {
    ribbon(ballast, rl, 3.2, 0.06);
    ribbon(steel, rl, 0.09, 0.2, false, 0.72);
    ribbon(steel, rl, 0.09, 0.2, false, -0.72);
  }

  const canals = new MeshBuilder();
  // (the map also runs a line down the middle of every river: only what is on dry land is a canal)
  const span = city.water.map((p) => { let lo = Infinity, hi = -Infinity; for (let i = 1; i < p.length; i += 2) { lo = Math.min(lo, p[i]); hi = Math.max(hi, p[i]); } return [lo, hi]; });
  const river = (x: number, z: number) => city.water.reduce((n, p, k) => {
    if (z < span[k][0] || z > span[k][1]) return n;
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > z !== p[j + 1] > z && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) n = !n;
    return n;
  }, false);
  for (const w of city.waterways) {
    let run: number[] = [];
    const end = () => { if (run.length > 2) ribbon(canals, run, w.w, 0.035); run = []; };
    for (let i = 0; i + 3 < w.p.length; i += 2) {
      if (river((w.p[i] + w.p[i + 2]) / 2, (w.p[i + 1] + w.p[i + 3]) / 2)) { end(); continue; }
      if (!run.length) run.push(w.p[i], w.p[i + 1]);
      run.push(w.p[i + 2], w.p[i + 3]);
    }
    end();
  }
  const piers = new MeshBuilder();
  for (const pr of city.piers) ribbon(piers, pr.p, pr.w, 0.05);

  const add = (mb: MeshBuilder, mat: THREE.Material, name: string) => {
    if (!mb.count) return;
    // lamp light on everything you walk or drive on
    if (mat instanceof THREE.MeshStandardMaterial && name !== 'canals' && name !== 'rails') addLampLight(mat);
    // kerbs, paint and rails are too fine to see from far off
    const fine = /kerbs|markings|rails|footways|ballast|piers/.test(name);
    for (const geo of mb.tiles(fine ? 600 : 1000)) {
      const m = new THREE.Mesh(geo, mat);
      m.receiveShadow = true;
      m.name = name;
      (fine ? details : g).add(m);
    }
  };
  add(areaMb, surfaceMaterial('grass', { vertexColors: true, roughness: 1 }), 'areas');
  add(pave, surfaceMaterial('pavement', { color: 0xa7a194, roughness: 0.95 }), 'pavements');
  add(foot, surfaceMaterial('footway', { color: 0xb3a88f, roughness: 1 }), 'footways');
  add(asphalt, surfaceMaterial('asphalt', { color: 0x545250, roughness: 0.88 }), 'roads');
  add(kerbs, surfaceMaterial('footway', { color: 0xaaa69b, roughness: 0.9 }), 'kerbs');
  add(marks, surfaceMaterial('paint', { color: 0xdcd9cc, roughness: 0.75 }), 'markings');
  add(ballast, new THREE.MeshStandardMaterial({ color: 0x6d655b, roughness: 1 }), 'ballast');
  add(steel, new THREE.MeshStandardMaterial({ color: 0x8c9198, roughness: 0.35, metalness: 0.7 }), 'rails');
  add(canals, new THREE.MeshStandardMaterial({ color: 0x35584f, roughness: 0.15 }), 'canals');
  add(piers, new THREE.MeshStandardMaterial({ color: 0xa6a298, roughness: 0.95 }), 'piers');
  return g;
}
