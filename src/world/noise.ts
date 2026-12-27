import * as THREE from 'three';

// Noise baked once into small repeating pictures: a lookup is far cheaper than working it out for every dot.

/** repeating noise, `cells` lumps across; billow gives round puffs instead of soft hills. About 0 to 1 */
export function bakeNoise(size: number, cells: number, octaves: number, seed: number, billow = false): Float32Array {
  const out = new Float32Array(size * size), P = new Uint16Array(4096);
  let s = seed;
  for (let i = 0; i < P.length; i++) P[i] = (s = (s * 16807) % 2147483647) & 0xffff;
  const g = (x: number, y: number, o: number) => (P[(P[(x * 71 + o * 517) & 4095] + y * 113) & 4095] / 65535) * Math.PI * 2;
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    let v = 0, a = 1;
    for (let o = 0, n = cells; o < octaves; o++, n *= 2, a *= 0.5) {
      const x = (i / size) * n, y = (j / size) * n, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, x1 = (x0 + 1) % n, y1 = (y0 + 1) % n;
      const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), w = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
      const d = (cx: number, cy: number, dx: number, dy: number) => { const t = g(cx, cy, o); return Math.cos(t) * dx + Math.sin(t) * dy; };
      const a0 = d(x0, y0, fx, fy), a1 = d(x1, y0, fx - 1, fy), b0 = d(x0, y1, fx, fy - 1), b1 = d(x1, y1, fx - 1, fy - 1);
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
