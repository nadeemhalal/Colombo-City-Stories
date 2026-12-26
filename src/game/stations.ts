import * as THREE from 'three';
import type { CityData, Flat } from '../types';
import type { Collision } from '../world/collision';
import type { RoadGraph } from '../traffic/roadGraph';
import { addLampLight } from '../world/lamplight';
import { box, frame, px, pz, rectOf, solidBuilder, type Frame } from '../world/towerKit';
import { placeXZ } from './places';

/**
 * Where vehicles fill up, charge and get repaired. The filling stations are the ones mapped in OpenStreetMap,
 * under their real names; their look is made up, as are all the kerbside charge points (none are mapped).
 */
export interface Station { id: string; name: string; kind: 'fuel' | 'charge'; x: number; z: number; color: string; f: Frame; brand: number; /** metres from the middle to the road */ out: number }

const BRANDS = [
  { sign: 'CEYPETCO', name: 'Ceypetco', bg: '#c8202b', fg: '#ffd21f' },
  { sign: 'LANKA IOC', name: 'Lanka IOC', bg: '#f0641e', fg: '#ffffff' },
  { sign: 'FILLING STATION', name: 'Filling station', bg: '#1f5f9c', fg: '#ffffff' },
];
const AT: [number, number, number][] = [[6.9114, 79.8649, 1], [6.92872, 79.87774, 0], [6.92948, 79.87776, 1], [6.89587, 79.86029, 1], [6.9349, 79.86742, 2], [6.86622, 79.86276, 0], [6.89486, 79.85481, 1]];
/** half the canopy along the road, and across */
const CU = 7, CD = 5, ROOF = 4.7;

const inside = (x: number, z: number, p: Flat) => {
  let c = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > z !== p[j + 1] > z && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) c = !c;
  return c;
};

/** Clear the forecourts; call before the buildings and trees are built. */
export function prepareStations(city: CityData): Station[] {
  const osm = city.buildings.length - city.fillerCount;
  return AT.map(([lat, lon, brand], n) => {
    const [x, z] = placeXZ(city, lat, lon);
    let bd = Infinity, nx = 0, nz = 1, half = 0;
    for (const r of city.roads) {
      if (r.t > 5) continue;
      for (let i = 0; i + 3 < r.p.length; i += 2) {
        const dx = r.p[i + 2] - r.p[i], dz = r.p[i + 3] - r.p[i + 1], u = Math.max(0, Math.min(1, ((x - r.p[i]) * dx + (z - r.p[i + 1]) * dz) / (dx * dx + dz * dz || 1)));
        const ox = r.p[i] + dx * u - x, oz = r.p[i + 1] + dz * u - z, d = Math.hypot(ox, oz) - r.w / 2;
        if (d < bd) { bd = d; half = r.w / 2; nx = ox / (d + half); nz = oz / (d + half); }
      }
    }
    const f = frame(x, z, nz, -nx, nx, nz);
    // the mapped building is the canopy itself; made-up neighbours give way to the forecourt
    const local = (qx: number, qz: number) => [(qx - x) * f.ux + (qz - z) * f.uz, (qx - x) * nx + (qz - z) * nz];
    const inYard = (qx: number, qz: number, m = 0) => { const [u, d] = local(qx, qz); return Math.abs(u) < CU + 3 + m && d > -CD - 4 - m && d < bd; };
    city.buildings.forEach((b, i) => {
      if (!b.p.length || Math.hypot(b.p[0] - x, b.p[1] - z) > 60) return;
      const own = i < osm && inside(x, z, b.p);
      let hit = own;
      if (!own && i >= osm) for (let k = 0; k < b.p.length && !hit; k += 2) {
        const j = (k + 2) % b.p.length;
        for (let s = 0; s < 1 && !hit; s += 0.1) hit = inYard(b.p[k] + (b.p[j] - b.p[k]) * s, b.p[k + 1] + (b.p[j + 1] - b.p[k + 1]) * s);
      }
      if (hit) { b.model = true; b.p = []; delete b.holes; }
    });
    const t: Flat = [];
    for (let i = 0; i < city.trees.length; i += 4) if (!inYard(city.trees[i], city.trees[i + 1], 0.8)) t.push(...city.trees.slice(i, i + 4));
    city.trees = t;
    return { id: `fuel${n}`, name: BRANDS[brand].name, kind: 'fuel' as const, x, z, color: '#d1481f', f, brand, out: bd };
  });
}

/** kerbside charge points near places people drive to */
const CHARGE_AT = ['gallefacegreen', 'fortstation', 'lotus', 'townhall', 'redmosque', 'wtc', 'independence', 'gangaramaya', 'gallefacehotel'];

export class Stations {
  group = new THREE.Group();
  all: Station[];
  private lit: THREE.MeshStandardMaterial;

