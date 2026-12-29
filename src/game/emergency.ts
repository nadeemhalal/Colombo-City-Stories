import * as THREE from 'three';
import { VEHICLE_TYPES, trafficShape, typeIndex, vehicleMaterial } from '../traffic/models';
import { BARS } from '../traffic/livery';
import { type Agent, type Circle, type Traffic, type Box } from '../traffic/traffic';
import type { Actor, Ped, Pedestrians } from '../people/pedestrians';
import type { Collision } from '../world/collision';
import type { Services, Site } from '../world/services';
import { looks, type Look } from '../people/looks';
import type { BusJob } from './busJob';
import type { Trouble } from './trouble';
import type { Wallet } from './wallet';

const CREWS = 2, GUARDS = 4;
let n = 23;
const rand = () => (n = (n * 16807) % 2147483647) / 2147483647;
/** everybody in uniform who goes where this file sends them; handed to the crowd when it is made */
export const STAFF: { id: string; look: Look }[] = [
  ...Array.from({ length: CREWS * 2 }, (_, i) => ({ id: `cop${i}`, look: looks.officer(rand, i === 2) })),
  ...Array.from({ length: GUARDS }, (_, i) => ({ id: `guard${i}`, look: looks.officer(rand, i % 2 === 1) })),
  { id: 'medic0', look: looks.paramedic(rand) }, { id: 'medic1', look: looks.paramedic(rand, true) },
  { id: 'ward0', look: looks.medical(rand) }, { id: 'ward1', look: looks.medical(rand, true) },
];

interface Unit {
  kind: 'police' | 'ambulance'; a: Agent; crew: Actor[];
  /** on its way; the crew on foot; the crew going back to it */
  state: 'coming' | 'out' | 'back';
  t: number; planT: number;
  /** where it was last told to go */
  gx: number; gz: number;
}
/** a police car or ambulance standing by a station or hospital */
interface Bay { type: number; x: number; z: number; h: number; gone: boolean }

export interface Scene {
  player: { pos: THREE.Vector3 };
  /** in a vehicle: its speed (null on foot) */
  driving(): number | null;
  /** somewhere they can get at him */
  reachable(): boolean;
  /** his own health, once the paramedics have seen to him */
  mended(): void;
  siren(volume: number, two: boolean): void;
  ding(): void;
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

