import * as THREE from 'three';
import type { Flat } from '../types';
import { MeshBuilder } from './geom';
import { box, frame, solidBuilder } from './towerKit';
import { BIA, DOM, PLAN, SMALL, at, bend, inNorth, type Site } from './airportSite';
import { gateSpot, type Airports } from './airports';
import { AIRLINES, airliner, noseOf, type AirlineId } from '../player/airliners';
import type { Airframe } from '../player/aircraftModels';
import { SOLID, type Aircraft } from '../player/aircraft';

// The flights that come and go. Each stand has its own aircraft: it comes in over the sea past Port City, lands, taxis
// to its gate, takes on its passengers, is pushed back, taxies out and leaves again. At each airport one aircraft at a
// time has the runway and the taxiways, so that they never meet. They stop for whoever stands in their way.

type Kind = 'wide' | 'narrow' | 'prop';
interface Way { x: Float32Array; z: Float32Array; s: Float32Array; cap: Float32Array; len: number }
interface Trip { air: AirlineId; no: string; to: string }
type Phase = 'away' | 'in' | 'gate' | 'push' | 'hold' | 'out' | 'around';

export interface BoardRow { no: string; place: string; gate: string; status: string; airline: string; color: string }

const wheelbase = { wide: 25.3, narrow: 12.6, prop: 10.7 }, vApp = { wide: 74, narrow: 70, prop: 50 }, vLift = { wide: 78, narrow: 74, prop: 50 }, halfSpan = { wide: 31, narrow: 18.5, prop: 14 };

function way(p: Flat, caps?: (s: number, i: number, len: number) => number, brake: (s: number) => number = () => 0.6, end = Infinity): Way {
  const n = p.length / 2, x = new Float32Array(n), z = new Float32Array(n), s = new Float32Array(n), cap = new Float32Array(n);
  for (let i = 0; i < n; i++) { x[i] = p[i * 2]; z[i] = p[i * 2 + 1]; if (i) s[i] = s[i - 1] + Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1]); }
  const len = s[n - 1];
  for (let i = 0; i < n; i++) {
    // slower the tighter the turn
    let k = 0;
    if (i && i + 1 < n) { const a = Math.atan2(x[i] - x[i - 1], z[i] - z[i - 1]), b = Math.atan2(x[i + 1] - x[i], z[i + 1] - z[i]); k = Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))) / Math.max(0.5, (s[i + 1] - s[i - 1]) / 2); }
    cap[i] = Math.min(caps ? caps(s[i], i, len) : 13, k > 1e-3 ? Math.sqrt(1.1 / k) : Infinity);
  }
  cap[n - 1] = Math.min(cap[n - 1], end);
  for (let i = n - 2; i >= 0; i--) cap[i] = Math.min(cap[i], Math.sqrt(cap[i + 1] ** 2 + 2 * brake(s[i]) * (s[i + 1] - s[i])));
  return { x, z, s, cap, len };
}
function sample(w: Way, s: number, out: { x: number; z: number; cap: number }) {
  let a = 0, b = w.s.length - 1;
  while (b - a > 1) { const m = (a + b) >> 1; if (w.s[m] <= s) a = m; else b = m; }
  // (before the start and past the end it goes straight on)
  const t = (s - w.s[a]) / (w.s[b] - w.s[a] || 1);
  out.x = w.x[a] + (w.x[b] - w.x[a]) * t; out.z = w.z[a] + (w.z[b] - w.z[a]) * t;
  const q = Math.max(0, Math.min(1, t));
  out.cap = Number.isFinite(w.cap[a]) && Number.isFinite(w.cap[b]) ? w.cap[a] + (w.cap[b] - w.cap[a]) * q : Math.min(w.cap[a], w.cap[b]);
  return out;
}
const A = { x: 0, z: 0, cap: 0 }, B = { x: 0, z: 0, cap: 0 };

