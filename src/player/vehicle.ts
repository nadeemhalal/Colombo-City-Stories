import * as THREE from 'three';
import type { Input } from './input';
import type { Collision } from '../world/collision';
import { isLand, type LandMask } from '../world/landmask';
import { FORKS, VEHICLE_TYPES, drivenShape, helmet, loadRare, trafficShape, vehicleMaterial, whenDetailed, type VehicleType } from '../traffic/models';
import type { Box, Circle } from '../traffic/traffic';
import { depth, partFrom } from '../traffic/outline';
import type { RidePose } from './riggedCharacter';

const ROAD_Y = 0.07;

/** How each kind of vehicle drives, and where the player sits on it. */
interface Handling {
  wheelbase: number;
  maxFwd: number; // m/s
  maxRev: number;
  accel: number;
  brake: number;
  /** collision circles: centres from -half to +half along the heading, radius r */
  half: number;
  r: number;
  /** character root in vehicle space when seated (x right-hand drive is negative) */
  seat: [number, number, number];
  /** stand instead of sit (e-scooter) */
  stand?: boolean;
  /** shut in behind dark glass: the player is not drawn while inside */
  closed?: boolean;
  /** engine noise (not on a bicycle) */
  engine: boolean;
  /** sideways hold of the tyres in m/s²: at speed it can turn no tighter than that */
  grip?: number;
  gears?: number;
  /** leans into corners like a two-wheeler instead of rolling out */
  leans?: boolean;
}

const HANDLING: Record<string, Handling> = {
  tuktuk: { wheelbase: 1.8, maxFwd: 16, maxRev: 3.5, accel: 3.6, brake: 9, half: 0.75, r: 0.66, seat: [0, -0.06, 0.3], engine: true },
  car: { wheelbase: 2.6, maxFwd: 30, maxRev: 6, accel: 4.8, brake: 11, half: 1.3, r: 0.9, seat: [-0.38, -0.42, 0.05], engine: true, closed: true },
  hatch: { wheelbase: 2.35, maxFwd: 27, maxRev: 6, accel: 4.6, brake: 11, half: 1.05, r: 0.78, seat: [-0.32, -0.36, 0.0], engine: true, closed: true },
  policecar: { wheelbase: 2.6, maxFwd: 33, maxRev: 6, accel: 5.4, brake: 11, half: 1.3, r: 0.9, seat: [-0.38, -0.42, 0.05], engine: true, closed: true },
  policejeep: { wheelbase: 2.85, maxFwd: 31, maxRev: 6, accel: 4.7, brake: 10.5, half: 1.5, r: 0.96, seat: [-0.4, -0.18, 0.1], engine: true, closed: true },
  ambulance: { wheelbase: 2.9, maxFwd: 28, maxRev: 5, accel: 3.8, brake: 10, half: 1.45, r: 0.9, seat: [-0.42, -0.12, 1.25], engine: true, closed: true },
  suv: { wheelbase: 2.85, maxFwd: 30, maxRev: 6, accel: 4.4, brake: 10.5, half: 1.5, r: 0.96, seat: [-0.4, -0.18, 0.1], engine: true, closed: true },
  metrobus: { wheelbase: 6.1, maxFwd: 20, maxRev: 3, accel: 2.0, brake: 7, half: 4.8, r: 1.28, seat: [-0.8, 0.05, 5.1], engine: true, closed: true },
  van: { wheelbase: 2.9, maxFwd: 26, maxRev: 5, accel: 3.6, brake: 10, half: 1.45, r: 0.9, seat: [-0.42, -0.12, 1.25], engine: true, closed: true },
  bus: { wheelbase: 6.2, maxFwd: 20, maxRev: 3, accel: 1.9, brake: 7, half: 4.25, r: 1.26, seat: [-0.75, 0.42, 4.55], engine: true, closed: true },
  moto: { wheelbase: 1.35, maxFwd: 30, maxRev: 1.5, accel: 7.4, brake: 11, half: 0.55, r: 0.42, seat: [0, -0.05, -0.03], engine: true, leans: true, gears: 5 },
  bicycle: { wheelbase: 1.05, maxFwd: 8.5, maxRev: 1, accel: 2.6, brake: 6, half: 0.45, r: 0.36, seat: [0, -0.03, -0.13], engine: false, leans: true },
  escooter: { wheelbase: 0.84, maxFwd: 7, maxRev: 1, accel: 2.8, brake: 6, half: 0.36, r: 0.34, seat: [0, 0.18, -0.12], stand: true, engine: true, leans: true },
  ferrari: { wheelbase: 2.63, maxFwd: 94.4, maxRev: 8, accel: 11.35, brake: 15, half: 1.3, r: 0.96, seat: [-0.4, -0.62, -0.05], engine: true, closed: true, grip: 30, gears: 7 }, // 340 km/h, 0 to 100 in 2.9 s
  lamborghini: { wheelbase: 2.66, maxFwd: 97.2, maxRev: 8, accel: 11.28, brake: 15, half: 1.3, r: 0.98, seat: [-0.4, -0.66, -0.05], engine: true, closed: true, grip: 30, gears: 7 }, // 350 km/h, 0 to 100 in 2.9 s
  porsche: { wheelbase: 2.45, maxFwd: 88.3, maxRev: 8, accel: 9.81, brake: 15, half: 1.3, r: 0.92, seat: [-0.38, -0.56, -0.05], engine: true, closed: true, grip: 30, gears: 7 }, // 318 km/h, 0 to 100 in 3.4 s
  mercedes: { wheelbase: 2.63, maxFwd: 88.3, maxRev: 8, accel: 9.27, brake: 14, half: 1.32, r: 0.95, seat: [-0.38, -0.58, -0.35], engine: true, closed: true, grip: 28, gears: 7 }, // 318 km/h, 0 to 100 in 3.6 s
  audi: { wheelbase: 2.65, maxFwd: 91.7, maxRev: 8, accel: 10.34, brake: 14, half: 1.25, r: 0.95, seat: [-0.4, -0.6, 0.0], engine: true, closed: true, grip: 29, gears: 7 }, // 330 km/h, 0 to 100 in 3.2 s
  gtr: { wheelbase: 2.78, maxFwd: 87.5, maxRev: 8, accel: 11.53, brake: 14, half: 1.35, r: 0.95, seat: [-0.4, -0.46, -0.1], engine: true, closed: true, grip: 29, gears: 6 }, // 315 km/h, 0 to 100 in 2.9 s
  mclaren: { wheelbase: 2.65, maxFwd: 94.7, maxRev: 8, accel: 11.74, brake: 15, half: 1.27, r: 0.95, seat: [-0.38, -0.6, 0.0], engine: true, closed: true, grip: 31, gears: 7 }, // 341 km/h, 0 to 100 in 2.8 s
  rolls: { wheelbase: 3.54, maxFwd: 69.4, maxRev: 8, accel: 6.7, brake: 11, half: 1.8, r: 0.98, seat: [-0.42, -0.28, 0.1], engine: true, closed: true, grip: 20, gears: 8 }, // 250 km/h, 0 to 100 in 5.3 s
  bugatti: { wheelbase: 2.71, maxFwd: 116.7, maxRev: 8, accel: 13.22, brake: 15, half: 1.27, r: 1.0, seat: [-0.4, -0.56, 0.0], engine: true, closed: true, grip: 29, gears: 7 }, // 420 km/h, 0 to 100 in 2.4 s
  f1: { wheelbase: 3.3, maxFwd: 97.2, maxRev: 8, accel: 12.58, brake: 26, half: 1.7, r: 0.95, seat: [0, -0.62, -0.15], engine: true, closed: true, grip: 52, gears: 8 }, // 350 km/h, 0 to 100 in 2.6 s
};

