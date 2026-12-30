import type { Flat } from '../types';

// The edge of the game's Colombo, as drawn by hand on the map: round the airport in the north, out along the parks and
// the bend of the Kelani in the east, and across south of Kalubowila. Past it there is only green country.

/** west to east */
const NORTH: Flat = [2445, -8005, 2683, -8027, 2920, -8027, 3158, -8027, 3396, -8048, 3633, -8048, 3871, -8070, 4108, -8135, 4346, -8124, 4584, -8090, 4821, -8134, 5059, -8215, 5296, -8200, 5534, -8108, 5772, -8005, 5960, -7930];
/** north to south */
const EAST: Flat = [6037, -7854, 6070, -7616, 6054, -7379, 5929, -7141, 5797, -6903, 5756, -6666, 5756, -6428, 5756, -6191, 5739, -5953, 5723, -5715, 5723, -5478, 5756, -5240, 5772, -5003, 5772, -4765, 5789, -4527, 5929, -4290, 6004, -4052, 6004, -3815, 5913, -3577, 5797, -3339, 5723, -3102, 5657, -2864, 5607, -2627, 5624, -2389, 5673, -2151, 5789, -1914, 5905, -1676, 5880, -1439, 5764, -1201, 5673, -963, 5640, -726, 5665, -488, 5789, -251, 5822, -13, 5822, 225, 5772, 462, 5790, 700, 6120, 937, 5938, 1175, 5607, 1413, 5607, 1650, 5607, 1888, 5607, 2125, 5607, 2363, 5657, 2601, 5657, 2838, 5690, 3076, 5872, 3313, 6004, 3551, 5863, 3789, 5673, 4026, 5698, 4264, 5772, 4501, 5789, 4739, 5921, 4977, 6004, 5214, 5905, 5452, 5789, 5689, 5739, 5927, 5739, 6165, 5756, 6402, 5739, 6640, 5690, 6877, 5657, 7115, 5640, 7353, 5607, 7590, 5624, 7828, 5657, 8065, 5610, 8303];
/** east to west */
const SOUTH: Flat = [5520, 8390, 5361, 8411, 5124, 8389, 4886, 8345, 4648, 8368, 4411, 8443, 4173, 8519, 3936, 8541, 3698, 8497, 3460, 8411, 3223, 8345, 2985, 8345, 2748, 8422, 2510, 8487, 2272, 8497, 2035, 8487];

/** corners rounded off, twice over */
const smooth = (p: Flat, times = 2): Flat => {
  for (; times > 0; times--) {
    const q: Flat = [p[0], p[1]];
    for (let i = 0; i + 3 < p.length; i += 2) q.push(p[i] * 0.75 + p[i + 2] * 0.25, p[i + 1] * 0.75 + p[i + 3] * 0.25, p[i] * 0.25 + p[i + 2] * 0.75, p[i + 1] * 0.25 + p[i + 3] * 0.75);
    q.push(p[p.length - 2], p[p.length - 1]);
    p = q;
  }
  return p;
};
/** the edge on land, from the coast in the north round to the coast in the south */
export const EDGE: Flat = smooth([...NORTH, ...EAST, ...SOUTH]);
/** closed far out at sea */
export const OUTLINE: Flat = [-30000, EDGE[1], ...EDGE, -30000, EDGE[EDGE.length - 1]];

export function inOutline(x: number, z: number): boolean {
  let c = false;
  const p = OUTLINE;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if ((p[i + 1] > z) !== (p[j + 1] > z) && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) c = !c;
  return c;
}
/** how far north the city goes here */
export function northEnd(x: number): number {
  const p = NORTH;
  for (let i = 0; i + 3 < p.length; i += 2) if (x < p[i + 2]) return p[i + 1] + ((p[i + 3] - p[i + 1]) * Math.max(0, x - p[i])) / (p[i + 2] - p[i]);
  return p[p.length - 1];
}

/** 255 where the green country is, for the ground */
export function wildMask(res = 40) {
  const minX = 1000, minZ = -9000, w = Math.ceil(6400 / res), h = Math.ceil(18400 / res), data = new Uint8Array(w * h);
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) if (!inOutline(minX + (c + 0.5) * res, minZ + (r + 0.5) * res)) data[r * w + c] = 255;
  return { minX, minZ, w, h, res, data };
}
