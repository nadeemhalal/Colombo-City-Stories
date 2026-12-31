import * as THREE from 'three';
import type { CityData } from '../types';
import type { Collision, Solid } from './collision';
import { hex, type Kit } from './interiorKit';
import type { Plan } from './interiors';
import { addLampLight } from './lamplight';
import type { MeshBuilder } from './geom';
import { box, frame, lettering, px, pz, rectOf, solidBuilder, type Frame } from './towerKit';

// Land, houses and flats that Midan can own. The plots are gaps between the buildings of the real map and the houses
// are buildings on it; that they are for sale, their prices and everything inside them is invented.

export type SiteKind = 'land' | 'house' | 'flat';
export interface Site {
  id: string; kind: SiteKind; name: string;
  /** middle of the front on the map, the way it faces */
  x: number; z: number; nx: number; nz: number;
  price: number;
  /** what an agent would say about it */
  about: string;
  /** middle of the building, to find it on the map */
  d?: number; h?: number; w?: number;
}
const L = (id: string, name: string, x: number, z: number, nx: number, nz: number, price: number): Site => ({ id, kind: 'land', name: `Land, ${name}`, x, z, nx, nz, price, about: 'An empty plot, overgrown. Clear it, then build on it.' });
const B = (id: string, kind: 'house' | 'flat', name: string, x: number, z: number, nx: number, nz: number, w: number, d: number, h: number, price: number, about: string): Site => ({ id, kind, name, x, z, nx, nz, w, d, h, price, about });
export const SITES: Site[] = [
  L('l1', 'Dematagoda', 4217, 398.7, 0.0413, -0.9991, 15000),
  L('l2', 'Grandpass', 4213.1, -718, 0.6187, 0.7857, 18000),
  L('l3', 'Kalubowila', 3418.4, 8118.4, 0.9882, -0.1531, 22000),
  L('l4', 'Maradana', 2207.7, 1097.9, -0.0135, -0.9999, 28000),
  L('l5', 'Vivekananda Road, Wellawatte', 2145.2, 7504.3, 0.1831, 0.9831, 34000),
  L('l6', 'Don Carolis Road', 2423.8, 4407.1, 0.9883, -0.1523, 45000),
  L('l7', 'Adamali Place, Bambalapitiya', 1231.3, 4414.3, 0.2955, 0.9554, 65000),
  L('l8', 'Alwis Place, Kollupitiya', 1147.7, 2102.2, 0.9915, -0.1301, 90000),
  B('f1', 'flat', 'Flat, Arethusa Lane', 2506.6, 6945.4, 0.1951, 0.9808, 19.6, 19.5, 24.6, 40000, 'A ground floor flat in an apartment block in Wellawatte.'),
  B('h1', 'house', 'House, Karlsruhe Place', 3729.6, 1195.6, 0.1022, -0.9948, 13.4, 14.7, 4.2, 50000, 'One storey, near Borella.'),
  B('f2', 'flat', 'Flat, Galle Road', 1663.5, 5447.1, 0.9745, -0.2245, 21.9, 20.9, 17.6, 60000, 'A ground floor flat in Milagiriya, on Galle Road.'),
  B('h2', 'house', 'House, Norris Avenue', 3460.6, 1713.3, -0.815, 0.5795, 12.5, 16.6, 7.4, 85000, 'Two storeys in Punchi Borella.'),
  B('h3', 'house', 'House, Boswell Place', 2007.3, 6943.8, 0.2859, 0.9583, 14.6, 12.9, 10.8, 120000, 'Three storeys, a short walk from the sea at Wellawatte.'),
  B('f3', 'flat', 'Flat, Marine Drive', 643.6, 2668.4, -0.9613, 0.2755, 11.6, 16.3, 17.6, 140000, 'A flat across the road from the sea in Kollupitiya.'),
  B('h4', 'house', 'House, Davidson Road', 2099.6, 5755.4, -0.2416, -0.9704, 19.1, 24.4, 14.2, 180000, 'Four storeys in Milagiriya.'),
  B('h5', 'house', 'House, Wijerama Mawatha', 3008.8, 2301.4, -0.9212, 0.3891, 13.5, 12.6, 10.8, 260000, 'Three storeys in Cinnamon Gardens, the best address in Colombo.'),
];

/** what can stand on a plot; hours: how long the builders take */
export type PlanId = 'garage' | 'h1' | 'h2' | 'h3' | 'h4';
export const PLANS: Record<PlanId, { name: string; cost: number; hours: number; floors: number }> = {
  garage: { name: 'Garage for four vehicles', cost: 12000, hours: 8, floors: 0 },
  h1: { name: 'House, one storey', cost: 30000, hours: 14, floors: 1 },
  h2: { name: 'House, two storeys', cost: 60000, hours: 22, floors: 2 },
  h3: { name: 'House, three storeys', cost: 95000, hours: 30, floors: 3 },
  h4: { name: 'Apartments, four storeys', cost: 150000, hours: 40, floors: 4 },
};
/** beside a house on a plot */
export const CARPORT = { name: 'Garage beside the house', cost: 8000 };
export const HEAPS: [number, number, 'scrub' | 'rubbish'][] = [[-5.5, -4, 'scrub'], [4.8, -5.2, 'rubbish'], [-0.6, -8.6, 'scrub'], [-6.2, -13, 'rubbish'], [5.6, -13.2, 'scrub']];

