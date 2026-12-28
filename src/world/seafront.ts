import type { CityData, Flat, Road } from '../types';

// Galle Face Green and Port City as they are. The map only has outlines, and the city builder fills in the rest:
// it scattered trees over the open lawn, made two-storey houses of the snack kiosks on the sea side, and lined the
// streets of Port City with houses where the land still stands empty.

const FOOTBRIDGE = 'Friendship Bridge';
/** crown of the footbridge's deck above the street, in metres */
const RISE = 4;
/** walks along the water, wide enough to stroll on */
const WALKS = /^(Sapphire Ocean Way|Goldern Beach Promenade)/;

const centre = (p: Flat) => {
  let x = 0, z = 0;
  for (let i = 0; i < p.length; i += 2) { x += p[i]; z += p[i + 1]; }
  return { x: (x * 2) / p.length, z: (z * 2) / p.length };
};

/** a round line through the points of the map, one every `step` metres or so */
function rounded(p: Flat, step: number): Flat {
  const n = p.length / 2, out: Flat = [], at = (i: number, k: number) => p[Math.max(0, Math.min(n - 1, i)) * 2 + k];
  for (let i = 0; i + 1 < n; i++) {
    const m = Math.max(1, Math.round(Math.hypot(at(i + 1, 0) - at(i, 0), at(i + 1, 1) - at(i, 1)) / step));
    for (let j = 0; j < m; j++) for (const k of [0, 1]) {
      const t = j / m, a = at(i - 1, k), b = at(i, k), c = at(i + 1, k), d = at(i + 2, k);
      out.push(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t));
    }
  }
  out.push(at(n - 1, 0), at(n - 1, 1));
  return out;
}

/** call before anything is built. Gives back the footbridge, raised */
export function prepareSeafront(city: CityData): Road | null {
  // how far a place lies on the sea side of Galle Face Centre Road; below 0 on the land side or beyond its ends
  const line = city.roads.filter((r) => r.n === 'Galle Face Centre Road').map((r) => r.p);
  const seaward = (x: number, z: number) => {
    if (z < 566 || z > 1515 || x < -150 || x > 420) return -1;
    let west = Infinity, k = 1;
    for (const p of line) for (let i = 0; i + 3 < p.length; i += 2) {
      const ax = p[i], az = p[i + 1], bx = p[i + 2], bz = p[i + 3];
      if (az === bz || (z - az) * (z - bz) > 0) continue;
      const at = ax + ((bx - ax) * (z - az)) / (bz - az);
      if (at < west) { west = at; k = Math.abs(bz - az) / Math.hypot(bx - ax, bz - az); }
    }
    return west === Infinity ? -1 : (west - x) * k;
  };
  // the trees stand along the walk beside the road, and nowhere on the lawn
  const t = city.trees, trees: Flat = [];
  for (let i = 0; i < t.length; i += 4) if (seaward(t[i], t[i + 1]) < 16) trees.push(t[i], t[i + 1], t[i + 2], t[i + 3]);
  city.trees = trees;

  const filler = city.buildings.length - city.fillerCount, before = city.fillerCount;
  let dropped = 0;
  city.buildings = city.buildings.filter((b, i) => {
    const c = centre(b.p);
    if (i >= filler && c.x < -230 && c.z > -480 && c.z < 950) { dropped++; return false; }
    return seaward(c.x, c.z) < 4;
  });
  city.fillerCount = before - dropped;

  for (const r of city.roads) if (r.n && WALKS.test(r.n) && r.t === 7) r.w = 5;
  const bridge = city.roads.find((r) => r.n === FOOTBRIDGE) ?? null;
  if (bridge) {
    bridge.p = rounded(bridge.p, 2.4);
    bridge.w = 5;
    const p = bridge.p, s = [0], n = p.length / 2;
    for (let i = 1; i < n; i++) s.push(s[i - 1] + Math.hypot(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]));
    // (up a small step at once: a deck level with the bank would count as water)
    bridge.up = { s, y: s.map((v) => Math.max(RISE * Math.sin((Math.PI * v) / s[n - 1]), Math.min(0.36, 0.1 + 0.2 * Math.min(v, s[n - 1] - v)))) };
  }
  return bridge;
}
