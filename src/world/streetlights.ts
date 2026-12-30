import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { CityData } from '../types';
import { ROAD_TYPES } from '../types';
import type { Decks } from './decks';
import type { RoadIndex } from './roads';
import type { Collision } from './collision';
import { chunkedInstances } from './geom';
import { isLand, type LandMask } from './landmask';
import { kept, LAMP_NORTH } from './airportSite';
import { addLampLight, buildLampMap, lampUniforms } from './lamplight';

// Colombo's main roads are lit by tall concrete-grey poles with orange sodium lamps. Each lamp is
// an instance (pole + arm, glowing head). Their light reaches the world through the lamp light map
// (see lamplight.ts): roads, walls, cars and people under a lamp are lit, with no extra lights.

const SPACING: Record<string, number> = { trunk: 30, primary: 32, secondary: 36, tertiary: 40, residential: 48 };
const POLE_H = 7.2;
const ARM = 1.7;
const SODIUM = new THREE.Color(1.0, 0.6, 0.28);

interface Lamp { x: number; z: number; hx: number; hz: number; y?: number } // base and head positions

export class StreetLights {
  group = new THREE.Group();
  lamps: Lamp[] = [];
  private headMat: THREE.MeshStandardMaterial;
  private grid = new Map<number, number[]>();
  /** the cables strung from pole to pole, in pieces to show only the near ones */
  wires = new THREE.Group();

  constructor(city: CityData, mask: LandMask, collision: Collision, decks: Decks, tarmac: RoadIndex, /** others that give light but have no pole */ low: { x: number; z: number; y?: number }[] = []) {
    this.group.name = 'streetlights';
    const near = (x: number, z: number, r: number, y = 0) => {
      const cx = Math.floor(x / 20), cz = Math.floor(z / 20);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++)
        for (const id of this.grid.get((cx + i + 5000) * 10000 + cz + j + 5000) ?? []) {
          const l = this.lamps[id];
          if (Math.hypot(l.x - x, l.z - z) < r && Math.abs((l.y ?? 0) - y) < 4) return true;
        }
      return false;
    };
    const add = (l: Lamp) => {
      const id = this.lamps.push(l) - 1;
      const k = (Math.floor(l.x / 20) + 5000) * 10000 + Math.floor(l.z / 20) + 5000;
      let c = this.grid.get(k);
      if (!c) this.grid.set(k, (c = []));
      c.push(id);
    };

