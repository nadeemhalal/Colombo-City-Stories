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
const MANTLE = 1.8; // ledges up to this height are gone over at once, anything higher hand over hand
const WADE = 1.02; // water up to the waist is walked through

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
  /** going up something: which way it is, metres gone, and over the edge at the top (0..1) */
  climb: { x: number; z: number; h: number; over: number; moving: boolean; box: boolean } | null = null;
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
    this.velY = 0;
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

  /** one frame of climbing: up while pushing at it (or holding Space), down when pulling away */
  private goUp(dt: number, input: Input, wx: number, wz: number, pushing: boolean) {
    const c = this.climb!, p = this.pos, into = wx * c.x + wz * c.z;
    this.vel.set(0, 0); this.velY = 0; this.onGround = false; this.sprinting = false;
    const want = Math.atan2(c.x, c.z) - this.facing;
    this.facing += Math.atan2(Math.sin(want), Math.cos(want)) * (1 - Math.exp(-16 * dt));
    if (c.over > 0) {
      // over the edge and onto his feet
      c.over += dt / 0.34;
      p.x += c.x * dt * 1.75; p.z += c.z * dt * 1.75;
      if (c.over >= 1) { this.climb = null; this.onGround = true; }
      return;
    }
    if ((pushing && into < -0.45) || input.isDown('KeyC')) { this.climb = null; p.x -= c.x * 0.12; p.z -= c.z * 0.12; return; }
    const up = input.isDown('Space') || (pushing && into > 0.3);
    // sideways along the wall
    const along = pushing ? wx * c.z - wz * c.x : 0, q = { x: p.x + c.z * along * dt * 1.1, z: p.z - c.x * along * dt * 1.1 };
    if (Math.abs(along) > 0.3) { this.collision.resolve(q, RADIUS, p.y); p.x = q.x; p.z = q.z; }
    // is it still there, and how high does it go?
    let top = Infinity;
    if (c.box) { const b = this.roofs.map((r) => roofAt(r, p.x + c.x * 0.55, p.z + c.z * 0.55, 0.1)); top = Math.max(-1, ...b); }
    else { const t = { x: p.x + c.x * 0.2, z: p.z + c.z * 0.2 }; top = this.collision.resolve(t, RADIUS, p.y).blockedBy; if (top === Infinity) top = -1; }
    if (top <= p.y + 0.06) {
      if (top < 0 && c.h < 0.05) { this.climb = null; return; }
      if (this.climbs(p.x + c.x * 0.6, p.z + c.z * 0.6) <= 0) { this.climb = null; return; }
      if (top > -1) p.y = Math.max(p.y, top);
      c.over = 0.01;
      return;
    }
    c.moving = up || Math.abs(along) > 0.3;
    if (up) {
      const left = top - p.y, d = Math.min(left, dt * (left < MANTLE ? 3.4 : 2.3));
      p.y += d; c.h += d;
    } else if (Math.abs(along) > 0.3) c.h += dt * 0.7;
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
    if (this.climb) { this.canClimb = false; this.goUp(dt, input, wx, wz, wl > 0); return; }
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
    this.jumpBuffer -= dt;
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

    // anything in the way can be climbed: Space while pushing at it
    const ledge = blockedBy - this.pos.y, wall = Math.hypot(wallX, wallZ), indoors = !!this.collision.spaceAt(this.pos.x, this.pos.y + 0.3, this.pos.z);
    const facingIt = wl > 0 && wall > 1e-5 && (wx * wallX + wz * wallZ) / wall > 0.35 && ledge > 0.3 && ledge < Math.min(indoors ? MANTLE : Infinity, this.climbs(this.pos.x + (wallX / wall) * 0.6, this.pos.z + (wallZ / wall) * 0.6));
    if (wl > 0 && wall > 1e-5 && ledge > 0.3 && !facingIt && input.isDown('Space')) {
      // a statue on the wall here: along it to where there is room to come up beside it
      const nx = wallX / wall, nz = wallZ / wall;
      for (const k of [0.5, -0.5, 1, -1]) if (this.climbs(this.pos.x + nx * 0.6 + nz * k, this.pos.z + nz * 0.6 - nx * k) > ledge) { const s = Math.sign(k) * dt * 1.6; this.pos.x += nz * s; this.pos.z -= nx * s; break; }
    }
    this.canClimb = facingIt && this.depth < 0.5;
    if (this.canClimb && (input.isDown('Space') || (!this.onGround && ledge < MANTLE && !this.swimming))) {
      this.climb = { x: wallX / wall, z: wallZ / wall, h: 0, over: 0, moving: true, box: car };
      this.swimming = this.crouching = this.canClimb = false;
      this.depth = this.rise = this.wading = 0; this.air = 1; this.jumpBuffer = 0;
      return;
    }

    // in the water: float, rising and falling a little with it
    const wet = this.overWater(), floor = wet ? this.water(this.pos.x, this.pos.z) - this.bed(this.pos.x, this.pos.z) : 0;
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
    this.wading = wet && this.pos.y < floor + 0.4 ? Math.max(0, this.bed(this.pos.x, this.pos.z)) : 0;

    // vertical
    this.velY -= GRAVITY * dt;
    this.pos.y += this.velY * dt;
    const roof = this.roof(this.pos.x, this.pos.z, this.pos.y - this.velY * dt + 0.35, 0.12);
    const ground = Math.max(wet ? (this.bed(this.pos.x, this.pos.z) > WADE ? -50 : floor) : this.collision.groundAt(this.pos.x, this.pos.z, Math.max(this.pos.y, 0)), roof ? roof.h : -Infinity);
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
