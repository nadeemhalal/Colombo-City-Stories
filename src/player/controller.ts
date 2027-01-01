import * as THREE from 'three';
import type { Input } from './input';
import type { Collision } from '../world/collision';
import { isLand, type LandMask } from '../world/landmask';
import type { Box, Circle } from '../traffic/traffic';

export const SPEED = { crouch: 1.7, walk: 1.5, jog: 3.6, sprint: 6.5 };
const SWIM = { easy: 1.7, fast: 2.9 };
const GRAVITY = 20;
const JUMP_V = 6.4; // ~1 m jump
const RADIUS = 0.32;
const STEP = 0.3; // kerbs and stairs up to this height are walked up
const MANTLE = 1.8; // walls up to this height can be got over. Nobody climbs the front of a house
const VEHICLE = 3.6; // onto the roof of a bus: a jump, and up
const BANK = 4; // out of the water, up a quay
const STILL = -0.4; // the level of the water without its waves
const CHEST = 1.2; // no wave comes higher up him than this: it lifts him off his feet
const WADE = 1.02; // water up to the waist is walked through

/** getting up onto something: which way it is, how far along he is (0..1), how high it is from where he stood, and from
 *  where he is now: how far up and how far ahead its edge is. far: metres to where he will stand; box: that place on a vehicle */
export interface Climb { x: number; z: number; k: number; rise: number; lift: number; ahead: number; far: number; top: number; y0: number; from: { x: number; z: number }; box: { a: number; c: number; x: number; z: number } | null }
const ease = (x: number) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };

/** the roof under a place on a vehicle: bonnets and boots are lower than the cabin */
const roofAt = (b: Box, x: number, z: number, margin = 0): number => {
  if (!b.h) return -Infinity;
  const dx = x - b.x, dz = z - b.z, along = dx * b.hx + dz * b.hz, side = Math.abs(dx * b.hz - dz * b.hx);
  if (Math.abs(along) > b.l + margin || side > b.w + margin) return -Infinity;
  const k = along / b.l, low = b.h < 1.62 && b.l > 1.6;
  return (b.y ?? 0) + (low && k > 0.48 ? b.h * 0.64 : low && k < -0.74 ? b.h * 0.72 : b.h);
};

export class PlayerController {
  pos = new THREE.Vector3();
  vel = new THREE.Vector2(); // horizontal velocity (x, z)
  velY = 0;
  onGround = true;
  facing = 0; // radians, 0 = +z
  sprinting = false;
  /** heavy men run slower */
  pace = 1;
  /** speed of the last landing (m/s), until someone reads it and sets it back to 0 */
  landed = 0;
  /** roofs of the vehicles close by (set by main each frame) */
  roofs: Box[] = [];
  /** how much higher than his feet he may climb at a place */
  climbs: (x: number, z: number) => number = () => Infinity;
  /** getting up onto something */
  climb: Climb | null = null;
  /** how high he last stood */
  private stood = 0;
  /** something in front of him that Space would take him up */
  canClimb = false;
  crouching = false;
  /** standing in water, metres deep */
  wading = 0;
  /** afloat, on the surface */
  swimming = false;
  /** how high the water stands at a place (set by main) */
  water: (x: number, z: number) => number = () => -0.4;
  /** the edge of the sea */
  /** keeps him on the map */
  keepIn: (p: { x: number; z: number }) => void = () => {};
  /** hit the water at this speed (m/s), until someone reads it and sets it back to 0 */
  splash = 0;
  /** metres under the surface, 0 afloat on it */
  depth = 0;
  /** breath left, 1 to 0 */
  air = 1;
  /** how deep the water is at a place (set by main) */
  bed: (x: number, z: number) => number = () => 0;
  /** up (+) or down (-) through the water, m/s */
  rise = 0;
  private bob = 0;
  private jumpBuffer = 0;
  private coyote = 0;

  constructor(private collision: Collision, private mask: LandMask) {}

