import * as THREE from 'three';

// Noise baked once into small repeating pictures: a lookup is far cheaper than working it out for every dot.

/** repeating noise, `cells` lumps across; billow gives round puffs instead of soft hills. About 0 to 1 */
export function bakeNoise(size: number, cells: number, octaves: number, seed: number, billow = false): Float32Array {
  const out = new Float32Array(size * size), P = new Uint16Array(4096);
  let s = seed;
  for (let i = 0; i < P.length; i++) P[i] = (s = (s * 16807) % 2147483647) & 0xffff;
  // the direction at each corner, worked out beforehand
  const C = new Float64Array(4096), S = new Float64Array(4096);
  for (let i = 0; i < 4096; i++) { const t = (P[i] / 65535) * Math.PI * 2; C[i] = Math.cos(t); S[i] = Math.sin(t); }
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    let v = 0, a = 1;
    for (let o = 0, n = cells; o < octaves; o++, n *= 2, a *= 0.5) {
      const x = (i / size) * n, y = (j / size) * n, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, x1 = (x0 + 1) % n, y1 = (y0 + 1) % n;
      const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), w = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
      const l = P[(x0 * 71 + o * 517) & 4095], m = P[(x1 * 71 + o * 517) & 4095], p = (l + y0 * 113) & 4095, r = (m + y0 * 113) & 4095, k = (l + y1 * 113) & 4095, e = (m + y1 * 113) & 4095;
      const a0 = C[p] * fx + S[p] * fy, a1 = C[r] * (fx - 1) + S[r] * fy, b0 = C[k] * fx + S[k] * (fy - 1), b1 = C[e] * (fx - 1) + S[e] * (fy - 1);
      const q = (a0 + (a1 - a0) * u) * (1 - w) + (b0 + (b1 - b0) * u) * w;
      v += a * (billow && o ? 0.45 - Math.abs(q) * 2 : q * 1.4);
    }
    out[j * size + i] = v; lo = Math.min(lo, v); hi = Math.max(hi, v);
  }
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) / (hi - lo);
  return out;
}

export function noiseTexture(size: number, ...ch: Float32Array[]) {
  const d = new Uint8Array(size * size * 4).fill(255);
  ch.forEach((c, k) => { for (let i = 0; i < c.length; i++) d[i * 4 + k] = Math.round(c[i] * 255); });
  const t = new THREE.DataTexture(d, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
