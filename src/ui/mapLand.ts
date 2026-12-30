import type { CityData, Flat } from '../types';
import { EDGE, OUTLINE } from '../world/outline';

// The country round the city as the maps show it: plain green, with the real coast up to Negombo and down to Panadura and
// the Kelani. The city itself ends at the line in outline.ts.

export const SEA_BLUE = '#80b0c8', LAND_COLOR = '#e2ded4', COUNTRY = '#c3d3ae';

export interface Around { land: Path2D; water: Path2D; ponds: Path2D; city: Path2D; outside: Path2D; edge: Path2D }

const ring = (to: Path2D, p: Flat, close = true) => { to.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) to.lineTo(p[i], p[i + 1]); if (close) to.closePath(); };

let made: Around | null = null;
/** in metres */
export function around(city: CityData): Around {
  if (made) return made;
  const { bounds: B } = city, land = new Path2D(), water = new Path2D(), ponds = new Path2D(), reach = (p: Flat, d: number) => { let q = 0; for (let i = 1; i < p.length; i += 2) q = Math.max(q, (p[i] - (d < 0 ? B.minZ : B.maxZ)) * d); return q; };
  const longest = (d: number) => city.coast.reduce((a, b) => (reach(b, d) > reach(a, d) ? b : a)), down = (p: Flat): Flat => { if (p[1] <= p[p.length - 1]) return p; const q: Flat = []; for (let i = p.length - 2; i >= 0; i -= 2) q.push(p[i], p[i + 1]); return q; };
  // down the coast in the north, across what the city's own map covers, and on down the coast in the south
  const north = down(longest(-1)), south = down(longest(1)), far = B.maxX + 90000;
  ring(land, [...north, ...south, south[south.length - 2], south[south.length - 1] + 60000, far, south[south.length - 1] + 60000, far, north[1] - 60000, north[0], north[1] - 60000]);
  for (const p of city.water) {
    let out = false;
    for (let i = 0; i < p.length && !out; i += 2) out = p[i] > B.maxX || p[i + 1] < B.minZ || p[i + 1] > B.maxZ;
    // (out in the country only the river: ponds and canals would be specks)
    let east = -Infinity;
    for (let i = 0; i < p.length; i += 2) east = Math.max(east, p[i]);
    if (out) ring(east > B.maxX + 4000 ? water : ponds, p);
  }
  const inside = new Path2D(), outside = new Path2D(), edge = new Path2D();
  ring(inside, OUTLINE); ring(edge, EDGE, false);
  outside.rect(-2e5, -2e5, 4e5, 4e5); ring(outside, OUTLINE);
  return (made = { land, water, ponds, city: inside, outside, edge });
}

/** Paints it, on a canvas whose units are metres already. */
export function paintAround(ctx: CanvasRenderingContext2D, a: Around) {
  ctx.fillStyle = COUNTRY; ctx.fill(a.land);
  ctx.save(); ctx.clip(a.city); ctx.fillStyle = LAND_COLOR; ctx.fill(a.land); ctx.fillStyle = SEA_BLUE; ctx.fill(a.ponds); ctx.restore();
  ctx.fillStyle = SEA_BLUE; ctx.fill(a.water);
}
/** Paints over whatever of the city ran on past its edge. */
export function trimOutside(ctx: CanvasRenderingContext2D, a: Around) {
  ctx.save(); ctx.clip(a.outside, 'evenodd');
  ctx.fillStyle = SEA_BLUE; ctx.fillRect(-1e5, -1e5, 2e5, 2e5);
  ctx.fillStyle = COUNTRY; ctx.fill(a.land);
  ctx.fillStyle = SEA_BLUE; ctx.fill(a.water);
  ctx.restore();
  ctx.save(); ctx.clip(a.land); ctx.lineJoin = 'round'; ctx.strokeStyle = '#a3b98c'; ctx.lineWidth = 14; ctx.stroke(a.edge); ctx.restore();
}
