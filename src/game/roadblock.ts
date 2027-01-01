import type { RoadGraph } from '../traffic/roadGraph';

/** a police car stood across the road */
export interface Across { x: number; z: number; h: number }
export interface Spot { x: number; z: number; /** along the road, the way he is coming */ dx: number; dz: number; w: number; d: number; cars: Across[]; cones: [number, number][]; men: [number, number][] }

/** as wide a way past as is always left (m): a car fits through, a bus has to push */
export const GAP = 2.7;
/** the room one takes across the road, standing a little askew */
const CAR = 5.15;

/** the places along the road he is on where it could be closed, `from` to `to` metres ahead of him, nearest first */
export function ahead(g: RoadGraph, x: number, z: number, heading: number, from: number, to: number): Spot[] {
  const sx = Math.sin(heading), sz = Math.cos(heading), out: Spot[] = [];
  let id = -1, s = 0, bd = 12;
  for (const k of g.edgesNear(x, z, 90)) {
    const e = g.edges[k], n = g.nodes[e.a];
    if (e.up || e.dx * sx + e.dz * sz < 0.6) continue;
    const u = Math.max(0, Math.min(e.len, (x - n.x) * e.dx + (z - n.z) * e.dz)), d = Math.hypot(n.x + e.dx * u - x, n.z + e.dz * u - z);
    if (d < bd) { bd = d; id = k; s = u; }
  }
  let gone = -s;
  for (let i = 0; i < 60 && id >= 0 && gone < to; i++) {
    const e = g.edges[id], n = g.nodes[e.a];
    // not on a junction, and not on a bridge
    if (!e.up && e.w >= 5 && e.len >= 14) for (let k = 7; k <= e.len - 7; k += 6) {
      const d = gone + k;
      if (d >= from && d <= to) out.push(close(n.x + e.dx * k, n.z + e.dz * k, e.dx, e.dz, e.w, d));
    }
    gone += e.len;
    // straight on, as somebody in a hurry would
    let next = -1, best = 0.2;
    for (const q of g.nodes[e.b].out) { const o = g.edges[q], along = o.dx * e.dx + o.dz * e.dz; if (o.b !== e.a && along > best) { best = along; next = q; } }
    id = next;
  }
  return out;
}

/** how the road is closed there: one car across it or two, always with a way past on one side */
export function close(x: number, z: number, dx: number, dz: number, w: number, d: number, side = Math.round(x + z) % 2 ? 1 : -1): Spot {
  const n = w - GAP >= CAR * 2 ? 2 : 1, cars: Across[] = [], h = Math.atan2(dx, dz);
  // (across: left of the way he comes is +)
  const at = (l: number, back: number): [number, number] => [x + dz * l * side - dx * back, z - dx * l * side - dz * back];
  // from the kerb on the one side; on a narrow street it stands a little over it, so that the way past stays open
  const edge = Math.max(w / 2, GAP + CAR - w / 2);
  for (let i = 0; i < n; i++) { const [cx, cz] = at(edge - CAR / 2 - i * (CAR + 0.35), i * -1.2); cars.push({ x: cx, z: cz, h: h + Math.PI / 2 + 0.14 * side }); }
  const cones: [number, number][] = [1, 2.1, 3.2].map((l) => at(edge - l * (n * CAR) / 4, 5.5)), men: [number, number][] = [at(edge - 1, -3), at(edge - n * CAR + 1, -3)];
  return { x, z, dx, dz, w, d, cars, cones, men };
}
