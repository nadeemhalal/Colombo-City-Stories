import * as THREE from 'three';
import type { Input } from './input';
import type { Collision } from '../world/collision';
import { isLand, type LandMask } from '../world/landmask';
import { helicopter, jet, lightPlane, type Airframe } from './aircraftModels';
import { AIRLINES, airliner, commuter, doorOf, dusk, noseOf, type AirlineId, type LinerKind } from './airliners';

// Easy-going flight: Space goes up, C goes down, W and S set the speed, A and D turn. Everything levels
// itself out when you let go. Fly into something hard and it is wrecked.

export type AircraftKind = 'heli' | 'plane' | 'jet' | LinerKind;
/** steered like one of the first three: for the keys, the buttons and the sound */
export const flownLike = (k: AircraftKind) => (k === 'wide' || k === 'narrow' ? 'jet' : k === 'prop' || k === 'commuter' ? 'plane' : k);
const isLiner = (k: AircraftKind): k is LinerKind => k === 'wide' || k === 'narrow' || k === 'prop' || k === 'commuter';
const SPEC = {
  heli: { label: 'helicopter', max: 58, reach: 4.6, foot: 1.1, out: 1.9 },
  plane: { label: 'light plane', max: 66, reach: 4.4, foot: 1.2, out: 1.9, lift: 25, stall: 19, accel: 7, turn: 0.62, climb: 0.42 },
  jet: { label: 'fighter jet', max: 210, reach: 6, foot: 1.4, out: 2.6, lift: 58, stall: 46, accel: 17, turn: 0.5, climb: 0.75 },
  wide: { label: 'long-haul airliner', max: 165, reach: 9, foot: 2.6, out: 9.2, lift: 68, stall: 56, accel: 6, turn: 0.2, climb: 0.26 },
  narrow: { label: 'airliner', max: 160, reach: 8, foot: 2, out: 7.2, lift: 62, stall: 50, accel: 6.6, turn: 0.26, climb: 0.3 },
  prop: { label: 'turboprop', max: 120, reach: 6, foot: 1.6, out: 3.4, lift: 42, stall: 33, accel: 6.6, turn: 0.36, climb: 0.32 },
  commuter: { label: 'ten-seater', max: 86, reach: 5, foot: 1.3, out: 2.4, lift: 30, stall: 23, accel: 6.8, turn: 0.5, climb: 0.38 },
} as const;
const CEILING = { heli: 900, plane: 1500, jet: 3000, wide: 3000, narrow: 3000, prop: 2200, commuter: 1800 };
/** the wheels an airliner stands on, and its engines: [x, z, radius] */
export const SOLID: Record<LinerKind, [number, number, number][]> = {
  wide: [[5.34, 0.9, 0.9], [5.34, -0.9, 0.9], [-5.34, 0.9, 0.9], [-5.34, -0.9, 0.9], [0, 25.3, 0.7], ...[9.6, 8, 6.4].flatMap((z): [number, number, number][] => [[9.37, z, 1.5], [-9.37, z, 1.5]])],
  narrow: [[3.8, 0, 0.85], [-3.8, 0, 0.85], [0, 12.6, 0.5], ...[5.6, 4.2].flatMap((z): [number, number, number][] => [[5.75, z, 1.1], [-5.75, z, 1.1]])],
  prop: [[2.05, 0, 0.5], [-2.05, 0, 0.5], [0, 10.7, 0.4], ...[9, 6, 3, 0, -3, -6].map((z): [number, number, number] => [0, z, 1.35])],
  commuter: [...[4.4, 3, 1.6, 0.2, -1.2, -2.8].map((z): [number, number, number] => [0, z, 0.8]), [1.76, -0.1, 0.35], [-1.76, -0.1, 0.35]],
};