/** range: metres on a full tank; tank: litres or units of electricity (0: none); repair: rupees to mend a wreck; tough: share of a knock that counts */
interface Care { range: number; tank: number; repair: number; tough: number }
const CARE: Record<string, Care> = {
  tuktuk: { range: 20000, tank: 2, repair: 1500, tough: 1.1 },
  car: { range: 26000, tank: 6, repair: 4000, tough: 1 },
  hatch: { range: 26000, tank: 5, repair: 3200, tough: 1.05 },
  policecar: { range: 26000, tank: 6, repair: 4500, tough: 0.85 },
  policejeep: { range: 24000, tank: 7.5, repair: 5000, tough: 0.7 },
  ambulance: { range: 24000, tank: 7, repair: 5000, tough: 0.8 },
  suv: { range: 24000, tank: 7.5, repair: 5000, tough: 0.8 },
  van: { range: 24000, tank: 7, repair: 4000, tough: 0.9 },
  bus: { range: 34000, tank: 15, repair: 7000, tough: 0.4 },
  metrobus: { range: 34000, tank: 15, repair: 7000, tough: 0.4 },
  moto: { range: 22000, tank: 1.5, repair: 1200, tough: 1.1 },
  bicycle: { range: 1, tank: 0, repair: 250, tough: 0.8 },
  escooter: { range: 9000, tank: 1, repair: 600, tough: 1 },
  ferrari: { range: 26000, tank: 12, repair: 15000, tough: 0.9 },
  lamborghini: { range: 26000, tank: 12, repair: 15000, tough: 0.9 },
  porsche: { range: 26000, tank: 12, repair: 15000, tough: 0.9 },
  mercedes: { range: 26000, tank: 12, repair: 15000, tough: 0.9 },
  audi: { range: 26000, tank: 12, repair: 15000, tough: 0.9 },
  gtr: { range: 26000, tank: 12, repair: 15000, tough: 0.9 },
  mclaren: { range: 26000, tank: 12, repair: 15000, tough: 0.9 },
  rolls: { range: 26000, tank: 12, repair: 15000, tough: 0.9 },
  bugatti: { range: 20000, tank: 12, repair: 30000, tough: 0.9 },
  f1: { range: 20000, tank: 12, repair: 30000, tough: 1.15 },
};
/** e-scooters, and some of the cars */
export const isElectric = (name: string, n: number) => name === 'escooter' || (name === 'hatch' && n % 3 === 0) || (name === 'car' && n % 4 === 0);

