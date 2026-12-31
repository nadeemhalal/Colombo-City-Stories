import * as THREE from 'three';
import { VEHICLE_TYPES, loadRare, typeIndex } from '../traffic/models';
import type { Circle } from '../traffic/traffic';
import { Vehicle } from '../player/vehicle';
import { GAP, HALF, OFFICE, TRACK, gridSlot, nearest, type Circuit } from '../world/circuit';
import { read, rs, store, type Menu, type Wallet } from './wallet';

export interface RaceHost {
  player(): { x: number; z: number };
  /** what he is driving */
  vehicle(): Vehicle | null;
  /** a car lent for the race: put him in it / take it away again */
  lend(type: string, color: number, at: { x: number; z: number; heading: number }): Vehicle;
  takeBack(v: Vehicle): void;
  /** he has driven off with it */
  stolen(v: Vehicle): void;
  scene: THREE.Object3D;
  /** big words in the middle of the screen */
  shout(text: string): void;
  beep(high: boolean): void;
  won(place: number): void;
  phone: boolean;
}

interface Class { id: string; name: string; entry: number; prizes: number[]; laps: number; rivals: string[]; /** lent to those who come without */ loan?: string; /** sideways hold and braking the others use, in m/s² */ hold: number; brake: number }
/** a win is worth about twice as much of his time as taxi fares, and the entry is lost by whoever comes in behind the first three */
export const CLASSES: Record<string, Class> = {
  super: { id: 'super', name: 'Supercar race', entry: 600, prizes: [2000, 1200, 700], laps: 2, rivals: ['ferrari', 'lamborghini', 'porsche', 'mclaren', 'gtr', 'audi', 'mercedes'], loan: 'porsche', hold: 17, brake: 11 },
  f1: { id: 'f1', name: 'F1 race', entry: 1000, prizes: [3000, 1800, 1100], laps: 3, rivals: ['f1'], loan: 'f1', hold: 30, brake: 20 },
  bike: { id: 'bike', name: 'Motorbike race', entry: 300, prizes: [1200, 700, 400], laps: 2, rivals: ['moto'], loan: 'moto', hold: 11, brake: 8 },
  street: { id: 'street', name: 'Street car race', entry: 300, prizes: [1200, 700, 400], laps: 2, rivals: ['car', 'hatch', 'suv'], loan: 'car', hold: 10.5, brake: 8 },
  tuk: { id: 'tuk', name: 'Tuk-tuk race', entry: 200, prizes: [1000, 600, 300], laps: 1, rivals: ['tuktuk'], loan: 'tuktuk', hold: 8, brake: 7 },
};
/** which race a vehicle belongs in; none for buses and bicycles */
const classOf = (v: Vehicle): Class | null => {
  const n = v.type.name;
  return n === 'f1' ? CLASSES.f1 : v.type.rare ? CLASSES.super : n === 'moto' ? CLASSES.bike : n === 'tuktuk' ? CLASSES.tuk : ['car', 'hatch', 'suv', 'van', 'policecar', 'policejeep', 'ambulance'].includes(n) ? CLASSES.street : null;
};
const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const nth = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;

interface Rival { v: Vehicle; /** metres along the lap, metres to the right of the middle, metres driven since the start line */ s: number; off: number; to: number; gone: number; skill: number; nerve: number; done: number }

/** Races at the Port City circuit: against others in the same kind of vehicle, or alone against the clock. */
export class Race {
  rivals: Rival[] = [];
  private cls: Class | null = null;
  private state: 'off' | 'load' | 'grid' | 'run' | 'after' = 'off';
  private t = 0;
  private me: Vehicle | null = null;
  private lent: Vehicle | null = null;
  private i = 0;
  private gone = 0;
  private lapT = 0;
  private best = 0;
  private lost = 0;
  private back = 0;
  private count = 0;
  private away = 0;
  private fastest: Float32Array = new Float32Array(TRACK.n);
  private alone = false;

  constructor(private host: RaceHost, private circuit: Circuit, private wallet: Wallet, private menu: Menu) {}

