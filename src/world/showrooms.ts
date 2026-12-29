import * as THREE from 'three';
import type { CityData } from '../types';
import type { Collision, Solid } from './collision';
import type { Vehicle } from '../player/vehicle';
import { box, frame, lettering, px, pz, rectOf, solidBuilder, type Frame } from './towerKit';

// Showrooms for the cars that are hardly ever seen on the road. They stand on real plots on three main roads, in
// place of an ordinary building there. The cars on the floor can be taken; the only way out with one is through the glass.

interface Site { name: string; road: string; /** middle of the front on the map, the way it faces, its width and depth */ x: number; z: number; nx: number; nz: number; w: number; d: number; stock: string[]; tone: number }
const SITES: Site[] = [
  { name: 'Colombo Supercars', road: 'Union Place', x: 1696.9, z: 1618.5, nx: 0.4243, nz: -0.9055, w: 31.6, d: 14.3, stock: ['bugatti', 'lamborghini', 'ferrari', 'mclaren', 'gtr'], tone: 0x23272c },
  { name: 'Kollupitiya Prestige Motors', road: 'Galle Road', x: 986, z: 3225.8, nx: -0.9478, nz: 0.3188, w: 22.9, d: 20.4, stock: ['rolls', 'mercedes', 'audi', 'porsche'], tone: 0xd8d5cd },
  { name: 'Duplication Road Performance Cars', road: 'R. A. de Mel Mawatha', x: 1511.7, z: 4210.2, nx: 0.9343, nz: -0.3565, w: 30.3, d: 14.9, stock: ['f1', 'porsche', 'ferrari', 'mercedes', 'lamborghini'], tone: 0x6d2020 },
];
const TALL = 6.2, TOP = 10.6, DOOR = 3;

export interface ShowroomSpot { x: number; z: number; name: string; kind: 'showroom' }

/** takes over the plots; call before shops and street fronts pick their buildings */
export function prepareShowrooms(city: CityData): ShowroomSpot[] {
  const out: ShowroomSpot[] = [];
  for (const s of SITES) {
    const b = city.buildings.find((q) => {
      if (q.p.length !== 8 || q.model) return false;
      for (let i = 0; i < 8; i += 2) if (Math.hypot((q.p[i] + q.p[(i + 2) % 8]) / 2 - s.x, (q.p[i + 1] + q.p[(i + 3) % 8]) / 2 - s.z) < 1) return true;
      return false;
    });
    if (!b) continue;
    b.model = true;
    // nothing may stand between the glass and the road
    const f = place(s), t = city.trees, keep: number[] = [];
    for (let i = 0; i < t.length; i += 4) {
      const x = t[i] - s.x, z = t[i + 1] - s.z, u = x * f.ux + z * f.uz, d = x * f.dx + z * f.dz;
      if (Math.abs(u) > s.w / 2 + 1 || d < -s.d - 1 || d > 14) keep.push(t[i], t[i + 1], t[i + 2], t[i + 3]);
    }
    city.trees = keep;
    out.push({ x: s.x + s.nx * 2, z: s.z + s.nz * 2, name: s.name, kind: 'showroom' });
  }
  return out;
}
/** on the floor of one of them, or right in front */
export const inShowroom = (x: number, z: number) => SITES.some((s) => { const f = place(s), a = x - s.x, b = z - s.z, d = a * f.dx + b * f.dz; return Math.abs(a * f.ux + b * f.uz) < s.w / 2 + 0.3 && d > -s.d && d < 3; });
/** where no street tree may hide the front */
export const showroomFronts = () => SITES.flatMap((s) => { const f = place(s), out: { x: number; z: number }[] = []; for (let u = -s.w / 2; u <= s.w / 2; u += 5) for (const d of [5, 11]) out.push({ x: px(f, u, d), z: pz(f, u, d) }); return out; });
/** u runs along the front, d out of it towards the road */
const place = (s: Site): Frame => frame(s.x, s.z, s.nz, -s.nx, s.nx, s.nz);

