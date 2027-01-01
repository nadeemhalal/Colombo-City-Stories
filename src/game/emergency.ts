import * as THREE from 'three';
import { VEHICLE_TYPES, trafficShape, typeIndex, vehicleMaterial } from '../traffic/models';
import { BARS } from '../traffic/livery';
import { roofOf, type Agent, type Circle, type Traffic, type Box } from '../traffic/traffic';
import type { Actor, Ped, Pedestrians } from '../people/pedestrians';
import type { Collision } from '../world/collision';
import type { Services, Site } from '../world/services';
import { looks, type Look } from '../people/looks';
import type { BusJob } from './busJob';
import type { Trouble } from './trouble';
import type { Wallet } from './wallet';
import { Chaser } from './chase';
import { ahead } from './roadblock';
import { Eye } from './eye';
import type { Vehicle } from '../player/vehicle';

/** as many police vehicles as ever come at once; two officers in each, and two more for one he steals */
const CREWS = 3, GUARDS = 4, BLOCKERS = 4;
/** a siren further off than this is lost in the noise of the city (m) */
const HEARD = 150;
let n = 23;
const rand = () => (n = (n * 16807) % 2147483647) / 2147483647;
/** everybody in uniform who goes where this file sends them; handed to the crowd when it is made */
export const STAFF: { id: string; look: Look }[] = [
  ...Array.from({ length: CREWS * 2 + 2 }, (_, i) => ({ id: `cop${i}`, look: looks.officer(rand, i === 2 || i === 5) })),
  ...Array.from({ length: GUARDS }, (_, i) => ({ id: `guard${i}`, look: looks.officer(rand, i % 2 === 1) })),
  ...Array.from({ length: BLOCKERS }, (_, i) => ({ id: `block${i}`, look: looks.officer(rand, i === 1) })),
  { id: 'medic0', look: looks.paramedic(rand) }, { id: 'medic1', look: looks.paramedic(rand, true) },
  { id: 'medic2', look: looks.paramedic(rand) }, { id: 'medic3', look: looks.paramedic(rand, true) },
  { id: 'ward0', look: looks.medical(rand) }, { id: 'ward1', look: looks.medical(rand, true) },
];

interface Unit {
  kind: 'police' | 'ambulance'; crew: Actor[];
  /** driving along the lanes like everybody else, or wherever it likes, after him; neither: they are on foot */
  a: Agent | null; car: Chaser | null;
  /** on its way; after him; the crew on foot; the crew going back to it; nothing more to do here */
  state: 'coming' | 'chase' | 'out' | 'back' | 'leave';
  t: number; planT: number;
  /** where it was last told to go */
  gx: number; gz: number;
}
/** a road closed in front of him */
interface Closed { x: number; z: number; dx: number; dz: number; cars: Vehicle[]; men: Actor[]; cones: [number, number][]; t: number }
/** by stars: cars after him at once, and roads closed at once */
const CARS = [0, 1, 2, 3, 3, 3], CLOSED = [0, 0, 0, 0, 1, 2];
/** a police car or ambulance standing by a station or hospital */
interface Bay { type: number; x: number; z: number; h: number; gone: boolean }

export interface Scene {
  player: { pos: THREE.Vector3 };
  /** in a vehicle: its speed (null on foot) */
  driving(): number | null;
  vehicle(): Vehicle | null;
  /** which way he is going */
  heading(): number;
  /** somewhere they can get at him */
  reachable(): boolean;
  /** his own health, once the paramedics have seen to him */
  mended(): void;
  siren(volume: number, two: boolean): void;
  ding(): void;
  /** a vehicle out of traffic becomes one that can go anywhere; and gone for good */
  adopt(info: ReturnType<Traffic['take']>): Vehicle;
  scrap(v: Vehicle): void;
  /** can he see something of this size there? */
  seen(x: number, z: number, r: number): boolean;
  /** out of sight from above wherever he stands (in a room) */
  indoors(): boolean;
  way(x: number, z: number, tx: number, tz: number): number[] | null;
}

/** Police who come when they are called and paramedics who look after the hurt, with the lamps, the men at the doors and the cars outside. */
export class Emergency {
  group = new THREE.Group();
  units: Unit[] = [];
  /** he has rung 1990 himself */
  forMe = false;
  private waitT = 0;
  private lookT = 0;
  private sirenT = 0;
  private holdT = 0;
  private sendT = 0;
  private bays: Bay[] = [];
  private close: Bay[] = [];
  private closeT = 0;
  private fleet: THREE.InstancedMesh[] = [];
  private glow: THREE.InstancedMesh;
  private T = 0;
  private m4 = new THREE.Matrix4(); private q = new THREE.Quaternion(); private v = new THREE.Vector3(); private s = new THREE.Vector3(); private c = new THREE.Color();
  private up = new THREE.Vector3(0, 1, 0);
  private posted: (Site | null)[] = [null, null, null];

  /** the helicopter */
  eye: Eye;
  private closed: Closed[] = []; private closeIn = 0;
  /** their cars left standing where a road was closed: taken away when nobody looks */
  private litter: Vehicle[] = [];
  private cones: THREE.InstancedMesh;
  /** police cars he has run into, and when (s) */
  private blamed = new Map<Vehicle, number>();

