import * as THREE from 'three';
import type { CityData } from '../types';
import type { Circle } from '../traffic/traffic';
import { BUFFER, CARS, CLEAR, GAP, RailPath, TRAIN_LEN } from './line';
import { TRAIN_CAR_LEN, TRAIN_CAR_W, TRAIN_DOORS, vehicleMaterial, vehicleNight } from '../traffic/models';
import { carriage, headlight, lettering, shadeShape, WHEEL_R } from './carriage';

const CRUISE = 13; // ~47 km/h through the city
const ACC = 0.5;
const DEC = 0.75;
const DWELL = 25;
const TERMINUS_DWELL = 45;
const OFF_MAP = 50; // seconds a train spends "beyond the map" before coming back
const RAIL_Y = 0.2;

interface Stop { s: number; name: string; terminus?: boolean }
type State = 'dwell' | 'run' | 'away';

export interface Door { train: Train; car: number; z: number; side: 1 | -1 }

export class Train {
  cars: THREE.Mesh[] = [];
  /** per car: what is inside, and who (left out from far away) */
  inside: THREE.Mesh[][] = [];
  /** turns the wheels: of the cars facing forward, and of the last one, which faces back */
  mats: THREE.MeshStandardMaterial[] = [];
  lamp: THREE.Mesh | null = null;
  route = 0;
  s = 0; // arc length of the front of the train
  speed = 0;
  state: State = 'dwell';
  timer = 0;
  next = 0; // index of the next stop
  stopName = '';
  hornT = 0;
  /** per car: centre and heading, refreshed each frame */
  pose: { x: number; z: number; h: number }[] = [];
  visible = false;
  constructor() {
    for (let i = 0; i < CARS; i++) this.pose.push({ x: 0, z: 0, h: 0 });
  }
}

/** Coastal line trains between Maradana and the south edge of the map, stopping at each station. */
export class Trains {
  group = new THREE.Group();
  trains: Train[] = [];
  paths: RailPath[] = [];
  stops: Stop[][] = [];
  /** set by main: whether the player is aboard (trains then wait at the map edge instead of leaving) */
  riding: Train | null = null;
  /** the train the player is driving, their hand on the controls, and whether something on the line has stopped it */
  driven: Train | null = null;
  control = { f: 0, brake: false };
  held = false;
  onHorn: (x: number, z: number, long: boolean) => void = () => {};
  private a = { x: 0, z: 0 };
  private b = { x: 0, z: 0 };

  constructor(city: CityData) {
    this.group.name = 'trains';
    const routes = city.trains?.routes ?? [];
    if (routes.length < 2) return;
    this.paths = routes.map((r) => new RailPath(r));
    this.stops = this.paths.map((p, ri) => {
      const out: Stop[] = [];
      for (const st of city.trains!.stations) {
        const pr = p.project(st.x, st.z);
        if (pr.d > 60) continue;
        if (/maradana/i.test(st.n)) {
          if (ri === 1) out.push({ s: p.len - BUFFER, name: st.n, terminus: true });
          continue;
        }
        // stop with the middle of the train at the station
        out.push({ s: Math.min(p.len - 3, pr.s + TRAIN_LEN / 2), name: st.n });
      }
      return out.sort((x, y) => x.s - y.s);
    });

    const shapes = [carriage('front', 1), carriage('mid', 2), carriage('mid', 3), carriage('rear', 4)], words = lettering(), shade = [shadeShape(true), shadeShape(false)], unseen = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    for (let k = 0; k < 2; k++) {
      const t = new Train();
      t.mats = [vehicleMaterial(), vehicleMaterial()];
      for (let i = 0; i < CARS; i++) {
        const q = shapes[i === 0 ? 0 : i === CARS - 1 ? 3 : 1 + (i % 2)], mat = t.mats[i === CARS - 1 ? 1 : 0], m = new THREE.Mesh(q.body, mat), inside = [new THREE.Mesh(q.inside, mat), new THREE.Mesh(q.people, mat), new THREE.Mesh(words.geo, words.mat)];
        for (const o of inside) { o.receiveShadow = true; m.add(o); }
        t.inside.push(inside);
        const dark = new THREE.Mesh(shade[i === 0 || i === CARS - 1 ? 0 : 1], unseen);
        dark.castShadow = true; m.add(dark);
        m.receiveShadow = true;
        m.visible = false;
        t.cars.push(m);
        this.group.add(m);
      }
      t.cars[0].add((t.lamp = headlight()));
      this.trains.push(t);
    }
    // one train waiting at Maradana, the other already coming up from the south
    this.depart(this.trains[0], 0, 8);
    this.depart(this.trains[1], 1, 0);
    this.trains[1].s = this.paths[1].len * 0.35;
    this.trains[1].next = this.stops[1].findIndex((st) => st.s > this.trains[1].s);
    this.trains[1].state = 'run';
    this.trains[1].speed = CRUISE;
  }