  teleport(x: number, z: number, y = 0) {
    this.pos.set(x, y, z);
    this.vel.set(0, 0);
    this.velY = this.landed = 0;
    // wherever he comes to, he stands there, even if he left in the middle of a fall
    this.onGround = true; this.stood = y;
    this.swimming = this.crouching = this.canClimb = false;
    this.climb = null;
    this.wading = 0;
    this.depth = this.rise = 0;
    this.air = 1;
  }

  /** the vehicle roof he is on, or would be on at this height */
  private roof(x: number, z: number, feet: number, margin = 0): { h: number; b: Box } | null {
    let best: { h: number; b: Box } | null = null;
    for (const b of this.roofs) { const h = roofAt(b, x, z, margin); if (h > -Infinity && h <= feet && (!best || h > best.h)) best = { h, b }; }
    return best;
  }

  /** what he would get up onto if he went that way (nx, nz), or null: too high, no room up there, or nothing to stand on */
  private step(nx: number, nz: number, ledge: number, car: boolean): Climb | null {
    const p = this.pos;
    if (car) {
      // the vehicle right in front of him
      let best: Climb | null = null, bd = Infinity;
      for (const b of this.roofs) {
        const dx = p.x + nx * 0.6 - b.x, dz = p.z + nz * 0.6 - b.z, along = dx * b.hx + dz * b.hz, side = dx * b.hz - dz * b.hx;
        const d = Math.max(Math.abs(along) - b.l, Math.abs(side) - b.w);
        if (!b.h || b.w < 0.5 || d > 0.7 || d >= bd) continue;
        // well in from the edge, where both feet have room
        const inL = Math.max(0, b.l - 0.4), inW = Math.max(0, b.w - 0.4), a = Math.max(-inL, Math.min(inL, along)), c = Math.max(-inW, Math.min(inW, side));
        const x = b.x + b.hx * a + b.hz * c, z = b.z + b.hz * a - b.hx * c, top = roofAt(b, x, z), far = Math.hypot(x - p.x, z - p.z);
        if (top - p.y < 0.25 || top - p.y > VEHICLE || far < 0.2 || far > 1.9) continue;
        bd = d; best = { x: (x - p.x) / far, z: (z - p.z) / far, k: 0, rise: top - p.y, lift: top - p.y, ahead: Math.max(0.2, far - 0.4), far, top, y0: p.y, from: { x: p.x, z: p.z }, box: { a, c, x: b.x, z: b.z } };
      }
      return best;
    }
    // a wall: no higher than he can put his hands on, from where he last stood (out of the water, as high as a sea wall)
    const most = this.swimming ? BANK : MANTLE;
    if (ledge > most || p.y + ledge - Math.min(p.y, this.stood) > most + (this.swimming ? 0 : 0.05)) return null;
    const far = RADIUS + 0.37, top = p.y + ledge;
    // (not where something taller stands on it)
    if (!this.swimming) for (const h of [0.02, 1.1]) if (this.collision.resolve({ x: p.x + nx * far, z: p.z + nz * far }, RADIUS * 0.7, top + h).blockedBy < Infinity) return null;
    return { x: nx, z: nz, k: 0, rise: ledge, lift: ledge, ahead: RADIUS + 0.02, far, top, y0: p.y, from: { x: p.x, z: p.z }, box: null };
  }

