import * as THREE from 'three';
import type { Building, CityData, Flat } from '../types';
import type { Collision } from './collision';
import { addLampLight } from './lamplight';

// The city's police stations and hospitals, where OpenStreetMap has them, each with a front on its real
// building (or the nearest one that will do): a porch, a board in three languages and its name.

type Sort = 'police' | 'hospital';
/** x, z: metres in the game's map. free: a government hospital, where nobody pays; er: takes in accidents */
interface Entry { n: string; x: number; z: number; free?: boolean; er?: boolean; /** too small for patients to be brought to */ minor?: boolean }

const POLICE: Entry[] = [
  { n: 'Sri Lanka Police Headquarters', x: 200, z: -352 }, { n: 'Fort Police Station', x: 146, z: -250 }, { n: 'Pettah Police Station', x: 809, z: -203 },
  { n: 'Dam Street Police Station', x: 1499, z: -398 }, { n: 'Community Policing Division', x: 1587, z: 187, minor: true }, { n: 'Slave Island Police Station', x: 715, z: 785 },
  { n: 'Kollupitiya Police Station', x: 694, z: 2283 }, { n: 'Cinnamon Gardens Police Station', x: 2326, z: 3032 }, { n: 'Bambalapitiya Police Station', x: 1446, z: 4739 },
  { n: 'Wellawatte Police Station', x: 2051, z: 6800 }, { n: 'Police Field Force Headquarters', x: 2189, z: 4673, minor: true }, { n: 'Narahenpita Police Station', x: 3761, z: 4718 },
  { n: 'Kirulapone Police Station', x: 3446, z: 6222 }, { n: 'Kohuwala Police Station', x: 4598, z: 7475 }, { n: 'Borella Police Station', x: 3920, z: 2150 },
  { n: 'Maradana Police Station', x: 2512, z: 755 }, { n: 'Dematagoda Police Station', x: 3781, z: 476 }, { n: 'Colombo Crime Division', x: 4351, z: 447, minor: true },
  { n: 'Maligawatta Police Station', x: 2981, z: 47 }, { n: 'Armour Street Police Station', x: 2426, z: -428 }, { n: 'Kotahena Police Station', x: 2011, z: -1748 },
  { n: 'Foreshore Police Station', x: 1603, z: -1639 }, { n: 'Bluemendhal Police Station', x: 2737, z: -2614 }, { n: 'Modara Police Station', x: 2822, z: -3341 },
  { n: 'Mattakkuliya Police Station', x: 4093, z: -4558 }, { n: 'City Traffic Police', x: 4214, z: -2944, minor: true }, { n: 'Peliyagoda Police Station', x: 4772, z: -2297 },
];
/** the real ones' names stay out of the game, as with the supermarkets */
const WARD = 'Colombo Hospital';
const HOSPITALS: Entry[] = [
  { n: WARD, x: 2789, z: 1792, free: true, er: true }, { n: WARD, x: 3678, z: 1878, free: true }, { n: WARD, x: 4620, z: 2777, free: true },
  { n: WARD, x: 3031, z: 1650, free: true }, { n: WARD, x: 2479, z: 1791, free: true }, { n: WARD, x: 2564, z: 1924, free: true },
  { n: WARD, x: 3703, z: 7384, free: true, er: true }, { n: WARD, x: 3149, z: 269, free: true, er: true }, { n: WARD, x: 5031, z: 2552, free: true, minor: true },
  { n: WARD, x: 3834, z: 4749, free: true, er: true }, { n: WARD, x: 3648, z: 3832, free: true, er: true }, { n: WARD, x: 4479, z: 1635, free: true },
  { n: WARD, x: 3487, z: 4581 }, { n: WARD, x: 4077, z: 4443 }, { n: WARD, x: 2531, z: 1590 }, { n: WARD, x: 1166, z: 3591 },
  { n: WARD, x: 1188, z: 1551 }, { n: WARD, x: 3642, z: 4982 }, { n: WARD, x: 4396, z: 4385 }, { n: WARD, x: 4028, z: 4379 },
  { n: WARD, x: 2322, z: 6492 }, { n: WARD, x: 2450, z: 4353 }, { n: WARD, x: 2977, z: 2297 }, { n: WARD, x: 4731, z: 2546 },
  { n: WARD, x: 3284, z: 5255 }, { n: WARD, x: 4730, z: 7359 }, { n: WARD, x: 2540, z: -810 }, { n: WARD, x: 5176, z: 2693 },
];

