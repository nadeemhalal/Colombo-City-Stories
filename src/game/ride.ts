import * as THREE from 'three';
import type { CityData } from '../types';
import type { Pedestrians } from '../people/pedestrians';
import { VEHICLE_TYPES } from '../traffic/models';
import { STOREY, type Agent, type Traffic } from '../traffic/traffic';
import { LINES, type BusJob, type Route } from './busJob';
import { fareFor } from './taxi';
import { km, rs, type Menu, type Option, type Wallet } from './wallet';

export interface RideHost {
  player: { pos: THREE.Vector3 };
  /** the place marked on the map, if any */
  goal(): { x: number; z: number; label: string } | null;
  home: { x: number; z: number };
  /** black screen with a few words, then do this */
  fade(words: string, then: () => void): void;
  /** the player gets down at the side; at speed they roll */
  down(a: Agent, vx: number, vz: number): void;
  aboard(a: Agent): void;
  /** left without paying */
  unpaid(): void;
  /** moved a long way at once */
  moved(x: number, z: number): void;
  ding(): void;
  touch(): boolean;
}
interface Place { x: number; z: number; n: string }

const NEAR = 3.2;

/** Being driven: hail a tuk-tuk and tell the driver where to go, or wait at a stop for a bus on its route. */
export class Rides {
  /** the vehicle the player sits in */
  on: Agent | null = null;
  /** the one that is on its way to them, or waiting */
  called: Agent | null = null;
  private bus: { r: Route; /** the next stop */ i: number; /** metres the route starts late, for the run-up to the first stop */ lead: number; fare: number; t: number } | null = null;
  private trip: (Place & { from: number; total: number }) | null = null;
  private waitT = 0;
  private askT = 0;

  constructor(private traffic: Traffic, private city: CityData, private lines: BusJob, private wallet: Wallet, private menu: Menu, private peds: Pedestrians, private host: RideHost) {}

  /** V, on foot or aboard */
  key() {
    if (this.on) { if (this.bus) this.busMenu(); else this.where(); return; }
    if (this.called) {
      const what = this.bus ? `The ${this.bus.r.line.id} bus` : 'Your tuk-tuk';
      this.menu.show(what, this.near() ? 'It is waiting for you.' : 'It is on its way.', [{ label: this.bus ? 'Don’t wait for it' : 'Send it away', go: () => this.cancel() }]);
      return;
    }
    const p = this.host.player.pos, here = this.serving(p.x, p.z);
    const cab: Option = { label: 'Hail a tuk-tuk', note: `${rs(fareFor(0))} and up`, go: () => this.hail() };
    if (!here.length) { this.hail(); return; }
    this.menu.show(here[0].r.stops[here[0].i].name, 'Which bus are you waiting for?', [...here.slice(0, 7).map(({ r, i }) => ({ label: `${r.line.name} to ${r.stops[r.stops.length - 1].name}`, note: rs(r.line.fare), go: () => this.await(r, i) })), cab], { x: p.x, z: p.z });
  }

  /** what Enter would do here, or '' */
  prompt(): string {
    if (this.on) return this.on.speed > 1 ? 'Jump off' : 'Get off';
    return this.called && this.near() ? (this.bus ? `Get on the ${this.bus.r.line.id} bus (${rs(this.bus.fare)})` : 'Get in the tuk-tuk') : '';
  }
  /** Enter; false when there is nothing to do with a ride here */
  enter(): boolean {
    if (this.on) { this.leave(); return true; }
    if (!this.called || !this.near()) return false;
    if (this.bus) {
      if (!this.wallet.spend(this.bus.fare)) { this.wallet.toast(`The fare is ${rs(this.bus.fare)}. You don’t have enough.`); return true; }
      this.next();
    }
    this.on = this.called; this.called = null;
    this.traffic.ridden = this.on;
    this.host.aboard(this.on);
    this.host.ding();
    if (!this.bus) { this.trip = null; this.askT = 0; this.where(); }
    return true;
  }
  /** at a stop of a bus line */
  atStop(x: number, z: number): boolean { return this.serving(x, z).length > 0; }