  get on() { return this.state !== 'off' && this.state !== 'after'; }
  /** no need to go on about the menu */
  get quiet() { return this.state === 'run' && this.t > 7 && this.lost < 1; }
  /** the lights are still red */
  get holding() { return this.state === 'grid' || this.state === 'load'; }
  private get laps() { return this.alone ? 3 : this.cls!.laps; }
  private get atPits() { const p = this.host.player(); return Math.abs(p.x - OFFICE.x) < 13 && p.z > -247 && p.z < -216; }

  /** what the B key does at the wheel */
  prompt(v: Vehicle): string {
    if (this.on) return this.state === 'run' ? 'Race menu' : '';
    return this.atPits && Math.abs(v.speed) < 4 ? 'Enter a race' : '';
  }
  /** and Enter, on foot */
  get desk() { return !this.on && this.atPits; }

  open() {
    const p = this.host.player(), at = { x: p.x, z: p.z }, v = this.host.vehicle();
    if (this.on) {
      this.menu.show('Race', '', [{ label: 'Back on the track', note: 'where you left it', go: () => this.restore() }, { label: 'Give up', go: () => this.stop('You gave up the race.') }]);
      return;
    }
    const money = this.wallet.money, pay = (c: Class) => `entry ${rs(c.entry)}, winner gets ${rs(c.prizes[0])}`;
    if (v) {
      const c = classOf(v);
      if (!c) { this.menu.show('Port City Circuit', `There is no race for a ${v.type.label}. Come back with a car or a motorbike, or on foot to borrow one.`, [], at); return; }
      const lap = Number(read(`seeColombo.lap.${c.id}`)) || 0;
      this.menu.show('Port City Circuit', `${lap ? `Your best lap: ${clock(lap)}. ` : ''}You have ${rs(money)}`, [
        money < c.entry ? { label: c.name, note: `${pay(c)}: not enough money` } : { label: c.name, note: `${pay(c)}, ${c.laps} lap${c.laps > 1 ? 's' : ''}`, go: () => this.enter(c, false, v) },
        { label: 'Time trial', note: 'free, three laps on your own', go: () => this.enter(c, true, v) },
      ], at);
      return;
    }
    this.menu.show('Port City Circuit', `Race in one of ours. You have ${rs(money)}`, Object.values(CLASSES).map((c) => (money < c.entry ? { label: c.name, note: `${pay(c)}: not enough money` } : { label: c.name, note: `${pay(c)}`, go: () => this.enter(c, false, null) })), at);
  }

  private enter(c: Class, alone: boolean, v: Vehicle | null) {
    if (!alone && !this.wallet.spend(c.entry)) return;
    this.clear();
    this.cls = c; this.alone = alone; this.state = 'load'; this.t = 0; this.count = 0; this.best = 0;
    this.gone = 0; this.lapT = 0; this.lost = this.back = this.away = 0; this.i = 0;
    // six at the start (four on a phone), the player last
    const n = alone ? 0 : this.host.phone ? 3 : 5, pool = c.rivals.slice();
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    const names = Array.from({ length: n }, (_, i) => pool[i % pool.length]), loan = v ? null : VEHICLE_TYPES[typeIndex(c.loan!)];
    this.host.shout('Take your place…');
    const wanted = [...names.map((q) => VEHICLE_TYPES[typeIndex(q)]), ...(loan ? [loan] : [])].filter((t) => t.rare);
    void Promise.all(wanted.map(loadRare)).then(() => {
      if (this.state !== 'load' || this.cls !== c) return;
      const used = new Map<string, number>();
      names.forEach((name, g) => {
        const t = VEHICLE_TYPES[typeIndex(name)], k = used.get(name) ?? 0, slot = gridSlot(g);
        used.set(name, k + 1);
        const q = new Vehicle(typeIndex(name), t.colors[(k + (t.name === 'f1' ? 0 : g)) % t.colors.length]);
        q.mount(); q.place(slot.x, slot.z, slot.heading);
        this.host.scene.add(q.group);
        const at = nearest(slot.x, slot.z), off = this.offset(at.i, slot.x, slot.z);
        // the ones in front are the better drivers
        this.rivals.push({ v: q, s: at.i * GAP, off, to: off, gone: at.i * GAP - TRACK.n * GAP, skill: 0.97 - g * 0.022 - Math.random() * 0.02, nerve: Math.random() * 9, done: 0 });
      });
      const slot = gridSlot(n);
      if (v) { v.place(slot.x, slot.z, slot.heading); this.me = v; }
      else this.me = this.lent = this.host.lend(c.loan!, loan!.colors[Math.floor(Math.random() * loan!.colors.length)], slot);
      this.i = nearest(slot.x, slot.z).i; this.gone = this.i * GAP - TRACK.n * GAP;
      this.plan(c);
      this.state = 'grid'; this.t = 0;
    });
  }