class Flight {
  phase: Phase = 'away';
  s = 0; v = 0; y = 0; pitch = 0; roll = 0; heading = 0;
  x = 0; z = 0;
  /** seconds left at the gate, or before it comes again */
  wait = 0;
  trip = 0;
  up = false;
  stuck = 0;
  models = new Map<AirlineId, Airframe>();
  shown: Airframe | null = null;
  inn!: Way; touch = 0;
  push!: Way; out!: Way; roll0 = 0; upAt = 0;
  away: Way | null = null;
  tugT = 0;
  constructor(readonly port: Port, readonly gate: string, readonly n: number, readonly kind: Kind, readonly trips: Trip[]) {}
  get now() { return this.trips[this.trip % this.trips.length]; }
}
interface Port { site: Site; list: Flight[]; busy: Flight | null; coming: Flight | null; big: boolean; turn: number }

const GLIDE = { true: Math.tan(0.0524), false: Math.tan(0.087) } as Record<string, number>, FLARE = 240;

export class Flights {
  group = new THREE.Group();
  private ports: Port[];
  private tugs = new Map<Flight, { mesh: THREE.Mesh; x: number; z: number; h: number; hx: number; hz: number }>();
  private made = 0;
  private near: { kind: 'jet' | 'plane'; level: number } | null = null;
  private t = 0;

  constructor(private airports: Airports) {
    this.group.name = 'flights';
    const T = (air: AirlineId, no: number, to: string): Trip => ({ air, no: `${AIRLINES[air].code} ${no}`, to });
    const big: Port = { site: BIA, list: [], busy: null, coming: null, big: true, turn: 0 }, small: Port = { site: DOM, list: [], busy: null, coming: null, big: false, turn: 0 };
    const G = (n: number, kind: Kind, trips: Trip[]) => big.list.push(new Flight(big, String(n), n, kind, trips));
    G(7, 'wide', [T('srilankan', 503, 'London'), T('srilankan', 225, 'Dubai')]);
    G(12, 'wide', [T('taprobane', 308, 'Melbourne'), T('taprobane', 402, 'Bangkok')]);
    G(6, 'narrow', [T('srilankan', 121, 'Chennai'), T('srilankan', 101, 'Malé')]);
    G(11, 'wide', [T('merlion', 469, 'Singapore')]);
    G(10, 'narrow', [T('kokis', 77, 'Madurai'), T('everpeak', 182, 'Kathmandu')]);
    G(8, 'wide', [T('pearl', 655, 'Doha'), T('srilankan', 302, 'Singapore')]);
    small.list.push(new Flight(small, '1', 1, 'prop', [T('hopper', 14, 'Jaffna'), T('islet', 22, 'Batticaloa'), T('hopper', 31, 'Trincomalee'), T('islet', 8, 'Hambantota')]));
    this.ports = [big, small];
    for (const p of this.ports) for (const f of p.list) this.routes(f);
    // as the game starts some are at their gates, one is on its way in, and the rest will come
    big.list.forEach((f, i) => { if (i < 4) this.park(f, 25 + i * 150); else f.wait = i * 20; });
    this.arrive(big.list[4], 3500);
    this.park(small.list[0], 50);
  }