/** the motorbike goes round a bend by leaning into it: most sideways pull (m/s²), quickest turn (rad/s), lock of the handlebars, and the pull that would lean it over by 45 degrees */
const LEAN_PULL = 19.5, LEAN_TURN = 2.5, LEAN_LOCK = 0.62, LEAN_BARS = 0.56, LEAN_45 = 22;
/** bicycles and e-scooters: quickest turn (rad/s), and how much that eases off with speed (per m/s) */
const BIKE_TURN = 2, BIKE_EASE = 0.025;

/** where the rigged player's hips, wrists and ankles go; read off the grips, seats and pegs in scripts/blender */
const RIDE: Record<string, RidePose> = {
  tuktuk: { hip: [0, 0.96, 0.27], lean: 0.24, wrist: [0.32, 1.15, 0.695], grip: [0.32, 1.11, 0.78], ankle: [0.17, 0.47, 0.6], knees: 0.35 },
  moto: { hip: [0, 1.03, -0.16], lean: 0.55, wrist: [0.3, 1.095, 0.37], grip: [0.295, 1.094, 0.4], ankle: [0.17, 0.52, -0.09], knees: 0.22, prop: [0.36, 0.12, 0.02] },
  bicycle: { hip: [0, 1.03, -0.28], lean: 0.6, wrist: [0.27, 1.0, 0.2], grip: [0.267, 0.996, 0.24], ankle: [0.13, 0.42, 0.02], ankleR: [-0.13, 0.42, -0.28], knees: 0.12, prop: [0.33, 0.12, 0.02] },
  escooter: { hip: [0, 1.03, -0.07], lean: 0.2, wrist: [0.185, 1.095, 0.335], grip: [0.185, 1.073, 0.39], ankle: [0.045, 0.29, 0.05], ankleR: [-0.045, 0.29, -0.26], knees: 0.15, stand: true },
};

const geoCache = new Map<number, THREE.BufferGeometry>();

/** people get in a car or a tuk-tuk, and on a bicycle or a bus */
export const getsIn = (t: { len: number; twoWheel?: boolean }) => (t.twoWheel || t.len > 6 ? 'Get on' : 'Get in');

/** A vehicle the player can get into. Parked ones sit still; the one being driven uses arcade physics. */
export class Vehicle {
  group = new THREE.Group();
  body: THREE.Mesh;
  pos = new THREE.Vector3();
  heading = 0;
  speed = 0;
  steer = 0;
  readonly type: VehicleType;
  readonly h: Handling;
  /** taken from traffic (rather than one of the hand-placed tuk-tuks) */
  taken = false;
  /** his own, bought or kept in his garage (see estate.ts); papers: it can be sold again */
  mine = false; papers = false;
  /** on display in a showroom (see showrooms.ts) */
  shown = false;
  /** lent for a race (see race.ts) */
  lent = false;
  /** which gear it is in (0 none), how fast the engine turns (0 to 1), and how much the tyres are sliding (0 to 1) */
  gear = 0; revs = 0; slip = 0;
  private shiftT = 0;
  /** the parts a frame's drive is split into, so that nothing is jumped over at speed */
  steps = 1;
  private turned = 0;
  /** the motorbike: how far it has gone over to the left (1) or right (-1) */
  private tip = 0;
  private last = new THREE.Vector3();
  private hat: THREE.Mesh | null = null;
  /** somebody else is at the wheel (see chase.ts) */
  manned = false;
  /** a two-wheeler on its side after a hard crash: sliding, then lying there until someone picks it up */
  fallen = false;
  /** 1 as new .. 0 broken down */
  health = 1;
  /** share of a full tank or battery */
  fuel = 1;
  electric = false;
  readonly care: Care;
  /** where the last knock landed, in the vehicle's own axes (x left, z forward) */
  hit = { x: 0, z: 1 };
  private hurtT = 0;
  private sliding = false;
  private whole: THREE.BufferGeometry;
  private slideX = 0;
  private slideZ = 0;
  private spin = 0;
  private roll = 0;
  private pitch = 0;

  constructor(public typeIndex: number, color: number) {
    this.type = VEHICLE_TYPES[typeIndex];
    this.h = HANDLING[this.type.name];
    this.care = CARE[this.type.name];
    this.electric = this.type.name === 'escooter';
    let geo = geoCache.get(typeIndex);
    if (!geo) {
      const shape = drivenShape(this.type);
      geo = shape.geo;
      if (shape.final) geoCache.set(typeIndex, geo);
      else if (this.type.rare) void loadRare(this.type).then((g) => { if (this.whole === geo) this.whole = this.body.geometry = g; });
      else { this.plain = geo; const look = () => { if (!this.fit()) whenDetailed(look); }; whenDetailed(look); }
    }
    this.whole = geo;
    const mat = vehicleMaterial(this.type.name);
    mat.color.setHex(color);
    this.body = new THREE.Mesh(geo, mat);
    this.body.castShadow = true;
    this.body.receiveShadow = true;
    this.group.add(this.body);
    if (this.type.name === 'f1') { this.hat = new THREE.Mesh(helmet(), mat); this.hat.visible = false; this.body.add(this.hat); }
  }