  /** the quickest anybody of this class can be at each point, braking in time for the next bend */
  private plan(c: Class) {
    const n = TRACK.n, f = this.fastest;
    for (let i = 0; i < n; i++) {
      let k = 1e-4;
      for (let j = -3; j <= 3; j++) k = Math.max(k, Math.abs(TRACK.k[(i + j + n) % n]));
      f[i] = Math.sqrt(c.hold / k);
    }
    for (let i = 2 * n - 1; i >= 0; i--) { const a = i % n, b = (i + 1) % n; f[a] = Math.min(f[a], Math.sqrt(f[b] * f[b] + 2 * c.brake * GAP)); }
  }
  private offset(i: number, x: number, z: number) { return (x - TRACK.x[i]) * -TRACK.dz[i] + (z - TRACK.z[i]) * TRACK.dx[i]; }

  /** the first of everybody still racing, for whoever is watching */
  private get place() { return 1 + this.rivals.filter((r) => (r.done && this.state === 'run') || (r.gone > this.gone && !(this.state === 'after'))).length; }

  private restore() {
    const v = this.host.vehicle();
    if (!v) return;
    const i = this.i;
    v.place(TRACK.x[i], TRACK.z[i], Math.atan2(TRACK.dx[i], TRACK.dz[i]));
    v.health = Math.max(v.health, 0.25);
  }

  /** ends it, with or without a result */
  stop(why = '') {
    if (!this.on) return;
    this.state = 'after'; this.t = 0;
    this.circuit.signal(0);
    this.host.shout('');
    if (why) this.wallet.toast(why, 5);
  }
  private clear() {
    for (const r of this.rivals) { this.host.scene.remove(r.v.group); r.v.dispose(); }
    this.rivals = []; this.state = 'off'; this.me = null;
  }

  private finish() {
    const c = this.cls!, place = this.place, prize = this.alone ? 0 : c.prizes[place - 1] ?? 0;
    this.host.shout(this.alone ? 'Finished' : place === 1 ? 'You won!' : `${nth(place)} place`);
    this.state = 'after'; this.t = 0;
    this.circuit.signal(0);
    if (prize) this.wallet.earn(prize);
    this.wallet.toast(`${this.alone ? '' : prize ? `${nth(place)} place: ${rs(prize)}. ` : 'No prize this time. The first three are paid. '}Best lap ${clock(this.best)}.${this.lent ? ` Get ${this.lent.type.twoWheel ? 'off' : 'out'} when you are done: it goes back to the circuit.` : ''}`, 9);
    this.host.won(this.alone ? 0 : place);
  }

