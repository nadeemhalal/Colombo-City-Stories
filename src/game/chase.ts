import type { Vehicle } from '../player/vehicle';
import type { Collision } from '../world/collision';
import { isLand, type LandMask } from '../world/landmask';
import type { Circle, Traffic } from '../traffic/traffic';

/** whoever is being driven at: him, or the vehicle he is in */
export interface Quarry { x: number; y: number; z: number; vx: number; vz: number; vehicle: Vehicle | null }
export interface World {
  collision: Collision; mask: LandMask; traffic: Traffic;
  /** the way by road, as x, z pairs */
  way(x: number, z: number, tx: number, tz: number): number[] | null;
  /** every other vehicle standing or driven about */
  parked: Vehicle[];
  /** can the player see this spot? */
  seen(x: number, z: number): boolean;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** headings tried when the straight way is blocked */
const FEEL = [0, 0.18, -0.18, 0.4, -0.4, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4];

/**
 * Somebody at the wheel who drives where they like instead of along a lane: police after him, or a driver he has
 * run into and who wants to run into him. Uses the same vehicle and the same physics as the player.
 */
export class Chaser {
  /** hunt: at him; go: to (tx, tz) and stop there; leave: off, until nobody sees them any more; hold: stand still */
  mode: 'hunt' | 'go' | 'leave' | 'hold' = 'hunt';
  tx = 0; tz = 0;
  /** metres to stop short of him while he is on foot (0: they don't) */
  short = 8;
  /** seconds in this mode, and seconds since it last got anywhere */
  t = 0; stuckT = 0;
  /** nobody can use it any more */
  done = false;
  /** how hard it last hit him */
  hit = 0;
  /** the hurry they are in, on top of his own speed (m/s) */
  eager = 7;
  /** gets in front of him and slows down, instead of into him from behind */
  block = false;
  /** pulled up to go faster than the car does by itself (m/s²) */
  push = 0;
  private path: number[] | null = null;
  private i = 0;
  private pathT = 0; private lookT = 0; private backT = 0; private backR = 1;
  private off = 0; private room = 20;
  private direct = false;
  private f = 0; private r = 0; private braking = false;
  private hands = { axis: () => ({ f: this.f, r: this.r }), isDown: (k: string) => k === 'Space' && this.braking };

  constructor(public v: Vehicle) { v.manned = true; }
  set(mode: Chaser['mode'], x = this.tx, z = this.tz) { if (mode !== this.mode) { this.t = 0; this.pathT = 0; this.path = null; } this.mode = mode; this.tx = x; this.tz = z; }
  /** the driver is out of it */
  release() { this.done = true; this.v.manned = false; this.v.speed = 0; }

  private clearLine(w: World, x: number, z: number, tx: number, tz: number) {
    const d = Math.hypot(tx - x, tz - z);
    for (let s = 3; s < d - 2; s += 2.4) { const px = x + ((tx - x) * s) / d, pz = z + ((tz - z) * s) / d; if (w.collision.pointBlocked(px, 0.8, pz) || !isLand(w.mask, px, pz)) return false; }
    return true;
  }
  /** metres free ahead in a direction */
  private feel(w: World, h: number, far: number, solid: Circle[]) {
    const sx = Math.sin(h), sz = Math.cos(h), { x, z, y } = this.v.pos, start = this.v.h.half, wide = this.v.h.r + 0.25;
    let free = far;
    for (const c of solid) {
      const dx = c.x - x, dz = c.z - z, a = dx * sx + dz * sz;
      if (a < start || a > start + free + c.r) continue;
      if (Math.abs(dx * sz - dz * sx) < c.r + wide) free = Math.min(free, Math.max(0, a - start - c.r - this.v.h.r));
    }
    for (let s = start + this.v.h.r + 0.4; s < start + free; s += 1.7) for (const k of [-wide, 0, wide]) {
      const px = x + sx * s + sz * k, pz = z + sz * s - sx * k;
      if (w.collision.pointBlocked(px, y + 0.6, pz) || (y < 1 && !isLand(w.mask, px, pz))) return s - start - this.v.h.r;
    }
    return free;
  }