/** d out towards the road */
export const outward = (s: { x: number; z: number; nx: number; nz: number }): Frame => frame(s.x, s.z, s.nz, -s.nx, s.nx, s.nz);
export const inPlot = (s: Site, x: number, z: number, edge = 0) => { const f = outward(s), a = x - s.x, b = z - s.z, u = a * f.ux + b * f.uz, d = a * f.dx + b * f.dz; return Math.abs(u) < 9 + edge && d < edge && d > -17 - edge; };
/** where the house on a plot has its front door */
const HOUSE = { u: -3, d: -3.5, w: 11.2, deep: 10.8 }, BAY = { u0: 3.5, u1: 8.3, d0: -11, d1: -3.8 }, GARAGE = { u0: -7.4, u1: 7.4, d0: -10.4, d1: -2.6 };
export const doorOf = (s: Site) => { const f = outward(s); return s.kind === 'land' ? { ...s, x: px(f, HOUSE.u, HOUSE.d), z: pz(f, HOUSE.u, HOUSE.d) } : s; };
/** where vehicles stand under his own roof, on the map */
export const baysOf = (plan: PlanId | undefined, carport: boolean) => (plan === 'garage' ? GARAGE : plan && carport ? BAY : null);
export const inBay = (s: Site, b: { u0: number; u1: number; d0: number; d1: number }, x: number, z: number) => { const f = outward(s), a = x - s.x, c = z - s.z, u = a * f.ux + c * f.uz, d = a * f.dx + c * f.dz; return u > b.u0 && u < b.u1 && d > b.d0 - 0.4 && d < b.d1 + 0.2; };

/** Call before the buildings are built: the plots lose their trees, the houses their shop fronts. */
export function prepareProperty(city: CityData) {
  for (const s of SITES) {
    const f = outward(s);
    if (s.kind !== 'land') {
      const cx = px(f, 0, -s.d! / 2), cz = pz(f, 0, -s.d! / 2);
      const b = city.buildings.find((q) => q.p.length === 8 && !q.model && Math.hypot((q.p[0] + q.p[2] + q.p[4] + q.p[6]) / 4 - cx, (q.p[1] + q.p[3] + q.p[5] + q.p[7]) / 4 - cz) < 1.5);
      if (!b) { console.warn('No building for', s.id); continue; }
      b.hotel = true;
    }
    const t = city.trees, keep: number[] = [], W = s.kind === 'land' ? 10 : 4, D = s.kind === 'land' ? -18 : -1;
    for (let i = 0; i < t.length; i += 4) {
      const a = t[i] - s.x, c = t[i + 1] - s.z, u = a * f.ux + c * f.uz, d = a * f.dx + c * f.dz;
      if (Math.abs(u) > W || d < D || d > 9) keep.push(t[i], t[i + 1], t[i + 2], t[i + 3]);
    }
    city.trees = keep;
  }
}
/** where no street tree may grow */
export const propertyFronts = () => SITES.flatMap((s) => { const f = outward(s), out: { x: number; z: number }[] = [], land = s.kind === 'land'; for (let u = land ? -8 : -3; u <= (land ? 8 : 3); u += land ? 4 : 3) for (let d = land ? -16 : 3; d <= 8; d += 4) out.push({ x: px(f, u, d), z: pz(f, u, d) }); return out; });

// ---------------------------------------------------------------- inside
const F0 = 0.16, RH = 2.8, RW = 4.9, RD = 9.7;
/** where the bed is, from the front door: along the front, and in */
const BED = [-3, 7.3];
export const bedOf = (s: Site) => { const f = outward(doorOf(s)); return { x: px(f, -BED[0], -BED[1]), z: pz(f, -BED[0], -BED[1]) }; };