  private routes(f: Flight) {
    const s = f.port.site, P = (l: [number, number][], r: number | number[], step: number) => bend(l.map(([u, v]) => at(s, u, v)), r, step);
    if (f.port.big) {
      const g = PLAN.gates.find((q) => q.n === f.n)!, M = PLAN.mid, lane = M + g.s * PLAN.lane, k = f.kind as 'wide' | 'narrow', stand = M + g.s * (PLAN.pier + 10 + noseOf(k)), far = 13000, td = 330;
      f.touch = far + td;
      const exit = far + 1130;
      f.inn = way(P([[-far, 0], [1200, 0], [1200, PLAN.taxi], [lane, PLAN.taxi], [lane, g.v], [stand, g.v]], [46, 46, 46, g.v > 390 ? 34 : 44], 6), (q) => (q < exit ? Infinity : 13), (q) => (q < exit ? 2.9 : 0.6), 0);
      f.push = way(P([[stand, g.v], [lane, g.v], [lane, g.v + (k === 'wide' ? 78 : 44)]], k === 'wide' ? 40 : 30, 3), () => 2.6, () => 0.25, 0);
      const back = g.v + (k === 'wide' ? 78 : 44);
      f.out = way(P([[lane, back], [lane, PLAN.taxi], [35, PLAN.taxi], [35, 0], [2400, 0], [6200, 0], [7600, -3200], [3000, -6500], [-9500, -5200], [-15000, -3000]], [46, 40, 32, 3000, 1500, 2600, 2600, 3000], 8), () => 13);
    } else {
      const far = 9000, td = 95;
      f.touch = far + td;
      const exit = far + 510;
      f.inn = way(P([[-far, 0], [SMALL.in, 0], [SMALL.in, SMALL.lane], [SMALL.stand, SMALL.lane]], [20, 20], 4), (q) => (q < exit ? Infinity : 10), (q) => (q < exit ? 2.9 : 0.6), 0);
      f.out = way(P([[SMALL.stand, SMALL.lane], [SMALL.out, SMALL.lane], [SMALL.out, 0], [70, 0], [42, -6.5], [13, -6.5], [13, 6.5], [42, 6.5], [70, 0], [786, 0], [3200, 0], [5200, 1500], [5200, 9000]], [20, 20, 40, 30, 6.4, 6.4, 30, 60, 900, 900, 900], 3), () => 9);
    }
    // where on its way out it stands at the end of the runway, ready to go: the last point still turning before the long straight
    const w = f.out, [ex, ez] = at(s, f.port.big ? 74 : 80, 0);
    let best = 1e9;
    for (let i = 0; i < w.s.length; i++) {
      const d = Math.hypot(w.x[i] - ex, w.z[i] - ez), j = Math.min(i + 1, w.s.length - 1), along = (w.x[j] - w.x[i]) * s.dx + (w.z[j] - w.z[i]) * s.dz;
      if (along > 0 && d < best) { best = d; f.roll0 = w.s[i]; }
    }
  }

  private park(f: Flight, wait: number) {
    f.phase = 'gate'; f.wait = wait; f.s = f.inn.len; f.v = 0; f.y = 0; f.up = false;
    if (f.port.big) this.airports.dock(f.n, true);
    this.place(f, 0);
  }
  private arrive(f: Flight, skip = 0) {
    f.phase = 'in'; f.s = skip; f.v = vApp[f.kind]; f.up = true; f.stuck = 0;
    f.port.coming = f;
  }

  /** nobody on the runway but `f` */
  private clear(p: Port, f: Flight, who: THREE.Vector3, fleet: Aircraft[]) {
    if (p.busy && p.busy !== f) return false;
    const on = (x: number, y: number, z: number) => { const u = (x - p.site.x) * p.site.dx + (z - p.site.z) * p.site.dz, v = (x - p.site.x) * p.site.vx + (z - p.site.z) * p.site.vz; return y < 45 && u > -350 && u < p.site.len + 60 && Math.abs(v) < p.site.half + 12; };
    return !on(who.x, who.y, who.z) && !fleet.some((a) => on(a.pos.x, a.pos.y, a.pos.z));
  }
  /** somebody or something in the way ahead of it on the ground */
  private blocked(f: Flight, who: THREE.Vector3, fleet: Aircraft[]) {
    if (f.y > 1) return false;
    const n = noseOf(f.kind), sx = Math.sin(f.heading), cz = Math.cos(f.heading), w = f.phase === 'push' ? 4 : halfSpan[f.kind] * 0.55;
    const ahead = (x: number, z: number, r: number) => { const dx = x - f.x, dz = z - f.z, a = dx * sx + dz * cz, b = Math.abs(dx * cz - dz * sx); return a > n - 4 && a < n + 14 + f.v * 2.4 + r && b < w + r; };
    if (who.y < 6 && ahead(who.x, who.z, 0)) return true;
    for (const a of fleet) if (a.pos.y < 6 && a.wreckT <= 0 && ahead(a.pos.x, a.pos.z, a.size * 0.5)) { if ((f.stuck > 45) && Math.hypot(a.pos.x - who.x, a.pos.z - who.z) > 250) a.reset(); return true; }
    return false;
  }

  /** the height above the ground on the way in, `d` metres before touching down */
  private glide(p: Port, d: number) { const t = GLIDE[String(p.big)]; return d <= 0 ? 0 : d < FLARE ? (t * d * d) / (2 * FLARE) : t * (d - FLARE / 2); }