  private depart(t: Train, route: number, wait: number) {
    t.route = route;
    t.s = route === 0 ? TRAIN_LEN + BUFFER : 0; // southbound starts in the Maradana platform (where it came in), northbound at the map edge
    t.speed = 0;
    t.next = 0;
    t.state = wait > 0 ? 'dwell' : 'run';
    t.timer = wait;
    t.stopName = route === 0 ? 'Maradana' : '';
  }

  /** the player takes the controls of a stopped train */
  drive(t: Train) {
    if (this.stops[t.route][t.next - 1]?.terminus) this.depart(t, 0, 1);
    this.driven = t;
    t.state = 'run'; t.speed = 0;
  }
  /** back to the timetable */
  release(t: Train) {
    if (this.driven !== t) return;
    this.driven = null; this.held = false;
    if (t.speed > 0.4) return;
    const last = this.stops[t.route][t.next - 1];
    t.speed = 0;
    if (last && Math.abs(last.s - t.s) < 40) { t.state = 'dwell'; t.timer = last.terminus ? TERMINUS_DWELL : DWELL; t.stopName = last.name; }
  }

  /** car centres and headings */
  private pose(t: Train) {
    const p = this.paths[t.route];
    for (let i = 0; i < CARS; i++) {
      const front = t.s - i * (TRAIN_CAR_LEN + GAP);
      p.at(front, this.a);
      p.at(front - TRAIN_CAR_LEN, this.b);
      const pose = t.pose[i];
      pose.x = (this.a.x + this.b.x) / 2;
      pose.z = (this.a.z + this.b.z) / 2;
      pose.h = Math.atan2(this.a.x - this.b.x, this.a.z - this.b.z);
    }
  }

  /** collision circles for everything visible */
  circles(out: Circle[] = []): Circle[] {
    const r = TRAIN_CAR_W / 2;
    for (const t of this.trains) {
      if (!t.visible) continue;
      for (const c of t.pose) {
        const hx = Math.sin(c.h), hz = Math.cos(c.h);
        for (let k = -3.5; k <= 3.5; k++) out.push({ x: c.x + hx * k * 2.45, z: c.z + hz * k * 2.45, r });
      }
    }
    return out;
  }

  /** world position (feet) of a door, standing in the doorway */
  doorPos(d: Door, out = new THREE.Vector3(), inset = 1.15) {
    const c = d.train.pose[d.car];
    const hx = Math.sin(c.h), hz = Math.cos(c.h);
    return out.set(c.x + hx * d.z + hz * inset * d.side, 1.05 + RAIL_Y, c.z + hz * d.z - hx * inset * d.side);
  }

  /** nearest doorway of a stopped train within `radius` of (x, z) */
  nearDoor(x: number, z: number, radius = 3): Door | null {
    let best: Door | null = null, bd = radius;
    const v = new THREE.Vector3();
    for (const t of this.trains) {
      if (!t.visible || Math.abs(t.speed) > 0.3) continue;
      for (let car = 0; car < CARS; car++)
        for (const dz of TRAIN_DOORS)
          for (const side of [1, -1] as const) {
            const d = { train: t, car, z: dz, side };
            this.doorPos(d, v, TRAIN_CAR_W / 2 + 0.6);
            const dist = Math.hypot(v.x - x, v.z - z);
            if (dist < bd) { bd = dist; best = d; }
          }
    }
    return best;
  }

  /** where one stands to get on, by every door on both sides */
  doors(t: Train): { x: number; z: number }[] {
    const out: { x: number; z: number }[] = [], v = new THREE.Vector3();
    for (let car = 0; car < CARS; car++) for (const z of TRAIN_DOORS) for (const side of [1, -1] as const) { this.doorPos({ train: t, car, z, side }, v, TRAIN_CAR_W / 2 - 0.4); out.push({ x: v.x, z: v.z }); }
    return out;
  }

