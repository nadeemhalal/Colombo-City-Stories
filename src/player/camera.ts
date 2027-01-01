import * as THREE from 'three';
import type { Input } from './input';
import type { Collision } from '../world/collision';

/** how far he turns his head to look out of the side: nearly square, with a little of the road ahead */
const SIDE = 1.36;

/** Over-the-shoulder third-person camera that pulls in when a wall is in the way. */
export class FollowCamera {
  yaw = 0; // 0 = camera south of the player, looking north
  pitch = 0.25;
  dist = 4.6;
  /** separate zoom while driving */
  driveDist = 6.5;
  /** set while diving: how high the water stands, and the floor under it */
  under: { top: (x: number, z: number) => number; floor: (x: number, z: number) => number } | null = null;
  /** through his own eyes: the camera turns with the vehicle instead of swinging round behind it */
  first = false;
  /** in a vehicle, through his own eyes: how far his head is turned (left is more than 0) */
  turned = 0;
  private cur = 4.6;
  private side = 0.35;
  /** squeezed in so tight against a wall that it would look through his head */
  tight = false;
  sensitivity = 0.0024;
  invertY = false;
  private target = new THREE.Vector3();
  private sinceMouse = 10;

  constructor(public camera: THREE.PerspectiveCamera, private collision: Collision) {}

  /** how high the water stands at a place, -Infinity on land (set by main). The camera never goes into it unless he dives */
  surface: (x: number, z: number) => number = () => -Infinity;
  /** the height he is looked at while in the water, following the waves softly */
  private afloat: number | null = null;

  /** room for the camera itself at this point: r to every side, so that no corner of the picture reaches into a wall or a ceiling */
  private free(x: number, y: number, z: number, r: number) {
    const c = this.collision;
    return !((y < 0.25 && this.surface(x, z) === -Infinity) || c.pointBlocked(x, y, z) || c.pointBlocked(x + r, y, z) || c.pointBlocked(x - r, y, z) || c.pointBlocked(x, y, z + r) || c.pointBlocked(x, y, z - r) || c.pointBlocked(x, y + r, z) || c.pointBlocked(x, y - r, z));
  }