  private place(f: Flight, dt: number) {
    const w = f.phase === 'push' || f.phase === 'hold' ? f.push : f.phase === 'out' ? f.out : f.phase === 'around' ? f.away! : f.inn, base = f.y > 3 ? 30 : wheelbase[f.kind];
    sample(w, f.s, A);
    if (f.phase === 'push' || f.phase === 'hold') { sample(w, f.s - base * 0.3, B); f.heading = Math.atan2(B.x - A.x, B.z - A.z); }
    else {
      sample(w, f.s + base, B);
      const h = Math.atan2(B.x - A.x, B.z - A.z), dh = Math.atan2(Math.sin(h - f.heading), Math.cos(h - f.heading));
      // leans into the turn in the air
      const lean = f.y > 20 && dt > 0 ? THREE.MathUtils.clamp((-dh / dt) * f.v * 0.1, -0.42, 0.42) : 0;
      f.roll += (lean - f.roll) * Math.min(1, dt * 0.8);
      f.heading = h;
    }
    f.x = A.x; f.z = A.z;
    return A.cap;
  }

  private step(f: Flight, dt: number, who: THREE.Vector3, fleet: Aircraft[]) {
    const p = f.port, ap = this.airports, W = (x: number, to: number, k: number) => x + (to - x) * Math.min(1, dt * k);
    if (f.phase === 'away') { f.wait -= dt; return; }
    if (f.phase === 'gate') {
      f.wait -= dt;
      f.pitch = f.roll = 0;
      if (p.big && f.wait < 14) ap.dock(f.n, false);
      if (f.wait < 0 && !p.busy && !(p.coming && p.coming.touch - p.coming.s < 7000) && ap.bridgeFree(f.n)) { p.busy = f; f.stuck = 0; f.s = 0; f.v = 0; f.phase = p.big ? 'push' : 'out'; }
      return;
    }
    const stop = f.phase !== 'around' && this.blocked(f, who, fleet);
    f.stuck = stop ? f.stuck + dt : 0;
    if (f.phase === 'hold') { f.wait -= dt; if (f.wait <= 0 && !stop) { f.phase = 'out'; f.s = 0; } this.place(f, dt); return; }
    if (f.phase === 'push') {
      const cap = this.place(f, dt), want = stop ? 0 : Math.max(0.25, cap);
      f.v = want < f.v ? Math.max(want, f.v - 1.2 * dt) : Math.min(want, f.v + 0.4 * dt);
      f.s += f.v * dt;
      if (f.s >= f.push.len - 0.05) { f.s = f.push.len; f.v = 0; f.phase = 'hold'; f.wait = 9; }
      return;
    }
    const cap = this.place(f, dt);
    if (f.phase === 'in') {
      const d = f.touch - f.s;
      if (d > 0) {
        f.v = vApp[f.kind];
        // the runway is not free: round again
        if (d < 1500 && d > 900 && !this.clear(p, f, who, fleet)) {
          const s = p.site, [x, z] = [f.x, f.z], q = bend([[x, z], at(s, 5200, 0), at(s, 7600, p.big ? -3000 : 3000), at(s, 5200, p.big ? -9000 : 9000), at(s, -12000, p.big ? -9000 : 9000)], 1700, 20);
          f.away = way(q, () => Infinity); f.phase = 'around'; f.s = 0; p.coming = null; f.up = true;
          return;
        }
        if (d < 900) p.busy = f;
      } else {
        if (p.coming === f) p.coming = null;
        const want = stop ? 0 : Math.max(0.3, cap);
        f.v = want < f.v ? Math.max(want, f.v - (stop ? 4 : 3.4) * dt) : Math.min(want, f.v + 0.8 * dt);
      }
      f.y = this.glide(p, d);
      f.up = d > 0;
      // nose a little up, more in the flare, then the front wheels come down
      const pit = d > FLARE ? 0.035 : d > 0 ? 0.035 + 0.055 * (1 - d / FLARE) : d > -90 ? 0.07 : d > -260 ? 0.07 * (1 + (d + 90) / 170) : 0;
      f.pitch = W(f.pitch, -pit, 2);
      f.s += f.v * dt;
      if (f.s >= f.inn.len - 0.1) { f.s = f.inn.len; f.v = 0; p.busy = null; f.phase = 'gate'; f.wait = p.big ? 200 + 60 * Math.random() : 95; f.heading = Math.atan2(Math.sin(f.heading), Math.cos(f.heading)); if (p.big) ap.dock(f.n, true); }
      return;
    }
    if (f.phase === 'out') {
      if (f.s < f.roll0) {
        // to the end of the runway, waiting before it until it is free
        const want = stop ? 0 : Math.max(0.3, Math.min(cap, Math.sqrt(0.5 + 2 * 0.6 * (f.roll0 - f.s))));
        f.v = want < f.v ? Math.max(want, f.v - (stop ? 3 : 1) * dt) : Math.min(want, f.v + 0.8 * dt);
        f.y = 0; f.pitch = f.roll = 0; f.up = false; f.wait = 4;
        f.s += f.v * dt;
        return;
      }
      if (!f.up && f.v < 4) { f.wait -= dt; if (f.wait > 0 || stop || !this.clear(p, f, who, fleet)) { f.v = Math.max(0, f.v - dt); f.s += f.v * dt * 0; return; } }
      const lift = vLift[f.kind];
      f.v = Math.min(f.up ? lift * 1.45 : 200, f.v + (f.up ? 0.9 : p.big ? 2.7 : 2.9) * dt);
      if (!f.up && f.v > lift) { f.up = true; f.upAt = f.s; }
      const e = f.up ? f.s - f.upAt : 0, slope = p.big ? 0.15 : 0.13, top = p.big ? 1500 : 900;
      f.y = f.up ? top * (1 - Math.exp(-(e < 300 ? (slope * e * e) / 600 : slope * (e - 150)) / top)) : 0;
      if (f.up && f.y > 60 && p.busy === f) p.busy = null;
      const pit = !f.up ? (f.v > lift * 0.9 ? 0.13 * Math.min(1, (f.v - lift * 0.9) / (lift * 0.1)) : 0) : 0.16 * Math.max(0.3, 1 - f.y / top);
      f.pitch = W(f.pitch, -pit, 1.2);
      f.s += f.v * dt;
      if (f.s > f.out.len) this.gone(f);
      return;
    }
    if (f.phase === 'around') {
      f.v = Math.min(vApp[f.kind] * 1.3, f.v + dt);
      f.y += (Math.min(1200, f.y + 200) - f.y) * dt * 0.05;
      f.pitch = W(f.pitch, -0.11, 0.8);
      f.s += f.v * dt;
      if (f.s > f.away!.len) this.gone(f);
    }
  }
  private gone(f: Flight) { f.trip++; f.phase = 'away'; f.wait = 15 + Math.random() * 20; f.up = false; f.y = 0; if (f.port.busy === f) f.port.busy = null; }