  /** one frame of getting up onto something: hands on the edge, push up, a foot on top, and standing */
  private goUp(dt: number) {
    const c = this.climb!, p = this.pos;
    this.vel.set(0, 0); this.velY = 0; this.onGround = false; this.sprinting = false;
    if (c.box) {
      // it may be driving off: he goes with it
      let b: Box | null = null, bd = 3;
      for (const r of this.roofs) { const d = Math.hypot(r.x - c.box.x, r.z - c.box.z); if (d < bd) { bd = d; b = r; } }
      if (!b) { this.climb = null; return; }
      const mx = b.x - c.box.x, mz = b.z - c.box.z;
      c.from.x += mx; c.from.z += mz; c.box.x = b.x; c.box.z = b.z;
      const x = b.x + b.hx * c.box.a + b.hz * c.box.c, z = b.z + b.hz * c.box.a - b.hx * c.box.c, far = Math.hypot(x - c.from.x, z - c.from.z) || 1;
      c.x = (x - c.from.x) / far; c.z = (z - c.from.z) / far; c.far = far;
    }
    const want = Math.atan2(c.x, c.z) - this.facing;
    this.facing += Math.atan2(Math.sin(want), Math.cos(want)) * (1 - Math.exp(-18 * dt));
    c.k = Math.min(1, c.k + dt / (0.55 + 0.27 * c.rise));
    const k = c.k, hang = Math.max(c.y0, c.top - 1.95), press = Math.max(hang, c.top - 0.8);
    p.y = c.y0 + (hang - c.y0) * ease(k / 0.24) + (press - hang) * ease((k - 0.24) / 0.34) + (c.top - press) * ease((k - 0.54) / 0.28);
    const on = c.far * ease((k - 0.56) / 0.4);
    p.x = c.from.x + c.x * on; p.z = c.from.z + c.z * on;
    c.lift = c.top - p.y; c.ahead = Math.max(0.2, c.far - (c.box ? 0.4 : 0.35)) - on;
    if (k >= 1) { this.climb = null; this.onGround = true; this.stood = p.y; }
  }

  /** C goes down, Space comes up; out of breath you rise by yourself */
  private dive(dt: number, input: Input) {
    const deepest = Math.max(0, this.bed(this.pos.x, this.pos.z) - 0.65), was = this.depth;
    const want = this.air <= 0 || input.isDown('Space') ? 2.1 : input.isDown('KeyC') && this.air > 0.06 ? -1.8 : was > 0 && was < 0.7 ? 0.8 : 0;
    this.rise += (want - this.rise) * (1 - Math.exp(-4 * dt));
    this.depth = Math.min(deepest, Math.max(0, was - this.rise * dt));
    if (this.depth <= 0 || this.depth >= deepest) this.rise = this.depth <= 0 ? Math.min(0, this.rise) : Math.max(0, this.rise);
    if ((was < 0.35) !== (this.depth < 0.35)) this.splash = 1.5;
    this.air = this.depth > 0.35 ? Math.max(0, this.air - dt / 45) : Math.min(1, this.air + dt / 4);
  }

  /** open water here: no land, and no roof or deck standing in it that the feet are on */
  private overWater(): boolean {
    const p = this.pos;
    return !isLand(this.mask, p.x, p.z) && this.collision.groundAt(p.x, p.z, Math.max(p.y, 0)) < 0.3 && !this.collision.spaceAt(p.x, Math.max(p.y, 0) + 0.3, p.z);
  }

  /** obstacles: moving things (vehicles) to keep out of, as circles */
  update(dt: number, input: Input, camYaw: number, obstacles: Circle[] = []) {
    const { f, r } = input.axis();
    // camera forward on the ground plane and its right vector
    const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);
    const rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
    let wx = fx * f + rx * r, wz = fz * f + rz * r;
    const wl = Math.hypot(wx, wz);
    if (wl > 0) { wx /= wl; wz /= wl; }

    // running is the usual pace; Shift walks (or swims gently), and so does a light push on the thumb stick
    const walk = this.swimming ? input.gentle : input.walking;
    if (this.climb) { this.canClimb = false; this.goUp(dt); return; }
    if (this.onGround) this.stood = this.pos.y;
    if (this.swimming || !this.onGround) this.crouching = false;
    else if (input.wasPressed('KeyC')) this.crouching = !this.crouching;
    else if (this.crouching && input.wasPressed('Space')) { this.crouching = false; this.jumpBuffer = -1; }
    this.sprinting = wl > 0 && !walk && !this.crouching && this.wading < 0.45;
    // the deeper he stands in it, the slower
    const target = (wl === 0 ? 0 : this.swimming ? (walk ? SWIM.easy : SWIM.fast) * this.pace : this.crouching ? SPEED.crouch : walk ? SPEED.walk : SPEED.sprint * this.pace) * (this.swimming ? 1 : 1 - 0.72 * Math.min(1, this.wading / WADE));

    const accel = this.swimming ? 2.2 : this.onGround ? 12 : 2.5;
    const k = 1 - Math.exp(-accel * dt);
    this.vel.x += (wx * target - this.vel.x) * k;
    this.vel.y += (wz * target - this.vel.y) * k;