interface Pane { u0: number; u1: number; mesh: THREE.Mesh; solid: Solid; broken: boolean }
interface Room { s: Site; f: Frame; group: THREE.Group; panes: Pane[]; spots: { x: number; z: number; h: number; type: string; car: Vehicle | null; gone: boolean }[]; open: boolean }

export class Showrooms {
  group = new THREE.Group();
  private rooms: Room[] = [];
  private strips = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  private signs: THREE.MeshStandardMaterial[] = [];
  private bits: { m: THREE.InstancedMesh; p: Float32Array; v: Float32Array; t: number };
  private m4 = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(); private one = new THREE.Vector3(1, 1, 1); private at = new THREE.Vector3();

  /** make: puts a car on the floor; clear: takes one away again */
  constructor(spots: ShowroomSpot[], private collision: Collision, private make: (type: string, x: number, z: number, h: number) => Vehicle, private clear: (v: Vehicle) => void) {
    this.group.name = 'showrooms';
    const walls = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), shiny = new THREE.MeshStandardMaterial({ color: 0xcfd0ce, roughness: 0.16, metalness: 0.05 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x9dbcc4, roughness: 0.04, metalness: 0.35, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide });
    for (const s of SITES) if (spots.some((q) => q.name === s.name)) this.build(s, walls, shiny, glass);
    const N = 70, tri = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.09, -0.05, 0), new THREE.Vector3(0.1, -0.03, 0), new THREE.Vector3(0.01, 0.12, 0)]);
    tri.computeVertexNormals();
    const m = new THREE.InstancedMesh(tri, new THREE.MeshStandardMaterial({ color: 0xcfe6ea, roughness: 0.1, metalness: 0.3, side: THREE.DoubleSide, transparent: true, opacity: 0.7 }), N);
    m.count = 0; m.frustumCulled = false;
    this.bits = { m, p: new Float32Array(N * 3), v: new Float32Array(N * 3), t: 9 };
    this.group.add(m);
  }

  private build(s: Site, walls: THREE.Material, shiny: THREE.Material, glass: THREE.Material) {
    const g = new THREE.Group(), f = frame(0, 0, s.nz, -s.nx, s.nx, s.nz), w = place(s), mb = solidBuilder(), C = (h: number) => new THREE.Color(h), W = s.w / 2, D = s.d;
    g.position.set(s.x, 0, s.z);
    const tone = C(s.tone), pale = C(0xe4e3de), dark = C(0x1b1e22), steel = C(0x8b9094), wood = C(0x6b4a30);
    const wall = (u0: number, u1: number, d0: number, d1: number, h: number, y0 = 0) => this.collision.addPolygon(rectOf(w, u0, u1, d0, d1, 0, 0), undefined, h, y0);
    // the shell: solid behind and at the sides, open to the road
    box(mb, f, -W, W, 0, TALL, -D, -D + 0.3, pale); box(mb, f, -W, -W + 0.3, 0, TALL, -D, 0, pale); box(mb, f, W - 0.3, W, 0, TALL, -D, 0, pale);
    box(mb, f, -W - 0.05, -W + 0.6, 0, TALL, -0.5, 0.1, tone); box(mb, f, W - 0.6, W + 0.05, 0, TALL, -0.5, 0.1, tone);
    wall(-W, W, -D, -D + 0.3, TOP); wall(-W, -W + 0.3, -D, 0.1, TOP); wall(W - 0.3, W, -D, 0.1, TOP); wall(-W, W, -D, 0.6, TOP, TALL);
    box(mb, f, -W, W, TALL, TALL + 0.25, -D, 0.9, pale); box(mb, f, -W - 0.05, W + 0.05, TALL + 0.25, TOP, -D, 0.6, tone); box(mb, f, -W - 0.15, W + 0.15, TOP, TOP + 0.35, -D - 0.1, 0.75, steel);
    // offices above, in a band of windows on the front and the sides
    for (let u = -W + 0.7; u < W - 1.6; u += 1.9) box(mb, f, u, u + 1.75, 9.2, 10.2, 0.58, 0.64, dark);
    for (const e of [-1, 1]) for (let d = -D + 1; d < -1.5; d += 2.2) box(mb, f, e * W - (e > 0 ? 0 : 0.09), e * W + (e > 0 ? 0.09 : 0), 7.4, 9.6, d, d + 1.9, dark);
    // a feature wall, the desk and somewhere to sit
    box(mb, f, -W * 0.55, W * 0.55, 0.05, 4.4, -D + 0.3, -D + 0.42, tone); box(mb, f, -1.6, 1.6, 0.05, 1.05, -D + 1.3, -D + 2, wood); box(mb, f, -1.7, 1.7, 1.05, 1.12, -D + 1.2, -D + 2.1, dark);
    wall(-1.7, 1.7, -D + 1.2, -D + 2.1, 1.1);
    for (const e of [-1, 1]) { box(mb, f, e * (W - 2.2) - 1.1, e * (W - 2.2) + 1.1, 0.05, 0.45, -D + 0.5, -D + 1.4, dark); box(mb, f, e * (W - 2.2) - 1.1, e * (W - 2.2) + 1.1, 0.45, 0.95, -D + 0.45, -D + 0.7, dark); }
    // paving out to the road
    box(mb, f, -W, W, 0, 0.035, 0, 2.6, C(0x9b9893), false);
    // glass from floor to ceiling, with a doorway for people in the middle
    const n = Math.round((W - 0.6 - DOOR / 2) / 4), step = (W - 0.6 - DOOR / 2) / n, panes: Pane[] = [];
    box(mb, f, -W, W, TALL - 0.35, TALL, -0.12, 0.12, dark); box(mb, f, -DOOR / 2 - 0.06, DOOR / 2 + 0.06, 2.9, 3.05, -0.1, 0.1, dark);
    for (const e of [-1, 1]) for (let i = 0; i < n; i++) {
      const a = e * (DOOR / 2 + i * step), b = e * (DOOR / 2 + (i + 1) * step), u0 = Math.min(a, b), u1 = Math.max(a, b);
      box(mb, f, a - 0.05, a + 0.05, 0, TALL - 0.35, -0.09, 0.09, dark);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(u1 - u0 - 0.1, TALL - 0.4), glass);
      m.position.set(px(f, (u0 + u1) / 2, 0), (TALL - 0.35) / 2 + 0.03, pz(f, (u0 + u1) / 2, 0));
      m.rotation.y = Math.atan2(s.nx, s.nz);
      g.add(m);
      panes.push({ u0, u1, mesh: m, solid: wall(u0, u1, -0.08, 0.08, TALL), broken: false });
    }
    const solid = new THREE.Mesh(mb.build(), walls);
    solid.castShadow = solid.receiveShadow = true;
    const floorB = solidBuilder(); box(floorB, f, -W + 0.3, W - 0.3, 0, 0.05, -D + 0.3, 0, pale, false);
    const floor = new THREE.Mesh(floorB.build(), shiny); floor.receiveShadow = true;
    const lightB = solidBuilder();
    for (let u = -W + 2; u <= W - 2; u += 3.4) box(lightB, f, u - 0.1, u + 0.1, TALL - 0.06, TALL - 0.01, -D + 1.2, -1.2, pale);
    g.add(solid, floor, new THREE.Mesh(lightB.build(), this.strips));
    const sign = lettering(s.name.toUpperCase(), 1.15, s.tone > 0xc00000 ? 0x1d2023 : 0xffffff, f, 0, 7.8, 0.68);
    if ((sign.geometry as THREE.PlaneGeometry).parameters.width > s.w - 1.5) sign.scale.setScalar((s.w - 1.5) / (sign.geometry as THREE.PlaneGeometry).parameters.width);
    this.signs.push(sign.material as THREE.MeshStandardMaterial);
    g.add(sign);
    this.group.add(g);
    // cars side by side, turned a little, noses to the road
    const k = s.stock.length, wide = (s.w - 2.4) / k, face = Math.atan2(s.nx, s.nz);
    const spots = s.stock.map((type, i) => { const u = -W + 1.2 + wide * (i + 0.5), d = -Math.min(D * 0.5, 7.4); return { x: px(w, u, d), z: pz(w, u, d), h: face + (i < k / 2 ? 0.22 : -0.22), type, car: null, gone: false }; });
    this.rooms.push({ s, f: w, group: g, panes, spots, open: false });
  }

  /** a car (or a fist) going into the glass at (x, z): true if a pane breaks */
  hit(x: number, z: number, near: number): boolean {
    let any = false;
    for (const r of this.rooms) {
      if (Math.abs(x - r.s.x) > 40 || Math.abs(z - r.s.z) > 40) continue;
      const dx = x - r.s.x, dz = z - r.s.z, u = dx * r.f.ux + dz * r.f.uz, d = dx * r.f.dx + dz * r.f.dz;
      if (Math.abs(d) > near) continue;
      for (const p of r.panes) {
        if (p.broken || u < p.u0 - near * 0.8 || u > p.u1 + near * 0.8) continue;
        p.broken = true; p.mesh.visible = false; p.solid.h = -1; any = true;
        const { p: P, v: V, m } = this.bits, N = P.length / 3;
        for (let i = 0; i < N; i++) {
          const a = p.u0 + Math.random() * (p.u1 - p.u0);
          P[i * 3] = px(r.f, a, 0); P[i * 3 + 1] = Math.random() * TALL * 0.8; P[i * 3 + 2] = pz(r.f, a, 0);
          const out = (Math.random() - 0.3) * 5;
          V[i * 3] = r.f.dx * out + (Math.random() - 0.5) * 2; V[i * 3 + 1] = Math.random() * 2; V[i * 3 + 2] = r.f.dz * out + (Math.random() - 0.5) * 2;
        }
        m.count = N; this.bits.t = 0;
      }
    }
    return any;
  }

  /** one of the cars on the floor has been taken */
  taken(v: Vehicle) { for (const r of this.rooms) for (const q of r.spots) if (q.car === v) { q.car = null; q.gone = true; } }

  update(dt: number, x: number, z: number, night: number) {
    this.strips.color.setScalar(0.85 + night * 0.5);
    for (const m of this.signs) m.emissiveIntensity = night * (m.color.r > 0.5 ? 0.9 : 0);
    for (const r of this.rooms) {
      const d = Math.hypot(x - r.s.x, z - r.s.z);
      r.group.visible = d < 1400;
      if (!r.open && d < 170) {
        r.open = true;
        for (const q of r.spots) if (!q.gone) q.car = this.make(q.type, q.x, q.z, q.h);
      } else if (r.open && d > 260) {
        // the cars go when nobody is near, and by the next visit the glass is mended and the gaps are filled
        r.open = false;
        for (const q of r.spots) { if (q.car) this.clear(q.car); q.car = null; q.gone = false; }
        for (const p of r.panes) { p.broken = false; p.mesh.visible = true; p.solid.h = TALL; }
      }
    }
    const b = this.bits;
    if (b.m.count) {
      if ((b.t += dt) > 6) { b.m.count = 0; return; }
      for (let i = 0; i < b.m.count; i++) {
        const k = i * 3;
        if (b.p[k + 1] > 0.07) { b.v[k + 1] -= 9.8 * dt; for (let c = 0; c < 3; c++) b.p[k + c] += b.v[k + c] * dt; if (b.p[k + 1] <= 0.07) b.p[k + 1] = 0.07; }
        const lying = b.p[k + 1] <= 0.07;
        this.q.setFromEuler(this.e.set(lying ? Math.PI / 2 : b.t * 5 + i, lying ? 0 : i * 1.7, i * 2.1));
        b.m.setMatrixAt(i, this.m4.compose(this.at.fromArray(b.p, k), this.q, this.one));
      }
      b.m.instanceMatrix.needsUpdate = true;
    }
  }
}
