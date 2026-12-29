import type { CityData } from '../types';
import { TRAIN_CAR_LEN } from '../traffic/models';

export const CARS = 4, GAP = 0.7, TRAIN_LEN = CARS * TRAIN_CAR_LEN + (CARS - 1) * GAP;

/** A polyline with arc-length lookup; extrapolates past both ends so trains can slide off the map. */
export class RailPath {
  x: number[] = []; z: number[] = []; cum: number[] = [0];
  len = 0;
  constructor(p: number[]) {
    for (let i = 0; i < p.length; i += 2) { this.x.push(p[i]); this.z.push(p[i + 1]); }
    for (let i = 1; i < this.x.length; i++) this.cum.push(this.cum[i - 1] + Math.hypot(this.x[i] - this.x[i - 1], this.z[i] - this.z[i - 1]));
    this.len = this.cum[this.cum.length - 1];
  }
  at(s: number, out: { x: number; z: number }) {
    const n = this.x.length;
    let i: number;
    if (s <= 0) i = 1;
    else if (s >= this.len) i = n - 1;
    else { let lo = 1, hi = n - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (this.cum[m] < s) lo = m + 1; else hi = m; } i = lo; }
    const seg = this.cum[i] - this.cum[i - 1] || 1;
    const t = (s - this.cum[i - 1]) / seg;
    out.x = this.x[i - 1] + (this.x[i] - this.x[i - 1]) * t;
    out.z = this.z[i - 1] + (this.z[i] - this.z[i - 1]) * t;
    return out;
  }
  /** arc length of the closest point to (x, z) and the distance to it */
  project(x: number, z: number) {
    let best = { s: 0, d: Infinity };
    for (let i = 1; i < this.x.length; i++) {
      const ax = this.x[i - 1], az = this.z[i - 1], dx = this.x[i] - ax, dz = this.z[i] - az;
      const l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
      const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
      if (d < best.d) best = { s: this.cum[i - 1] + Math.sqrt(l2) * t, d };
    }
    return best;
  }
}

/** metres from the buffers that a train stands in at Maradana, and where the southbound line has left the platform's track */
export const BUFFER = 3;
const SWITCH = TRAIN_LEN + BUFFER + 12, OVER = 110;
export const CLEAR = SWITCH + OVER;

/**
 * The mapped northbound line runs on through Maradana, turns on the spot and comes back beside itself. No train does
 * that: it ends at the platform here, and the southbound line begins on that same track, driven from the other end,
 * and crosses over to its own once it is out of the station. Before the ground and the tracks are made.
 */
export function mendLine(city: CityData) {
  const T = city.trains, st = T?.stations.find((s) => /maradana/i.test(s.n));
  if (!T || !st || T.routes.length < 2) return;
  const south = new RailPath(T.routes[0]), north = new RailPath(T.routes[1]), here = north.project(st.x, st.z);
  if (here.d > 40) return;
  const end = here.s + TRAIN_LEN / 2 + BUFFER, a = { x: 0, z: 0 }, b = { x: 0, z: 0 };
  if (end > north.len - 5) return;
  const up: number[] = [], rest: number[] = [];
  north.at(end, a);
  rest.push(a.x, a.z);
  let turned = false;
  for (let i = 0; i < north.x.length; i++) {
    if (north.cum[i] < end - 1) up.push(north.x[i], north.z[i]);
    else if (north.cum[i] > end + 1 && !turned) {
      // (as far as where it turns back on itself; the way back is the southbound track)
      rest.push(north.x[i], north.z[i]);
      if (i + 1 < north.x.length && i > 0) turned = (north.x[i + 1] - north.x[i]) * (north.x[i] - north.x[i - 1]) + (north.z[i + 1] - north.z[i]) * (north.z[i] - north.z[i - 1]) < 0;
    }
  }
  up.push(a.x, a.z);
  const down: number[] = [];
  let joined = 0;
  for (let s = 0; s <= CLEAR; s += 5) {
    north.at(end - s, a);
    const k = Math.max(0, Math.min(1, (s - SWITCH) / OVER)), e = k * k * (3 - 2 * k), q = south.project(a.x, a.z);
    south.at(q.s, b); joined = q.s;
    down.push(a.x + (b.x - a.x) * e, a.z + (b.z - a.z) * e);
  }
  const own = [down[down.length - 2], down[down.length - 1]];
  south.at(joined, b);
  if (Math.hypot(own[0] - b.x, own[1] - b.z) > 1) { down.push(b.x, b.z); }
  for (let i = 0; i < south.x.length; i++) if (south.cum[i] > joined + 2) down.push(south.x[i], south.z[i]);
  // the tracks no train uses any more are still there
  if (rest.length > 3) city.rails.push(rest);
  const stub: number[] = [];
  for (let i = 0; i < south.x.length && south.cum[i] <= joined + 2; i++) stub.push(south.x[i], south.z[i]);
  if (stub.length > 3) city.rails.push(stub);
  T.routes[0] = down; T.routes[1] = up;
}