  update(dt: number) {
    if (this.lent) {
      const v = this.lent, here = this.host.vehicle() === v;
      if (!this.on && !here) { this.host.takeBack(v); this.lent = null; }
      else if (Math.abs(v.pos.x + 1270) > 470 || v.pos.z < -340 || v.pos.z > 700) { v.lent = false; this.lent = null; this.stop(); this.host.stolen(v); }
    }
    if (this.state === 'off') return;
    this.t += dt;
    if (this.state === 'after') {
      if (this.t > 5 && this.t - dt <= 5) this.host.shout('');
      const p = this.host.player();
      this.rivals = this.rivals.filter((r) => {
        if (this.t < 6 || (Math.hypot(r.v.pos.x - p.x, r.v.pos.z - p.z) < 140 && this.t < 60)) return true;
        this.host.scene.remove(r.v.group); r.v.dispose();
        return false;
      });
      if (!this.rivals.length) { this.state = 'off'; this.me = null; return; }
      this.drive(dt);
      return;
    }
    if (this.state === 'load') return;
    const v = this.host.vehicle();
    if (v !== this.me || !v) {
      // thrown off, or out for a look: there is time to get back in
      if (this.state === 'grid' || (this.away += dt) > 20 || !this.me) { this.stop('You left the race.'); return; }
      this.lapT += dt; this.drive(dt);
      this.wallet.panel('Get back in', `${Math.ceil(20 - this.away)} s left`);
      return;
    }
    this.away = 0;
    if (v.health <= 0) { this.stop('Your race is over: it is a wreck.'); return; }
    if (this.state === 'grid') {
      const lit = Math.min(5, Math.floor(this.t / 0.8));
      if (lit > this.count) { this.count = lit; this.circuit.signal(lit); this.host.beep(false); this.host.shout(lit < 5 ? 'Get ready' : 'Wait…'); }
      if (this.t > 4.9) { this.state = 'run'; this.t = 0; this.circuit.signal(-1); this.host.beep(true); this.host.shout('GO!'); }
      this.wallet.panel(this.alone ? 'Time trial' : this.cls!.name, `${this.laps} lap${this.laps > 1 ? 's' : ''}. Off you go when the lights turn green`);
      return;
    }
    if (this.t > 1.4 && this.t - dt <= 1.4) { this.host.shout(''); this.circuit.signal(0); }
    this.lapT += dt;
    // how far round he is: only near where he last was, so no corner can be cut
    const near = nearest(v.pos.x, v.pos.z, this.i, 24), on = near.d < HALF + 14;
    if (on) {
      let step = near.i - this.i;
      if (step > TRACK.n / 2) step -= TRACK.n; else if (step < -TRACK.n / 2) step += TRACK.n;
      const was = Math.floor(this.gone / (TRACK.n * GAP));
      this.gone += step * GAP; this.i = near.i;
      const now = Math.floor(this.gone / (TRACK.n * GAP)), half = this.lapT > 15;
      if (now > was && now > 0 && half) {
        if (!this.best || this.lapT < this.best) this.best = this.lapT;
        const key = `seeColombo.lap.${this.cls!.id}`, old = Number(read(key)) || 0;
        if (!old || this.lapT < old) store(key, this.lapT.toFixed(2));
        this.wallet.toast(`Lap ${now}: ${clock(this.lapT)}${!old || this.lapT < old ? ', your best yet' : ''}`, 4);
        this.lapT = 0;
        if (now >= this.laps) { this.finish(); return; }
      } else if (now === 0 && was < 0) this.lapT = 0;
    }
    this.lost = on ? 0 : this.lost + dt;
    if (this.lost > 25) { this.stop('You left the track. The race goes on without you.'); return; }
    const along = v.speed * (Math.sin(v.heading) * TRACK.dx[this.i] + Math.cos(v.heading) * TRACK.dz[this.i]);
    this.back = along < -4 ? this.back + dt : 0;
    this.drive(dt);
    const lap = Math.max(1, Math.min(this.laps, Math.floor(this.gone / (TRACK.n * GAP)) + 1));
    this.wallet.panel(this.back > 1 ? 'Wrong way' : this.lost > 1 ? 'Back to the track' : this.alone ? `Lap ${lap} of ${this.laps}` : `${nth(this.place)} of ${this.rivals.length + 1} · Lap ${lap} of ${this.laps}`,
      this.lost > 1 ? `${Math.ceil(25 - this.lost)} s left. B puts you back on it` : `This lap ${clock(this.lapT)}${this.best ? ` · Best ${clock(this.best)}` : ''}`);
  }