export interface Site {
  id: string; name: string; kind: Sort; free: boolean; er: boolean; minor: boolean;
  /** in front of the door, and the way out of it */
  x: number; z: number; h: number;
  /** middle of the front at the wall, outwards normal, its width and how far the porch comes out */
  wx: number; wz: number; nx: number; nz: number; w: number; d: number;
}

const inside = (x: number, z: number, p: Flat) => {
  let c = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > z !== p[j + 1] > z && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) c = !c;
  return c;
};

/** Find each one's building and front; call before the buildings are built, after everything else has claimed its own. */
export function prepareServices(city: CityData): Site[] {
  const out: Site[] = [], taken = new Set<Building>();
  const roads: number[][] = [];
  for (const r of city.roads) if (r.t <= 6) for (let i = 0; i + 3 < r.p.length; i += 2) roads.push([r.p[i], r.p[i + 1], r.p[i + 2], r.p[i + 3], r.w / 2, r.t]);
  const all = city.buildings.filter((b) => b.p.length), ax = Float32Array.from(all, (b) => b.p[0]), az = Float32Array.from(all, (b) => b.p[1]);
  for (const [kind, list] of [['police', POLICE], ['hospital', HOSPITALS]] as const) list.forEach((e, k) => {
    const near: { b: Building; d: number; a: number; x0: number; x1: number; z0: number; z1: number }[] = [];
    for (let n = 0; n < all.length; n++) {
      if (Math.abs(ax[n] - e.x) > 260 || Math.abs(az[n] - e.z) > 260) continue;
      const b = all[n], p = b.p;
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, a = 0;
      for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); a += p[j] * p[i + 1] - p[i] * p[j + 1]; }
      const d = inside(e.x, e.z, p) ? 0 : Math.hypot(Math.max(x0 - e.x, e.x - x1, 0), Math.max(z0 - e.z, e.z - z1, 0));
      if (d < 130) near.push({ b, d, a: Math.abs(a / 2), x0, x1, z0, z1 });
    }
    const street = roads.filter((q) => Math.max(q[0], q[2]) > e.x - 220 && Math.min(q[0], q[2]) < e.x + 220 && Math.max(q[1], q[3]) > e.z - 220 && Math.min(q[1], q[3]) < e.z + 220);
    const gap = (x: number, z: number) => {
      let d = Infinity;
      for (const [ax, az, bx, bz, w, t] of street) {
        const dx = bx - ax, dz = bz - az, u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
        const px = ax + dx * u - x, pz = az + dz * u - z;
        d = Math.min(d, Math.sqrt(px * px + pz * pz) - w + (t === 6 ? 4 : 0));
      }
      return d;
    };
    const want = kind === 'police' ? 8.5 : e.minor ? 9 : 12, least = kind === 'police' ? 60 : 110;
    let best: Site | null = null, bs = Infinity, own: Building | null = null;
    for (const q of near) {
      const p = q.b.p;
      if (q.b.model || q.b.open || q.b.hotel || q.b.h < 3.6 || q.a < least || taken.has(q.b) || (q.b.n && !/police|hospital|ward|amar street/i.test(q.b.n))) continue;
      for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
        const ex = p[i] - p[j], ez = p[i + 1] - p[j + 1], L = Math.hypot(ex, ez);
        if (L < 6) continue;
        const w = Math.min(want, L - 0.6);
        // no better than the one there is, however near the street it stands
        if (0.42 + q.d * 1.5 + (want - w) * 1.6 - Math.min(10, q.a / 150) >= bs) continue;
        const wx = (p[i] + p[j]) / 2, wz = (p[i + 1] + p[j + 1]) / 2;
        let nx = ez / L, nz = -ex / L;
        if (inside(wx + nx * 0.3, wz + nz * 0.3, p)) { nx = -nx; nz = -nz; }
        const g = gap(wx + nx * 1.2, wz + nz * 1.2), ux = ex / L, uz = ez / L;
        // (looking out over the street, not along it or away from it)
        if (g < 0.6 || gap(wx + nx * 9, wz + nz * 9) > g + 3) continue;
        let room = 5;
        for (const o of near) if (o.b !== q.b) for (const u of [0, -0.45, 0.45]) for (const r of [0.6, 1.6, 2.8, 4.4]) {
          const x = wx + nx * r + ux * w * u, z = wz + nz * r + uz * w * u;
          if (r < room && x >= o.x0 && x <= o.x1 && z >= o.z0 && z <= o.z1 && inside(x, z, o.b.p)) room = r;
        }
        if (room < 1.7) continue;
        const score = g * 0.7 + q.d * 1.5 + (want - w) * 1.6 + (room < 4 ? 8 : 0) - Math.min(10, q.a / 150);
        if (score >= bs) continue;
        const d = Math.max(1.1, Math.min(kind === 'police' ? 2.6 : 3.4, g + 0.6, room - 0.5));
        bs = score; own = q.b;
        best = { id: `${kind}${k}`, name: e.n, kind, free: !!e.free, er: !!e.er, minor: !!e.minor, x: wx + nx * (d + 0.5), z: wz + nz * (d + 0.5), h: Math.atan2(nx, nz), wx, wz, nx, nz, w, d };
      }
    }
    if (!best || !own) { console.warn('No front for', e.n); return; }
    const b = own as Building;
    taken.add(b);
    b.hotel = true; // no shopfronts or awnings over it
    b.paint ??= kind === 'police' ? 0xe9e4d6 : 0xeef0ef;
    b.n = e.n;
    out.push(best);
  });
  // the map data has the real names on buildings, a road and a roundabout
  for (const b of city.buildings) if (b.n) { if (/hospital/i.test(b.n) && !/dutch/i.test(b.n)) b.n = WARD; else if (/nawaloka/i.test(b.n)) b.n = b.n.replace(/\s*(by )?nawaloka/i, ''); }
  for (const r of city.roads) if (r.n) { if (/hospital.*inside road/i.test(r.n)) r.n = 'Hospital Road'; else if (/nawaloka/i.test(r.n)) r.n = r.n.replace(/nawaloka/i, 'Hospital'); }
  return out;
}

