import * as THREE from 'three';

// Where the land runs out into the water. Nothing stops at an edge: a beach falls away slowly under the sea, the
// banks of the lakes and the river go in more steeply, and only the quays of the harbour drop straight down.

/** the land lies this far above still water */
export const WATER_Y = -0.4;
/** distances from the shore the map keeps, in metres: how far out, and how much of it on land */
export const REACH = 127, INLAND = 17;

type Kind = 'sea' | 'harbour' | 'lake' | 'river';
export const waterKind = (x: number, z: number): Kind => (x > 2900 ? 'river' : x > 480 && z > 200 && z < 2200 ? 'lake' : x > 100 && z < -450 && z > -3000 ? 'harbour' : 'sea');

const smin = (a: number, b: number, k: number) => { const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.min(a, b) - h * h * k * 0.25; };
const S = THREE.MathUtils.smoothstep;
/**
 * How deep it is, in metres below still water, this far out from the shore; less than 0 is beach that stands dry.
 * steep: 0 a beach, 0.5 a bank, 1 a quay
 */
export function shoreDepth(sd: number, steep: number) {
  const x = Math.max(0, sd - 1.5);
  const beach = smin(-0.38 + 0.058 * x, 1.2 + 0.028 * x, 0.8), bank = smin(-0.38 + 0.2 * x, Math.min(1.3 + 0.03 * x, 2.8), 0.6), quay = Math.min(-0.38 + 2.6 * Math.max(0, sd), 4 + 0.07 * Math.max(0, sd));
  const a = S(steep, 0, 0.5), b = S(steep, 0.5, 1);
  return (beach * (1 - a) + bank * a) * (1 - b) + quay * b;
}
/** the same in the shaders */
export const SHORE_GLSL = /* glsl */ `
  float sminS(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
  float shoreDepth(float sd, float steep) {
    float x = max(sd - 1.5, 0.0), q = max(sd, 0.0);
    float beach = sminS(-0.38 + 0.058 * x, 1.2 + 0.028 * x, 0.8), bank = sminS(-0.38 + 0.2 * x, min(1.3 + 0.03 * x, 2.8), 0.6);
    return mix(mix(beach, bank, smoothstep(0.0, 0.5, steep)), min(-0.38 + 2.6 * q, 4.0 + 0.07 * q), smoothstep(0.5, 1.0, steep));
  }`;

/** the map of the shore, for the ground to turn to sand by */
export const shoreUniforms = { uShoreMap: { value: null as THREE.Texture | null }, uShoreBox: { value: new THREE.Vector4(0, 0, 1, 1) }, uRippleMap: { value: null as THREE.Texture | null }, uShoreT: { value: 0 } };

/** how far round the camera the sloping ground is there to be seen; further off the water is painted to look like it */
export const SLOPE = 230;

/** The ground from the edge of the land down under the water: a sheet that goes with the camera. */
export function buildSlope(material: THREE.Material) {
  const half: number[] = [];
  let x = 0, step = 2;
  while (x < SLOPE + 30) { half.push(x); if (x >= 100) step *= 1.16; x += step; }
  const L = [...half.slice(1).reverse().map((v) => -v), ...half], n = L.length, pos = new Float32Array(n * n * 3), nor = new Float32Array(n * n * 3), idx: number[] = [];
  for (let j = 0, o = 0; j < n; j++) for (let i = 0; i < n; i++, o += 3) { pos[o] = L[i]; pos[o + 2] = L[j]; nor[o + 1] = 1; }
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + n; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(idx);
  const m = new THREE.Mesh(g, material);
  m.frustumCulled = false; m.receiveShadow = true; m.name = 'slope';
  return m;
}