  constructor(private traffic: Traffic, private lines: BusJob, private peds: Pedestrians, private sites: Services, private collision: Collision, private trouble: Trouble, private wallet: Wallet, private scene: Scene, private dry: (x: number, z: number) => boolean) {
    this.group.name = 'emergency';
    const g = traffic.graph;
    // vehicles at the kerb by each station and hospital
    for (const s of sites.sites) {
      const kinds = s.kind === 'police' ? ['policejeep', 'policecar', 'policecar'] : s.er ? ['ambulance', 'ambulance'] : s.minor ? [] : ['ambulance'];
      const spots: { x: number; z: number; h: number; d: number }[] = [];
      for (const id of g.edgesNear(s.x, s.z, 70)) {
        const e = g.edges[id], A = g.nodes[e.a];
        if (e.cls === 0 || e.up || e.len < 12) continue;
        for (let k = 5; k < e.len - 5; k += 2.5) {
          const off = e.w / 2 + 1.15, x = A.x + e.dx * k + e.dz * off, z = A.z + e.dz * k - e.dx * off, d = Math.hypot(x - s.x, z - s.z);
          if (d > 45 || d < 5.5 || !dry(x, z)) continue;
          // room for the whole length of it, clear of other roads
          if ([-2.2, 0, 2.2].some((q) => { const p = { x: x + e.dx * q, z: z + e.dz * q }; collision.resolve(p, 1.05, 0.2); return Math.hypot(p.x - x - e.dx * q, p.z - z - e.dz * q) > 0.02; })) continue;
          if (g.edgesNear(x, z, 30).some((o) => { const b = g.edges[o], B = g.nodes[b.a], u = Math.max(0, Math.min(b.len, (x - B.x) * b.dx + (z - B.z) * b.dz)); return b.cls !== e.cls && Math.hypot(B.x + b.dx * u - x, B.z + b.dz * u - z) < b.w / 2 + 1.1; })) continue;
          spots.push({ x, z, h: Math.atan2(e.dx, e.dz), d });
        }
      }
      // no street close by: in the yard, beside the porch
      if (spots.length < 2) for (const k of [1, -1]) for (const o of [4.2, 10.8]) for (const out of [1.6, 3.4]) {
        const u = (s.w / 2 + o) * k, x = s.wx + s.nz * u + s.nx * out, z = s.wz - s.nx * u + s.nz * out, h = s.h + Math.PI / 2;
        if (!dry(x, z) || spots.some((p) => Math.hypot(p.x - x, p.z - z) < 6.4)) continue;
        if ([-2.4, -1.2, 0, 1.2, 2.4].some((q) => { const p = { x: x + Math.sin(h) * q, z: z + Math.cos(h) * q }; collision.resolve(p, 1.1, 0.2); return Math.hypot(p.x - x - Math.sin(h) * q, p.z - z - Math.cos(h) * q) > 0.02; })) continue;
        if (g.edgesNear(x, z, 30).some((e) => { const b = g.edges[e], B = g.nodes[b.a], u = Math.max(0, Math.min(b.len, (x - B.x) * b.dx + (z - B.z) * b.dz)); return Math.hypot(B.x + b.dx * u - x, B.z + b.dz * u - z) < b.w / 2 + 1.5; })) continue;
        spots.push({ x, z, h, d: 40 + o });
      }
      spots.sort((a, b) => a.d - b.d);
      for (const k of kinds) {
        const at = spots.find((p) => this.bays.every((b) => Math.hypot(b.x - p.x, b.z - p.z) > 6.4));
        if (at) this.bays.push({ type: typeIndex(k), x: at.x, z: at.z, h: at.h, gone: false });
      }
    }
    for (const k of ['policecar', 'policejeep', 'ambulance']) {
      const m = new THREE.InstancedMesh(trafficShape(VEHICLE_TYPES[typeIndex(k)]), vehicleMaterial(), 8);
      m.castShadow = m.receiveShadow = true; m.count = 0; m.userData.type = typeIndex(k);
      for (let i = 0; i < 8; i++) m.setColorAt(i, this.c.setHex(0xffffff));
      this.fleet.push(m); this.group.add(m);
    }
    // the flashing lamps: soft discs turned to the camera
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d')!, r = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.16, 'rgba(255,255,255,0.75)'); r.addColorStop(0.4, 'rgba(255,255,255,0.18)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = r; x.fillRect(0, 0, 64, 64);
    this.glow = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }), 16);
    this.glow.frustumCulled = false; this.glow.count = 0; this.glow.setColorAt(0, this.c);
    this.group.add(this.glow);
    this.eye = new Eye(collision); this.group.add(this.eye.group);
    this.cones = new THREE.InstancedMesh(coneShape(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), 6);
    this.cones.count = 0; this.cones.castShadow = true; this.cones.frustumCulled = false; this.group.add(this.cones);
    peds.onHurt = () => { if (!this.busy('ambulance')) this.waitT = 5; };
  }

  private busy(k: Unit['kind']) { return this.units.some((u) => u.kind === k); }
  private put(a: Actor, x: number, z: number, h: number) {
    a.on = true; a.held = a.watch = a.safe = false; a.chat = false; a.heading = h; a.tx = a.ped.x = x; a.tz = a.ped.z = z;
    a.beg = false;
    this.peds.fresh(a.ped); a.ped.heading = h;
  }
  /** where a unit's vehicle is */
  private at(u: Unit) {
    if (u.a) return u.a.edge >= 0 ? u.a : null;
    const v = u.car?.v;
    return v ? { x: v.pos.x, y: v.pos.y, z: v.pos.z, heading: v.heading, speed: v.speed, type: v.typeIndex } : null;
  }
  /** everybody who drives after him */
  get cars(): Chaser[] { return this.units.flatMap((u) => (u.car && !u.car.done ? [u.car] : [])); }
  /** vehicles that belong to somebody here */
  owns(v: Vehicle) { return this.units.some((u) => u.car?.v === v) || this.closed.some((c) => c.cars.includes(v)) || this.litter.includes(v); }
  /** police cars he could run into: those after him and those across the road */
  get targets(): Vehicle[] { return [...this.units.flatMap((u) => (u.kind === 'police' && u.car ? [u.car.v] : [])), ...this.closed.flatMap((c) => c.cars), ...this.litter]; }
  /** he has run into this one, this hard: enough of that and it is a wreck */
  rammed(v: Vehicle, hard: number, vx: number, vz: number) {
    if (hard < 4) return;
    v.hurt(hard * 1.35, 0, 1); this.blamed.set(v, this.T);
    // one across the road is pushed out of the way, if what hits it is heavy enough
    if (!v.manned) v.shove(vx, vz, (Math.random() - 0.5) * 0.8);
  }
  /** a wreck, and his doing: once */
  private wrecked(v: Vehicle) {
    if (v.health > 0 || !this.blamed.has(v)) return;
    const mine = this.T - this.blamed.get(v)! < 12;
    this.blamed.delete(v);
    if (mine) this.trouble.report('wreck', this.scene.player.pos.x, this.scene.player.pos.z, true, 'police');
  }
  /** where they all are, for the map */
  marks() { return this.units.filter((u) => u.state !== 'leave').flatMap((u) => { const q = this.at(u); return q ? [{ x: q.x, z: q.z, kind: u.kind }] : []; }).concat(this.closed.map((c) => ({ x: c.x, z: c.z, kind: 'police' as const })), this.eye.on ? [{ x: this.eye.pos.x, z: this.eye.pos.z, kind: 'police' as const }] : []); }

  // ---------------------------------------------------------------- getting there

  private route(a: Agent, x: number, z: number) {
    let best: { edges: number[]; len: number; cost: number } | null = null;
    for (const k of this.lines.kerbs(x, z, 110)) {
      const w = this.lines.between(a.edge, a.s, k.id, k.s);
      if (w && w.len < 2500 && (!best || w.len + k.cost < best.cost)) best = { ...w, cost: w.len + k.cost };
    }
    return best;
  }
  private send(kind: Unit['kind'], x: number, z: number, type: string): boolean {
    const T = this.traffic, k = typeIndex(type), me = new THREE.Vector3(x, 0, z);
    const free = T.agents.filter((a) => a.type === k && !a.hire && a.crashT <= 0);
    let got: { a: Agent; w: { edges: number[]; len: number } } | null = null;
    // one that is about already, or one from round the corner
    for (const a of free) if (a.edge >= 0 && a.y < 1 && Math.hypot(a.x - x, a.z - z) < 220) { const w = this.route(a, x, z); if (w && w.len < 380 && (!got || w.len < got.w.len)) got = { a, w }; }
    if (!got) for (const a of free) for (let i = 0; i < 8 && !got; i++) if (T.bring(a, me, 80, 200)) { const w = this.route(a, x, z); if (w && w.len < 230 + i * 70) got = { a, w }; }
    if (!got) return false;
    const { a, w } = got;
    T.hire(a, w.edges, w.len);
    // (after one star they come as on any other round: no siren, and they wait at the lights)
    a.siren = kind !== 'police' || this.trouble.count > 1;
    this.units.push({ kind, a, car: null, crew: this.crew(kind), state: 'coming', t: 0, planT: 2, gx: x, gz: z });
    return true;
  }
  /** two who have nothing to do */
  private crew(kind: Unit['kind']): Actor[] {
    const used = new Set([...this.units.flatMap((u) => u.crew), ...this.left, ...this.strays.map((q) => q.c)]), role = kind === 'police' ? 'cop' : 'medic';
    return STAFF.filter((s) => s.id.startsWith(role)).map((s) => this.peds.cast.get(s.id)!).filter((q) => !used.has(q)).slice(0, 2);
  }
  /** a police car from round the corner, already after him */
  private ambush(p: THREE.Vector3, h: number): boolean {
    const crew = this.crew('police'), g = this.traffic.graph;
    if (!crew.length) return false;
    const near = g.edgesNear(p.x, p.z, 170);
    let best: [number, number, number] | null = null, bs = 1e9;
    for (let k = 0; k < 40 && near.length; k++) {
      const e = g.edges[near[Math.floor(Math.random() * near.length)]], n = g.nodes[e.a];
      if (e.cls > 5 || e.up || e.len < 14 || e.w < 5) continue;
      const s = 6 + Math.random() * (e.len - 12), off = e.w / 4, x = n.x + e.dx * s + e.dz * off, z = n.z + e.dz * s - e.dx * off, d = Math.hypot(x - p.x, z - p.z);
      if (d < 55 || d > 165 || this.scene.seen(x, z, 2.5) || this.traffic.agents.some((a) => a.edge >= 0 && Math.hypot(a.x - x, a.z - z) < 7) || this.cars.some((c) => Math.hypot(c.v.pos.x - x, c.v.pos.z - z) < 8)) continue;
      // from behind him rather than head-on, and already pointing his way
      const ahead = ((x - p.x) * Math.sin(h) + (z - p.z) * Math.cos(h)) / d, to = (e.dx * (p.x - x) + e.dz * (p.z - z)) / d, score = d * 0.4 + ahead * 25 - to * 45;
      if (score < bs) { bs = score; best = [x, z, Math.atan2(e.dx, e.dz)]; }
    }
    if (!best) return false;
    const w = this.scene.way(best[0], best[1], p.x, p.z);
    if (!w) return false;
    let len = 0;
    for (let i = 2; i < w.length; i += 2) len += Math.hypot(w[i] - w[i - 2], w[i + 1] - w[i - 1]);
    if (len > 420) return false;
    const v = this.scene.adopt({ type: typeIndex(Math.random() < 0.5 ? 'policejeep' : 'policecar'), inst: 1, color: 0xffffff, x: best[0], y: 0, z: best[1], heading: best[2], speed: 0 });
    v.fuel = 1; v.speed = 9;
    this.units.push({ kind: 'police', a: null, car: new Chaser(v), crew, state: 'chase', t: 0, planT: 0, gx: p.x, gz: p.z });
    return true;
  }
  /** out of the lane and after him */
  private loose(u: Unit) {
    if (!u.a) return;
    const sp = u.a.speed, v = this.scene.adopt(this.traffic.take(u.a));
    v.fuel = 1; v.speed = sp;
    u.a = null; u.car = new Chaser(v); u.state = 'chase'; u.t = 0;
  }

  // ---------------------------------------------------------------- when he takes one of theirs

  /**
   * He is taking (or has wrecked) a police vehicle or an ambulance: whoever was in it gets out of it. false: it is
   * nobody's here. wrecked: they climb out of it, and it stays where it is.
   */
  robbed(type: number, at: { x: number; z: number; heading: number }, from: { a?: Agent; v?: Vehicle }): boolean {
    const name = VEHICLE_TYPES[type].name, kind = name.startsWith('police') ? 'police' : name === 'ambulance' ? 'ambulance' : null;
    if (!kind) return false;
    const shut = from.v && this.closed.find((c) => c.cars.includes(from.v!));
    if (shut) { shut.cars.splice(shut.cars.indexOf(from.v!), 1); this.after(shut); this.trouble.callT = 0; return true; }
    if (from.v && this.litter.includes(from.v)) { this.litter.splice(this.litter.indexOf(from.v), 1); this.trouble.callT = 0; return true; }
    let u = this.units.find((q) => (from.a && q.a === from.a) || (from.v && q.car?.v === from.v)) ?? null;
    // the crew is out already: they have seen it
    const inside = !u || u.state === 'coming' || u.state === 'chase' || u.state === 'leave';
    if (!u) this.units.push((u = { kind, a: null, car: null, crew: this.crew(kind), state: 'out', t: 0, planT: 0, gx: at.x, gz: at.z }));
    u.car?.release(); u.car = null; u.a = null; u.state = 'out'; u.t = 0;
    if (inside) u.crew.forEach((c, i) => {
      const [x, z] = this.beside(type, at, i, 1.1);
      this.put(c, x, z, Math.atan2(at.x - x, at.z - z));
    });
    if (kind === 'ambulance') this.dismay(u); else { this.trouble.callT = 0; if (inside) this.mercy = 4; }
    return true;
  }
  /** one that stood outside a station: whoever stands at its door saw it */
  taken(b: Bay) {
    if (!VEHICLE_TYPES[b.type].name.startsWith('police')) return;
    const crew = STAFF.filter((s) => s.id.startsWith('guard')).map((s) => this.peds.cast.get(s.id)!).filter((c) => c.on && !c.ped.hurt && Math.hypot(c.ped.x - b.x, c.ped.z - b.z) < 60 && !this.units.some((u) => u.crew.includes(c)));
    if (!crew.length) return;
    for (const c of crew) c.chat = false;
    this.units.push({ kind: 'police', a: null, car: null, crew, state: 'out', t: 0, planT: 0, gx: b.x, gz: b.z });
    this.trouble.callT = 0;
  }
  /** paramedics whose ambulance is gone: hands up, a few steps back, and off */
  private strays: { c: Actor; t: number }[] = [];
  /** nobody on foot walks through a vehicle */
  private outside() {
    const his = this.scene.vehicle(), cars: { x: number; z: number; heading: number; type: number }[] = his ? [{ x: his.pos.x, z: his.pos.z, heading: his.heading, type: his.typeIndex }] : [];
    for (const u of this.units) { const q = u.state !== 'leave' ? this.at(u) : null; if (q) cars.push(q); }
    if (cars.length) for (const c of [...this.units.flatMap((u) => u.crew), ...this.strays.map((q) => q.c)]) if (c.on) for (const v of cars) {
      const t = VEHICLE_TYPES[v.type], s = Math.sin(v.heading), k = Math.cos(v.heading), dx = c.ped.x - v.x, dz = c.ped.z - v.z, lat = dx * k - dz * s, lon = dx * s + dz * k, w = t.width / 2 + 0.36 - Math.abs(lat), l = t.len / 2 + 0.32 - Math.abs(lon);
      if (w <= 0 || l <= 0) continue;
      if (w < l) { const m = (lat < 0 ? -w : w); c.ped.x += k * m; c.ped.z -= s * m; } else { const m = (lon < 0 ? -l : l); c.ped.x += s * m; c.ped.z += k * m; }
    }
  }
  /** seconds before officers who have just been pulled out of their car are on their feet and at him */
  private mercy = 0;
  private dismay(u: Unit) {
    for (const c of u.crew) if (c.on) { c.beg = true; c.held = false; c.watch = true; this.strays.push({ c, t: 0 }); }
    this.units.splice(this.units.indexOf(u), 1);
    this.waitT = 14;
  }
  private wander(dt: number, p: THREE.Vector3) {
    for (const q of [...this.strays]) {
      const c = q.c, d = Math.hypot(c.ped.x - p.x, c.ped.z - p.z) || 1;
      q.t += dt;
      if (c.ped.downT <= 0) {
        if (q.t < 4 && d < 5) { c.tx = c.ped.x + (c.ped.x - p.x) / d; c.tz = c.ped.z + (c.ped.z - p.z) / d; c.speed = 1.3; c.beg = true; }
        else { c.beg = false; c.watch = q.t < 9; c.speed = 1.5; if (q.t < 9) { c.tx = c.ped.x; c.tz = c.ped.z; } else if (Math.hypot(c.tx - c.ped.x, c.tz - c.ped.z) < 1) [c.tx, c.tz] = this.kerb(c.ped.x, c.ped.z, p); }
      }
      if (q.t > 9 && !c.ped.hurt && (d > 90 || (d > 22 && !this.scene.seen(c.ped.x, c.ped.z, 0.8)))) { c.on = false; this.strays.splice(this.strays.indexOf(q), 1); }
    }
  }
  /** a place on the pavement a bit further off from him */
  private kerb(x: number, z: number, p: THREE.Vector3): [number, number] {
    const g = this.traffic.graph;
    let out: [number, number] = [x, z], bs = 0;
    for (const id of g.edgesNear(x, z, 30)) {
      const e = g.edges[id], n = g.nodes[e.a];
      if (e.up || e.cls >= 6) continue;
      for (const k of [0, e.len]) { const o = e.w / 2 + 0.9, qx = n.x + e.dx * k + e.dz * o, qz = n.z + e.dz * k - e.dx * o, d = Math.hypot(qx - x, qz - z), s = Math.hypot(qx - p.x, qz - p.z) - d * 0.3; if (d < 45 && s > bs && !this.collision.pointBlocked(qx, 0.5, qz)) { bs = s; out = [qx, qz]; } }
    }
    return out;
  }
  /** drive on towards a place */
  private steer(u: Unit, x: number, z: number, dt: number) {
    if ((u.planT -= dt) > 0) return;
    const off = Math.hypot(x - u.gx, z - u.gz);
    if (off < 9) return;
    u.planT = 1.6;
    const w = this.route(u.a!, x, z);
    if (!w) return;
    this.traffic.hire(u.a!, w.edges, Math.max(w.len, 4));
    u.a!.siren = u.kind !== 'police' || this.trouble.count > 1; u.gx = x; u.gz = z;
  }
  /** pull up as soon as it can */
  private halt(u: Unit) { const a = u.a!; if (a.hire && !a.hire.there) { const s = this.traffic.progress(a) + 2 + (a.speed * a.speed) / 7; if (a.hire.stop > s + 1) this.traffic.stopAt(a, s); } }
  private doors(u: Unit, i: number): [number, number] { const q = this.at(u); return q ? this.beside(q.type, q, i, 0.55) : [u.crew[i].ped.x, u.crew[i].ped.z]; }
  /** outside the door on one side or the other */
  private beside(type: number, a: { x: number; z: number; heading: number }, i: number, out: number): [number, number] {
    const t = VEHICLE_TYPES[type], hx = Math.sin(a.heading), hz = Math.cos(a.heading);
    for (const s of i ? [-1, 1] : [1, -1]) for (const f of [0.6, -1.2]) {
      const l = (t.width / 2 + out) * s, x = a.x + hx * f + hz * l, z = a.z + hz * f - hx * l;
      if (!this.collision.pointBlocked(x, 0.5, z) && this.dry(x, z)) return [x, z];
    }
    return [a.x - hx * (t.len / 2 + 0.7), a.z - hz * (t.len / 2 + 0.7)];
  }
  private getOut(u: Unit) {
    u.state = 'out'; u.t = 0;
    const h = this.at(u)?.heading ?? 0;
    if (u.car) { u.car.set('hold'); u.car.v.manned = false; }
    u.crew.forEach((c, i) => { if (c.ped.hurt) return; const [x, z] = this.doors(u, i); this.put(c, x, z, h); });
  }
  private recall(u: Unit) { u.state = 'back'; u.t = 0; for (const c of u.crew) c.held = false; }
  private end(u: Unit) {
    for (const c of u.crew) if (!c.ped.hurt) c.on = false; else this.left.push(c);
    if (u.a) { if (u.a.hire) this.traffic.dismiss(u.a); u.a.siren = false; }
    if (u.car) { u.car.release(); this.scene.scrap(u.car.v); }
    this.units.splice(this.units.indexOf(u), 1);
  }
  private sees(x: number, z: number, px: number, pz: number, far: number) {
    const d = Math.hypot(px - x, pz - z);
    if (d > far) return false;
    for (let s = 2; s < d - 1; s += 2.5) if (this.collision.pointBlocked(x + ((px - x) * s) / d, 1.5, z + ((pz - z) * s) / d)) return false;
    return true;
  }

  // ---------------------------------------------------------------- once a frame

  /** hold: not now (an episode is on, or he is in a scene) */
  update(dt: number, hold: boolean) {
    const p = this.scene.player.pos, W = this.trouble;
    this.T += dt;
    this.stand(dt, p);
    if (hold) { for (const u of [...this.units]) if (u.kind === 'police') this.end(u); for (const c of [...this.closed]) this.open(c, true); this.eye.off(); }
    const speed = this.scene.driving(), can = this.scene.reachable() && !hold;

    // police: more of them the more he is wanted for
    this.sendT -= dt;
    const all = this.units.filter((u) => u.kind === 'police'), cops = all.filter((u) => u.state !== 'back' && u.state !== 'leave' && u.crew.some((c) => !c.ped.hurt));
    const quick = (speed ?? 0) > 4, want = CARS[W.count];
    if (W.count && can && W.callT <= 0 && this.sendT <= 0 && cops.length < want && all.length < CREWS + 1) {
      const facing = this.scene.heading();
      const ok = quick ? this.ambush(p, facing) || this.send('police', W.x, W.z, 'policecar') : this.send('police', W.x, W.z, W.count > 1 && !cops.length ? 'policejeep' : 'policecar') || this.send('police', W.x, W.z, 'policejeep') || this.ambush(p, facing);
      this.sendT = ok ? [7, 9, 7, 4, 3.5, 3][W.count] : 1.5;
    }
    if ((this.lookT -= dt) <= 0) {
      this.lookT = 0.3;
      W.near = Infinity; W.seen = false;
      if (this.eye.on && (can || this.scene.indoors())) W.near = Math.hypot(this.eye.pos.x - p.x, this.eye.pos.z - p.z);
      // (indoors they can't see him, but they are still about)
      if (can || (this.scene.indoors() && !hold)) for (const u of this.units) if (u.kind === 'police' && u.state !== 'back' && u.state !== 'leave') {
        const q0 = this.at(u);
        for (const q of u.state === 'out' ? u.crew.filter((c) => c.on && !c.ped.hurt).map((c) => c.ped) : q0 ? [q0] : []) {
          W.near = Math.min(W.near, Math.hypot(q.x - p.x, q.z - p.z));
          if (can && Math.abs(p.y) < 3 && this.sees(q.x, q.z, p.x, p.z, u.state === 'out' ? 55 : 95)) W.seen = true;
        }
      }
      // and those standing at a closed road, who are waiting for him
      if (can) for (const c of this.closed) for (const m of c.men) if (!m.ped.hurt) {
        W.near = Math.min(W.near, Math.hypot(m.ped.x - p.x, m.ped.z - p.z));
        if (Math.abs(p.y) < 3 && this.sees(m.ped.x, m.ped.z, p.x, p.z, 70)) W.seen = true;
      }
    }
    // (every time, and not only when they look: its light is on him or it isn't)
    W.air = can && this.eye.sees;
    if (W.air) { W.seen = true; }
    this.shut(dt, p, speed, can);
    this.hover(dt, p, can);
    let grab = false;
    this.wander(dt, p);
    for (const u of [...this.units]) {
      u.t += dt;
      if (u.kind !== 'police') { this.aid(u, dt, !u.a || u.a.edge < 0 || !u.a.hire, p); continue; }
      const at = this.at(u), lost = u.a ? u.a.edge < 0 || !u.a.hire : !u.car, dp = at ? Math.hypot(at.x - p.x, at.z - p.z) : Infinity;
      if (u.state === 'leave') {
        const c = u.car;
        if (!c || c.done || (at && dp > 45 && !this.scene.seen(at.x, at.z, 2.5)) || dp > 230 || u.t > 90) { this.end(u); continue; }
        if (c.mode !== 'leave' || (c.t > 25 && dp < 60)) { const h = Math.random() * 6.28; c.set('hold'); c.set('leave', p.x + Math.sin(h) * 320, p.z + Math.cos(h) * 320); }
        continue;
      }
      // nobody is wanted any more
      if (!W.count && u.state !== 'back') {
        if (u.state === 'out') { if (lost) { this.disperse(u); continue; } this.recall(u); }
        else if (u.car) { u.state = 'leave'; u.t = 0; continue; }
        else { this.end(u); continue; }
      }
      const d = at ? Math.hypot(at.x - W.x, at.z - W.z) : 0;
      if (u.state === 'coming') {
        if (lost) { this.end(u); continue; }
        if (quick && dp < 110 && (W.seen || dp < 60 || d < 40)) { this.loose(u); continue; }
        this.steer(u, W.x, W.z, dt);
        if (d < (quick ? 9 : 20)) this.halt(u);
        if (!quick && u.a!.speed < 1 && (d < 28 || (u.a!.hire!.there && d < 120))) this.getOut(u);
        // he is long gone from here: another one, nearer to him
        else if ((u.t > 12 && dp > 280 && !this.scene.seen(u.a!.x, u.a!.z, 2.5)) || (u.t > 60 && d > 120)) { this.end(u); this.sendT = 0; continue; }
      } else if (u.state === 'chase') {
        const c = u.car!, stop = speed === null ? 15 : 11, n = W.count;
        // one star: they follow him about. Two: after him. From three on into him, with one of them in front
        c.eager = n < 2 ? 2 : n < 3 ? 5 : 11; c.push = n > 2 ? 2.2 : 0; c.block = n > 2 && u === cops.filter((q) => q.car)[1];
        this.wrecked(c.v);
        if (c.v.dead) { this.getOut(u); continue; }
        if (!W.seen) c.set('go', W.x, W.z); else if (!quick && dp < stop) c.set('hold'); else c.set('hunt');
        if (Math.abs(c.v.speed) < 1.6 && ((!quick && dp < stop + 6 && W.seen) || (!W.seen && !quick && d < 9))) { this.getOut(u); continue; }
        if (dp > 260 || (c.stuckT > 5 && dp > 40)) if (!this.scene.seen(at!.x, at!.z, 2.5)) { this.end(u); this.sendT = Math.min(this.sendT, 0.5); continue; }
        if (c.stuckT > 9) { if (dp < 60 && !quick) this.getOut(u); else c.stuckT = 1; }
      } else if (u.state === 'out') {
        u.crew.forEach((c, i) => {
          if (c.ped.downT > 0 || c.ped.stunT > 0 || !c.on) return;
          // straight at him if they see him, else to where he was
          const k = i ? 0.7 : -0.7;
          c.tx = W.x + (W.seen ? 0 : k); c.tz = W.z; c.speed = W.count > 1 ? 4.8 : 3.6; c.watch = true;
          const his = this.scene.vehicle();
          if (his && W.seen) {
            // to one of the doors, round the end of it if they are on the other side
            const sx = Math.sin(his.heading), sz = Math.cos(his.heading), dx = c.ped.x - his.pos.x, dz = c.ped.z - his.pos.z, w = his.type.width / 2 + 0.5, l = his.type.len / 2 + 0.6, lat = dx * sz - dz * sx, lon = dx * sx + dz * sz, want = i ? 1 : -1;
            const across = lat * want < 0, side = across && Math.abs(lon) < l - 0.1 ? -want * w : want * w, end = across ? (lon < 0 ? -l : l) : 0.4;
            c.tx = his.pos.x + sz * side + sx * end; c.tz = his.pos.z - sx * side + sz * end;
          }
          const far = Math.hypot(c.ped.x - p.x, c.ped.z - p.z);
          if (can && W.count && far < (speed === null ? 1.5 : 3) && Math.abs(p.y) < 1.6 && Math.abs(speed ?? 0) < 2) grab = true;
        });
        const up = u.crew.filter((c) => c.on && !c.ped.hurt);
        if (!up.length) { this.left.push(...u.crew); if (u.a) this.traffic.dismiss(u.a); if (u.car) { u.car.release(); } this.units.splice(this.units.indexOf(u), 1); continue; }
        const nearest = Math.min(...up.map((c) => Math.hypot(c.ped.x - p.x, c.ped.z - p.z)));
        if (lost) { if (nearest > 55 && u.t > 6) { this.disperse(u); continue; } }
        else if (u.car?.v.dead) { if (nearest > 55) { this.disperse(u); continue; } }
        else if ((quick && nearest > 7 && u.t > 1) || nearest > 60) this.recall(u);
      } else if (this.home(u, lost)) {
        if (u.car && !u.car.done) { u.car.v.manned = true; u.state = W.count ? 'chase' : 'leave'; u.t = 0; if (W.count) u.car.set('go', W.x, W.z); continue; }
        if (!W.count || lost) { this.end(u); continue; }
        u.state = 'coming'; u.t = 0; u.gx = 1e9; u.planT = 0;
      }
    }
    this.mercy -= dt;
    this.outside();
    this.holdT = grab && this.mercy <= 0 ? this.holdT + dt : 0;
    if (this.holdT > 0.35 && W.count) { this.holdT = 0; W.caught(); for (const u of [...this.units]) if (u.kind === 'police') this.end(u); }
    // officers left lying: gone once they have been looked after
    for (const c of [...this.left]) if (!c.ped.hurt && c.ped.downT <= 0 && Math.hypot(c.ped.x - p.x, c.ped.z - p.z) > 60) { c.on = false; this.left.splice(this.left.indexOf(c), 1); }

    // an ambulance for whoever can't get up
    if (!this.busy('ambulance') && !hold) {
      const next = this.patient(p.x, p.z, 320);
      if ((next || this.forMe) && (this.waitT -= dt) <= 0) {
        const at = this.forMe ? p : next!;
        if (!this.send('ambulance', at.x, at.z, 'ambulance')) { this.waitT = 5; if (this.forMe) { this.forMe = false; this.wallet.toast('The ambulance can’t reach you here. Get closer to a road and ring again.', 6); } }
      }
    }
    this.sound(dt, p);
  }
  // ---------------------------------------------------------------- four stars: roads closed in front of him

  private shut(dt: number, p: THREE.Vector3, speed: number | null, can: boolean) {
    const W = this.trouble, h = this.scene.heading();
    this.closeIn -= dt;
    if (can && W.count > 3 && W.seen && (speed ?? 0) > 6 && this.closeIn <= 0 && this.closed.length < CLOSED[W.count]) this.closeIn = this.block(p, h) ? (W.count > 4 ? 9 : 14) : 1;
    for (const c of [...this.closed]) {
      c.t += dt;
      for (const v of c.cars) this.wrecked(v);
      const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), past = dx * c.dx + dz * c.dz > 12;
      // he has stopped at it, or got out of his car there: now they come for him
      if (can && W.count && W.seen && d < 32 && (speed ?? 0) < 2.5 && this.units.filter((u) => u.kind === 'police').length < CREWS + 2) { this.after(c); continue; }
      if (!W.count || d > 330 || (past && d > 70) || (c.t > 50 && d > 120)) { if (!this.scene.seen(c.x, c.z, 5) || d > 260) this.open(c, true); else if (!W.count) this.after(c); }
    }
    for (const v of [...this.litter]) if (Math.hypot(v.pos.x - p.x, v.pos.z - p.z) > 45 && !this.scene.seen(v.pos.x, v.pos.z, 2.5)) { this.litter.splice(this.litter.indexOf(v), 1); this.scene.scrap(v); }
    let n = 0;
    for (const c of this.closed) for (const [x, z] of c.cones) if (n < 6) this.cones.setMatrixAt(n++, this.m4.makeTranslation(x, 0.07, z));
    if (n || this.cones.count) this.cones.instanceMatrix.needsUpdate = true;
    this.cones.count = n;
  }
  /** closes the road he is on, far enough ahead that he can turn off or look for the way past */
  private block(p: THREE.Vector3, h: number): boolean {
    const busy = new Set([...this.closed.flatMap((c) => c.men), ...this.units.flatMap((u) => u.crew), ...this.strays.map((q) => q.c), ...this.left]), men = STAFF.filter((s) => s.id.startsWith('block')).map((s) => this.peds.cast.get(s.id)!).filter((c) => !busy.has(c)).slice(0, 2);
    if (!men.length) return false;
    for (const s of ahead(this.traffic.graph, p.x, p.z, h, 95, 300)) {
      if ((s.d < 190 && this.scene.seen(s.x, s.z, 5)) || this.closed.some((c) => Math.hypot(c.x - s.x, c.z - s.z) < 110)) continue;
      if (s.cars.some((c) => !this.dry(c.x, c.z) || this.traffic.around(c.x, c.z, 7.5).length || [-1.6, 0, 1.6].some((k) => this.collision.pointBlocked(c.x + Math.sin(c.h) * k, 0.6, c.z + Math.cos(c.h) * k)))) continue;
      const cars = s.cars.map((c, i) => { const v = this.scene.adopt({ type: typeIndex(i ? 'policejeep' : 'policecar'), inst: 1, color: 0xffffff, x: c.x, y: 0, z: c.z, heading: c.h, speed: 0 }); v.fuel = 1; return v; });
      men.forEach((c, i) => { const [x, z] = s.men[i]; this.put(c, x, z, Math.atan2(-s.dx, -s.dz)); });
      this.closed.push({ x: s.x, z: s.z, dx: s.dx, dz: s.dz, cars, men, cones: s.cones, t: 0 });
      return true;
    }
    return false;
  }
  /** the officers leave their cars standing and go after him */
  private after(c: Closed) {
    this.closed.splice(this.closed.indexOf(c), 1);
    this.litter.push(...c.cars);
    this.units.push({ kind: 'police', a: null, car: null, crew: c.men, state: 'out', t: 0, planT: 0, gx: c.x, gz: c.z });
  }
  /** the road is free again */
  private open(c: Closed, gone: boolean) {
    this.closed.splice(this.closed.indexOf(c), 1);
    for (const m of c.men) if (m.ped.hurt) this.left.push(m); else m.on = false;
    if (gone) for (const v of c.cars) this.scene.scrap(v); else this.litter.push(...c.cars);
  }

  // ---------------------------------------------------------------- five: the helicopter

  /** how dark it is, 0 to 1 (set by lamps) */
  private night = 0;
  private hover(dt: number, p: THREE.Vector3, can: boolean) {
    const W = this.trouble, inside = this.scene.indoors();
    if (W.count > 4 && (can || inside)) this.eye.come(W.x, W.z); else this.eye.leave();
    this.eye.update(dt, W.count ? W.x : p.x, W.count ? W.z : p.z, { x: p.x, y: p.y, z: p.z, hidden: !can }, this.night);
  }

  private left: Actor[] = [];
  /** no vehicle to go back to: they walk off, and are gone once he isn't looking */
  private disperse(u: Unit) {
    for (const c of u.crew) if (c.on) { if (c.ped.hurt) this.left.push(c); else { c.watch = false; this.strays.push({ c, t: 9 }); c.tx = c.ped.x; c.tz = c.ped.z; } }
    if (u.a) this.traffic.dismiss(u.a);
    if (u.car) u.car.release();
    this.units.splice(this.units.indexOf(u), 1);
  }

  private patient(x: number, z: number, r: number): Ped | null {
    let best: Ped | null = null, bd = r;
    for (const q of this.peds.peds) if (q.hurt && q.edge >= 0) { const d = Math.hypot(q.x - x, q.z - z); if (d < bd) { bd = d; best = q; } }
    return best;
  }
  /** paramedics */
  private aid(u: Unit, dt: number, lost: boolean, p: THREE.Vector3) {
    const v = u.a!, me = this.forMe, who = me ? null : this.patient(v.x, v.z, 260), at = me ? p : who;
    if (lost && u.state !== 'out') { this.end(u); this.waitT = 8; return; }
    if (u.state === 'coming') {
      if (!at) { this.end(u); return; }
      this.steer(u, at.x, at.z, dt);
      const d = Math.hypot(v.x - at.x, v.z - at.z);
      if (d < 16) this.halt(u);
      if (v.speed < 0.8 && (d < 24 || v.hire!.there)) this.getOut(u);
      else if (u.t > 90) { if (who) this.peds.revive(who); this.forMe = false; this.end(u); }
      return;
    }
    if (u.state === 'out') {
      if (!at || (me && Math.hypot(p.x - v.x, p.z - v.z) > 90)) { this.forMe = false; this.recall(u); return; }
      let there = 0;
      u.crew.forEach((c, i) => {
        // one at each side
        const h = who ? who.heading : Math.atan2(c.ped.x - at.x, c.ped.z - at.z), s = i ? -1 : 1, r = 0.72, o = who ? 0.7 : 0;
        const x = who ? at.x + Math.cos(h) * r * s - Math.sin(h) * o : at.x + Math.sin(h) * 0.95, z = who ? at.z - Math.sin(h) * r * s - Math.cos(h) * o : at.z + Math.cos(h) * 0.95;
        const far = Math.hypot(c.ped.x - at.x, c.ped.z - at.z), near = far < 1.75;
        if (near && (Math.hypot(c.tx - at.x, c.tz - at.z) > 2.2 || !c.held)) { c.tx = x; c.tz = z; } else if (!near) { c.tx = at.x; c.tz = at.z; }
        c.heading = Math.atan2(at.x - c.ped.x, at.z - c.ped.z); c.speed = 3.1; c.held = near;
        if (near) there++;
      });
      if (there || u.t > 35) {
        if (who) {
          who.care += dt;
          if (who.care > 7) { this.peds.revive(who); this.scene.ding(); u.t = 0; if (!this.patient(v.x, v.z, 60)) this.recall(u); }
        } else if ((this.careT += dt) > 3.5) { this.careT = 0; this.forMe = false; this.scene.mended(); this.recall(u); }
      }
      return;
    }
    if (this.home(u, lost)) { this.end(u); this.waitT = 3; }
  }
  private careT = 0;

  /** the crew walks back to the vehicle: true once they are in */
  private home(u: Unit, lost: boolean): boolean {
    if (lost) return true;
    let out = 0;
    u.crew.forEach((c, i) => {
      if (!c.on || c.ped.hurt) return;
      const [x, z] = this.doors(u, i);
      c.tx = x; c.tz = z; c.speed = u.kind === 'police' ? 4.2 : 2.6; c.watch = false;
      if (c.ped.downT > 0 || c.ped.stunT > 0) { out++; return; }
      if (Math.hypot(c.ped.x - x, c.ped.z - z) < 0.6 || u.t > 12) c.on = false; else out++;
    });
    return !out;
  }

  // ---------------------------------------------------------------- outside the stations and hospitals

  private stand(dt: number, p: THREE.Vector3) {
    if ((this.closeT -= dt) > 0) return;
    this.closeT = 0.7;
    // two at the door of the nearest two stations, a doctor and a nurse at the nearest hospital
    const by = (k: Site['kind']) => this.sites.sites.filter((s) => s.kind === k && Math.hypot(s.x - p.x, s.z - p.z) < 230).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
    const st = by('police').slice(0, 2), want: (Site | null)[] = [null, null, by('hospital')[0] ?? null];
    // whoever stands at a door already stays there
    for (const s of st) { const i = this.posted.indexOf(s); if (i >= 0 && i < 2) want[i] = s; }
    for (const s of st) if (!want.includes(s)) want[want[0] ? 1 : 0] = s;
    want.forEach((s, i) => {
      // (or they have left their place, and nobody would see them come back to it)
      const gone = !!s && [0, 1].some((k) => { const c = this.peds.cast.get(i < 2 ? `guard${i * 2 + k}` : `ward${k}`)!; return !c.on && !this.units.some((u) => u.crew.includes(c)) && !this.strays.some((q) => q.c === c); }) && !this.scene.seen(s.x, s.z, 4);
      if (s === this.posted[i] && !gone) return;
      this.posted[i] = s;
      [0, 1].forEach((k) => {
        const a = this.peds.cast.get(i < 2 ? `guard${i * 2 + k}` : `ward${k}`)!;
        if (this.units.some((u) => u.crew.includes(a)) || this.strays.some((q) => q.c === a) || this.left.includes(a)) return;
        if (!s) { a.on = false; return; }
        const u = (k ? -1 : 1) * Math.min(s.w / 2 - 0.9, 2.2), d = i < 2 ? s.d - 0.5 : s.d - 1.1;
        this.put(a, s.wx + s.nz * u + s.nx * d, s.wz - s.nx * u + s.nz * d, s.h - (k ? -0.25 : 0.25));
        a.chat = true; a.speed = 1.2;
      });
    });
    this.close = this.bays.filter((b) => !b.gone && Math.hypot(b.x - p.x, b.z - p.z) < 280);
    for (const m of this.fleet) {
      m.count = 0;
      for (const b of this.close) if (b.type === m.userData.type && m.count < 8) m.setMatrixAt(m.count++, this.m4.compose(this.v.set(b.x, 0.07, b.z), this.q.setFromAxisAngle(this.up, b.h), this.s.set(1, 1, 1)));
      m.instanceMatrix.needsUpdate = true;
      if (m.count) m.computeBoundingSphere();
    }
  }
  /** the ones standing outside, as something solid, and as something to walk round */
  circles(out: Circle[]) {
    for (const b of this.close) { const t = VEHICLE_TYPES[b.type], r = t.width / 2, l = t.len / 2 - r; for (const k of [-1, -0.33, 0.33, 1]) out.push({ x: b.x + Math.sin(b.h) * l * k, z: b.z + Math.cos(b.h) * l * k, r }); }
  }
  boxes(): Box[] { return this.close.map((b) => ({ x: b.x, z: b.z, hx: Math.sin(b.h), hz: Math.cos(b.h), l: VEHICLE_TYPES[b.type].len / 2, w: VEHICLE_TYPES[b.type].width / 2, h: roofOf(b.type), y: 0, v: 0 })); }
  shade(add: (x: number, z: number, h: number, w: number, l: number) => void) { for (const b of this.close) add(b.x, b.z, b.h, VEHICLE_TYPES[b.type].width / 2, VEHICLE_TYPES[b.type].len / 2); }
  /** one he could get into */
  bay(x: number, z: number, r: number): Bay | null {
    for (const b of this.close) {
      const t = VEHICLE_TYPES[b.type], hx = Math.sin(b.h), hz = Math.cos(b.h), h = t.len / 2 - t.width / 2, k = Math.max(-h, Math.min(h, (x - b.x) * hx + (z - b.z) * hz));
      if (Math.hypot(x - b.x - hx * k, z - b.z - hz * k) < t.width / 2 + r) return b;
    }
    return null;
  }
  take(b: Bay) { this.taken(b); b.gone = true; this.closeT = 0; return { type: b.type, inst: 1, color: 0xffffff, x: b.x, y: 0, z: b.z, heading: b.h, speed: 0 }; }

  // ---------------------------------------------------------------- lamps and sirens

  private sound(dt: number, p: THREE.Vector3) {
    if ((this.sirenT -= dt) > 0) return;
    let best = Infinity, two = false;
    for (const u of this.units) {
      const q = (u.state === 'coming' || u.state === 'chase') && (u.kind !== 'police' || this.trouble.count > 1) ? this.at(u) : null;
      if (!q) continue;
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (d < best) { best = d; two = u.kind === 'ambulance'; }
    }
    if (best > HEARD) return;
    this.sirenT = 1.1;
    this.scene.siren(0.95 * Math.pow(1 - best / HEARD, 1.5) + 0.02, two);
  }
  /** more: other vehicles with their lamps on (the one he drives) */
  lamps(camera: THREE.Camera, night: number, more: { name: string; x: number; y: number; z: number; heading: number }[]) {
    const list = [...this.units.flatMap((u) => { const q = u.state === 'leave' || (u.kind === 'police' && this.trouble.count === 1) ? null : this.at(u); return q ? [{ name: VEHICLE_TYPES[q.type].name, x: q.x, y: q.y, z: q.z, heading: q.heading }] : []; }), ...this.closed.flatMap((c) => c.cars.map((v) => ({ name: v.type.name, x: v.pos.x, y: v.pos.y, z: v.pos.z, heading: v.heading }))), ...more];
    this.night = night;
    let k = 0;
    const cam = camera.position;
    for (const a of list) {
      const b = BARS[a.name];
      if (!b) continue;
      const sx = Math.cos(a.heading), sz = -Math.sin(a.heading), fx = Math.sin(a.heading), fz = Math.cos(a.heading);
      for (const s of [1, -1]) {
        // two quick flashes a side, turn about
        const t = (this.T * 1.7 + (s > 0 ? 0 : 0.5)) % 1, on = t < 0.12 || (t > 0.2 && t < 0.34);
        if (!on || k >= 16) continue;
        this.v.set(a.x + sx * b.w * s + fx * b.z, a.y + 0.07 + b.y, a.z + sz * b.w * s + fz * b.z);
        const d = this.v.distanceTo(cam);
        this.v.lerp(cam, Math.min(0.5, 0.3 / d));
        const size = (0.85 + night * 0.9) * (1 + Math.min(1.5, d / 90));
        this.glow.setMatrixAt(k, this.m4.compose(this.v, camera.quaternion, this.s.set(size, size, 1)));
        this.glow.setColorAt(k++, this.c.setHex(s > 0 ? b.left : b.right).multiplyScalar(2.2 + night * 1.4));
      }
    }
    this.glow.count = k;
    if (k) { this.glow.instanceMatrix.needsUpdate = true; this.glow.instanceColor!.needsUpdate = true; }
  }
  /** everybody back where they belong (a new place, a new day) */
  clear() { this.forMe = false; for (const c of [...this.closed]) this.open(c, true); for (const v of this.litter) this.scene.scrap(v); this.litter.length = 0; this.eye.off(); this.blamed.clear(); for (const q of this.strays) q.c.on = false; this.strays.length = 0; for (const u of [...this.units]) this.end(u); }
}

/** a traffic cone: orange with a white band */
function coneShape(): THREE.BufferGeometry {
  const parts: [THREE.BufferGeometry, number][] = [[new THREE.BoxGeometry(0.42, 0.04, 0.42).translate(0, 0.02, 0), 0x1c1c1e], [new THREE.CylinderGeometry(0.1, 0.16, 0.26, 14).translate(0, 0.17, 0), 0xe8501a], [new THREE.CylinderGeometry(0.065, 0.1, 0.16, 14).translate(0, 0.38, 0), 0xf2f2ee], [new THREE.CylinderGeometry(0.03, 0.065, 0.2, 14).translate(0, 0.56, 0), 0xe8501a]];
  const P: number[] = [], N: number[] = [], C: number[] = [], c = new THREE.Color();
  for (const [g, hex] of parts) { const q = g.toNonIndexed(); c.setHex(hex); P.push(...q.getAttribute('position').array); N.push(...q.getAttribute('normal').array); for (let i = 0; i < q.getAttribute('position').count; i++) C.push(c.r, c.g, c.b); }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); out.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  return out;
}