const TW = 1024, BOARD = 208, LINE = 52, COLS = 2;
function atlas(sites: Site[]) {
  const c = document.createElement('canvas');
  c.width = TW; c.height = BOARD * 3 + LINE * Math.ceil((sites.length + 1) / COLS);
  const g = c.getContext('2d')!;
  const fit = (t: string, x: number, y: number, s: number, w: number, weight = 700) => {
    const font = (q: number) => `${weight} ${q}px "Segoe UI", "Noto Sans", "Nirmala UI", "Noto Sans Sinhala", "Noto Sans Tamil", Arial, sans-serif`;
    do g.font = font(s); while (g.measureText(t).width > w && --s > 12);
    g.fillText(t, x, y);
  };
  g.textAlign = 'center'; g.textBaseline = 'middle';
  // the blue board of a police station: Sinhala, Tamil, English
  g.fillStyle = '#17389a'; g.fillRect(0, 0, TW, BOARD);
  g.strokeStyle = '#fff'; g.lineWidth = 5; g.strokeRect(9, 9, TW - 18, BOARD - 18);
  g.fillStyle = '#fff';
  fit('ශ්‍රී ලංකා පොලිසිය', TW / 2, 44, 42, 900); fit('இலங்கை பொலிஸ்', TW / 2, 94, 36, 900); fit('SRI LANKA POLICE', TW / 2, 156, 66, 900);
  // a hospital's: white, with an H
  g.fillStyle = '#f7f9f9'; g.fillRect(0, BOARD, TW, BOARD);
  g.fillStyle = '#12805a'; g.fillRect(0, BOARD, TW, 12); g.fillRect(0, BOARD * 2 - 12, TW, 12);
  g.fillStyle = '#1463b0'; g.fillRect(38, BOARD + 34, 140, 140); g.fillStyle = '#fff'; g.fillRect(66, BOARD + 56, 26, 96); g.fillRect(124, BOARD + 56, 26, 96); g.fillRect(90, BOARD + 92, 36, 24);
  g.fillStyle = '#123c6e'; fit('රෝහල  ·  வைத்தியசாலை', 600, BOARD + 60, 46, 780); fit('HOSPITAL', 600, BOARD + 136, 84, 780, 800);
  // accident service
  g.fillStyle = '#c9211e'; g.fillRect(0, BOARD * 2, TW, BOARD);
  g.fillStyle = '#fff'; fit('හදිසි අනතුරු  ·  அவசர சிகிச்சை', TW / 2, BOARD * 2 + 56, 46, 960); fit('ACCIDENT & EMERGENCY', TW / 2, BOARD * 2 + 136, 78, 960, 800);
  sites.forEach((s, i) => {
    const x = (i % COLS) * (TW / COLS), y = BOARD * 3 + Math.floor(i / COLS) * LINE;
    g.fillStyle = s.kind === 'police' ? '#f4f4f0' : '#1463b0'; g.fillRect(x, y, TW / COLS, LINE);
    g.fillStyle = s.kind === 'police' ? '#14255e' : '#fff'; fit(s.name, x + TW / COLS / 2, y + LINE / 2 + 1, 34, TW / COLS - 30);
  });
  // the last place: a pane of glass, lit from inside after dark
  g.fillStyle = '#a9bcbd'; g.fillRect((sites.length % COLS) * (TW / COLS), BOARD * 3 + Math.floor(sites.length / COLS) * LINE, TW / COLS, LINE);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** All the fronts, in two meshes however many there are. */
export class Services {
  group = new THREE.Group();
  private lit: THREE.MeshStandardMaterial;
  constructor(readonly sites: Site[], collision: Collision) {
    this.group.name = 'services';
    const A = { pos: [] as number[], nor: [] as number[], uv: [] as number[] }, P = { pos: [] as number[], nor: [] as number[], col: [] as number[] }, col = new THREE.Color();
    const map = atlas(sites), H = (map.image as HTMLCanvasElement).height;
    sites.forEach((s, i) => {
      const ux = s.nz, uz = -s.nx, W = s.w / 2, D = s.d, hosp = s.kind === 'hospital';
      const at = (u: number, y: number, d: number) => [s.wx + ux * u + s.nx * d, y, s.wz + uz * u + s.nz * d];
      const pic = (u0: number, u1: number, a: number, b: number, d: number, x: number, y: number, w: number, h: number) => {
        const q = [at(u0, a, d), at(u1, a, d), at(u1, b, d), at(u0, b, d)];
        A.pos.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]);
        for (let k = 0; k < 6; k++) A.nor.push(s.nx, 0, s.nz);
        const l = x / TW, r = (x + w) / TW, t = 1 - y / H, m = 1 - (y + h) / H;
        A.uv.push(l, m, r, m, r, t, l, m, r, t, l, t);
      };
      const box = (u0: number, u1: number, a: number, b: number, d0: number, d1: number, c: number) => {
        col.setHex(c);
        const f = (n: number[], ...q: number[][]) => { P.pos.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]); for (let k = 0; k < 6; k++) { P.nor.push(...n); P.col.push(col.r, col.g, col.b); } };
        f([s.nx, 0, s.nz], at(u0, a, d1), at(u1, a, d1), at(u1, b, d1), at(u0, b, d1));
        f([ux, 0, uz], at(u1, a, d1), at(u1, a, d0), at(u1, b, d0), at(u1, b, d1));
        f([-ux, 0, -uz], at(u0, a, d0), at(u0, a, d1), at(u0, b, d1), at(u0, b, d0));
        f([0, 1, 0], at(u0, b, d1), at(u1, b, d1), at(u1, b, d0), at(u0, b, d0));
        f([0, -1, 0], at(u0, a, d0), at(u1, a, d0), at(u1, a, d1), at(u0, a, d1));
      };
      const pane = (u0: number, u1: number, a: number, b: number, d: number) => pic(u0, u1, a, b, d, (sites.length % COLS) * (TW / COLS) + 8, BOARD * 3 + Math.floor(sites.length / COLS) * LINE + 8, 40, 30);
      const wall = hosp ? 0xf2f4f3 : 0xefece2, trim = hosp ? 0x12805a : 0x17389a, glass = 0x26343d, frame = 0xd9dcdc, top = 3.05;
      // the wall behind the porch, with glass doors in the middle and a window either side
      box(-W, W, 0, top, 0, 0.1, wall);
      const dw = hosp ? 1.5 : 1.05;
      box(-dw - 0.12, dw + 0.12, 0.04, 2.42, 0.1, 0.17, frame);
      for (const k of [-1, 1]) {
        box(k > 0 ? 0.04 : -dw, k > 0 ? dw : -0.04, 0.08, 2.3, 0.17, 0.2, glass);
        box(k * 0.13 - 0.02, k * 0.13 + 0.02, 0.9, 1.5, 0.2, 0.25, 0xc4c8ca);
        const a = dw + 0.7, b = W - 0.5;
        if (b - a > 0.8) {
          box(k > 0 ? a - 0.06 : -b - 0.06, k > 0 ? b + 0.06 : -a + 0.06, 0.94, 2.36, 0.1, 0.15, frame);
          const n = Math.max(1, Math.round((b - a) / 1.1));
          for (let j = 0; j < n; j++) { const u0 = a + ((b - a) * j) / n + 0.03, u1 = a + ((b - a) * (j + 1)) / n - 0.03; if (j % 2) box(k > 0 ? u0 : -u1, k > 0 ? u1 : -u0, 1, 2.3, 0.15, 0.17, glass); else pane(k > 0 ? u0 : -u1, k > 0 ? u1 : -u0, 1, 2.3, 0.17); }
        }
      }
      // tube lights under the porch
      for (const k of W > 3 ? [-1, 1] : [0]) pane(k * W * 0.55 - 0.7, k * W * 0.55 + 0.7, 2.78, 2.88, 0.13);
      // paving, porch roof and its posts
      box(-W, W, 0, 0.05, 0, D + 0.1, hosp ? 0xb9b6ae : 0xa79f92);
      box(-W, W, top, top + 0.22, 0, D, 0xf0f0ec);
      box(-W, W, top + 0.02, top + 0.16, D, D + 0.03, trim);
      for (const u of [-W + 0.22, W - 0.22]) {
        box(u - 0.15, u + 0.15, 0, top, D - 0.42, D - 0.12, wall); box(u - 0.18, u + 0.18, 0, 0.4, D - 0.45, D - 0.09, trim);
        const q = [at(u - 0.18, 0, D - 0.45), at(u + 0.18, 0, D - 0.45), at(u + 0.18, 0, D - 0.09), at(u - 0.18, 0, D - 0.09)];
        collision.addPolygon(q.flatMap((v) => [v[0], v[2]]), undefined, top);
      }
      // the board stands on the porch roof, the name under it; accident service in red across a big one's porch
      const bw = Math.min(s.w - 0.3, hosp ? 9 : 7.4), bh = (bw * BOARD) / TW, nh = Math.min(0.72, bw * 0.09), y = top + 0.24;
      box(-bw / 2 - 0.05, bw / 2 + 0.05, y, y + nh + bh + 0.1, D - 0.22, D - 0.1, hosp ? 0xdfe3e2 : 0xe7e3d6);
      const nw = Math.min(bw, (nh * TW) / COLS / LINE);
      pic(-bw / 2, bw / 2, y + nh + 0.05, y + nh + 0.05 + bh, D - 0.09, 0, hosp ? BOARD : 0, TW, BOARD);
      pic(-nw / 2, nw / 2, y + 0.02, y + nh, D - 0.09, (i % COLS) * (TW / COLS), BOARD * 3 + Math.floor(i / COLS) * LINE, TW / COLS, LINE);
      if (s.er) pic(-1.9, 1.9, 2.5, 2.5 + (3.8 * BOARD) / TW - 0.24, 0.21, 0, BOARD * 2, TW, BOARD);
      if (hosp) for (const k of [-1, 1]) box(k * (W - 1.1) - 0.45, k * (W - 1.1) + 0.45, 0.05, 0.5, 0.5, 0.95, 0x3c6f8c); // benches
      else {
        // a blue lamp on each post, and the notice board
        for (const u of [-W + 0.22, W - 0.22]) box(u - 0.09, u + 0.09, 2.35, 2.62, D - 0.12, D + 0.04, 0x2a57d8);
        if (W > 2.6) { box(-W + 0.55, -W + 1.35, 1.0, 1.9, 0.17, 0.2, 0x6b4a2c); box(-W + 0.62, -W + 1.28, 1.07, 1.83, 0.2, 0.21, 0xd9cfae); }
      }
    });
    const geo = (pos: number[], nor: number[]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return g; };
    const a = geo(A.pos, A.nor), b = geo(P.pos, P.nor), plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
    this.lit = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.6 });
    a.setAttribute('uv', new THREE.Float32BufferAttribute(A.uv, 2)); b.setAttribute('color', new THREE.Float32BufferAttribute(P.col, 3));
    addLampLight(plain);
    const m = new THREE.Mesh(b, plain);
    m.receiveShadow = true;
    this.group.add(new THREE.Mesh(a, this.lit), m);
  }
  near(kind: Sort, x: number, z: number, r: number): Site | null {
    let best: Site | null = null, bd = r;
    for (const s of this.sites) if (s.kind === kind) { const d = Math.hypot(s.x - x, s.z - z); if (d < bd) { bd = d; best = s; } }
    return best;
  }
  /** where somebody badly hurt is taken: the nearest government hospital with an accident ward */
  ward(x: number, z: number): Site {
    return this.sites.filter((s) => s.er).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
  }
  update(night: number) { this.lit.emissiveIntensity = 0.06 + night * 0.62; }
}