    const strung = new Map<number, number[]>();
    const string = (a: Lamp, b: Lamp) => {
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      if (d < 12 || d > 85) return;
      const k = Math.floor(a.x / 160) * 1000 + Math.floor(a.z / 160), v = strung.get(k) ?? strung.set(k, []).get(k)!;
      for (const [y, sag] of [[6.55, 0.5], [6.4, 0.75], [6.2, 0.62], [5.75, 1.0]]) {
        let x0 = a.x, y0 = y, z0 = a.z;
        for (let i = 1; i < 8; i++) {
          const t = i / 7, x1 = a.x + (b.x - a.x) * t, y1 = y - sag * (d / 50) * 4 * t * (1 - t), z1 = a.z + (b.z - a.z) * t;
          v.push(x0, y0, z0, x1, y1, z1);
          x0 = x1; y0 = y1; z0 = z1;
        }
      }
    };
    for (const r of city.roads) {
      const last: (Lamp | null)[] = [null, null];
      const cls = ROAD_TYPES[r.t];
      const spacing = r.up ? 28 : SPACING[cls];
      // (footbridges have lights of their own)
      if (!spacing || cls === 'footway') continue;
      const p = r.p;
      let carry = spacing * 0.5;
      let side = 1;
      for (let i = 0; i < p.length / 2 - 1; i++) {
        const ax = p[i * 2], az = p[i * 2 + 1], bx = p[i * 2 + 2], bz = p[i * 2 + 3];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 0.01) continue;
        const dx = (bx - ax) / len, dz = (bz - az) / len;
        for (let s = carry; s < len; s += spacing) {
          // wide roads get lamps on both sides, alternating; narrow ones on one side
          if (r.w >= 7) side = -side;
          const off = r.up ? r.w / 2 + 0.5 : r.w / 2 + 0.55;
          let x = ax + dx * s + dz * off * side, z = az + dz * s - dx * off * side;
          if (r.up) {
            // on the parapet, unless the deck goes on into the next road there
            const y = decks.level(ax + dx * s, az + dz * s, 0, 40, 0) ?? 0, ox = x + dz * 0.6 * side, oz = z - dx * 0.6 * side;
            if (decks.level(ox, oz, y, 1, 1) !== null || near(x, z, 14, y)) continue;
            add({ x, z, hx: x - dz * ARM * side, hz: z + dx * ARM * side, y });
            continue;
          }
          // never on a carriageway, its own or another one's: a little further along, or across the street, instead
          const good = (px: number, pz: number) => isLand(mask, px, pz) && !tarmac.on(px, pz, 0.3) && !collision.pointBlocked(px, 0.5, pz) && !near(px, pz, 14);
          let sd = 0;
          for (const [along, way] of [[0, 1], [3, 1], [-3, 1], [0, -1], [6, 1], [-6, 1], [4, -1], [-4, -1]]) {
            const u = s + along, k = side * way;
            if (u < 0 || u > len) continue;
            x = ax + dx * u + dz * off * k; z = az + dz * u - dx * off * k;
            // (nor on the strip between two carriageways, where the lamps of both would crowd together)
            if (good(x, z) && !tarmac.on(x + dz * 1.6 * k, z - dx * 1.6 * k, 1)) { sd = k; break; }
          }
          if (!sd) continue;
          // the arm reaches out over the road
          const lamp = { x, z, hx: x - dz * ARM * sd, hz: z + dx * ARM * sd }, was = last[sd > 0 ? 1 : 0];
          add(lamp);
          if (was && !kept(x, z)) string(was, lamp);
          last[sd > 0 ? 1 : 0] = lamp;
          collision.addCircle(x, z, 0.14, POLE_H);
        }
        carry = (carry - len) % spacing;
        if (carry < 0) carry += spacing;
      }
    }

    // pole and arm, concrete grey
    const pole = new THREE.CylinderGeometry(0.07, 0.11, POLE_H, 6, 1, true).translate(0, POLE_H / 2, 0);
    const arm = new THREE.BoxGeometry(0.07, 0.07, ARM).translate(0, POLE_H - 0.1, ARM / 2);
    const poleGeo = mergeGeometries([pole.toNonIndexed(), arm.toNonIndexed()])!;
    const poleMat = addLampLight(new THREE.MeshStandardMaterial({ color: 0x8d8f8a, roughness: 0.8 }));
    // lamp head: a shallow box, glowing underneath at night
    const head = new THREE.BoxGeometry(0.28, 0.12, 0.6).translate(0, POLE_H - 0.12, ARM);
    this.headMat = new THREE.MeshStandardMaterial({ color: 0xd9d4c8, roughness: 0.5, emissive: SODIUM, emissiveIntensity: 0 });

    const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
    const atBase = (l: Lamp, m4: THREE.Matrix4) =>
      m4.compose(v.set(l.x, l.y ?? 0, l.z), q.setFromAxisAngle(up, Math.atan2(l.hx - l.x, l.hz - l.z)), one);
    for (const m of chunkedInstances(this.lamps, poleGeo, poleMat, 400, atBase)) { m.castShadow = true; m.receiveShadow = true; this.group.add(m); }
    for (const m of chunkedInstances(this.lamps, head, this.headMat, 400, atBase)) this.group.add(m);

    const cable = new THREE.LineBasicMaterial({ color: 0x15161a, transparent: true, opacity: 0.75 });
    for (const v of strung.values()) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
      g.computeBoundingSphere();
      this.wires.add(new THREE.LineSegments(g, cable));
    }
    this.wires.name = 'wires';

    buildLampMap({ ...city.bounds, minZ: LAMP_NORTH }, [...this.lamps.map((l) => ({ x: l.hx, z: l.hz, y: l.y })), ...low]);
  }

  /** night: 0 day .. 1 night */
  update(_dt: number, night: number, _focus?: THREE.Vector3) {
    const on = THREE.MathUtils.smoothstep(night, 0.35, 0.75);
    this.headMat.emissiveIntensity = on * 2.2;
    lampUniforms.uLampOn.value = on;
  }
}