/** a front room, a kitchen and a bedroom. Better addresses have better things in them */
export function propertyPlan(s: Site, value: number): Plan {
  const o = doorOf(s), n = SITES.indexOf(s), fine = value > 110000;
  return { name: s.name, f: frame(o.x, o.z, -o.nz, o.nx, -o.nx, -o.nz), draw: (k) => rooms(k, n, fine) };
}
function rooms(k: Kit, n: number, fine: boolean) {
  const y = F0, pick = (...c: number[]) => hex(c[n % c.length]), wall = pick(0xf0ebe0, 0xe6ebe4, 0xf1e6d8, 0xe4e8ee), tint = pick(0x7f9c96, 0xb98a62, 0x6f86a0, 0xa7776f), wood = hex(fine ? 0x4a2f1f : 0x7a5637), dark = hex(0x2a2521), steel = hex(0xb9bdbd), white = hex(0xf6f4ee), cloth = pick(0x44606e, 0x8a5a44, 0x55704f, 0x6b5478);
  k.entrance('', 1.3, 2.2, 0.4, y, { canopy: false, frame: white, floor: hex(0xb9b2a4), wall, leaves: false, apron: 0.45 });
  k.room(-RW - 0.3, RW + 0.3, y - 0.6, y + RH + 0.35, 0.05, RD + 0.3);
  k.ceilingLights(-RW + 1, RW - 1, 1, RD - 1, y + RH, y, 4, 0.6, hex(0xfff0d6));
  k.floor(-RW, RW, 0.35, RD, y, hex(fine ? 0xe4ddd0 : 0xb99a78), { tile: fine ? 1.1 : 0.6 });
  k.floor(-RW, RW, 0.35, RD, y + RH + 0.4, white, { tile: 0 });
  const side = (q: Kit, a: number, b: number) => { q.box(a, b, y, y + RH, -0.02, 0.25, wall); q.deco(a, b, y, y + 0.12, -0.04, -0.02, wood); };
  const f = k.sub(0, 0.35, 2);
  side(f, -RW, -0.77); side(f, 0.77, RW); f.box(-0.77, 0.77, y + 2.2, y + RH, -0.02, 0.25, wall);
  side(k.sub(0, RD, 0), -RW, RW); side(k.sub(-RW, (RD + 0.35) / 2, 1), -(RD - 0.35) / 2, (RD - 0.35) / 2); side(k.sub(RW, (RD + 0.35) / 2, 3), -(RD - 0.35) / 2, (RD - 0.35) / 2);
  for (const [q, u] of [[f, -2.9], [f, 2.9], [k.sub(RW, 7, 3), 0], [k.sub(-RW, 7.4, 1), 0]] as const) {
    q.deco(u - 0.72, u + 0.72, y + 0.95, y + 2.35, -0.06, -0.02, white); q.deco(u - 0.65, u + 0.65, y + 1.02, y + 2.28, -0.07, -0.05, hex(0xf4ecd2), 0.75);
    for (const e of [-1, 1]) q.deco(u + e * 0.62 - 0.17, u + e * 0.62 + 0.17, y + 0.5, y + 2.42, -0.13, -0.07, cloth);
  }
  // the bedroom wall, with the way through on the right
  k.box(-RW, -0.4, y, y + RH, 4.9, 5.05, wall); k.deco(-0.42, -0.3, y, y + RH, 4.86, 5.09, wood);
  k.deco(-RW + 0.02, -0.42, y + 0.02, y + RH, 5.05, 5.07, tint);
  // front room
  k.deco(-4, -1.1, y + 0.004, y + 0.018, 1.4, 4.2, tint);
  k.sofa(-4.3, y, 2.8, 3, cloth, fine ? 2.6 : 2); k.lowTable(-2.6, y, 2.8, wood, 0.42); if (fine) k.sofa(-2.6, y, 4.35, 0, cloth, 1.9);
  k.box(RW - 0.6, RW - 0.05, y, y + 0.5, 1.4, 3.6, wood); k.deco(RW - 0.16, RW - 0.08, y + 0.8, y + (fine ? 1.85 : 1.5), fine ? 1.6 : 2, fine ? 3.4 : 3, dark); k.deco(RW - 0.18, RW - 0.16, y + 0.84, y + (fine ? 1.81 : 1.46), fine ? 1.64 : 2.04, fine ? 3.36 : 2.96, hex(0x2a5868), 0.35);
  k.plant(RW - 0.5, y, 0.95, 1.5); if (fine) k.plant(-RW + 0.5, y, 0.95, 1.7);
  k.deco(-3.3, -1.9, y + 1.35, y + 2.2, 4.86, 4.9, wood); k.deco(-3.22, -1.98, y + 1.42, y + 2.13, 4.84, 4.86, tint); k.deco(-3, -2.4, y + 1.5, y + 1.8, 4.83, 4.845, hex(0xd9a441)); k.deco(-2.6, -2.1, y + 1.45, y + 2, 4.825, 4.84, cloth);
  k.dining(2.9, y, 5.6, white, wood);
  // bed, with a wardrobe
  const u = BED[0];
  k.box(u - 0.95, u + 0.95, y + 0.16, y + 0.48, 7.6, RD - 0.12, white); k.deco(u - 0.97, u + 0.97, y + 0.46, y + 0.54, 7.58, RD - 0.8, cloth); for (const e of [-1, 1]) k.deco(u + e * 0.46 - 0.36, u + e * 0.46 + 0.36, y + 0.48, y + 0.63, RD - 0.68, RD - 0.26, hex(0xffffff));
  k.deco(u - 1.02, u + 1.02, y, y + 1.1, RD - 0.12, RD - 0.03, wood);
  for (const e of [-1, 1]) if (u + e * 1.35 > -RW + 0.3) { k.box(u + e * 1.35 - 0.24, u + e * 1.35 + 0.24, y, y + 0.5, RD - 0.55, RD - 0.05, wood); k.deco(u + e * 1.35 - 0.09, u + e * 1.35 + 0.09, y + 0.62, y + 0.84, RD - 0.38, RD - 0.2, hex(0xffe2b0), 1.2); }
  k.box(-RW + 0.05, -RW + 0.65, y, y + 2.1, 5.2, 6.7, wood); k.deco(-RW + 0.65, -RW + 0.67, y + 0.1, y + 2, 5.94, 5.96, dark);
  // kitchen along the back
  k.box(0.9, RW - 0.05, y, y + 0.88, RD - 0.62, RD - 0.03, white); k.deco(0.86, RW - 0.03, y + 0.88, y + 0.93, RD - 0.66, RD - 0.03, fine ? dark : hex(0x8a8378));
  k.deco(1.9, 2.6, y + 0.93, y + 0.96, RD - 0.55, RD - 0.12, hex(0x111214)); k.deco(3.3, 3.9, y + 0.935, y + 0.945, RD - 0.52, RD - 0.16, steel); k.deco(3.58, 3.62, y + 0.94, y + 1.18, RD - 0.16, RD - 0.12, steel);
  k.deco(0.95, 3.6, y + 1.55, y + 2.2, RD - 0.36, RD - 0.03, tint); for (let i = 1; i < 4; i++) k.deco(0.95 + i * 0.66 - 0.006, 0.95 + i * 0.66 + 0.006, y + 1.58, y + 2.17, RD - 0.37, RD - 0.355, dark);
  k.box(RW - 0.75, RW - 0.05, y, y + 1.75, 8, 8.75, steel); k.deco(RW - 0.77, RW - 0.75, y + 1.1, y + 1.12, 8.02, 8.73, dark);
}