  update(dt: number, who: THREE.Vector3, eye: THREE.Vector3, night: number, fleet: Aircraft[]) {
    this.t += dt;
    this.made = Math.max(0, this.made - dt);
    let loud = 0;
    this.near = null;
    for (const p of this.ports) {
      if (!p.coming && (!p.busy || (p.busy.phase === 'out' && p.busy.s > p.busy.roll0 * 0.3))) {
        const next = p.list.filter((f) => f.phase === 'away' && f.wait <= 0).sort((a, b) => a.wait - b.wait)[0];
        if (next) this.arrive(next);
      }
      for (const f of p.list) {
        if (dt > 0) this.step(f, dt, who, fleet);
        const d = f.phase === 'away' ? Infinity : Math.hypot(f.x - eye.x, f.y - eye.y, f.z - eye.z), see = d < (f.y > 0 ? 7500 : 5200);
        let m: Airframe | null = see ? f.models.get(f.now.air) ?? null : null;
        // (built when it is first in sight, one at a time)
        if (see && !m && this.made <= 0) { m = airliner(f.kind, f.now.air); m.group.rotation.order = 'YXZ'; this.group.add(m.group); f.models.set(f.now.air, m); this.made = 0.4; }
        if (f.shown && f.shown !== m) f.shown.group.visible = false;
        f.shown = m;
        if (m) this.draw(f, m, dt, night, d);
        this.tug(f, dt);
        const run = f.phase === 'away' || f.phase === 'gate' ? 0 : f.phase === 'push' ? 0.35 : f.phase === 'out' && f.s > f.roll0 ? 1 : f.y > 0 ? 0.6 : 0.42;
        const q = run * Math.min(1, 1.25 * Math.exp(-Math.hypot(f.x - who.x, f.y - who.y, f.z - who.z) / (run > 0.9 ? 420 : 260)));
        if (q > loud && q > 0.03) { loud = q; this.near = { kind: f.kind === 'prop' ? 'plane' : 'jet', level: Math.min(1, q) }; }
      }
    }
  }