  private near(): boolean {
    const a = this.called;
    if (!a?.hire?.there) return false;
    const p = this.host.player.pos;
    if (Math.abs(p.y - a.y) > STOREY) return false;
    if (this.bus) { const d = this.traffic.door(a); return Math.hypot(d.x - p.x, d.z - p.z) < 5; }
    return Math.hypot(a.x - p.x, a.z - p.z) < NEAR + 1;
  }

  // ---------------------------------------------------------------- taxis

  private hail() {
    const p = this.host.player.pos, T = this.traffic, tuk = VEHICLE_TYPES.findIndex((v) => v.name === 'tuktuk');
    const to = this.lines.kerbs(p.x, p.z, 90);
    if (!to.length || p.y > 1) { this.wallet.toast('No road close enough for a tuk-tuk to reach you.'); return; }
    // one that is passing, or one from round the corner
    const free = T.agents.filter((a) => a.type === tuk && !a.hire && a.crashT <= 0);
    const out = free.filter((a) => a.edge >= 0 && a.y < 1).map((a) => ({ a, d: Math.hypot(a.x - p.x, a.z - p.z) })).filter((q) => q.d < 160).sort((a, b) => a.d - b.d).slice(0, 5).map((q) => q.a);
    let best: { a: Agent; edges: number[]; len: number; s: number } | null = null;
    const look = (a: Agent) => {
      for (const k of to) {
        const w = this.lines.between(a.edge, a.s, k.id, k.s);
        if (w && w.len < 700 && (!best || w.len + k.cost < best.len)) best = { a, edges: w.edges, len: w.len + k.cost, s: w.len };
      }
    };
    for (const a of out) look(a);
    if (!best) {
      const spare = free.sort((a, b) => Math.hypot(b.x - p.x, b.z - p.z) - Math.hypot(a.x - p.x, a.z - p.z));
      for (const a of spare.slice(0, 6)) { if (T.bring(a, p, 60, 220)) look(a); if (best) break; }
    }
    if (!best) { this.wallet.toast('No tuk-tuk about. Try again from a bigger road.'); return; }
    const b = best as { a: Agent; edges: number[]; s: number };
    T.hire(b.a, b.edges, b.s);
    this.called = b.a; this.bus = null; this.trip = null; this.waitT = 0;
    this.wallet.toast('You wave down a tuk-tuk. Wait at the kerb.');
  }

  private places(): Place[] {
    const p = this.host.player.pos, g = this.host.goal(), far = (q: Place) => Math.hypot(q.x - p.x, q.z - p.z);
    const first: Place[] = [];
    if (g) first.push({ x: g.x, z: g.z, n: `${g.label} (on your map)` });
    first.push({ ...this.host.home, n: 'Home' });
    return [...first, ...this.city.landmarks.map((l) => ({ x: l.x, z: l.z, n: l.n })).sort((a, b) => far(a) - far(b))].filter((q) => far(q) > 120);
  }
  /** ask where to */
  private where(page = 0) {
    const p = this.host.player.pos, all = this.places(), N = 6, list = all.slice(page * N, page * N + N);
    const o: Option[] = list.map((q) => { const f = fareFor(Math.hypot(q.x - p.x, q.z - p.z) * 1.3); return { label: q.n, note: `about ${rs(f)}`, go: this.wallet.money >= f || this.trip ? () => this.go(q) : undefined }; });
    o.push({ label: (page + 1) * N < all.length ? 'More places' : 'Back to the first ones', go: () => this.where((page + 1) * N < all.length ? page + 1 : 0) });
    if (this.trip) o.push({ label: `Skip to ${this.trip.n}`, go: () => this.skip() }, { label: 'Stop here, please', go: () => this.stopHere() });
    this.menu.show(this.trip ? `On the way to ${this.trip.n}` : 'Where to?', this.trip ? 'Change your mind, or sit back.' : 'Tell the driver where you are going.', o);
  }
  private go(q: Place) {
    const a = this.on;
    if (!a?.hire) return;
    let best: { edges: number[]; len: number; cost: number } | null = null;
    for (const k of this.lines.kerbs(q.x, q.z, 260)) {
      const w = this.lines.between(a.edge, a.s, k.id, k.s);
      if (w && (!best || w.len + k.cost < best.cost)) best = { ...w, cost: w.len + k.cost };
    }
    if (!best) { this.wallet.toast('"I can’t get there by road, sir. Somewhere else?"'); return; }
    const done = this.trip ? this.trip.from + this.traffic.progress(a) : 0;
    this.traffic.hire(a, best.edges, best.len);
    this.trip = { ...q, n: q.n.replace(' (on your map)', ''), from: done, total: best.len };
    this.wallet.toast(`"${this.trip.n}? Get in, get in."`);
  }
  /** how far the driver has taken them */
  private metres() { return this.on && this.trip ? this.trip.from + this.traffic.progress(this.on) : 0; }
  private stopHere() { const a = this.on; if (a?.hire) { a.hire.stop = Math.min(a.hire.stop, this.traffic.progress(a) + 6 + (a.speed * a.speed) / 5); this.trip!.n = 'here'; } }
  private skip() {
    const a = this.on;
    if (!a?.hire) return;
    const to = this.bus ? this.bus.r.stops[this.bus.i].name : this.trip!.n;
    this.host.fade(to === 'here' ? '…' : `${to}.`, () => {
      if (!a.hire || this.on !== a) return;
      this.traffic.jump(a, Math.max(this.traffic.progress(a), a.hire.stop - 14));
      this.host.moved(a.x, a.z);
    });
  }