    const speed = this.vel.length();
    if (speed > 0.3) {
      const want = Math.atan2(this.vel.x, this.vel.y);
      let d = want - this.facing;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.facing += d * (1 - Math.exp(-(this.swimming ? 4 : 14) * dt));
    }

    // jump with a small input buffer and coyote time
    if (input.wasPressed('Space') && this.jumpBuffer > -1) this.jumpBuffer = 0.15;
    if (this.jumpBuffer <= -1 && !input.isDown('Space')) this.jumpBuffer = 0;
    // (-1 is for "let go of it first": waiting must not run down to that)
    if (this.jumpBuffer > -1) this.jumpBuffer = Math.max(-0.5, this.jumpBuffer - dt);
    this.coyote = this.onGround ? 0.1 : this.coyote - dt;
    if (this.jumpBuffer > 0 && this.coyote > 0 && !this.swimming) {
      this.velY = JUMP_V * (1 - 0.5 * Math.min(1, this.wading / WADE));
      this.onGround = false;
      this.coyote = 0;
      this.jumpBuffer = 0;
    }

    // horizontal move in sub-steps
    const dist = speed * dt;
    const steps = Math.max(1, Math.ceil(dist / 0.2));
    let blockedBy = Infinity, wallX = 0, wallZ = 0, car = false;
    // on top of something that is driving off: it takes him along
    const under = this.onGround ? this.roof(this.pos.x, this.pos.z, this.pos.y + 0.1) : null;
    if (under?.b.v && Math.abs(under.h - this.pos.y) < 0.12) { this.pos.x += under.b.hx * under.b.v * dt; this.pos.z += under.b.hz * under.b.v * dt; }
    for (let i = 0; i < steps; i++) {
      const ox = this.pos.x, oz = this.pos.z;
      const nx = this.pos.x + (this.vel.x * dt) / steps;
      const nz = this.pos.z + (this.vel.y * dt) / steps;
      this.pos.x = nx; this.pos.z = nz;
      this.keepIn(this.pos);
      const tx = this.pos.x, tz = this.pos.z;
      // on foot, kerbs and stairs are stepped up without a jump
      const res = this.collision.resolve(this.pos, RADIUS, this.pos.y + (this.onGround && !this.swimming ? STEP : 0));
      blockedBy = Math.min(blockedBy, res.blockedBy);
      if (res.blockedBy < Infinity) { wallX = tx - this.pos.x; wallZ = tz - this.pos.z; }
      // deep enough, one swims under the boats
      if (this.depth < 3) {
        for (const o of obstacles) {
          const dx = this.pos.x - o.x, dz = this.pos.z - o.z, d = Math.hypot(dx, dz), min = RADIUS + o.r;
          if (d >= min || d <= 1e-4) continue;
          // up on its roof he is not in its way
          const top = this.roofs.length ? Math.max(...this.roofs.map((b) => roofAt(b, o.x, o.z))) : -Infinity;
          if (top > -Infinity && this.pos.y > top - 0.55) continue;
          if (top > this.pos.y + STEP && (top < blockedBy || blockedBy === Infinity)) { blockedBy = top; wallX = o.x - this.pos.x; wallZ = o.z - this.pos.z; car = true; }
          { this.pos.x = o.x + (dx / d) * min; this.pos.z = o.z + (dz / d) * min; }
        }
      }
      // under water the foot of a pier or a sea wall is solid
      const lead = this.depth > 1 ? 1 : 0; // stretched out, the head is well ahead
      if (this.depth > 0.5 && (!this.overWater() || isLand(this.mask, this.pos.x + Math.sin(this.facing) * lead, this.pos.z + Math.cos(this.facing) * lead))) { this.pos.x = ox; this.pos.z = oz; this.vel.multiplyScalar(0.5); }
    }