  private draw(f: Flight, m: Airframe, dt: number, night: number, d: number) {
    const g = m.group, on = f.phase !== 'gate', t = this.t % 1.2;
    g.visible = true;
    g.position.set(f.x, f.y + 0.08, f.z);
    g.rotation.set(f.pitch, f.heading, f.roll);
    if (m.gear) m.gear.visible = f.y < (f.phase === 'in' ? 420 : 45);
    m.strobes!.forEach((s, i) => { s.visible = on && (i < 2 ? (f.y > 0 || f.v > 14) && (t < 0.07 || (t > 0.16 && t < 0.22)) : t > 0.6 && t < 0.72); s.scale.setScalar(1 + Math.min(12, d / 260)); });
    m.glare!.visible = on && f.phase !== 'push' && f.phase !== 'hold' && (night > 0.25 || f.y > 0) && f.y < 900;
    if (m.glare!.visible) m.glare!.scale.setScalar(noseOf(f.kind) * (0.25 + 0.35 * night + Math.min(1.6, d / 2500)));
    if (m.spinners.length) {
      const spin = f.phase === 'gate' ? 0 : 1;
      for (const s of m.spinners) s.o.rotation[s.axis] += spin * s.k * 24 * dt;
      m.discs.forEach((q) => { q.visible = spin > 0; });
    }
  }

