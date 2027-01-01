import type { CityData } from '../types';
import { ROAD_TYPES } from '../types';
import type { Collision } from './collision';
import { RoadIndex } from './roads';
import { approach } from './airportSite';
import { pettahTrade } from './pettah';
import { pavedFort } from './fortStreets';
import { isLand, type LandMask } from './landmask';

// The map only knows some of Colombo's trees. These are the ones that shade its pavements: at the back of the
// footpath, where the buildings leave room for a crown, and never on a carriageway, at a bus stop or by a door.

/** metres between them, and how many of the places are planted */
const ROWS: Record<string, [number, number]> = { trunk: [16, 0.7], primary: [16, 0.7], secondary: [16, 0.72], tertiary: [15, 0.75], residential: [24, 0.42] };

export function plantStreets(city: CityData, collision: Collision, tarmac: RoadIndex, mask: LandMask, doors: { x: number; z: number }[]) {
  const t = city.trees, grid = new Map<number, number[]>(), key = (x: number, z: number) => (Math.floor(x / 12) + 5000) * 10000 + Math.floor(z / 12) + 5000;
  const mark = (x: number, z: number) => { const k = key(x, z), c = grid.get(k); if (c) c.push(x, z); else grid.set(k, [x, z]); };
  const near = (x: number, z: number, r: number) => {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const c = grid.get(key(x + i * 12, z + j * 12)); if (c) for (let q = 0; q < c.length; q += 2) if (Math.hypot(c[q] - x, c[q + 1] - z) < r) return true; }
    return false;
  };
  for (let i = 0; i < t.length; i += 4) mark(t[i], t[i + 1]);
  for (const d of doors) mark(d.x, d.z);
  const st = city.busStops ?? [];
  for (let i = 0; i + 1 < st.length; i += 2) for (const o of [-4, 0, 4]) { mark(st[i] + o, st[i + 1]); mark(st[i], st[i + 1] + o); }
  let s = 4243, n = 0;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  /** clear of walls all round at this distance, up where the crown is */
  const room = (x: number, z: number, d: number) => {
    for (let k = 0; k < 8; k++) if (collision.pointBlocked(x + Math.cos(k * 0.785) * d, 2.5, z + Math.sin(k * 0.785) * d)) return false;
    return true;
  };
  for (const w of city.roads) {
    const row = ROWS[ROAD_TYPES[w.t]];
    if (!row || w.up) continue;
    const p = w.p, palms = r() < 0.2;
    for (const side of [1, -1]) {
      let at = row[0] * (0.3 + 0.5 * r());
      for (let i = 0; i + 3 < p.length; i += 2) {
        const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], l = Math.hypot(dx, dz);
        if (l < 0.01) continue;
        for (; at < l; at += row[0] * (0.85 + 0.3 * r())) {
          if (r() > row[1]) continue;
          // (Pettah's streets have hardly any)
          if (pettahTrade(w.n, p[i], p[i + 1]) >= 0 && r() > 0.1) continue;
          if (pavedFort(w.n, p[i], p[i + 1]) && r() > 0.35) continue;
          const off = (w.w / 2 + 1.55) * side, x = p[i] + (dx / l) * at + (dz / l) * off, z = p[i + 1] + (dz / l) * at - (dx / l) * off;
          if (!isLand(mask, x, z) || approach(x, z) || tarmac.on(x, z, 1) || near(x, z, 8.5) || !room(x, z, 0.8)) continue;
          // the more room, the bigger
          const size = room(x, z, 3.4) ? 0.85 + 0.25 * r() : room(x, z, 2.2) ? 0.62 + 0.12 * r() : palms || r() < 0.4 ? 0.7 : 0.46;
          t.push(x, z, palms || (size === 0.7) ? 0 : 1, size);
          mark(x, z);
          n++;
        }
        at -= l;
      }
    }
  }
  clearTracks(city);
  return n;
}

/** no tree stands in the bed of a railway track, whether from the map or planted here */
export function clearTracks(city: CityData) {
  const tracks = new RoadIndex([...city.rails, ...(city.trains?.routes ?? [])].map((p) => ({ p, w: 4, t: 5 }) as never)), t = city.trees;
  let n = 0;
  for (let i = 0; i < t.length; i += 4) if (!tracks.on(t[i], t[i + 1], 0.4)) { for (let k = 0; k < 4; k++) t[n + k] = t[i + k]; n += 4; }
  const gone = (t.length - n) / 4;
  t.length = n;
  return gone;
}