    // a low wall or a vehicle in the way: Space while pushing at it takes him up
    const ledge = blockedBy - this.pos.y, wall = Math.hypot(wallX, wallZ), indoors = !!this.collision.spaceAt(this.pos.x, this.pos.y + 0.3, this.pos.z);
    const facingIt = wl > 0 && wall > 1e-5 && (wx * wallX + wz * wallZ) / wall > 0.35 && ledge > 0.3 && ledge < (this.climbs(this.pos.x + (wallX / wall) * 0.6, this.pos.z + (wallZ / wall) * 0.6));
    if (wl > 0 && wall > 1e-5 && ledge > 0.3 && !facingIt && input.isDown('Space')) {
      // a statue on the wall here: along it to where there is room to come up beside it
      const nx = wallX / wall, nz = wallZ / wall;
      for (const k of [0.5, -0.5, 1, -1]) if (this.climbs(this.pos.x + nx * 0.6 + nz * k, this.pos.z + nz * 0.6 - nx * k) > ledge) { const s = Math.sign(k) * dt * 1.6; this.pos.x += nz * s; this.pos.z -= nx * s; break; }
    }
    const up = facingIt && this.depth < 0.5 && !(indoors && ledge > MANTLE) ? this.step(wallX / wall, wallZ / wall, ledge, car) : null;
    this.canClimb = !!up;
    if (up && (input.isDown('Space') || (!this.onGround && ledge < MANTLE && !this.swimming))) {
      this.climb = up; this.velY = 0;
      this.swimming = this.crouching = this.canClimb = false;
      this.depth = this.rise = this.wading = 0; this.air = 1; this.jumpBuffer = 0;
      return;
    }

    // in the water: float, rising and falling a little with it
    const wet = this.overWater(), floor = wet ? STILL - this.bed(this.pos.x, this.pos.z) : 0;
    // he starts to swim when it is over his waist, and stands up again when he can
    if (wet && this.bed(this.pos.x, this.pos.z) > (this.swimming ? WADE - 0.12 : WADE)) {
      this.wading = 0;
      const top = this.water(this.pos.x, this.pos.z);
      if (this.swimming || this.pos.y <= top) {
        if (!this.swimming) { this.splash = Math.max(1, -this.velY); this.bob = Math.max(-1.1, this.velY * 0.09); this.vel.multiplyScalar(0.5); }
        this.swimming = this.onGround = true;
        this.bob *= Math.exp(-2.6 * dt);
        this.velY = 0;
        this.dive(dt, input);
        this.pos.y = top - this.depth + (this.bob + 0.05 * Math.sin(performance.now() / 620)) * Math.max(0, 1 - this.depth);
        return;
      }
    } else if (this.swimming) {
      // feet find the ground
      this.swimming = false;
      this.depth = this.rise = 0;
      this.air = 1;
      this.velY = 0;
    }
    this.wading = wet && this.pos.y < Math.max(floor, this.water(this.pos.x, this.pos.z) - CHEST) + 0.4 ? Math.max(0, this.bed(this.pos.x, this.pos.z)) : 0;

    // vertical
    this.velY -= GRAVITY * dt;
    this.pos.y += this.velY * dt;
    const roof = this.roof(this.pos.x, this.pos.z, this.pos.y - this.velY * dt + 0.35, 0.12);
    const ground = Math.max(wet ? (this.bed(this.pos.x, this.pos.z) > WADE ? -50 : this.wading > 0.2 ? Math.max(floor, this.water(this.pos.x, this.pos.z) - CHEST) : floor) : this.collision.groundAt(this.pos.x, this.pos.z, Math.max(this.pos.y, 0)), roof ? roof.h : -Infinity);
    // keep to the floor walking down stairs or an escalator, or off a kerb instead of hopping
    const stick = this.onGround && this.velY <= 0 && this.pos.y - ground < 0.3;
    if (this.pos.y <= ground || stick) {
      if (!this.onGround) { if (this.wading > 0.3) this.splash = Math.max(1, -this.velY); else this.landed = -this.velY; }
      // out of the water, he comes up the bank rather than popping up
      this.pos.y = ground - this.pos.y > 0.12 && this.pos.y < 0 ? Math.min(ground, this.pos.y + dt * 3.2) : ground;
      this.velY = 0;
      this.onGround = true;
    } else if (this.pos.y - ground > 0.05) {
      this.onGround = false;
    }
    if (this.pos.y < -50) this.pos.y = 0;
  }
}