  update(dt: number, w: World, q: Quarry, others: Circle[]) {
    const v = this.v, p = v.pos;
    this.t += dt; this.hit = 0;
    if (this.mode === 'hold' || dt <= 0) { this.f = this.r = 0; this.braking = true; if (dt > 0) v.drive(dt, this.hands, w.collision, w.mask, []); return; }
    const hunt = this.mode === 'hunt', gx = hunt ? q.x : this.tx, gz = hunt ? q.z : this.tz, d = Math.hypot(gx - p.x, gz - p.z);
    const mine: Circle[] = [];
    for (const c of others) if (Math.abs(c.x - p.x) < 30 && Math.abs(c.z - p.z) < 30 && Math.abs((c.y ?? 0) - p.y) < 2.5) mine.push(c);

    // the way there: straight at it when nothing stands between, else by road
    if ((this.pathT -= dt) <= 0) {
      this.pathT = 1.3;
      this.direct = d < (hunt ? 60 : 25) && Math.abs(q.y - p.y) < 2 && this.clearLine(w, p.x, p.z, gx, gz);
      const end = this.path && this.path.length > 3 ? Math.hypot(this.path[this.path.length - 2] - gx, this.path[this.path.length - 1] - gz) : 1e9;
      if (!this.direct && (end > 14 || !this.path)) { this.path = w.way(p.x, p.z, gx, gz); this.i = 0; }
      if (this.direct) this.path = null;
    }
    let ax = gx, az = gz, lead = 8 + v.speed * 0.55;
    if (!this.direct && this.path && this.path.length > 3) {
      const P = this.path, n = P.length / 2;
      // on past every point it has come by
      while (this.i < n - 2) {
        const x0 = P[this.i * 2], z0 = P[this.i * 2 + 1], x1 = P[this.i * 2 + 2], z1 = P[this.i * 2 + 3], l = Math.hypot(x1 - x0, z1 - z0) || 1;
        if (((p.x - x0) * (x1 - x0) + (p.z - z0) * (z1 - z0)) / l >= l - 1) this.i++; else break;
      }
      let k = this.i, x = p.x, z = p.z;
      for (; k + 1 < n; k++) {
        const x1 = P[k * 2 + 2], z1 = P[k * 2 + 3], l = Math.hypot(x1 - x, z1 - z);
        if (l >= lead) { x += ((x1 - x) * lead) / l; z += ((z1 - z) * lead) / l; break; }
        lead -= l; x = x1; z = z1;
      }
      // on the left of the road
      const j = Math.min(k, n - 2), ex = P[j * 2 + 2] - P[j * 2], ez = P[j * 2 + 3] - P[j * 2 + 1], el = Math.hypot(ex, ez) || 1;
      ax = x + (ez / el) * 1.5; az = z - (ex / el) * 1.5;
    } else if (hunt && q.vehicle) {
      const qs = Math.hypot(q.vx, q.vz), lead = this.block && qs > 4 ? 1 : 0;
      ax += q.vx * 0.45 + (lead ? (q.vx / qs) * 11 : 0); az += q.vz * 0.45 + (lead ? (q.vz / qs) * 11 : 0);
    }

    let want = Math.atan2(ax - p.x, az - p.z);
    if ((this.lookT -= dt) <= 0) {
      this.lookT = 0.09;
      const far = Math.min(24, 7 + Math.abs(v.speed) * 1.1);
      let best = -1e9;
      for (const o of FEEL) {
        const free = this.feel(w, want + o, Math.min(far, Math.max(5, d - 2)), mine), score = Math.min(free, far) - Math.abs(o) * 6 - Math.abs(o - this.off) * 0.8;
        if (score > best) { best = score; this.off = o; this.room = free; }
        if (!o && free >= far - 0.1) break;
      }
    }
    want += this.off;
    const dh = wrap(want - v.heading), qs = Math.hypot(q.vx, q.vz);
    let sp = v.h.maxFwd * (1 - Math.min(0.8, Math.abs(dh) * 0.95));
    sp = Math.min(sp, Math.sqrt(2 * 7 * Math.max(0.3, this.room - 0.6)) + 1.2);
    if (hunt && d < 40) {
      if (q.vehicle) {
        sp = Math.min(sp, qs + this.eager);
        // in front of him already: on the brakes
        const on = qs > 4 ? ((p.x - q.x) * q.vx + (p.z - q.z) * q.vz) / qs : 0;
        if (this.block && on > 6 && on < 26 && Math.abs(((p.x - q.x) * q.vz - (p.z - q.z) * q.vx) / (qs || 1)) < 5) sp = Math.min(sp, qs * 0.45);
      }
      else if (this.short) sp = Math.min(sp, Math.sqrt(2 * 5.5 * Math.max(0, d - this.short)));
    }
    if (this.mode === 'go') sp = Math.min(sp, Math.sqrt(2 * 4 * Math.max(0, d - 2)));
    if (this.mode === 'leave') sp = Math.min(sp, 13);

    if (this.backT > 0) {
      this.backT -= dt;
      this.f = -1; this.r = this.backR; this.braking = false;
    } else {
      // (steering right turns the heading down)
      this.r = Math.max(-1, Math.min(1, -dh * 1.9));
      this.f = sp > v.speed + 0.4 ? 1 : sp < v.speed - 1.6 ? -1 : 0;
      if (v.speed < 0.6 && this.f < 0) this.f = 0;
      this.braking = sp < 0.8 && v.speed < 4;
      if (sp > 2 && Math.abs(v.speed) < 0.9) this.stuckT += dt; else this.stuckT = Math.max(0, this.stuckT - dt * 0.7);
      if (this.stuckT > 1 && this.stuckT % 1.6 > 1) { this.backT = 0.9 + Math.random() * 0.7; this.backR = Math.sign(dh || 1); this.stuckT += 0.7; }
      if (Math.abs(dh) > 2.1 && Math.abs(v.speed) < 3 && this.room < 8) { this.backT = 1; this.backR = Math.sign(dh); }
    }

    // what it runs into: traffic is shoved aside, he is pushed along
    const hx = Math.sin(v.heading), hz = Math.cos(v.heading), s = v.speed;
    if (Math.abs(s) > 2) {
      const reach = (v.h.half + v.h.r * 0.5) * Math.sign(s), ram = w.traffic.ram(p.x + hx * reach, p.z + hz * reach, v.h.r * 1.05, hx * s, hz * s, v.mass, p.y, false);
      if (ram.impact > 0) v.speed *= 1 - ram.loss * 0.6;
    }
    const solid = mine;
    if (q.vehicle && Math.abs(q.y - p.y) < 2) q.vehicle.circles(solid);
    const near = q.vehicle && Math.hypot(q.x - p.x, q.z - p.z) < v.reach + q.vehicle.reach + 0.6;
    const bang = v.drive(dt, this.hands, w.collision, w.mask, solid, w.traffic.around(p.x, p.z, 16));
    if (this.push && this.f > 0 && v.speed > 6 && v.speed < v.h.maxFwd + 4) v.speed += this.push * dt;
    if (near && bang > 1.5) this.hit = Math.max(0, bang);
    if (bang > 7 && !near) v.hurt(bang * 0.6, v.hit.x, v.hit.z);
    if (v.dead) this.done = true;
  }
}

/** a vehicle with somebody at the wheel running into someone standing at (x, z) */
export function struckBy(list: Chaser[], x: number, z: number, r: number, y = 0): { vx: number; vz: number; speed: number } | null {
  for (const { v } of list) {
    const s = Math.abs(v.speed);
    if (s < 4.5 || Math.abs(v.pos.y - y) > 2.5 || v.distanceTo(x, z) > r + 0.12) continue;
    const vx = Math.sin(v.heading) * v.speed, vz = Math.cos(v.heading) * v.speed;
    if ((x - v.pos.x) * vx + (z - v.pos.z) * vz > 0) return { vx, vz, speed: s };
  }
  return null;
}