  /** the simple shape it was made with, while the detailed model was still on its way */
  private plain: THREE.BufferGeometry | null = null;
  private asked = false;
  /** change over to the detailed one if it is there; true once there is nothing more to wait for */
  private fit() {
    if (!this.plain || this.whole !== this.plain) return true;
    const shape = drivenShape(this.type);
    if (!shape.final) return false;
    geoCache.set(this.typeIndex, shape.geo);
    this.smooth();
    this.whole = this.body.geometry = shape.geo; this.plain = null;
    return true;
  }
  /** a driver to be seen in it, where there is no roof to hide them */
  set driver(on: boolean) { if (this.hat) this.hat.visible = on; }
  /** as it is on the road: with its rider, for whoever isn't the player */
  mount() { if (this.type.twoWheel || this.type.name === 'tuktuk') this.whole = this.body.geometry = trafficShape(this.type); this.driver = true; this.ridden = !!this.type.twoWheel; }
  /** the brake lights */
  set braking(on: boolean) { (this.body.material as THREE.Material).userData.brake.value = on ? 1 : 0; }

  /** drawn or not: seen from the driver's own eyes, it would only be in the way */
  show(on: boolean) { this.body.visible = on; }

  get ridePose(): RidePose | null {
    const p = RIDE[this.type.name];
    if (!p) return null;
    if (FORKS[this.type.name]) { p.bars = FORKS[this.type.name]; p.turn = this.shownSteer; }
    return p;
  }
  /** how far the handlebars are seen to turn: small angles on two wheels are drawn larger, or nobody would notice them */
  private get shownSteer() { return this.ridden || (this.h.leans && this.type.name !== 'moto') ? 0.5 * Math.tanh(this.steer * 5) : this.steer; }
  /** a rider belongs to its shape (see mount) */
  private ridden = false;
  /** how far over it leans (radians, to the right above 0) */
  get leaning() { return this.h.leans ? this.roll : 0; }

  get mass() { return this.type.mass; }
  /** rough radius for "is the player next to it" and for the crowd */
  get reach() { return this.h.half + this.h.r; }

  /** broken down, or nothing left to run on */
  get dead() { return this.health <= 0 || (this.care.tank > 0 && this.fuel <= 0); }

  /** a knock at `speed` m/s coming from direction (x, z) in the vehicle's own axes: it costs condition and leaves a dent */
  hurt(speed: number, x: number, z: number) {
    // everyday bumps do nothing: about ten crashes at 50 km/h wreck a car
    if (speed < 5 || this.hurtT > 0) return;
    this.hurtT = 0.9;
    this.health = Math.max(0, this.health - Math.pow(speed - 5, 1.3) * 0.0052 * this.care.tough);
    if (this.health < 0.01) this.health = 0;
    if (speed > 7 && !this.h.leans) this.dent(x, z, Math.min(0.42, (speed - 5) * 0.026 * Math.min(1, this.care.tough + 0.2)));
  }