  // ---------------------------------------------------------------- buses

  /** the routes that stop here, both ways */
  private serving(x: number, z: number) {
    const out: { r: Route; i: number; d: number }[] = [];
    for (const l of LINES) for (const back of [false, true]) {
      const r = this.lines.plan(l, back);
      if (!r) continue;
      let best = -1, bd = 24;
      // (nobody waits at the last stop)
      for (let i = 0; i < r.stops.length - 1; i++) { const d = Math.hypot(r.stops[i].x - x, r.stops[i].z - z); if (d < bd) { bd = d; best = i; } }
      if (best >= 0) out.push({ r, i: best, d: bd });
    }
    return out.sort((a, b) => a.d - b.d);
  }
  private await(r: Route, i: number) {
    const T = this.traffic, type = VEHICLE_TYPES.findIndex((v) => v.name === r.line.kind), p = this.host.player.pos;
    const free = T.agents.filter((a) => a.type === type && !a.hire && a.crashT <= 0).sort((a, b) => Math.hypot(b.x - p.x, b.z - p.z) - Math.hypot(a.x - p.x, a.z - p.z));
    // the road the bus comes by, further back than the first stop if need be
    const before = this.lines.runUp(r.edges[0], 320), lead = before.reduce((s, id) => s + T.graph.edges[id].len, 0), edges = [...before, ...r.edges];
    for (const a of free) if (a.edge < 0 || !T.sight?.sees(a.x, a.z, 6, 270)) for (let back = 110; back < 420; back += 14) {
      const at = r.stops[i].s + lead - back;
      if (at < 8) break;
      if (!T.start(a, edges, at)) continue;
      T.stopAt(a, r.stops[i].s + lead + 1.5);
      this.called = a; this.trip = null; this.waitT = 0;
      this.bus = { r, i, lead, fare: r.line.fare, t: 0 };
      this.wallet.toast(`The ${r.line.id} is coming. Wait at the stop.`);
      return;
    }
    this.wallet.toast('No bus just now. Try again in a moment.');
  }
  private next() {
    const b = this.bus!, a = (this.on ?? this.called)!;
    b.i++; b.t = 0;
    this.traffic.stopAt(a, b.r.stops[b.i].s + b.lead + 1.5);
  }
  private busMenu() {
    const b = this.bus!;
    this.menu.show(b.r.line.name, `Next stop: ${b.r.stops[b.i].name}`, [{ label: `Skip to ${b.r.stops[b.i].name}`, go: () => this.skip() }, { label: 'Get off here', note: 'only when it stands', go: this.on!.speed < 0.6 ? () => this.leave() : undefined }]);
  }

  // ---------------------------------------------------------------- getting off