  /**
   * vehicle: when driving, pass the vehicle heading and speed; the camera swings
   * back behind the vehicle a moment after you stop moving the mouse.
   */
  update(dt: number, input: Input, playerPos: THREE.Vector3, vehicle?: { heading: number; speed: number; size?: number; climb?: number; still?: boolean; /** a motorbike or the like: how far over it leans */ lean?: number; /** where the eyes rest, looking ahead */ down?: number }) {
    const look = input.lookAxis(), seated = this.first && !!vehicle;
    // in a seat he looks ahead, or out of the side while that key is held; the mouse does nothing
    if (!seated) this.turned = 0;
    if (!seated) this.yaw -= input.mouseDX * this.sensitivity + look.yaw * 2.2 * dt;
    if (!seated) this.pitch += (input.mouseDY * this.sensitivity + look.pitch * 1.2 * dt) * (this.invertY ? -1 : 1);
    this.pitch = THREE.MathUtils.clamp(this.pitch, this.first ? -1.2 : -0.5, 1.25);
    if (seated) {
      const want = ((input.isDown('BracketLeft') ? 1 : 0) - (input.isDown('BracketRight') ? 1 : 0)) * SIDE;
      this.turned += (want - this.turned) * (1 - Math.exp(-14 * dt));
      if (Math.abs(want - this.turned) < 0.004) this.turned = want;
      this.yaw = vehicle!.heading + Math.PI + this.turned;
      this.pitch = want ? 0.06 : vehicle!.down ?? 0.06;
    }
    this.sinceMouse = input.mouseDX || input.mouseDY || look.yaw || look.pitch ? 0 : this.sinceMouse + dt;
    if (input.wheel) {
      if (vehicle) this.driveDist = THREE.MathUtils.clamp(this.driveDist + input.wheel * 0.8, 3, 18);
      else this.dist = THREE.MathUtils.clamp(this.dist + input.wheel * 0.8, 1.8, 16);
    }

    let shoulder = 0.35, height = 1.55, dist = this.dist;
    if (this.under) height = 0.45;
    if (vehicle) {
      shoulder = 0;
      // bigger vehicles: pull back and up so the whole thing is in view
      height = 1.7 + (vehicle.size ?? 0) * 0.45;
      dist = this.driveDist + (vehicle.size ?? 0) * 1.9;
      // close behind a two-wheeler, and turning with it at once
      if (vehicle.lean !== undefined) { dist *= 0.8; height = 1.5; }
      if (!seated && this.sinceMouse > 1.2 && (Math.abs(vehicle.speed) > 1.5 || vehicle.still)) {
        const behind = vehicle.heading + (vehicle.speed < 0 ? 0 : Math.PI);
        let d = behind - this.yaw;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        this.yaw += d * (1 - Math.exp(-(vehicle.lean !== undefined ? 4.5 : 2.5) * dt));
        this.pitch += (0.22 - (vehicle.climb ?? 0) - this.pitch) * (1 - Math.exp(-1.5 * dt));
      }
    }

    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    // on foot: how much room there is around his head, and how far out over the shoulder it goes
    const hx = playerPos.x, hz = playerPos.z, sea = this.under || vehicle ? -Infinity : this.surface(hx, hz);
    let hy = playerPos.y + height;
    // in the water he is looked at from above it, whether he stands or swims, and it isn't thrown about by every wave
    if (sea > -Infinity && playerPos.y < sea + 0.4) {
      const want = Math.max(hy, sea + 1.15);
      this.afloat = this.afloat === null || Math.abs(this.afloat - want) > 6 ? want : this.afloat + (want - this.afloat) * (1 - Math.exp(-5 * dt));
      hy = this.afloat = Math.max(this.afloat, sea + 0.75);
    } else this.afloat = null;
    const room = vehicle || this.under ? 0 : [0.2, 0.12, 0.05].find((r) => this.free(hx, hy, hz, r)) ?? 0;
    if (room) {
      let out = 0;
      while (out < shoulder && this.free(hx + rx * (out + 0.05), hy, hz + rz * (out + 0.05), room)) out += 0.05;
      this.side = out < this.side ? out : this.side + (out - this.side) * (1 - Math.exp(-6 * dt));
      shoulder = this.side;
    }
    const tgt = this.target.set(playerPos.x + rx * shoulder, hy, playerPos.z + rz * shoulder);
    const dx = Math.sin(this.yaw) * Math.cos(this.pitch);
    const dy = Math.sin(this.pitch);
    const dz = Math.cos(this.yaw) * Math.cos(this.pitch);

    // march out from the target until something blocks the view
    let allowed = dist;
    if (room) {
      for (let d = 0.1; d <= dist; d += 0.1) if (!this.free(tgt.x + dx * d, tgt.y + dy * d, tgt.z + dz * d, room)) { allowed = Math.max(0.02, d - 0.1); break; }
    } else for (let d = 0.3; d <= dist; d += 0.25) {
      const x = tgt.x + dx * d, y = tgt.y + dy * d, z = tgt.z + dz * d;
      if ((this.under ? y > this.under.top(x, z) - 0.2 || y < this.under.floor(x, z) + 0.3 : y < 0.25 && this.surface(x, z) === -Infinity) || this.collision.pointBlocked(x, y, z)) { allowed = Math.max(0.6, d - 0.35); break; }
    }
    // pull in instantly, ease back out
    this.cur = allowed < this.cur ? allowed : this.cur + (allowed - this.cur) * (1 - Math.exp(-4 * dt));

    this.camera.position.set(tgt.x + dx * this.cur, 0, tgt.z + dz * this.cur);
    const at = this.camera.position, over = this.surface(at.x, at.z), y0 = tgt.y + dy * this.cur;
    at.y = this.under ? Math.min(this.under.top(at.x, at.z) - 0.15, y0) : Math.max(y0, over === -Infinity ? 0.3 : over + 0.4);
    // (looking along the line rather than at the point, which may be right in front of the lens)
    if (!room) this.camera.lookAt(tgt);
    else this.camera.lookAt(this.camera.position.x - dx, this.camera.position.y - dy, this.camera.position.z - dz);
    if (vehicle?.lean && !this.first) this.camera.rotateZ(-vehicle.lean * 0.1);
    const c = this.camera.position;
    this.tight = !!room && Math.hypot(c.x - hx, c.z - hz) < 0.42 && c.y < playerPos.y + 2 && c.y > playerPos.y + 0.2;
  }
}