  /** the little tractor that pushes it back, waiting by the wall of the pier in between */
  private tug(f: Flight, dt: number) {
    if (!f.port.big) return;
    let q = this.tugs.get(f);
    if (!q) {
      const g = PLAN.gates.find((k) => k.n === f.n)!, spot = gateSpot(f.n, f.kind as 'wide' | 'narrow'), [x, z] = at(BIA, PLAN.mid + g.s * (PLAN.pier + 3.6), g.v), S: MeshBuilder = solidBuilder(), o = frame(0, 0, 1, 0, 0, 1), c = (h: number) => new THREE.Color(h);
      box(S, o, -1.35, 1.35, 0.35, 1.05, -2.6, 2.6, c(0xe8b21c)); box(S, o, -1.0, 1.0, 1.05, 1.9, -2.2, -0.8, c(0x22282c)); box(S, o, -1.1, 1.1, 1.9, 2.0, -2.3, -0.7, c(0xe8b21c)); box(S, o, -0.12, 0.12, 0.5, 0.62, 2.6, 4.4, c(0x9aa1a6));
      for (const a of [1.2, -1.2]) for (const b of [1.6, -1.6]) box(S, o, a - 0.2, a + 0.2, 0, 0.9, b - 0.45, b + 0.45, c(0x17181a));
      const mesh = new THREE.Mesh(S.build(), Flights.tugMat);
      mesh.castShadow = true;
      this.group.add(mesh);
      this.tugs.set(f, (q = { mesh, x, z, h: spot.h + Math.PI, hx: x, hz: z }));
    }
    // out to the nose just before it goes, along with it, and home again
    const n = noseOf(f.kind) * 0.81 + 4.6, go = (f.phase === 'gate' && f.wait < 8 && f.port.busy === null) || f.phase === 'push' || (f.phase === 'hold' && f.wait > 5), sx = Math.sin(f.heading), cz = Math.cos(f.heading);
    const tx = go ? f.x + sx * n : q.hx, tz = go ? f.z + cz * n : q.hz, dx = tx - q.x, dz = tz - q.z, l = Math.hypot(dx, dz), s = f.phase === 'push' ? l : Math.min(l, (go ? 3 : 5) * dt);
    if (l > 0.01) { q.x += (dx / l) * s; q.z += (dz / l) * s; }
    const h = go || l < 0.5 ? f.phase === 'push' || go ? f.heading + Math.PI : q.h : Math.atan2(dx, dz), dh = Math.atan2(Math.sin(h - q.h), Math.cos(h - q.h));
    if (go || l > 0.5) q.h += dh * Math.min(1, dt * 3);
    q.mesh.position.set(q.x, 0.06, q.z); q.mesh.rotation.y = q.h;
    q.mesh.visible = f.phase !== 'away' || inNorth(q.x, q.z);
  }
  private static tugMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });

  /** the loudest one near the player */
  noise() { return this.near; }

  /** keeps people and vehicles out of the wheels and engines */
  circles(out: { x: number; z: number; r: number; y?: number }[], x: number, y: number, z: number) {
    if (y > 2.5) return;
    for (const p of this.ports) for (const f of p.list) {
      if (f.phase === 'away' || f.y > 3 || Math.abs(f.x - x) > 60 || Math.abs(f.z - z) > 60) continue;
      const s = Math.sin(f.heading), c = Math.cos(f.heading);
      for (const [a, b, r] of SOLID[f.kind]) out.push({ x: f.x + s * b + c * a, z: f.z + c * b - s * a, r });
      const q = this.tugs.get(f);
      if (q) out.push({ x: q.x, z: q.z, r: 1.7 });
    }
  }
  /** has something flying (or taxiing) at `p`, `r` wide, run into one of them */
  hits(p: THREE.Vector3, r: number) {
    for (const q of this.ports) for (const f of q.list) {
      if (f.phase === 'away') continue;
      const n = noseOf(f.kind), dx = p.x - f.x, dz = p.z - f.z, s = Math.sin(f.heading), c = Math.cos(f.heading), a = dx * s + dz * c, b = dx * c - dz * s, h = p.y - f.y;
      if (h < -r * 0.5 || h > (f.kind === 'wide' ? 9 : 6) + r * 0.3) continue;
      const w = halfSpan[f.kind];
      if ((a < n + r && a > -n * 1.05 - r && Math.abs(b) < 3 + r) || (Math.abs(b) < w + r && Math.abs(a + Math.abs(b) * 0.3 - 2) < n * 0.16 + r)) return true;
    }
    return false;
  }

  /** what the screens in the terminals say */
  board(big: boolean): { out: BoardRow[]; in: BoardRow[] } {
    const p = this.ports[big ? 0 : 1], out: BoardRow[] = [], inn: BoardRow[] = [];
    for (const f of p.list) {
      const row = (t: Trip, status: string): BoardRow => ({ no: t.no, place: t.to, gate: f.gate, status, airline: AIRLINES[t.air].name, color: AIRLINES[t.air].tail === '#f6f3ea' ? '#1d2f6f' : AIRLINES[t.air].tail });
      if (f.phase === 'gate') { out.push(row(f.now, f.wait > 100 ? 'On time' : f.wait > 45 ? 'Boarding' : 'Gate closed')); if (f.wait > 60) inn.push(row(f.now, 'Landed')); }
      else if (f.phase === 'push' || f.phase === 'hold' || (f.phase === 'out' && !f.up)) out.push(row(f.now, 'Departing'));
      else if (f.phase === 'out') out.push(row(f.now, 'Departed'));
      else if (f.phase === 'in') { inn.push(row(f.now, f.s > f.touch ? 'Landed' : f.touch - f.s < 5000 ? 'Landing' : 'Approaching')); out.push(row(f.now, 'Scheduled')); }
      else if (f.phase === 'around') inn.push(row(f.now, 'Holding'));
      else { inn.push(row(f.now, 'Expected')); out.push(row(f.now, 'Scheduled')); }
    }
    return { out, in: inn };
  }
}