  /** push the bodywork in around the spot */
  private dent(x: number, z: number, deep: number) {
    const l = Math.hypot(x, z) || 1, dx = x / l, dz = z / l, W = this.type.width / 2, L = this.type.len / 2;
    const k = Math.min(W / Math.max(1e-3, Math.abs(dx)), L / Math.max(1e-3, Math.abs(dz))), low = this.type.len > 6 ? 1.3 : 0.75;
    const cx = Math.abs(dz) > 0.8 ? (Math.random() - 0.5) * W : dx * k, cz = Math.abs(dx) > 0.8 ? (Math.random() - 0.5) * L : dz * k, R = Math.min(1.5, 0.75 + deep * 1.4);
    if (this.body.geometry === this.whole) this.body.geometry = this.whole.clone();
    const g = this.body.geometry, p = g.getAttribute('position'), n = g.getAttribute('normal') as THREE.BufferAttribute, was = this.whole.getAttribute('position'), moved = new Uint8Array(p.count);
    const rough = (a: number, b: number, c: number) => { const s = Math.sin(Math.round(a * 25) * 12.99 + Math.round(b * 25) * 78.23 + Math.round(c * 25) * 37.72) * 43758.55; return s - Math.floor(s); };
    let any = false;
    for (let i = 0; i < p.count; i++) {
      const ox = was.getX(i), oy = was.getY(i), oz = was.getZ(i), d = Math.hypot(ox - cx, (oy - low) * 0.9, oz - cz);
      if (d > R || oy < 0.32) continue; // wheels stay round
      const f = 1 - d / R, by = deep * f * f * (3 - 2 * f) * (0.65 + 0.6 * rough(ox, oy, oz)) * Math.min(1, (oy - 0.32) * 4);
      const nx = p.getX(i) - dx * by, nz = p.getZ(i) - dz * by;
      // never further in than half a metre, however often it is hit
      if (Math.hypot(nx - ox, nz - oz) > 0.5) continue;
      p.setXYZ(i, nx, p.getY(i) - by * 0.18, nz);
      moved[i] = 1; any = true;
    }
    if (!any) return;
    p.needsUpdate = true;
    const old = n.clone();
    g.computeVertexNormals();
    const fresh = g.getAttribute('normal') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) if (!moved[i]) fresh.setXYZ(i, old.getX(i), old.getY(i), old.getZ(i));
    fresh.needsUpdate = true;
  }

  /** the driver has jumped out: it rolls on by itself for a while */
  rolling = false;
  runOn(vx: number, vz: number) { this.shove(vx, vz, (Math.random() - 0.5) * 0.12); this.rolling = true; }
  get drift() { return this.sliding ? Math.hypot(this.slideX, this.slideZ) : 0; }
  get driftX() { return this.slideX; }
  get driftZ() { return this.slideZ; }
  /** it has run into something */
  slow(k: number) { this.slideX *= k; this.slideZ *= k; }

  /** put right a share of the damage; fully mended, the dents are gone too */
  mend(share: number) {
    this.health = Math.min(1, this.health + share);
    if (this.health > 0.99) { this.health = 1; this.smooth(); }
  }
  private smooth() { if (this.body.geometry !== this.whole) { this.body.geometry.dispose(); this.body.geometry = this.whole; } }
  /** as new, with a full tank */
  renew() { this.fuel = 1; this.mend(1); }
  dispose() { this.smooth(); (this.body.material as THREE.Material).dispose(); }

  /** knocked along by something: slides to a stop with nobody at the wheel */
  shove(vx: number, vz: number, spin: number) { this.sliding = true; this.slideX = vx; this.slideZ = vz; this.spin = spin; this.speed = 0; }

  place(x: number, z: number, heading: number, y = 0) {
    this.pos.set(x, y, z);
    this.slope = 0;
    this.heading = heading;
    this.speed = 0;
    this.fallen = this.sliding = this.rolling = false;
    this.roll = this.pitch = this.steer = this.slip = this.tip = 0;
    this.last.copy(this.pos);
    this.sync();
  }

  /** throw it on its side, sliding off at (vx, vz) */
  topple(vx: number, vz: number) {
    this.fallen = true; this.rolling = false;
    this.slideX = vx; this.slideZ = vz;
    this.spin = (Math.random() - 0.5) * 3;
    this.speed = 0;
    if (Math.abs(this.roll) < 0.02) this.roll = Math.random() < 0.5 ? -0.02 : 0.02;
  }
  standUp() { this.fallen = false; this.roll = this.pitch = 0; this.sync(); }

  /** for vehicles nobody is driving */
  coast(dt: number, collision: Collision, mask: LandMask, others: Box[] = []) {
    const v = Math.hypot(this.slideX, this.slideZ), flat = 1.36;
    this.hurtT -= dt;
    // nobody on it: it stands straight
    if (this.h.leans && !this.fallen && !this.sliding && Math.abs(this.roll) + Math.abs(this.steer) > 1e-3) { const k = Math.exp(-7 * dt); this.roll *= k; this.steer *= k; this.pitch *= k; this.tip = 0; this.sync(); }
    if (this.sliding && v < 0.05) this.sliding = this.rolling = false;
    if (!this.sliding && (!this.fallen || (v < 0.05 && Math.abs(this.roll) >= flat))) return;
    if (this.fallen) this.roll = Math.sign(this.roll) * Math.min(flat, Math.abs(this.roll) + dt * 5);
    const x = this.pos.x + this.slideX * dt, z = this.pos.z + this.slideZ * dt, was = { x: this.pos.x, z: this.pos.z, h: this.heading, into: others.length && !this.fallen ? depth(this.outline(), others) : 0 };
    if (isLand(mask, x, z) || this.pos.y > 1) { this.pos.x = x; this.pos.z = z; } else this.slideX = this.slideZ = 0;
    const p = { x: this.pos.x, z: this.pos.z };
    collision.resolve(p, this.h.r + 0.2, this.pos.y + 0.2);
    if (p.x !== this.pos.x || p.z !== this.pos.z) { if (this.rolling && v > 4) this.hurt(v, 0, 1); this.slideX *= 0.3; this.slideZ *= 0.3; this.pos.x = p.x; this.pos.z = p.z; }
    const f = Math.exp((this.rolling && v > 1 ? -0.4 : -2.6) * dt);
    this.slideX *= f; this.slideZ *= f; this.heading += this.spin * dt; this.spin *= f;
    if (others.length && !this.fallen) { const px = this.pos.x, pz = this.pos.z, h = this.heading; this.apart(others, was, collision); if (px !== this.pos.x || pz !== this.pos.z || h !== this.heading) { this.slideX *= 0.5; this.slideZ *= 0.5; this.spin *= 0.5; } }
    this.climb(dt, collision);
    this.sync();
  }

  /** world position of the driver's seat (where the character's root goes) */
  seat(out = new THREE.Vector3()) {
    const [x, y, z] = this.h.seat;
    return out.set(x, y, z).applyEuler(this.body.rotation).applyEuler(this.group.rotation).add(this.group.position);
  }

  /** the body's frame, tilt included: a rider posed in vehicle space goes here */
  frame(o: THREE.Object3D) {
    o.position.copy(this.group.position);
    o.quaternion.copy(this.group.quaternion).multiply(this.body.quaternion);
  }

  /** distance from a point to the vehicle's outline (0 inside) */
  distanceTo(x: number, z: number) {
    const hx = Math.sin(this.heading), hz = Math.cos(this.heading);
    const along = THREE.MathUtils.clamp((x - this.pos.x) * hx + (z - this.pos.z) * hz, -this.h.half, this.h.half);
    return Math.max(0, Math.hypot(x - this.pos.x - hx * along, z - this.pos.z - hz * along) - this.h.r);
  }

  /** its outline where it stands now: always the same object, kept up to date */
  readonly box: Box = { x: 0, z: 0, hx: 0, hz: 1, l: 1, w: 1, y: 0, v: 0 };
  /** after a move: out of any other vehicle it has gone into (circles leave the corners open), or back to where it was. How hard it ran into it */
  private apart(others: Box[], was: { x: number; z: number; h: number; into: number }, collision: Collision): number {
    const b = this.outline(), x = b.x, z = b.z;
    if (depth(b, others) <= 0.01) return 0;
    const ok = partFrom(b, others, was.into, (p) => collision.resolve(p, this.h.r, this.pos.y + 0.2));
    const dx = b.x - x, dz = b.z - z, l = Math.hypot(dx, dz) || 1, hx = b.hx, hz = b.hz, s = Math.sign(this.speed || 1);
    if (ok) { this.pos.x = b.x; this.pos.z = b.z; }
    else { this.pos.x = was.x; this.pos.z = was.z; this.heading = was.h; }
    this.outline();
    // only the head-on part of it costs speed, as with a wall
    const on = ok ? Math.max(0, -((dx * hx + dz * hz) / l) * s) : 1, hard = Math.abs(this.speed) * on;
    this.hit = { x: -(dx * hz - dz * hx) / l, z: -(dx * hx + dz * hz) / l };
    this.speed *= ok ? 1 - 0.7 * on : 0;
    return hard;
  }
  private outline() {
    const b = this.box;
    b.x = this.pos.x; b.z = this.pos.z; b.y = this.pos.y; b.hx = Math.sin(this.heading); b.hz = Math.cos(this.heading); b.l = this.type.len / 2; b.w = this.type.width / 2; b.v = this.speed;
    return b;
  }

  circles(out: Circle[] = []): Circle[] {
    const hx = Math.sin(this.heading), hz = Math.cos(this.heading), { half, r } = this.h;
    // enough circles to cover the length without gaps (three for a bus)
    const n = Math.max(2, Math.ceil((half * 2) / (r * 1.6)) + 1);
    for (let i = 0; i < n; i++) {
      const t = -half + (2 * half * i) / (n - 1);
      out.push({ x: this.pos.x + hx * t, z: this.pos.z + hz * t, r, y: this.pos.y });
    }
    return out;
  }

  /** returns impact strength (0 = none) for sound/feedback */
  drive(dt: number, input: Pick<Input, 'isDown'> & { axis(): { f: number; r: number } }, collision: Collision, mask: LandMask, obstacles: Circle[], others: Box[] = []): number {
    const { wheelbase, maxFwd, maxRev, accel, brake, half: HALF, r: R } = this.h;
    // whoever drives it sees it from close by: its detailed model doesn't wait for the others
    if (this.plain && !this.asked) { this.asked = true; void loadRare(this.type.service ? VEHICLE_TYPES.find((t) => t.name === this.type.service)! : this.type); }
    const axis = input.axis(), r = axis.r, dead = this.dead;
    // nothing happens when you press the pedal of a dead one, but the brakes work
    const f = dead && (axis.f > 0 || this.speed < 0.3) ? 0 : axis.f, weak = this.health < 0.2 ? 0.6 + this.health * 2 : 1;
    this.hurtT -= dt;
    this.sliding = false;
    if (this.care.tank && !dead) this.fuel = Math.max(0, this.fuel - (Math.abs(this.speed) * (f > 0 ? 1.15 : 0.5) * dt) / this.care.range - dt * 0.00012);
    const brakeKey = input.isDown('Space');

    const moto = this.type.name === 'moto', ratio = Math.max(0, this.speed) / (maxFwd * weak);
    // throttle / brake / reverse. (A motorbike pulls hard until near its top speed, with a short break at each change of gear)
    if (f > 0) {
      this.speed += (this.speed < 0 ? brake : accel * weak * (moto ? (1 - ratio * ratio) * (this.shiftT > 0.04 ? 0.2 : 1) * Math.min(1, f) : 1 - ratio)) * dt;
    } else if (f < 0) {
      if (this.speed > 0.3) this.speed -= brake * dt;
      else this.speed = Math.max(-maxRev, this.speed - accel * 0.6 * dt);
    } else {
      // engine braking and rolling resistance
      const drag = moto ? 1.5 + Math.abs(this.speed) * 0.08 : 0.9 + Math.abs(this.speed) * 0.05;
      this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), drag * dt);
    }
    if (brakeKey) this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), brake * 1.3 * dt);

    // steering gets tighter at low speed; long vehicles turn wider
    const v = Math.abs(this.speed);
    let maxSteer = 0.62 / (1 + v * 0.09);
    // a bicycle or scooter would spin round on that much lock: hold it to a quick but steady turn.
    const held = this.h.leans && !moto;
    if (held && v > 0.5) maxSteer = Math.min(maxSteer, Math.atan((wheelbase * (BIKE_TURN / (1 + BIKE_EASE * v))) / v));
    // fast cars hold the road, but not more than their tyres can
    if (this.h.grip && v > 5) maxSteer = Math.min(maxSteer, Math.atan((wheelbase * this.h.grip) / (v * v)));
    let yawRate: number;
    if (moto) {
      // it leans, and the lean takes it round: quickly at town speed, in wider and wider bends the faster it goes
      const go = Math.sign(this.speed || 1), most = v < 0.05 ? 0 : Math.min(LEAN_TURN, (v * Math.tan(LEAN_LOCK)) / wheelbase, LEAN_PULL / v) * (brakeKey && v > 5 ? 1.3 : 1);
      this.tip += (-r - this.tip) * (1 - Math.exp(-(Math.abs(r) > 0.05 ? 8.5 : 11) * dt));
      yawRate = this.tip * most * go;
      // the bars: right over at walking pace, less at speed. (More than on a real one, where above 30 km/h nobody would see them move)
      const bars = this.tip * LEAN_BARS * Math.max(0.42, 1 / (1 + v * 0.07));
      this.steer += (bars - this.steer) * (1 - Math.exp(-14 * dt));
    } else {
      const target = -r * maxSteer;
      this.steer += (target - this.steer) * (1 - Math.exp(-(held ? 6 : 8) * dt));
      yawRate = (this.speed * Math.tan(this.steer)) / wheelbase;
    }
    const wasX = Math.sin(this.heading), wasZ = Math.cos(this.heading), was = { x: this.pos.x, z: this.pos.z, h: this.heading, into: others.length ? depth(this.outline(), others) : 0 };
    this.heading += yawRate * dt;

    const hx = Math.sin(this.heading), hz = Math.cos(this.heading);
    // on two wheels the back one follows in the track of the front one, instead of the tail swinging out
    if (this.h.leans) { this.pos.x += (hx - wasX) * wheelbase * 0.5; this.pos.z += (hz - wasZ) * wheelbase * 0.5; }
    const nx = this.pos.x + hx * this.speed * dt;
    const nz = this.pos.z + hz * this.speed * dt;
    const lead = Math.sign(this.speed || 1) * (HALF + R);
    let impact = 0;
    if (!isLand(mask, nx + hx * lead, nz + hz * lead) && this.pos.y < 1) {
      impact = Math.abs(this.speed);
      this.hit = { x: 0, z: Math.sign(this.speed || 1) };
      this.speed = 0;
    } else {
      this.pos.x = nx;
      this.pos.z = nz;
    }

    // buildings, trees, traffic: resolve front, middle and rear circles, then rebuild centre and heading
    const front = { x: this.pos.x + hx * HALF, z: this.pos.z + hz * HALF };
    const rear = { x: this.pos.x - hx * HALF, z: this.pos.z - hz * HALF };
    const f0x = front.x, f0z = front.z, r0x = rear.x, r0z = rear.z;
    const feet = this.pos.y + 0.2;
    collision.resolve(front, R, feet);
    collision.resolve(rear, R, feet);
    // touching nothing but something that is on the move itself: how fast that goes the same way
    let still = Math.hypot(front.x - f0x, front.z - f0z) + Math.hypot(rear.x - r0x, rear.z - r0z) > 1e-3, carried = 0;
    for (const c of [front, rear]) {
      for (const o of obstacles) {
        const dx = c.x - o.x, dz = c.z - o.z, d = Math.hypot(dx, dz), min = R + o.r;
        if (d < min && d > 1e-4) { if (o.vx === undefined) still = true; else carried = o.vx * hx + o.vz! * hz; c.x = o.x + (dx / d) * min; c.z = o.z + (dz / d) * min; }
      }
    }
    if (HALF > 2) {
      // long vehicles: a wall hitting the middle pushes the whole body
      const mid = { x: (front.x + rear.x) / 2, z: (front.z + rear.z) / 2 };
      const m0x = mid.x, m0z = mid.z;
      collision.resolve(mid, R, feet);
      front.x += mid.x - m0x; front.z += mid.z - m0z;
      rear.x += mid.x - m0x; rear.z += mid.z - m0z;
    }
    const moved = Math.hypot(front.x - f0x, front.z - f0z) + Math.hypot(rear.x - r0x, rear.z - r0z);
    if (moved > 0.01) {
      // only the head-on part of a hit costs speed, so you can scrape along a wall
      const px = (front.x - f0x + rear.x - r0x) / 2, pz = (front.z - f0z + rear.z - r0z) / 2;
      const pl = Math.hypot(px, pz) || 1;
      const headOn = Math.max(0, -((px * hx + pz * hz) / pl) * Math.sign(this.speed || 1));
      const against = still ? this.speed : this.speed - carried;
      impact = Math.max(impact, Math.abs(against) * headOn);
      this.hit = { x: -(px * hz - pz * hx) / pl, z: -(px * hx + pz * hz) / pl };
      this.speed -= against * 0.7 * headOn;
      this.pos.x = (front.x + rear.x) / 2;
      this.pos.z = (front.z + rear.z) / 2;
      this.heading = Math.atan2(front.x - rear.x, front.z - rear.z);
    }
    if (others.length) impact = Math.max(impact, this.apart(others, was, collision));

    this.climb(dt, collision);
    const side = Math.abs(yawRate * this.speed), hold = this.h.grip ?? (moto ? 27 : 18);
    this.braking = (f < 0 && this.speed > 0.3) || brakeKey;
    this.slip = this.type.name === 'bicycle' ? 0 : brakeKey && v > 7 ? 1 : Math.max(v > 9 ? THREE.MathUtils.clamp((side - hold * 0.8) / (hold * 0.5), 0, 0.8) : 0, f < 0 && this.speed > 18 ? 0.45 : 0, f > 0 && accel > 9 && v > 0.5 && v < 9 ? 0.7 : 0);
    this.shiftGear(dt, f > 0);

    // body roll in corners (two-wheelers lean in), pitch under braking, for feel
    // (the motorbike is already going over while it is still turning in; at a stand it rests on his left foot)
    const lateral = moto ? this.tip * Math.min(LEAN_PULL, v * LEAN_TURN) * Math.min(1, v / 6) - r * 1.5 * Math.min(1, v / 8) : yawRate * this.speed;
    this.lean(dt, this.h.leans && v < 0.6 ? 1.2 : lateral);
    const pitchT = moto ? ((f < 0 || brakeKey) && this.speed > 1.5 ? 0.024 : f > 0 && ratio < 0.7 && this.shiftT <= 0.04 ? -0.02 : 0) : this.h.leans ? 0 : f > 0 && this.speed < maxFwd * 0.6 ? -0.025 : (f < 0 || brakeKey) && this.speed > 1 ? 0.04 : 0;
    this.pitch += (pitchT - this.pitch) * (1 - Math.exp(-5 * dt));
    this.sync();
    return impact;
  }

  /** how far it leans or rolls with this much sideways pull */
  lean(dt: number, lateral: number) {
    const rollT = this.h.leans
      ? -Math.atan(lateral / LEAN_45)
      : THREE.MathUtils.clamp(lateral * 0.025 * (this.h.grip ? 0.35 : this.h.half > 2 ? 0.5 : 1), -0.12, 0.12);
    this.roll += (rollT - this.roll) * (1 - Math.exp(-(this.h.leans ? 12 : 6) * dt));
  }

  /** which gear, and how fast that lets the engine turn */
  private shiftGear(dt: number, gas: boolean) {
    const n = this.h.gears ?? (this.h.leans || this.type.name === 'tuktuk' ? 4 : 5), v = Math.max(0, this.speed), top = (g: number) => this.h.maxFwd * Math.pow(g / n, 1.25);
    this.shiftT -= dt;
    let g = Math.max(1, this.gear);
    if (g < n && v > top(g) * 0.93) g++; else if (g > 1 && v < top(g - 1) * 0.72) g--;
    if (g !== this.gear) { this.gear = g; this.shiftT = 0.16; }
    const lo = g > 1 ? top(g - 1) * 0.5 : 0, to = Math.min(1, 0.22 + 0.78 * Math.max(0, (v - lo) / (top(g) - lo))) * (this.shiftT > 0 && gas ? 0.72 : 1);
    this.revs += (Math.max(to, gas && v < 2 ? 0.45 : 0) - this.revs) * (1 - Math.exp(-14 * dt));
  }

  /** the wheels turn by as far as it has gone */
  private spinWheels() {
    const roll = (this.body.material as THREE.Material).userData.roll.value as THREE.Vector2, r = (this.whole.userData.wheel as number) || 0.32;
    const by = ((this.pos.x - this.last.x) * Math.sin(this.heading) + (this.pos.z - this.last.z) * Math.cos(this.heading)) / r;
    this.last.copy(this.pos);
    // (no further than this in one picture, or they would seem to stand still or go backwards)
    const most = 0.45 / this.steps;
    if (Math.abs(by) < 40) this.turned = (this.turned + THREE.MathUtils.clamp(by, -most, most)) % (Math.PI * 2);
    roll.set(this.turned, this.shownSteer);
  }

  /** up and down the raised roads: everywhere else the ground is flat */
  private climb(dt: number, collision: Collision) {
    const d = collision.decks, y = d?.level(this.pos.x, this.pos.z, this.pos.y, 1, 1.5) ?? 0, hx = Math.sin(this.heading), hz = Math.cos(this.heading);
    const want = y > 0 ? d!.slope(this.pos.x, this.pos.z, y, hx, hz, Math.max(0.8, this.h.half)) : 0;
    this.pos.y = y;
    this.slope += (want - this.slope) * (1 - Math.exp(-10 * dt));
  }
  private slope = 0;

  sync() {
    this.outline();
    this.group.position.set(this.pos.x, this.pos.y + ROAD_Y + (this.fallen ? 0.2 * Math.min(1, Math.abs(this.roll)) : 0), this.pos.z);
    this.group.rotation.set(-Math.atan(this.slope), this.heading, 0, 'YXZ');
    this.body.rotation.set(this.pitch, 0, this.roll);
    this.spinWheels();
  }
}

/** The tuk-tuks parked around the map. */
export class TukTuk extends Vehicle {
  constructor(color: number) { super(0, color); }
}
