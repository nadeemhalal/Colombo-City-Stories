import type { CityData, Flat } from '../types';

// The country round the city as the maps show it: the real coast up to Negombo and down to Panadura, the Kelani and the
// canal to the north. The map data has all of this whole, past the edges of what can be walked on.

export const SEA_BLUE = '#80b0c8', LAND_COLOR = '#e2ded4';

export interface Around { land: Path2D; water: Path2D; streams: Path2D; rails: Path2D }

const ring = (to: Path2D, p: Flat, close = true) => { to.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) to.lineTo(p[i], p[i + 1]); if (close) to.closePath(); };

let made: Around | null = null;
/** in metres */
export function around(city: CityData): Around {
  if (made) return made;
  const { bounds: B } = city, land = new Path2D(), water = new Path2D(), reach = (p: Flat, d: number) => { let q = 0; for (let i = 1; i < p.length; i += 2) q = Math.max(q, (p[i] - (d < 0 ? B.minZ : B.maxZ)) * d); return q; };
  const longest = (d: number) => city.coast.reduce((a, b) => (reach(b, d) > reach(a, d) ? b : a)), down = (p: Flat): Flat => { if (p[1] <= p[p.length - 1]) return p; const q: Flat = []; for (let i = p.length - 2; i >= 0; i -= 2) q.push(p[i], p[i + 1]); return q; };
  // down the coast in the north, across what the city's own map covers, and on down the coast in the south
  const north = down(longest(-1)), south = down(longest(1)), far = B.maxX + 90000;
  ring(land, [...north, ...south, south[south.length - 2], south[south.length - 1] + 60000, far, south[south.length - 1] + 60000, far, north[1] - 60000, north[0], north[1] - 60000]);
  for (const p of city.water) {
    let out = false;
    for (let i = 0; i < p.length && !out; i += 2) out = p[i] > B.maxX || p[i + 1] < B.minZ || p[i + 1] > B.maxZ;
    if (out) ring(water, p);
  }
  // the streams and railways that leave the map run on
  const streams = new Path2D(), rails = new Path2D();
  for (const [to, lines] of [[streams, city.waterways.map((w) => w.p)], [rails, city.rails]] as const) for (const p of lines) {
    for (let i = 0; i < p.length; i += 2) if (p[i] > B.maxX || p[i + 1] < B.minZ || p[i + 1] > B.maxZ) { ring(to, p, false); break; }
  }
  return (made = { land, water, streams, rails });
}

/** Paints it, on a canvas whose units are metres already. */
export function paintAround(ctx: CanvasRenderingContext2D, a: Around) {
  ctx.fillStyle = LAND_COLOR; ctx.fill(a.land);
  ctx.fillStyle = SEA_BLUE; ctx.fill(a.water);
  ctx.lineJoin = 'round'; ctx.strokeStyle = '#8fb6c9'; ctx.lineWidth = 9; ctx.stroke(a.streams);
  ctx.strokeStyle = '#8d8d8d'; ctx.lineWidth = 5; ctx.stroke(a.rails);
}