  /** the others: along the track, slowing for bends, round whoever is in front */
  private drive(dt: number) {
    const n = TRACK.n, L = n * GAP, mine = this.host.vehicle(), c = this.cls!;
    const pm = mine && nearest(mine.pos.x, mine.pos.z), about = [
      ...this.rivals.map((r) => ({ r: r as Rival | null, s: r.s, off: r.off, v: r.v.speed, l: r.v.type.len, w: r.v.type.width })),
      ...(mine && pm && pm.d < HALF + 4 ? [{ r: null, s: pm.i * GAP, off: this.offset(pm.i, mine.pos.x, mine.pos.z), v: mine.speed, l: mine.type.len, w: mine.type.width }] : []),
    ];
    for (const r of this.rivals) {
      const v = r.v, i = Math.floor(r.s / GAP) % n, ahead = (i + 6 + Math.round(v.speed * 0.25)) % n;
      let want = this.fastest[i] * r.skill, room = Infinity;
      if (this.state === 'after' || r.done) want = Math.min(want, 16);
      // towards the inside of the coming bend, and wide out of it
      let to = THREE.MathUtils.clamp(TRACK.k[ahead] * 210, -3.6, 3.6) + Math.sin(this.t * 0.35 + r.nerve) * 0.7;
      for (const o of about) {
        if (o.r === r) continue;
        let gap = o.s - r.s;
        if (gap > L / 2) gap -= L; else if (gap < -L / 2) gap += L;
        const clear = gap - (o.l + v.type.len) / 2, beside = (o.w + v.type.width) / 2 + 0.7;
        if (clear > 8 + v.speed * 0.6 || clear < -(o.l + v.type.len)) continue;
        // past on the side with more room
        if (Math.abs(o.off - to) < beside && (v.speed > o.v - 1 || clear < 1)) { const side = Math.abs(r.off - o.off) > beside * 0.5 ? Math.sign(r.off - o.off) : o.off > 0 ? -1 : 1; to = o.off + side * beside; if (Math.abs(to) > HALF - 1) to = o.off - side * beside; }
        if (clear > -1 && Math.abs(o.off - r.off) < beside - 0.4) { room = Math.min(room, clear); want = Math.min(want, Math.max(0, o.v + (clear - 1.5) * 1.2)); }
      }
      r.to = THREE.MathUtils.clamp(to, -HALF + 1.2, HALF - 1.2);
      v.braking = v.speed > want + 1.5;
      if (v.speed < want) v.speed = Math.min(want, v.speed + v.h.accel * 0.95 * (1 - v.speed / v.h.maxFwd) * dt); else v.speed = Math.max(want, v.speed - (room < 2 ? 24 : c.brake * 1.3) * dt);
      const side = THREE.MathUtils.clamp((r.to - r.off) * 1.4, -1, 1) * Math.min(3.2, v.speed * 0.22);
      r.off += side * dt;
      // on the inside of a bend the way is shorter
      const f = (r.s / GAP) % 1, j = (i + 1) % n, k = TRACK.k[i], go = (v.speed * dt) / Math.max(0.5, 1 - k * r.off);
      r.s = (r.s + go) % L; r.gone += go;
      if (!r.done && r.gone >= this.laps * L) r.done = this.t || 1;
      const x = TRACK.x[i] + (TRACK.x[j] - TRACK.x[i]) * f, z = TRACK.z[i] + (TRACK.z[j] - TRACK.z[i]) * f, dx = TRACK.dx[i] + (TRACK.dx[j] - TRACK.dx[i]) * f, dz = TRACK.dz[i] + (TRACK.dz[j] - TRACK.dz[i]) * f;
      v.pos.set(x - dz * r.off, 0, z + dx * r.off);
      const h = Math.atan2(dx, dz) - Math.atan2(side, Math.max(4, v.speed));
      v.steer = Math.atan(-k * v.h.wheelbase);
      v.lean(dt, -k * v.speed * v.speed);
      v.heading = h;
      v.sync();
    }
  }

  circles(out: Circle[]) { for (const r of this.rivals) { const n = out.length; r.v.circles(out); for (let i = n; i < out.length; i++) { out[i].vx = Math.sin(r.v.heading) * r.v.speed; out[i].vz = Math.cos(r.v.heading) * r.v.speed; } } }
  /** where the others are, for the small map */
  get dots() { return this.rivals.map((r) => ({ x: r.v.pos.x, z: r.v.pos.z })); }
}