  /** step down, or jump if it is moving */
  leave() {
    const a = this.on;
    if (!a) return;
    const jumped = a.speed > 1, hx = Math.sin(a.heading), hz = Math.cos(a.heading);
    if (!this.bus && this.trip && this.metres() > 40) {
      const f = fareFor(this.metres());
      if (jumped) { this.wallet.toast('You jumped out without paying.'); this.host.unpaid(); }
      else this.pay(f);
    } else if (jumped) this.wallet.toast('You jumped off.');
    const v = jumped ? a.speed : 0;
    this.drop();
    this.host.down(a, hx * v, hz * v);
  }
  private pay(f: number) {
    const paid = Math.min(f, this.wallet.money);
    this.wallet.spend(paid);
    this.wallet.toast(paid < f ? `The fare is ${rs(f)}. You gave him all you had, ${rs(paid)}.` : `You paid the driver ${rs(f)}.`);
    this.host.ding();
  }
  /** let the vehicle go about its business */
  private drop() {
    for (const a of [this.on, this.called]) if (a) this.traffic.dismiss(a);
    this.on = this.called = null; this.traffic.ridden = null;
    this.bus = null; this.trip = null;
    this.menu.close();
  }
  cancel() { if (!this.on) this.drop(); }
  /** out of it at once (respawn, fast travel) */
  abandon() { this.drop(); }

  update(dt: number) {
    const p = this.host.player.pos, a = this.on ?? this.called;
    if (!a) return;
    // it was hit, or taken
    if (!a.hire || a.edge < 0) {
      const was = this.on;
      this.drop();
      if (was) this.host.down(was, 0, 0); else this.wallet.toast('It isn’t coming any more.');
      return;
    }
    const left = Math.max(0, a.hire.stop - this.traffic.progress(a));
    if (this.called) {
      this.waitT += dt;
      const name = this.bus ? `${this.bus.r.line.name} to ${this.bus.r.stops[this.bus.r.stops.length - 1].name}` : 'Your tuk-tuk';
      this.wallet.panel(name, a.hire.there ? `Waiting for you, ${km(Math.hypot(a.x - p.x, a.z - p.z))} away` : `${km(left)} away`);
      if (a.hire.there) {
        if (this.bus && this.bus.t === 0) this.host.ding();
        if (this.bus) this.bus.t += dt; else this.askT += dt;
      }
      if ((this.bus?.t ?? this.askT) > (this.bus ? 25 : 60) || this.waitT > 240) { this.wallet.toast(this.bus ? 'The bus has gone.' : 'The tuk-tuk has gone.'); this.askT = 0; this.drop(); }
      else if (Math.hypot(a.hire.x - p.x, a.hire.z - p.z) > 70) { this.wallet.toast('You walked away from your ride.'); this.drop(); }
      return;
    }
    p.set(a.x, a.y, a.z);
    const hint = this.host.touch() ? '' : ' · V for more';
    if (this.bus) {
      const b = this.bus, q = b.r.stops[b.i], last = b.i === b.r.stops.length - 1;
      if (!a.hire.there) this.wallet.panel(`Next stop: ${q.name}`, `${b.r.line.name} · ${km(left)}${hint}`);
      else {
        if (b.t === 0) {
          this.host.ding();
          // a few people get off
          const d = this.traffic.door(a);
          for (let k = 0; k < 1 + Math.floor(Math.random() * 2); k++) this.peds.alight(d.x, d.z, a.x, a.z);
        }
        b.t += dt;
        this.wallet.panel(q.name, last ? 'Last stop' : `${b.r.line.name} · leaving in ${Math.max(1, Math.ceil(9 - b.t))} s`);
        if (last && b.t > 2) { this.wallet.toast('Last stop. Everybody off.'); this.leave(); }
        else if (b.t > 9) this.next();
      }
    } else if (this.trip) {
      this.wallet.panel(`To ${this.trip.n === 'here' ? 'the kerb' : this.trip.n}`, `${km(left)} · ${rs(fareFor(this.metres()))} on the meter${hint}`);
      if (a.hire.there) this.leave();
    } else this.wallet.panel('In the tuk-tuk', this.host.touch() ? 'Tap Where to? and choose a place' : 'Press V and tell the driver where to go');
  }

  /** the player's seat: left side of the back bench of a tuk-tuk */
  seat(out: THREE.Vector3): THREE.Vector3 {
    const a = this.on!, c = Math.cos(a.heading), s = Math.sin(a.heading), lx = 0.24, lz = -0.36;
    return out.set(a.x + c * lx + s * lz, a.y + 0.22, a.z - s * lx + c * lz);
  }
}