  /** obstacles: things the train must not run into (player, cars). Train stops and sounds the horn. */
  update(dt: number, obstacles: Circle[], eye?: { x: number; z: number }) {
    for (const t of this.trains) {
      if (!this.paths.length) break;
      const p = this.paths[t.route];
      const stops = this.stops[t.route];
      t.hornT -= dt;

      if (t.state === 'away') {
        t.timer -= dt;
        if (t.timer <= 0) this.depart(t, t.route === 0 ? 1 : 0, t.route === 0 ? 0 : 20);
      } else if (t.state === 'dwell') {
        t.speed = 0;
        t.timer -= dt;
        if (t.timer <= 0) {
          const term = stops[t.next - 1]?.terminus;
          if (term) {
            if (this.riding === t) { t.timer = 2; } // wait for the rider to get off at Maradana
            else this.depart(t, 0, 2);
          } else {
            t.state = 'run';
            t.stopName = '';
            this.hornAt(t, false);
          }
        }
      } else {
        let want = CRUISE;
        const stop = stops[t.next];
        // a rider keeps the train at the map edge rather than vanishing with it
        // (and nobody drives past the buffers at Maradana, or into the platform while another train stands in it)
        const other = this.trains.find((q) => q !== t && q.state !== 'away' && (q.route === 0 ? q.s - TRAIN_LEN < CLEAR : t.route === 1 && q.route === 1 && q.s > t.s));
        const signal = t.route === 1 && other && t.s < p.len - CLEAR - 14 ? (other.route === 1 ? Math.min(p.len - CLEAR - 15, Math.max(t.s, other.s - TRAIN_LEN - 60)) : p.len - CLEAR - 15) : Infinity;
        const endS = Math.min(signal, t.route === 1 ? p.len - BUFFER : this.riding === t ? p.len - 2 : Infinity);
        const target = Math.min(stop ? stop.s : Infinity, endS);
        if (target < Infinity) want = Math.min(want, Math.sqrt(2 * DEC * Math.max(0, target - t.s)));

        // anything on the track ahead?
        const look = (t.speed * t.speed) / (2 * DEC) + 25;
        let blocked = Infinity;
        for (let k = 0; k <= look; k += 4) {
          p.at(t.s + k, this.a);
          for (const o of obstacles) {
            if (Math.abs(o.x - this.a.x) > 4 || Math.abs(o.z - this.a.z) > 4) continue;
            if (Math.hypot(o.x - this.a.x, o.z - this.a.z) < TRAIN_CAR_W / 2 + o.r + 0.2) { blocked = k; break; }
          }
          if (blocked < Infinity) break;
        }
        if (blocked < Infinity) {
          want = Math.min(want, Math.sqrt(2 * DEC * Math.max(0, blocked - 6)));
          if (t.hornT <= 0) this.hornAt(t, true);
        }

        if (t === this.driven) {
          const { f, brake } = this.control, cap = Math.sqrt(3.4 * Math.max(0, Math.min(blocked - 6, endS - t.s)));
          t.speed = Math.max(0, t.speed + (brake ? -1.7 : f > 0 ? 0.85 * (1 - t.speed / 21) : f < 0 ? -0.95 : -0.03) * dt);
          this.held = blocked < Infinity && t.speed > cap;
          if (t.speed > cap) t.speed = Math.max(cap, t.speed - 3 * dt);
          t.s += t.speed * dt;
          t.stopName = t.speed > 0.4 ? '' : t.stopName;
        } else {
        const acc = want > t.speed ? ACC : DEC * 1.6;
        t.speed += Math.sign(want - t.speed) * Math.min(Math.abs(want - t.speed), acc * dt);
        t.s += t.speed * dt;
        }

        if (t === this.driven) { /* the driver decides where to stop */ } else if (stop && t.s >= stop.s - 0.6 && t.speed < 0.4) {
          t.speed = 0;
          t.state = 'dwell';
          t.timer = stop.terminus ? TERMINUS_DWELL : DWELL;
          t.stopName = stop.name;
          t.next++;
        } else if (t.route === 0 && endS < Infinity && t.s >= endS - 0.6 && t.speed < 0.4) {
          t.speed = 0;
          t.stopName = 'End of the map';
        }
        // off the south end of the map: gone for a while
        if (t.route === 0 && t.s - TRAIN_LEN > p.len + 5) { t.state = 'away'; t.timer = OFF_MAP; }
      }

      t.visible = t.state !== 'away';
      if (t.visible) this.pose(t);
      // (a whole turn is every 2.9 m; kept small, or the turning gets jerky after a few kilometres)
      const roll = (t.s / WHEEL_R) % (Math.PI * 2);
      t.mats[0].userData.roll.value.x = roll; t.mats[1].userData.roll.value.x = -roll;
      if (t.lamp) { (t.lamp.material as THREE.MeshBasicMaterial).opacity = vehicleNight() * 0.3; t.lamp.visible = vehicleNight() > 0.02; }
      for (let i = 0; i < CARS; i++) {
        const m = t.cars[i], c = t.pose[i];
        m.visible = t.visible;
        if (!t.visible) continue;
        m.position.set(c.x, RAIL_Y, c.z);
        // the last car is a cab facing backwards
        // (and they rock a little at speed)
        m.rotation.set(0, c.h + (i === CARS - 1 ? Math.PI : 0), Math.sin(t.s * 0.21 + i * 1.9) * 0.0045 * Math.min(1, t.speed / CRUISE));
        const d = eye ? Math.hypot(c.x - eye.x, c.z - eye.z) : 0;
        t.inside[i][0].visible = d < 260; t.inside[i][1].visible = d < 90; t.inside[i][2].visible = d < 160;
      }
    }
  }

  horn(t: Train) { if (t.hornT < 3) this.hornAt(t, false); }
  private hornAt(t: Train, long: boolean) {
    t.hornT = 4;
    const c = t.pose[0];
    this.onHorn(c.x, c.z, long);
  }

  /** for the HUD while riding */
  nextStopName(t: Train): string {
    return this.stops[t.route][t.next]?.name ?? (t.route === 0 ? 'End of the map' : 'Maradana');
  }
}