  constructor(city: CityData, fuel: Station[], graph: RoadGraph, private collision: Collision, taken: { x: number; z: number }[]) {
    this.group.name = 'stations';
    this.all = [...fuel];
    for (const id of CHARGE_AT) {
      const l = city.landmarks.find((q) => q.id === id);
      if (!l) continue;
      let best: Station | null = null, bd = 260;
      for (const eid of graph.edgesNear(l.x, l.z, 260)) {
        const e = graph.edges[eid], n = graph.nodes[e.a];
        if (e.len < 14 || e.cls < 1) continue;
        for (let s = 6; s < e.len - 6; s += 4) {
          const off = e.w / 2 + 1.6, x = n.x + e.dx * s + e.dz * off, z = n.z + e.dz * s - e.dx * off, d = Math.hypot(x - l.x, z - l.z);
          if (d >= bd) continue;
          const p = { x, z };
          collision.resolve(p, 0.45, 0.2);
          if (p.x !== x || p.z !== z || taken.some((q) => Math.hypot(q.x - x, q.z - z) < 7) || this.all.some((q) => Math.hypot(q.x - x, q.z - z) < 60)) continue;
          bd = d;
          best = { id: `charge-${id}`, name: 'Charge point', kind: 'charge', x, z, color: '#12a37a', f: frame(x, z, -e.dx, -e.dz, -e.dz, e.dx), brand: 3, out: 1.6 };
        }
      }
      if (best) this.all.push(best);
    }
    const map = atlas();
    this.lit = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.5 });
    const plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
    addLampLight(plain);
    for (const s of this.all) this.build(s, plain);
  }

  private build(s: Station, plain: THREE.Material) {
    const F = s.f, L: Frame = { ...F, ox: 0, oz: 0 }, mb = solidBuilder(), C = (h: string) => new THREE.Color(h);
    const bx = (u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, c: THREE.Color) => box(mb, L, u0, u1, y0, y1, d0, d1, c);
    const solid = (u0: number, u1: number, d0: number, d1: number, h: number, y0 = 0) => this.collision.addPolygon(rectOf(L, u0, u1, d0, d1, F.ox, F.oz), undefined, h, y0);
    const S = { pos: [] as number[], nor: [] as number[], uv: [] as number[] };
    /** a picture on a face looking along (nu, nd); row and height of the atlas in cells */
    const pic = (u: number, d: number, y: number, w: number, h: number, nu: number, nd: number, cell: number) => {
      const nx = L.ux * nu + L.dx * nd, nz = L.uz * nu + L.dz * nd, x = px(L, u, d), z = pz(L, u, d);
      const P = (k: number, v: number) => [x + nz * k * w / 2, y + v * h / 2, z - nx * k * w / 2]; // to the right as seen from in front
      const q = [P(-1, -1), P(1, -1), P(1, 1), P(-1, 1)], t0 = 1 - (cell + 0.02) / CELLS, t1 = 1 - (cell + 0.98) / CELLS, uv = [[0, t1], [1, t1], [1, t0], [0, t0]];
      for (const i of [0, 1, 2, 0, 2, 3]) { S.pos.push(...q[i]); S.nor.push(nx, 0, nz); S.uv.push(...uv[i]); }
    };
    const steel = C('#c9cdd0'), dark = C('#2b3036'), white = C('#f1f1ed'), green = C('#12a37a'), grey = C('#8f8d88');
    const charger = (u: number, d: number) => {
      bx(u - 0.24, u + 0.24, 0, 1.75, d - 0.17, d + 0.17, white); bx(u - 0.25, u + 0.25, 1.45, 1.8, d - 0.18, d + 0.18, green);
      bx(u - 0.3, u + 0.3, 0, 0.1, d - 0.23, d + 0.23, grey); bx(u + 0.24, u + 0.32, 0.55, 1.25, d - 0.05, d + 0.05, dark);
      pic(u, d + 0.185, 1.625, 0.48, 0.32, 0, 1, 3); pic(u, d - 0.185, 1.625, 0.48, 0.32, 0, -1, 3);
      bx(u - 0.16, u + 0.16, 0.95, 1.3, d + 0.17, d + 0.18, dark);
      solid(u - 0.25, u + 0.25, d - 0.18, d + 0.18, 1.8);
    };
    if (s.kind === 'charge') charger(0, 0);
    else {
      const b = BRANDS[s.brand], bg = C(b.bg);
      // concrete out to the road, just above the pavement
      bx(-CU - 2, CU + 2, 0.02, 0.062, -CD - 3, s.out, C('#a9a69d'));
      bx(-CU, CU, ROOF, ROOF + 0.9, -CD, CD, bg); bx(-CU + 0.1, CU - 0.1, ROOF - 0.03, ROOF, -CD + 0.1, CD - 0.1, white);
      solid(-CU, CU, -CD, CD, ROOF + 0.9, ROOF);
      pic(0, CD + 0.02, ROOF + 0.45, 12, 0.88, 0, 1, s.brand); pic(0, -CD - 0.02, ROOF + 0.45, 12, 0.88, 0, -1, s.brand);
      pic(CU + 0.02, 0, ROOF + 0.45, 9.4, 0.88, 1, 0, s.brand); pic(-CU - 0.02, 0, ROOF + 0.45, 9.4, 0.88, -1, 0, s.brand);
      for (const d of [-2.5, 2.5]) {
        bx(-3.4, 3.4, 0, 0.18, d - 0.5, d + 0.5, grey);
        solid(-3.4, 3.4, d - 0.5, d + 0.5, 1.7);
        for (const u of [-3, 3]) bx(u - 0.16, u + 0.16, 0.18, ROOF, d - 0.16, d + 0.16, steel);
        for (const u of [-1.4, 1.4]) {
          bx(u - 0.45, u + 0.45, 0.18, 1.7, d - 0.27, d + 0.27, white); bx(u - 0.46, u + 0.46, 1.4, 1.75, d - 0.28, d + 0.28, bg);
          for (const k of [-1, 1]) { bx(u - 0.32, u + 0.32, 0.95, 1.32, d + k * 0.275 - 0.01, d + k * 0.275 + 0.01, dark); bx(u + k * 0.45 - 0.04, u + k * 0.45 + 0.04, 0.6, 1.15, d - 0.08, d + 0.08, dark); }
        }
      }
      // the name on a post by the road, and a charge point
      const sd = Math.max(CD + 1.2, s.out - 2.6);
      bx(-CU - 1.5, -CU - 1.2, 0, 3.4, sd - 0.1, sd + 0.1, steel); bx(-CU - 0.3, -CU, 0, 3.4, sd - 0.1, sd + 0.1, steel);
      bx(-CU - 2, -CU + 0.5, 3.4, 4.9, sd - 0.12, sd + 0.12, bg); solid(-CU - 1.5, -CU, sd - 0.12, sd + 0.12, 4.9);
      for (const k of [-1, 1]) pic(-CU - 0.75, sd + k * 0.13, 4.15, 2.4, 0.5, 0, k, s.brand);
      charger(CU + 1.4, 0);
    }
    const g = new THREE.Mesh(mb.build(), plain), p = new THREE.BufferGeometry();
    p.setAttribute('position', new THREE.Float32BufferAttribute(S.pos, 3)); p.setAttribute('normal', new THREE.Float32BufferAttribute(S.nor, 3)); p.setAttribute('uv', new THREE.Float32BufferAttribute(S.uv, 2));
    g.castShadow = g.receiveShadow = true;
    const at = new THREE.Group();
    at.add(g, new THREE.Mesh(p, this.lit));
    at.position.set(F.ox, 0, F.oz);
    this.group.add(at);
  }

  /** the one a vehicle at (x, z) reaching `reach` metres around can use */
  near(x: number, z: number, reach: number): Station | null {
    for (const s of this.all) {
      const dx = x - s.x, dz = z - s.z;
      if (Math.abs(dx) > 30 || Math.abs(dz) > 30) continue;
      if (s.kind === 'charge') { if (Math.hypot(dx, dz) < 3.6 + reach) return s; continue; }
      const u = Math.abs(dx * s.f.ux + dz * s.f.uz) - CU - 1.5, d = Math.abs(dx * s.f.dx + dz * s.f.dz) - CD;
      if (Math.max(u, d) < 1.5 + reach * 0.5) return s;
    }
    return null;
  }
  closest(x: number, z: number, ok: (s: Station) => boolean): Station | null {
    let best: Station | null = null, bd = Infinity;
    for (const s of this.all) { const d = ok(s) ? Math.hypot(s.x - x, s.z - z) : Infinity; if (d < bd) { bd = d; best = s; } }
    return best;
  }
  update(night: number, x: number, z: number) {
    this.lit.emissiveIntensity = 0.1 + night * 0.8;
    this.group.children.forEach((g, i) => { const s = this.all[i]; g.visible = Math.hypot(s.x - x, s.z - z) < 900; });
  }
}

const CELLS = 4;
function atlas(): THREE.CanvasTexture {
  const c = document.createElement('canvas'), W = 1024, R = 96;
  c.width = W; c.height = R * CELLS;
  const g = c.getContext('2d')!;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  [...BRANDS, { sign: 'EV', bg: '#12a37a', fg: '#ffffff' }].forEach((b, i) => {
    g.fillStyle = b.bg; g.fillRect(0, i * R, W, R);
    g.fillStyle = b.fg;
    if (i < 3) { g.font = '800 70px Arial, sans-serif'; g.fillText(b.sign, W / 2, i * R + R / 2 + 4); }
    // this sign is nearly square, so the letters are stretched to match
    else { g.save(); g.translate(W / 2, i * R + R / 2 + 4); g.scale(6.4, 1); g.font = '800 80px Arial, sans-serif'; g.fillText(b.sign, 0, 0); g.restore(); }
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