export class Aircraft {
  readonly frame: Airframe;
  readonly group: THREE.Group;
  pos = new THREE.Vector3();
  heading = 0;
  pitch = 0;
  roll = 0;
  /** along the nose (m/s) */
  speed = 0;
  vy = 0;
  throttle = 0;
  spin = 0;
  onGround = true;
  boost = false;
  wreckT = 0;
  /** told to turn back at the edge of the map */
  turningBack = false;
  private vx = 0;
  private vz = 0;
  private home: [number, number, number, number];
  private yawRate = 0;
  private sink = 0;

  constructor(readonly kind: AircraftKind, x: number, y: number, z: number, heading: number, main: number, second: number) {
    this.frame = kind === 'commuter' ? commuter(main, second) : isLiner(kind) ? airliner(kind, (Object.keys(AIRLINES) as AirlineId[])[main]) : (kind === 'heli' ? helicopter : kind === 'plane' ? lightPlane : jet)(main, second);
    this.group = this.frame.group;
    this.group.rotation.order = 'YXZ';
    this.home = [x, y, z, heading];
    this.reset();
  }
  get label() { return SPEC[this.kind].label; }
  get blast() { return { heli: 6.5, plane: 6.5, jet: 9, wide: 26, narrow: 18, prop: 13, commuter: 8 }[this.kind]; }
  get size() { return this.frame.size; }
  get altitude() { return this.pos.y; }
  get groundSpeed() { return this.kind === 'heli' ? Math.hypot(this.vx, this.vz) : Math.abs(this.speed); }
  get canLeave() { return this.onGround && this.groundSpeed < 3; }

  /** it is back in its place */
  onReset: () => void = () => {};

  reset() {
    this.onReset();
    const [x, y, z, h] = this.home;
    this.pos.set(x, y, z); this.heading = h;
    this.pitch = this.roll = this.speed = this.vy = this.vx = this.vz = this.throttle = this.spin = this.wreckT = this.yawRate = this.sink = 0;
    this.onGround = true; this.boost = false;
    this.frame.paint.color.setHex(0xffffff);
    this.sync(0);
  }
  wreck() {
    this.wreckT = 14;
    this.speed = this.vx = this.vz = this.vy = this.throttle = this.spin = 0;
    this.frame.paint.color.setHex(0x1c1a18);
    this.roll = 0.35; this.pitch = 0.12;
    this.sync(0);
  }
  distanceTo(p: THREE.Vector3) {
    if (Math.abs(p.y - this.pos.y) > 1.6) return Infinity;
    const hx = Math.sin(this.heading), hz = Math.cos(this.heading), dx = p.x - this.pos.x, dz = p.z - this.pos.z;
    if (isLiner(this.kind)) {
      // at the foot of the stairs, or by the nose wheel
      const [ox, , oz] = doorOf(this.kind), sx = ox + (this.kind === 'wide' ? 6.2 : this.kind === 'narrow' ? 5 : 1), d = Math.hypot(dx - hx * oz - hz * sx, dz - hz * oz + hx * sx) - 2.6, n = noseOf(this.kind);
      return Math.max(0, Math.min(d, Math.hypot(dx - hx * n * 0.78, dz - hz * n * 0.78) - 2.2));
    }
    const L = this.kind === 'jet' ? 5.5 : 2.2, along = THREE.MathUtils.clamp(dx * hx + dz * hz, -L, L);
    return Math.max(0, Math.hypot(dx - hx * along, dz - hz * along) - 1);
  }
  /** keeps people on foot from walking through the body */
  circles(out: { x: number; z: number; r: number }[], feet: number) {
    if (Math.abs(feet - this.pos.y) > 2) return;
    if (isLiner(this.kind)) {
      const s = Math.sin(this.heading), c = Math.cos(this.heading);
      for (const [x, z, r] of SOLID[this.kind]) out.push({ x: this.pos.x + s * z + c * x, z: this.pos.z + c * z - s * x, r });
      return;
    }
    const hx = Math.sin(this.heading), hz = Math.cos(this.heading), [a, b, r] = this.kind === 'jet' ? [6, -5, 0.95] : this.kind === 'plane' ? [2.1, -0.9, 0.62] : [1.6, -0.9, 0.85];
    for (let i = 0; i <= 5; i++) { const t = a + ((b - a) * i) / 5; out.push({ x: this.pos.x + hx * t, z: this.pos.z + hz * t, r }); }
  }
  /** where to step out: the left side, or the right */
  exits(): [number, number][] {
    const o = SPEC[this.kind].out, lx = Math.cos(this.heading), lz = -Math.sin(this.heading), hx = Math.sin(this.heading), hz = Math.cos(this.heading), f = isLiner(this.kind) ? doorOf(this.kind)[2] : this.kind === 'jet' ? 3.6 : 0.6;
    return [1, -1].map((s) => [this.pos.x + lx * o * s + hx * f, this.pos.z + lz * o * s + hz * f]);
  }