  constructor(private traffic: Traffic, private lines: BusJob, private peds: Pedestrians, private sites: Services, private collision: Collision, private trouble: Trouble, private wallet: Wallet, private scene: Scene, dry: (x: number, z: number) => boolean) {
    this.group.name = 'emergency';
    const g = traffic.graph;
    // vehicles at the kerb by each station and hospital
    for (const s of sites.sites) {
      const kinds = s.kind === 'police' ? (s.minor ? ['policejeep'] : ['policejeep', 'policecar']) : s.er ? ['ambulance', 'ambulance'] : s.minor ? [] : ['ambulance'];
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
    peds.onHurt = () => { if (!this.busy('ambulance')) this.waitT = 5; };
  }

  private busy(k: Unit['kind']) { return this.units.some((u) => u.kind === k); }
  private put(a: Actor, x: number, z: number, h: number) {
    a.on = true; a.held = a.watch = a.safe = false; a.chat = false; a.heading = h; a.tx = a.ped.x = x; a.tz = a.ped.z = z;
    a.ped.downT = a.ped.fall = a.ped.bend = 0; a.ped.heading = h;
  }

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
    for (const a of free) if (a.edge >= 0 && a.y < 1 && Math.hypot(a.x - x, a.z - z) < 260) { const w = this.route(a, x, z); if (w && w.len < 380 && (!got || w.len < got.w.len)) got = { a, w }; }
    if (!got) for (const a of free) for (let i = 0; i < 8 && !got; i++) if (T.bring(a, me, 80, 200)) { const w = this.route(a, x, z); if (w && w.len < 230 + i * 70) got = { a, w }; }
    if (!got) return false;
    const { a, w } = got;
    T.hire(a, w.edges, w.len);
    a.siren = true;
    const used = new Set(this.units.flatMap((u) => u.crew)), crew = (kind === 'police' ? STAFF.filter((s) => s.id.startsWith('cop')) : STAFF.filter((s) => s.id.startsWith('medic'))).map((s) => this.peds.cast.get(s.id)!).filter((q) => !used.has(q)).slice(0, 2);
    this.units.push({ kind, a, crew, state: 'coming', t: 0, planT: 2, gx: x, gz: z });
    return true;
  }
  /** drive on towards a place */
  private steer(u: Unit, x: number, z: number, dt: number) {
    if ((u.planT -= dt) > 0) return;
    const off = Math.hypot(x - u.gx, z - u.gz);
    if (off < 9) return;
    u.planT = 1.6;
    const w = this.route(u.a, x, z);
    if (!w) return;
    this.traffic.hire(u.a, w.edges, Math.max(w.len, 4));
    u.a.siren = true; u.gx = x; u.gz = z;
  }
  /** pull up as soon as it can */
  private halt(u: Unit) { const a = u.a; if (a.hire && !a.hire.there) { const s = this.traffic.progress(a) + 2 + (a.speed * a.speed) / 7; if (a.hire.stop > s + 1) this.traffic.stopAt(a, s); } }
  private doors(u: Unit, i: number): [number, number] {
    const a = u.a, t = VEHICLE_TYPES[a.type], hx = Math.sin(a.heading), hz = Math.cos(a.heading);
    for (const s of i ? [-1, 1] : [1, -1]) for (const f of [0.6, -1.2]) {
      const l = (t.width / 2 + 0.55) * s, x = a.x + hx * f + hz * l, z = a.z + hz * f - hx * l;
      if (!this.collision.pointBlocked(x, 0.5, z)) return [x, z];
    }
    return [a.x - hx * (t.len / 2 + 0.7), a.z - hz * (t.len / 2 + 0.7)];
  }
  private getOut(u: Unit) {
    u.state = 'out'; u.t = 0;
    u.crew.forEach((c, i) => { const [x, z] = this.doors(u, i); this.put(c, x, z, u.a.heading); });
  }
  private recall(u: Unit) { u.state = 'back'; u.t = 0; for (const c of u.crew) c.held = false; }
  private end(u: Unit) {
    for (const c of u.crew) if (!c.ped.hurt) c.on = false;
    if (u.a.hire) this.traffic.dismiss(u.a);
    u.a.siren = false;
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
    if (hold) { for (const u of [...this.units]) if (u.kind === 'police') this.end(u); }
    const speed = this.scene.driving(), can = this.scene.reachable() && !hold;

    // police: one car, or two once he has made enough of a nuisance of himself
    this.sendT -= dt;
    const cops = this.units.filter((u) => u.kind === 'police' && u.state !== 'back');
    if (W.count && can && W.callT <= 0 && this.sendT <= 0 && cops.length < (W.count > 2 ? CREWS : 1) && this.units.filter((u) => u.kind === 'police').length < CREWS) {
      this.sendT = this.send('police', W.x, W.z, W.count > 1 && !cops.length ? 'policejeep' : 'policecar') ? 6 : 4;
    }
    if ((this.lookT -= dt) <= 0) {
      this.lookT = 0.3;
      W.near = Infinity; W.seen = false;
      if (can) for (const u of this.units) if (u.kind === 'police' && u.state !== 'back') {
        for (const q of u.state === 'out' ? u.crew.filter((c) => c.on && !c.ped.hurt).map((c) => c.ped) : [u.a]) {
          W.near = Math.min(W.near, Math.hypot(q.x - p.x, q.z - p.z));
          if (Math.abs(p.y) < 3 && this.sees(q.x, q.z, p.x, p.z, u.state === 'out' ? 55 : 80)) W.seen = true;
        }
      }
    }
    let grab = false;
    for (const u of [...this.units]) {
      u.t += dt;
      const lost = u.a.edge < 0 || !u.a.hire;
      if (u.kind === 'police') {
        if (!W.count && u.state !== 'back') { if (u.state === 'out' && !lost) this.recall(u); else { this.end(u); continue; } }
        const d = Math.hypot(u.a.x - W.x, u.a.z - W.z), quick = (speed ?? 0) > 4;
        if (u.state === 'coming') {
          if (lost) { this.end(u); continue; }
          this.steer(u, W.x, W.z, dt);
          if (d < (quick ? 9 : 20)) this.halt(u);
          if (!quick && u.a.speed < 1 && (d < 28 || (u.a.hire!.there && d < 120))) this.getOut(u);
          else if (u.t > 100 && d > 200) { this.end(u); continue; }
        } else if (u.state === 'out') {
          u.crew.forEach((c, i) => {
            if (c.ped.downT > 0) return;
            // straight at him if they see him, else to where he was
            const k = i ? 0.7 : -0.7;
            c.tx = W.x + (W.seen ? 0 : k); c.tz = W.z; c.speed = 4.6; c.watch = true;
            const far = Math.hypot(c.ped.x - p.x, c.ped.z - p.z);
            if (can && W.count && far < (speed === null ? 1.5 : 3) && Math.abs(p.y) < 1.6 && Math.abs(speed ?? 0) < 2) grab = true;
          });
          if (u.crew.every((c) => c.ped.hurt)) { if (!lost) { this.traffic.dismiss(u.a); } this.units.splice(this.units.indexOf(u), 1); for (const c of u.crew) this.left.push(c); continue; }
          if (!lost && (quick && W.near > 12 || Math.min(...u.crew.map((c) => Math.hypot(c.ped.x - W.x, c.ped.z - W.z))) > 60)) this.recall(u);
        } else if (this.home(u, lost)) {
          if (!W.count || lost) { this.end(u); continue; }
          u.state = 'coming'; u.t = 0; u.gx = 1e9; u.planT = 0;
        }
      } else this.aid(u, dt, lost, p);
    }
    this.holdT = grab ? this.holdT + dt : 0;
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
  private left: Actor[] = [];

  private patient(x: number, z: number, r: number): Ped | null {
    let best: Ped | null = null, bd = r;
    for (const q of this.peds.peds) if (q.hurt && q.edge >= 0) { const d = Math.hypot(q.x - x, q.z - z); if (d < bd) { bd = d; best = q; } }
    return best;
  }
  /** paramedics */
  private aid(u: Unit, dt: number, lost: boolean, p: THREE.Vector3) {
    const me = this.forMe, who = me ? null : this.patient(u.a.x, u.a.z, 260), at = me ? p : who;
    if (lost && u.state !== 'out') { this.end(u); this.waitT = 8; return; }
    if (u.state === 'coming') {
      if (!at) { this.end(u); return; }
      this.steer(u, at.x, at.z, dt);
      const d = Math.hypot(u.a.x - at.x, u.a.z - at.z);
      if (d < 16) this.halt(u);
      if (u.a.speed < 0.8 && (d < 24 || u.a.hire!.there)) this.getOut(u);
      else if (u.t > 90) { if (who) this.peds.revive(who); this.forMe = false; this.end(u); }
      return;
    }
    if (u.state === 'out') {
      if (!at || (me && Math.hypot(p.x - u.a.x, p.z - u.a.z) > 90)) { this.forMe = false; this.recall(u); return; }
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
          if (who.care > 7) { this.peds.revive(who); this.scene.ding(); u.t = 0; if (!this.patient(u.a.x, u.a.z, 60)) this.recall(u); }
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
      if (Math.hypot(c.ped.x - x, c.ped.z - z) < 0.6 || u.t > 25) c.on = false; else out++;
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
      if (s === this.posted[i]) return;
      this.posted[i] = s;
      [0, 1].forEach((k) => {
        const a = this.peds.cast.get(i < 2 ? `guard${i * 2 + k}` : `ward${k}`)!;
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
  boxes(): Box[] { return this.close.map((b) => ({ x: b.x, z: b.z, hx: Math.sin(b.h), hz: Math.cos(b.h), l: VEHICLE_TYPES[b.type].len / 2, w: VEHICLE_TYPES[b.type].width / 2 })); }
  shade(add: (x: number, z: number, h: number, w: number, l: number) => void) { for (const b of this.close) add(b.x, b.z, b.h, VEHICLE_TYPES[b.type].width / 2, VEHICLE_TYPES[b.type].len / 2); }
  /** one he could get into */
  bay(x: number, z: number, r: number): Bay | null {
    for (const b of this.close) {
      const t = VEHICLE_TYPES[b.type], hx = Math.sin(b.h), hz = Math.cos(b.h), h = t.len / 2 - t.width / 2, k = Math.max(-h, Math.min(h, (x - b.x) * hx + (z - b.z) * hz));
      if (Math.hypot(x - b.x - hx * k, z - b.z - hz * k) < t.width / 2 + r) return b;
    }
    return null;
  }
  take(b: Bay) { b.gone = true; this.closeT = 0; return { type: b.type, inst: 1, color: 0xffffff, x: b.x, y: 0, z: b.z, heading: b.h, speed: 0 }; }

  // ---------------------------------------------------------------- lamps and sirens

  private sound(dt: number, p: THREE.Vector3) {
    if ((this.sirenT -= dt) > 0) return;
    let best = Infinity, two = false;
    for (const u of this.units) if (u.state === 'coming' && u.a.siren) { const d = Math.hypot(u.a.x - p.x, u.a.z - p.z); if (d < best) { best = d; two = u.kind === 'ambulance'; } }
    if (best > 300) return;
    this.sirenT = 1.1;
    this.scene.siren(0.9 * Math.pow(1 - best / 300, 1.6) + 0.03, two);
  }
  /** more: other vehicles with their lamps on (the one he drives) */
  lamps(camera: THREE.Camera, night: number, more: { name: string; x: number; y: number; z: number; heading: number }[]) {
    const list = [...this.units.filter((u) => u.a.edge >= 0).map((u) => ({ name: VEHICLE_TYPES[u.a.type].name, x: u.a.x, y: u.a.y, z: u.a.z, heading: u.a.heading })), ...more];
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
  clear() { this.forMe = false; for (const u of [...this.units]) this.end(u); }
}