// ---------------------------------------------------------------- outside
export type Stage = 'sale' | 'wild' | 'clear' | 'dug' | 'frame' | 'walls' | 'done';
export interface Look { stage: Stage; /** plots: heaps already carried away */ gone?: number; plan?: PlanId; carport?: boolean; /** nobody but the tenants gets in */ shut: boolean; signs: boolean }
interface Standing { s: Site; f: Frame; group: THREE.Group; key: string; solids: Solid[]; heaps: THREE.Mesh[]; door: { leaf: THREE.Group; solid: Solid; open: number; turn: number } | null; shut: boolean }

const C = (h: number) => new THREE.Color(h);
type Put = (u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, c: THREE.Color) => void;

export class PropertyWorld {
  group = new THREE.Group();
  private all = new Map<string, Standing>();
  private wall: THREE.MeshStandardMaterial; private leaves: THREE.MeshStandardMaterial;
  private glass: THREE.MeshStandardMaterial;

  constructor(private collision: Collision) {
    this.group.name = 'property';
    this.wall = addLampLight(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }));
    this.leaves = addLampLight(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
    this.glass = new THREE.MeshStandardMaterial({ color: 0x3a4a54, roughness: 0.14, metalness: 0.35, emissive: 0xffdca0, emissiveIntensity: 0 });
    for (const s of SITES) {
      const group = new THREE.Group();
      group.position.set(s.x, 0, s.z);
      this.group.add(group);
      this.all.set(s.id, { s, f: outward(s), group, key: '', solids: [], heaps: [], door: null, shut: true });
    }
  }

  /** how it looks now; only what has changed is built again */
  show(s: Site, look: Look) {
    const q = this.all.get(s.id)!, key = JSON.stringify([look.stage, look.plan, look.carport, look.signs]);
    q.shut = look.shut;
    if (key !== q.key) { q.key = key; this.clear(q); this.build(q, look); }
    q.heaps.forEach((m, i) => { m.visible = !((look.gone ?? 0) & (1 << i)); });
  }
  private clear(q: Standing) {
    q.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); if (m.material !== this.wall && m.material !== this.leaves && m.material !== this.glass) { const t = m.material as THREE.MeshStandardMaterial; t.alphaMap?.dispose(); t.dispose(); } } });
    q.group.clear();
    // (walls that are gone reach no height at all)
    for (const w of q.solids) w.h = -1;
    q.solids = []; q.heaps = []; q.door = null;
  }

  private build(q: Standing, look: Look) {
    const { s, group } = q, f = { ...q.f, ox: 0, oz: 0 }, mb = solidBuilder(), gl = solidBuilder(), put: Put = (...a) => box(mb, f, ...a), pane: Put = (...a) => box(gl, f, ...a);
    const solid = (u0: number, u1: number, d0: number, d1: number, h: number, y0 = 0) => { const w = this.collision.addPolygon(rectOf(q.f, u0, u1, d0, d1, 0, 0), undefined, h, y0); q.solids.push(w); return w; };
    const sign = (t: string, h: number, c: number, u: number, y: number, d: number, most: number) => { const m = lettering(t, h, c, f, u, y, d), w = (m.geometry as THREE.PlaneGeometry).parameters.width; if (w > most) m.scale.setScalar(most / w); group.add(m); };
    const land = s.kind === 'land';
    if (look.signs) {
      const u = land ? 6.6 : 3.1, d = land ? -0.5 : 0.9;
      for (const e of [-0.72, 0.72]) put(u + e - 0.04, u + e + 0.04, 0, 1.5, d - 0.04, d + 0.04, C(0x6b4a30));
      put(u - 0.95, u + 0.95, 1.2, 2.25, d - 0.03, d + 0.03, C(0xf6f4ee)); put(u - 0.95, u + 0.95, 1.85, 2.25, d + 0.03, d + 0.04, C(0xc0282d));
      sign('FOR SALE', 0.36, 0xffffff, u, 2.05, d + 0.06, 1.7); sign(`Rs ${s.price.toLocaleString()}`, 0.32, 0x1d2023, u, 1.53, d + 0.05, 1.7);
      solid(u - 0.85, u + 0.85, d - 0.08, d + 0.08, 2.2);
    }
    if (!land) this.door(q, f, 0, 0, SITES.indexOf(s));
    else if (look.stage === 'sale' || look.stage === 'wild') this.wild(q, f, put);
    else {
      // bare earth, trodden flat
      put(-8.9, 8.9, -0.2, 0.035, -16.9, -0.1, C(0x9a7f5e));
      if (look.stage === 'clear') { for (const [u, d] of [[-8.6, -0.5], [8.6, -0.5], [8.6, -16.5], [-8.6, -16.5]]) put(u - 0.05, u + 0.05, 0, 0.8, d - 0.05, d + 0.05, C(0xc9a36b)); for (const d of [-0.5, -16.5]) put(-8.6, 8.6, 0.68, 0.7, d - 0.01, d + 0.01, C(0xf2f2ee)); for (const u of [-8.6, 8.6]) put(u - 0.01, u + 0.01, 0.68, 0.7, -16.5, -0.5, C(0xf2f2ee)); }
      else if (look.plan === 'garage') this.garage(put, solid, sign, look.stage);
      else if (look.plan) this.house(q, f, put, pane, solid, look, PLANS[look.plan].floors);
    }
    for (const [b, m] of [[mb, this.wall], [gl, this.glass]] as [MeshBuilder, THREE.Material][]) if (b.count) { const g = new THREE.Mesh(b.build(), m); g.castShadow = g.receiveShadow = true; group.add(g); }
  }

  /** a front door in a wall at (u, d) */
  private door(q: Standing, f: Frame, u: number, d: number, seed: number) {
    const mb = solidBuilder(), tone = C([0x6d3f24, 0x2f5a52, 0x4c3a63, 0x7a2f2a][seed % 4]), leaf = new THREE.Group(), g = frame(0, 0, f.ux, f.uz, f.dx, f.dz);
    // hinged on its left edge
    box(mb, g, 0, 1.3, 0.16, 2.34, -0.03, 0.03, tone); for (const [a, b] of [[0.35, 1.05], [1.25, 2.1]]) for (const n of [0.12, 0.7]) box(mb, g, n, n + 0.48, a, b, 0.03, 0.045, tone.clone().multiplyScalar(0.78)); box(mb, g, 1.14, 1.2, 1.12, 1.24, 0.03, 0.1, C(0xc9a44a));
    const m = new THREE.Mesh(mb.build(), this.wall); m.castShadow = true;
    leaf.add(m); leaf.position.set(px(f, u - 0.65, d + 0.46), 0, pz(f, u - 0.65, d + 0.46));
    q.group.add(leaf);
    const solid = this.collision.addPolygon(rectOf(q.f, u - 1.9, u + 1.9, d + 0.92, d + 1, 0, 0), undefined, 2.6);
    q.solids.push(solid);
    q.door = { leaf, solid, open: 0, turn: 1 };
    // the frame round it, which the door shuts against
    const fr = solidBuilder(), white = C(0xf0ede4);
    box(fr, f, u - 0.95, u - 0.65, 0, 2.5, d, d + 0.44, white); box(fr, f, u + 0.65, u + 0.95, 0, 2.5, d, d + 0.44, white); box(fr, f, u - 0.95, u + 0.95, 2.34, 2.62, d, d + 0.5, white); box(fr, f, u - 1.1, u + 1.1, 0, 0.14, d, d + 1.1, C(0xa9a49a));
    const w = new THREE.Mesh(fr.build(), this.wall); w.castShadow = w.receiveShadow = true;
    q.group.add(w);
  }

  /** weeds, bushes and what people have thrown over the wall */
  private wild(q: Standing, f: Frame, put: Put) {
    let n = SITES.indexOf(q.s) * 977 + 13;
    const r = () => ((n = (n * 16807) % 2147483647) / 2147483647), grass = solidBuilder(), tones = [C(0x5f7a35), C(0x7d8a3f), C(0x4d6b30), C(0x9a9150)];
    for (let i = 0; i < 900; i++) {
      const u = -8.7 + r() * 17.4, d = -16.7 + r() * 16.3, h = 0.16 + r() * r() * 0.6, a = r() * 6.3, c = tones[Math.floor(r() * 4)], w = 0.018 + r() * 0.02, x = px(f, u, d), z = pz(f, u, d), lx = (r() - 0.5) * 0.4, lz = (r() - 0.5) * 0.4;
      for (let k = 0; k < 3; k++) { const e = a + k * 2.1, ox = Math.cos(e) * 0.12, oz = Math.sin(e) * 0.12, b = grass.count, sx = -Math.sin(e) * w, sz = Math.cos(e) * w; grass.vert(x + ox - sx, 0, z + oz - sz, 0, 1, 0, c.clone().multiplyScalar(0.7)); grass.vert(x + ox + sx, 0, z + oz + sz, 0, 1, 0, c.clone().multiplyScalar(0.7)); grass.vert(x + ox * 2.4 + lx, h, z + oz * 2.4 + lz, 0, 1, 0, c); grass.tri(b, b + 1, b + 2); grass.tri(b, b + 2, b + 1); }
    }
    const g = new THREE.Mesh(grass.build(), this.leaves); g.receiveShadow = true; q.group.add(g);
    // the leaning fence along the street
    for (let u = -8.6; u < 8.7; u += 1.9) if (Math.abs(u - 1) > 1.4) { const y = 0.9 + r() * 0.35; put(u - 0.05, u + 0.05, 0, y, -0.35, -0.25, C(0x7d6a52)); }
    HEAPS.forEach(([u, d, kind]) => {
      const mb = solidBuilder(), P = (a: number, b: number, y0: number, y1: number, e: number, h: number, c: THREE.Color) => { const t = r() * 3, F = frame(px(f, u + (a + b) / 2, d + (e + h) / 2), pz(f, u + (a + b) / 2, d + (e + h) / 2), Math.cos(t), Math.sin(t), -Math.sin(t), Math.cos(t)); box(mb, F, -(b - a) / 2, (b - a) / 2, y0, y1, -(h - e) / 2, (h - e) / 2, c); };
      if (kind === 'scrub') for (let i = 0; i < 620; i++) {
        // leaves all over a rounded bush
        const a = r() * 6.3, y = r(), R = 1.25 * Math.sqrt(1 - y * y * 0.8) * (0.75 + r() * 0.3), cx = px(f, u, d) + Math.cos(a) * R, cz = pz(f, u, d) + Math.sin(a) * R, cy = 0.1 + y * 1.35, c = tones[Math.floor(r() * 3)].clone().multiplyScalar(0.55 + 0.45 * y), b = mb.count, S = 0.07 + r() * 0.07, t = r() * 6.3;
        for (const [p, v] of [[0, 1], [2.1, 0.8], [4.2, 0.8]]) mb.vert(cx + Math.cos(t + p) * S * v, cy + Math.sin(t * 2 + p) * S, cz + Math.sin(t + p) * S * v, Math.cos(a) * 0.6, 0.7, Math.sin(a) * 0.6, c);
        mb.tri(b, b + 1, b + 2); mb.tri(b, b + 2, b + 1);
      } else {
        const bag = [C(0x1d2024), C(0x2b4f7a), C(0xd8d4c8)];
        for (let i = 0; i < 11; i++) { const a = (r() - 0.5) * 1.7, e = (r() - 0.5) * 1.6, w = 0.3 + r() * 0.35, y = r() * 0.35; P(a - w, a + w * 0.4, y, y + 0.25 + r() * 0.3, e - w * 0.7, e + w * 0.6, i < 7 ? bag[i % 3] : C(0x8a6a45)); }
        P(-1.2, 1, 0.5, 0.56, -0.1, 0.12, C(0xa07c50)); P(-0.8, 1.2, 0.6, 0.66, 0.2, 0.4, C(0x8d6a42));
      }
      const m = new THREE.Mesh(mb.build(), kind === 'scrub' ? this.leaves : this.wall); m.castShadow = m.receiveShadow = true;
      q.group.add(m); q.heaps.push(m);
    });
  }

  private garage(put: Put, solid: (u0: number, u1: number, d0: number, d1: number, h: number, y0?: number) => Solid, sign: (t: string, h: number, c: number, u: number, y: number, d: number, most: number) => void, stage: Stage) {
    const { u0, u1, d0, d1 } = GARAGE, brick = C(0xa4603f), paint = C(0xdfe3e2), done = stage === 'done', wall = done ? paint : brick, grey = C(0x9b9a95), blue = C(0x1f5f7a), H = 3.3;
    put(u0 - 0.3, u1 + 0.3, 0, 0.08, d0 - 0.3, d1 + 1.2, grey);
    if (stage === 'dug') { for (let u = u0; u <= u1 + 0.1; u += 3.7) for (const d of [d0, d1]) put(u - 0.03, u + 0.03, 0, 1.1, d - 0.03, d + 0.03, C(0x7a4a34)); this.heap(put, 6.5, -14); return; }
    for (let i = 0; i <= 4; i++) { const u = u0 + ((u1 - u0) * i) / 4; put(u - 0.15, u + 0.15, 0, H, d1 - 0.3, d1, done ? blue : grey); put(u - 0.15, u + 0.15, 0, H, d0, d0 + 0.3, grey); solid(u - 0.15, u + 0.15, d1 - 0.3, d1, H); }
    put(u0 - 0.2, u1 + 0.2, H, H + 0.22, d0 - 0.2, d1 + 0.6, done ? C(0xc9cbc8) : grey); solid(u0, u1, d0, d1 + 0.6, H + 0.22, H);
    if (stage === 'frame') { this.heap(put, 6.5, -14); return; }
    put(u0 - 0.12, u1 + 0.12, 0.08, H, d0 - 0.12, d0 + 0.1, wall); for (const u of [u0, u1]) put(u - 0.12, u + 0.12, 0.08, H, d0, d1 - 0.3, wall);
    solid(u0 - 0.1, u1 + 0.1, d0 - 0.1, d0 + 0.1, H); for (const u of [u0, u1]) solid(u - 0.12, u + 0.12, d0, d1, H);
    if (!done) { this.heap(put, 6.5, -14); return; }
    put(u0 - 0.2, u1 + 0.2, H - 0.05, H + 0.85, d1 + 0.45, d1 + 0.62, blue); sign('MIDAN’S GARAGE', 0.62, 0xffffff, 0, H + 0.4, d1 + 0.66, 9);
    for (let i = 1; i < 4; i++) { const u = u0 + ((u1 - u0) * i) / 4; put(u - 0.05, u + 0.05, 0.08, 0.09, d0 + 0.4, d1 + 0.9, C(0xf2f2ee)); }
    // a bench with tools at the back
    put(u0 + 0.2, u0 + 3.2, 0.85, 0.92, d0 + 0.1, d0 + 0.6, C(0x7a5637)); for (const u of [u0 + 0.3, u0 + 3.1]) put(u - 0.05, u + 0.05, 0, 0.85, d0 + 0.15, d0 + 0.5, C(0x4a4f55)); put(u0 + 0.4, u0 + 1.1, 0.92, 1.2, d0 + 0.15, d0 + 0.5, C(0xb3262b)); put(u0 + 0.3, u0 + 3, 1.4, 2.1, d0 + 0.1, d0 + 0.13, C(0x3a4046)); for (let i = 0; i < 7; i++) put(u0 + 0.5 + i * 0.35, u0 + 0.56 + i * 0.35, 1.5, 1.8 + (i % 3) * 0.08, d0 + 0.13, d0 + 0.16, C(0xc4c8ca));
    put(-8.9, 8.9, 0.03, 0.06, d1 + 1.2, 0, C(0x8f8d87));
  }
  /** sand and bricks waiting to be used */
  private heap(put: Put, u: number, d: number) { for (let i = 0; i < 5; i++) put(u - 1.3 + i * 0.22, u + 1.3 - i * 0.22, i * 0.16, (i + 1) * 0.16, d - 1 + i * 0.18, d + 1 - i * 0.18, C(0xcbb083)); put(u - 4, u - 2.6, 0, 0.8, d - 0.5, d + 0.5, C(0xa4532f)); }

  private house(q: Standing, f: Frame, put: Put, pane: Put, solid: (u0: number, u1: number, d0: number, d1: number, h: number, y0?: number) => Solid, look: Look, floors: number) {
    const u0 = HOUSE.u - HOUSE.w / 2, u1 = HOUSE.u + HOUSE.w / 2, d1 = HOUSE.d, d0 = d1 - HOUSE.deep, S = 3.45, H = S * floors, n = SITES.indexOf(q.s), done = look.stage === 'done';
    const grey = C(0x9b9a95), brick = C(0xa4603f), white = C(0xf4f1e8), paint = C([0xf0e4c8, 0xdfe8e4, 0xf0d9c4, 0xe7e2d6, 0xd9e2ea, 0xf2ead6, 0xe6dccd, 0xece9e0][n % 8]), trim = C([0x8a4b32, 0x2f5a52, 0x5d4636, 0x33506b][n % 4]);
    put(u0 - 0.2, u1 + 0.2, 0, 0.1, d0 - 0.2, d1 + 1.4, grey);
    if (look.stage === 'dug') { for (let u = u0 + 0.2; u < u1; u += 3.6) for (let d = d0 + 0.2; d < d1; d += 3.4) { put(u - 0.18, u + 0.18, 0, 0.35, d - 0.18, d + 0.18, grey); for (const e of [-0.1, 0.1]) put(u + e - 0.015, u + e + 0.015, 0.3, 1.3, d + e - 0.015, d + e + 0.015, C(0x7a4a34)); } this.heap(put, 5.8, -13); return; }
    if (look.stage === 'frame') {
      for (let i = 0; i < floors; i++) { for (let u = u0 + 0.2; u <= u1; u += (HOUSE.w - 0.4) / 3) for (let d = d0 + 0.2; d <= d1; d += (HOUSE.deep - 0.4) / 3) { put(u - 0.15, u + 0.15, i * S, (i + 1) * S - 0.2, d - 0.15, d + 0.15, grey); if (!i) solid(u - 0.15, u + 0.15, d - 0.15, d + 0.15, S); } put(u0, u1, (i + 1) * S - 0.2, (i + 1) * S, d0, d1, grey); }
      solid(u0, u1, d0, d1, H, S - 0.2);
      this.heap(put, 5.8, -13); return;
    }
    // walls up; painted once it is done
    solid(u0, u1, d0, d1, H);
    put(u0, u1, 0, H, d0, d1, done ? paint : brick);
    for (let i = 0; i < floors; i++) { const y = (i + 1) * S; put(u0 - 0.03, u1 + 0.03, y - 0.24, y, d0 - 0.03, d1 + 0.03, done ? white : grey); }
    // windows, with a balcony on every other bay upstairs
    const win = (u: number, y: number, w: number, h: number) => { put(u - w / 2 - 0.1, u + w / 2 + 0.1, y - 0.1, y + h + 0.1, d1, d1 + 0.06, done ? white : grey); if (done) { pane(u - w / 2, u + w / 2, y, y + h, d1 + 0.04, d1 + 0.075, C(0xffffff)); put(u - 0.03, u + 0.03, y, y + h, d1 + 0.07, d1 + 0.09, white); put(u - w / 2, u + w / 2, y + h * 0.7, y + h * 0.7 + 0.05, d1 + 0.07, d1 + 0.09, white); } };
    for (let i = 0; i < floors; i++) for (const e of [-1, 0, 1]) {
      const u = HOUSE.u + e * 3.7;
      if (!i) { if (e) win(u, 0.95, 1.9, 1.45); continue; }
      if (e || i % 2 === 0) win(u, i * S + 0.9, 1.8, 1.5);
      if (e === 0 && i % 2) { win(u, i * S + 0.12, 2, 2.3); }
      if (e === 0 ? i % 2 : floors > 2) { put(u - 1.5, u + 1.5, i * S - 0.02, i * S + 0.12, d1, d1 + 1.15, done ? white : grey); if (done) { put(u - 1.5, u + 1.5, i * S + 0.98, i * S + 1.05, d1 + 1.06, d1 + 1.13, trim); for (let k = 0; k <= 12; k++) put(u - 1.49 + k * 0.245, u - 1.46 + k * 0.245, i * S + 0.1, i * S + 1, d1 + 1.08, d1 + 1.11, trim); for (const g of [-1.48, 1.48]) put(u + g - 0.03, u + g + 0.03, i * S + 0.98, i * S + 1.05, d1, d1 + 1.1, trim); } }
    }
    for (const [u, o] of [[u0, -1], [u1, 1]]) for (let i = 0; i < floors; i++) for (const d of [d0 + 2.6, d0 + 7.8]) { const a = Math.min(u, u + o * 0.06), b = Math.max(u, u + o * 0.06); put(a, b, i * S + 0.85, i * S + 2.45, d - 0.8, d + 0.8, done ? white : grey); if (done) pane(a - (o < 0 ? 0.02 : 0), b + (o > 0 ? 0.02 : 0), i * S + 0.95, i * S + 2.35, d - 0.7, d + 0.7, C(0xffffff)); }
    if (!done) {
      // bamboo scaffolding
      const bam = C(0xc2a15e);
      for (let u = u0 - 0.3; u <= u1 + 0.4; u += 1.9) put(u - 0.04, u + 0.04, 0, H + 0.9, d1 + 1.1, d1 + 1.18, bam);
      for (let y = 1.7; y < H + 0.6; y += 1.75) { put(u0 - 0.5, u1 + 0.5, y, y + 0.07, d1 + 1.05, d1 + 1.12, bam); put(u0 - 0.3, u1 + 0.3, y + 0.07, y + 0.11, d1 + 0.4, d1 + 1.05, C(0x9a7748)); }
      this.heap(put, 5.8, -13); return;
    }
    // the roof: tiles on a house, a terrace with a tank on apartments
    if (floors < 4) {
      const mb = solidBuilder(), tile = C(0x9c4a34), A = (u: number, y: number, d: number): [number, number, number] => [px(f, u, d), y, pz(f, u, d)], E = 0.6, um = HOUSE.u, dm = (d0 + d1) / 2, rise = 2.2, w = HOUSE.w / 2 + E, l = HOUSE.deep / 2 + E, rg = 1.2;
      const quad = (p: [number, number, number][], nu: number, nd: number) => { const b = mb.count, x = f.ux * nu + f.dx * nd, z = f.uz * nu + f.dz * nd; for (const v of p) mb.vert(...v, x * 0.38, 0.92, z * 0.38, tile); mb.triFacing(b, b + 1, b + 2, x, 1, z); if (p.length > 3) mb.triFacing(b, b + 2, b + 3, x, 1, z); };
      const y = H - 0.02, a = A(um - rg, y + rise, dm), b = A(um + rg, y + rise, dm);
      quad([A(um - w, y, dm + l), A(um + w, y, dm + l), b, a], 0, 1); quad([A(um - w, y, dm - l), A(um + w, y, dm - l), b, a], 0, -1); quad([A(um - w, y, dm - l), A(um - w, y, dm + l), a], -1, 0); quad([A(um + w, y, dm - l), A(um + w, y, dm + l), b], 1, 0);
      const m = new THREE.Mesh(mb.build(), this.wall); m.castShadow = m.receiveShadow = true; q.group.add(m);
      put(um - w, um + w, H - 0.06, H, dm - l, dm + l, white);
    } else { for (const [a, b, c, d] of [[u0, u1, d1 - 0.15, d1], [u0, u1, d0, d0 + 0.15], [u0, u0 + 0.15, d0, d1], [u1 - 0.15, u1, d0, d1]]) put(a, b, H, H + 0.95, c, d, paint); put(u0 + 1, u0 + 3.6, H, H + 2.4, d0 + 1, d0 + 3.6, paint); put(u1 - 2.6, u1 - 1.2, H + 0.6, H + 2, d0 + 1.2, d0 + 2.6, C(0x1f3f73)); }
    // a porch over the door, a path, and a low wall with a gate along the street
    put(HOUSE.u - 1.5, HOUSE.u + 1.5, 2.75, 2.92, d1, d1 + 1.5, trim); for (const e of [-1.4, 1.4]) put(HOUSE.u + e - 0.07, HOUSE.u + e + 0.07, 0.1, 2.75, d1 + 1.32, d1 + 1.46, white);
    put(HOUSE.u - 0.9, HOUSE.u + 0.9, 0.03, 0.07, d1 + 1.4, 0, C(0xb9b2a4)); put(BAY.u0 - 0.1, BAY.u1 + 0.3, 0.03, 0.065, BAY.d1, 0, C(0x8f8d87));
    for (const [a, b] of [[-8.9, HOUSE.u - 0.9], [HOUSE.u + 0.9, 3.2]]) { put(a, b, 0, 1, -0.35, -0.2, paint); put(a - 0.03, b + 0.03, 1, 1.08, -0.4, -0.15, trim); solid(a, b, -0.35, -0.2, 1.05); }
    for (const [u, d] of [[-7.6, -1.3], [-5.6, -1.5], [0.4, -1.4], [2, -1.2]]) { put(u - 0.18, u + 0.18, 0.03, 0.35, d - 0.18, d + 0.18, C(0xa8623e)); for (let k = 0; k < 4; k++) put(u - 0.3 + k * 0.06, u + 0.3 - k * 0.06, 0.35 + k * 0.17, 0.52 + k * 0.17, d - 0.3 + k * 0.06, d + 0.3 - k * 0.06, C([0x3f6d34, 0x4a7a3a, 0xb8486a, 0x55823f][(k + n) % 4])); }
    this.door(q, f, HOUSE.u, d1, n);
    if (look.carport) {
      const { u0: a, u1: b, d0: c, d1: e } = BAY, T = 2.95;
      put(a - 0.1, b + 0.1, 0, 0.08, c - 0.1, e, grey); put(a - 0.1, a + 0.1, 0, T, c, e, paint); put(b - 0.1, b + 0.1, 0, T, c, e, paint); put(a, b, 0, T, c - 0.1, c + 0.1, paint); put(a - 0.25, b + 0.25, T, T + 0.2, c - 0.2, e + 0.5, white); put(a - 0.25, b + 0.25, T - 0.1, T + 0.3, e + 0.42, e + 0.52, trim);
      solid(a - 0.1, a + 0.1, c, e, T); solid(b - 0.1, b + 0.1, c, e, T); solid(a, b, c - 0.1, c + 0.1, T); solid(a, b, c, e + 0.5, T + 0.2, T);
    }
  }

  update(dt: number, night: number, x: number, z: number, onFoot: boolean) {
    this.glass.emissiveIntensity = night * 0.5;
    for (const q of this.all.values()) {
      const far = Math.hypot(q.s.x - x, q.s.z - z);
      q.group.visible = far < 420;
      if (!q.door || far > 60) continue;
      const o = doorOf(q.s), f = outward(o), a = x - o.x, b = z - o.z, u = a * f.ux + b * f.uz, d = a * f.dx + b * f.dz, near = !q.shut && onFoot && Math.abs(u) < 5.5 && d > -10.6 && d < 3.6;
      const D = q.door;
      D.open = Math.max(0, Math.min(1, D.open + (near ? dt : -dt) * 1.8));
      const e = D.open * D.open * (3 - 2 * D.open);
      D.leaf.rotation.y = -e * 1.75;
      D.solid.h = D.open > 0.45 ? -1 : 2.6;
    }
  }
}