  /** one step of flight; returns how hard it hit something (0 = nothing), or 100 for the water */
  fly(dt: number, input: Input, collision: Collision, mask: LandMask, bounds: { minX: number; maxX: number; minZ: number; maxZ: number }): number {
    const { f, r } = input.axis(), tip = input.tilt?.climb ?? 0, up = input.isDown('Space') ? 1 : Math.max(0, tip), down = input.isDown('KeyC') || input.isDown('ControlLeft') ? 1 : Math.max(0, -tip), was = this.pos.y;
    let turn = -r, hit = 0;
    // past the edge of the map the nose swings back towards the city by itself
    const cx = (bounds.minX + bounds.maxX) / 2, cz = (bounds.minZ + bounds.maxZ) / 2, M = 2200;
    const out = this.pos.x < bounds.minX - M || this.pos.x > bounds.maxX + M || this.pos.z < bounds.minZ - M || this.pos.z > bounds.maxZ + M;
    if (out) this.turningBack = true;
    if (this.turningBack) {
      const d = Math.atan2(cx - this.pos.x, cz - this.pos.z) - this.heading, e = Math.atan2(Math.sin(d), Math.cos(d));
      turn = THREE.MathUtils.clamp(e * 2, -1, 1);
      if (Math.abs(e) < 0.15 && !out) this.turningBack = false;
    }

    if (this.kind === 'heli') {
      this.spin = Math.min(1, this.spin + dt / 2.4);
      const fly = this.spin > 0.8, S = SPEC.heli;
      const hx = Math.sin(this.heading), hz = Math.cos(this.heading);
      const want = this.onGround ? 0 : f > 0 ? S.max * f : f * 14;
      this.throttle = Math.max(f, up);
      const k = 1 - Math.exp(-(f ? 0.55 : 0.8) * dt);
      this.vx += (hx * want - this.vx) * k; this.vz += (hz * want - this.vz) * k;
      this.speed = this.vx * hx + this.vz * hz;
      if (this.onGround) { const g = Math.exp(-5 * dt); this.vx *= g; this.vz *= g; }
      this.yawRate += (turn * (1.25 - Math.min(0.55, Math.abs(this.speed) / 90)) * (this.onGround ? 0 : 1) - this.yawRate) * (1 - Math.exp(-3.5 * dt));
      this.heading += this.yawRate * dt;
      const low = this.pos.y - collision.groundAt(this.pos.x, this.pos.z, this.pos.y);
      // near the ground the descent slows down by itself for a soft landing
      let vv = fly ? up * 13 - down * Math.min(12, 1.6 + Math.max(0, low - 0.5) * 0.9) : 0;
      if (this.pos.y > CEILING.heli) vv = Math.min(vv, 0);
      this.vy += (vv - this.vy) * (1 - Math.exp(-2.2 * dt));
      if (this.onGround && !up) this.vy = Math.min(0, this.vy);
      const acc = f > 0 ? 1 : f < 0 ? -1 : 0;
      this.pitch += ((this.onGround ? 0 : THREE.MathUtils.clamp(this.speed / S.max, -0.3, 1) * 0.2 + acc * 0.12) - this.pitch) * (1 - Math.exp(-2.2 * dt));
      this.roll += ((this.onGround ? 0 : -this.yawRate * (0.12 + Math.abs(this.speed) / 90)) - this.roll) * (1 - Math.exp(-3 * dt));
      this.pos.x += this.vx * dt; this.pos.z += this.vz * dt; this.pos.y += this.vy * dt;
    } else {
      const S = SPEC[this.kind], was0 = isLiner(this.kind) ? collision.groundAt(this.pos.x, this.pos.z, this.pos.y) : 0;
      this.boost = this.kind === 'jet' && (input.isDown('ShiftLeft') || input.isDown('ShiftRight')) && this.throttle > 0.2;
      this.throttle = THREE.MathUtils.clamp(this.throttle + (f > 0 ? 0.7 : f < 0 ? -0.8 : 0) * dt, 0, 1);
      this.spin += ((this.throttle > 0 || !this.onGround ? 0.35 + 0.65 * this.throttle : 0) - this.spin) * (1 - Math.exp(-1.5 * dt));
      const top = S.max * (this.boost ? 1.5 : 1), want = top * (this.onGround ? this.throttle : Math.max(this.throttle, 0.02));
      if (want > this.speed) this.speed = Math.min(want, this.speed + S.accel * (this.boost ? 1.7 : 1) * (0.35 + 0.65 * this.throttle) * (1.15 - this.speed / top) * dt);
      else this.speed = Math.max(this.onGround ? Math.min(this.speed, want) : want, this.speed - (this.onGround ? (f < 0 || this.throttle < 0.02 ? 9 : 4) : 5 + this.speed * 0.03) * dt);
      if (this.onGround && f < 0 && this.throttle <= 0 && this.speed <= 0.2) this.speed = Math.max(-2.5, this.speed - 3 * dt); // push back
      else if (this.onGround && this.speed < 0) this.speed = Math.min(0, this.speed + 5 * dt);
      if (!this.onGround) this.speed -= Math.sin(-this.pitch) * 6 * dt;
      const flying = this.speed > S.lift, v = Math.max(1, Math.abs(this.speed));
      let nose = 0;
      if (this.onGround) nose = up > 0.25 && flying ? 0.24 : 0;
      else nose = up * S.climb - down * S.climb * 0.9;
      // a long hull would scrape its tail along the runway
      if (isLiner(this.kind)) nose = Math.min(nose, (this.kind === 'wide' ? 0.12 : 0.15) + Math.max(0, this.pos.y - was0) * 0.012);
      if (this.pos.y > CEILING[this.kind]) nose = Math.min(nose, 0);
      const slow = Math.max(0, S.stall - this.speed);
      if (!this.onGround && slow > 0) nose = -0.35;
      // close to the ground an airliner's descent is eased off, for a landing its passengers would survive
      if (isLiner(this.kind) && slow < 14) nose = Math.max(nose, -(0.045 + Math.max(0, this.pos.y - was0) * 0.003));
      this.pitch += (-nose - this.pitch) * (1 - Math.exp(-(this.kind === 'jet' ? 2.2 : 1.8) * dt));
      const lean = this.kind === 'jet' ? 1.15 : isLiner(this.kind) && this.kind !== 'commuter' ? 0.55 : 0.8, bank = this.onGround ? 0 : turn * lean * Math.min(1, isLiner(this.kind) ? 0.12 + (this.pos.y - was0) / 40 : 1);
      this.roll += (-bank - this.roll) * (1 - Math.exp(-(isLiner(this.kind) ? 1.5 : 3) * dt));
      this.yawRate = this.onGround ? turn * Math.min(0.9, v * 0.12) / (1 + v * 0.05) * Math.sign(this.speed || 1) : (-this.roll / lean) * S.turn;
      this.heading += this.yawRate * dt;
      this.sink += ((this.onGround ? 0 : slow * 0.7) - this.sink) * (1 - Math.exp(-1.5 * dt));
      const c = Math.cos(this.pitch);
      this.vy = this.speed * Math.sin(-this.pitch) - this.sink;
      if (this.onGround && (!up || !flying)) this.vy = -0.5;
      this.vx = Math.sin(this.heading) * this.speed * c; this.vz = Math.cos(this.heading) * this.speed * c;
      this.pos.x += this.vx * dt; this.pos.z += this.vz * dt; this.pos.y += this.vy * dt;
    }

    // the ground, or a roof
    const g = collision.groundAt(this.pos.x, this.pos.z, Math.max(was, this.pos.y), 0.5);
    if (this.pos.y <= g + 0.02) {
      if (g < 0.5 && !isLand(mask, this.pos.x, this.pos.z)) hit = 100;
      else if (!this.onGround) {
        const flat = this.kind === 'heli' ? this.groundSpeed < 14 : Math.abs(this.roll) < 0.55 && this.speed < SPEC[this.kind].lift * 2.4;
        if (-this.vy > (this.kind === 'heli' ? 9 : 11) || !flat) hit = Math.max(20, -this.vy);
      }
      this.pos.y = g;
      this.onGround = true;
      if (this.vy < 0) this.vy = 0;
    } else if (this.pos.y > g + 0.25) this.onGround = false;

    // walls, trees and the undersides of things
    const q = { x: this.pos.x, z: this.pos.z };
    collision.resolve(q, SPEC[this.kind].foot, this.pos.y + 0.3);
    const moved = Math.hypot(q.x - this.pos.x, q.z - this.pos.z) > 0.01;
    this.sync(dt);
    let touch = moved;
    const v = new THREE.Vector3();
    for (const p of this.frame.probes) {
      v.set(...p).applyMatrix4(this.group.matrix);
      if (v.y > 0.1 && collision.pointBlocked(v.x, v.y, v.z)) { touch = true; break; }
    }
    if (touch) {
      const speed = Math.hypot(this.vx, this.vy, this.vz);
      if (speed > 7) hit = Math.max(hit, speed);
      else {
        // a gentle touch just pushes you off
        this.pos.x = moved ? q.x : this.pos.x - this.vx * dt * 2; this.pos.z = moved ? q.z : this.pos.z - this.vz * dt * 2;
        if (this.vy > 0) { this.pos.y = was; this.vy = 0; }
        this.vx *= -0.3; this.vz *= -0.3; this.speed *= -0.3;
      }
    }
    return hit;
  }

  /** nobody at the controls: rotors run down, a wreck is cleared away in time */
  idle(dt: number) {
    if (this.wreckT > 0 && (this.wreckT -= dt) <= 0) { this.reset(); return; }
    if (this.spin > 0) { this.spin = Math.max(0, this.spin - dt / 5); this.sync(dt); }
    this.boost = false;
  }

  sync(dt: number) {
    const g = this.group, f = this.frame;
    g.position.copy(this.pos);
    g.position.y += this.pos.y > 1 ? 0.06 : 0.07; // the paving and pads lie a little above the ground
    g.rotation.set(this.pitch, this.heading, this.roll);
    g.updateMatrix();
    for (const s of f.spinners) s.o.rotation[s.axis] += this.spin * s.k * 24 * dt;
    const blur = this.spin > 0.55;
    f.discs.forEach((d) => { d.visible = blur; });
    if (f.glare) f.glare.visible = this.spin > 0.25 && dusk > 0.25;
    if (f.gear) f.gear.visible = this.onGround || this.pos.y < 70;
    if (f.strobes) { const t = (performance.now() / 1000) % 1.2; f.strobes.forEach((s, i) => { s.visible = this.spin > 0.05 && (i < 2 ? t < 0.07 || (t > 0.16 && t < 0.22) : t > 0.6 && t < 0.72); }); }
    if (f.flame) {
      const k = this.boost ? 1 : this.throttle > 0.75 ? 0.25 : 0.001, t = f.flame.scale.z + (k - f.flame.scale.z) * Math.min(1, dt * 8);
      f.flame.scale.set(Math.max(0.001, Math.min(1, t * 1.4)), Math.max(0.001, Math.min(1, t * 1.4)), Math.max(0.001, t * (0.9 + 0.2 * Math.random())));
    }
  }
}
