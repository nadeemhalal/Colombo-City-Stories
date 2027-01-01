import * as THREE from 'three';
import type { Building, CityData } from '../types';
import type { Collision } from './collision';
import { hex, made, type Kit, type RGB } from './interiorKit';
import type { Dish } from '../game/body';
import type { Task } from '../game/workout';
import { addLampLight } from './lamplight';
import type { MeshBuilder } from './geom';
import { face, frame, lettering, px, pz, rectOf, solidBuilder, type Frame } from './towerKit';

// Buildings made for the game on real plots beside the main roads, each with an inside to walk into through a glass
// front: the three hospitals, the three police stations, and the gyms, restaurants and clothes shops. The names and
// the plans are invented.

export type VenueKind = 'hospital' | 'police' | 'gym' | 'food' | 'clothes';
/** things to do inside, each at its own spot */
export type Act = 'doctor' | 'desk' | 'menu' | 'wardrobe' | Exclude<Task, 'eat'>;
type Style = 'burger' | 'pizza' | 'indian' | 'lankan' | 'market' | 'suits' | 'street' | 'batik' | 'sports';
export interface Venue {
  id: string; kind: VenueKind; name: string;
  /** middle of the front on the map, the way it faces, its width, depth and height */
  x: number; z: number; nx: number; nz: number; w: number; d: number; h: number;
  style?: Style;
}
const V = (id: string, kind: VenueKind, name: string, x: number, z: number, nx: number, nz: number, w: number, d: number, h: number, style?: Style): Venue => ({ id, kind, name, x, z, nx, nz, w, d, h, style });
const ALL: Venue[] = [
  V('h1', 'hospital', 'Colombo Hospital', 2097.2, 1210, 0.997, -0.0778, 36, 44, 17.2),
  V('h2', 'hospital', 'Colombo Hospital', 3791.9, 3157.8, 0.9977, 0.0681, 42.6, 32.7, 13.8),
  V('h3', 'hospital', 'Colombo Hospital', 2906.5, 6344.3, 0.1498, 0.9887, 40.1, 31.6, 13.8),
  V('p1', 'police', 'Fort Police Station', 790, 228.1, -0.1446, 0.9895, 31.1, 22.5, 7.8),
  V('p2', 'police', 'Cinnamon Gardens Police Station', 1763.3, 2250.8, 0.5047, 0.8633, 30.1, 20.4, 7.8),
  V('p3', 'police', 'Wellawatte Police Station', 2062, 5872.8, 0.9698, -0.244, 31.1, 17.6, 7.8),
  V('g1', 'gym', 'Maradana Barbell Club', 2760.9, 1077.8, -0.71, 0.7042, 17, 13.6, 7.4),
  V('g2', 'gym', 'Union Place Fitness', 1267.7, 1387.5, -0.418, 0.9084, 17.9, 20.8, 7.4),
  V('g3', 'gym', 'Bamba Iron House Gym', 1549.1, 4323.1, 0.9608, -0.2771, 22.4, 18.4, 7.4),
  V('g4', 'gym', 'Wellawatte Beach Gym', 1895.3, 6567.5, 0.2508, 0.968, 19.9, 16, 7.4),
  V('g5', 'gym', 'Borella Power Gym', 3866.5, 2023.7, -0.9999, -0.0117, 17.1, 17.5, 7.4),
  V('b1', 'food', 'Burger Machan', 1091.3, 2931.7, 0.9547, -0.2976, 16.1, 19.3, 6.8, 'burger'),
  V('b2', 'food', 'Burger Machan', 2740.3, 5135.6, -0.0056, 1, 17.7, 19.5, 6.8, 'burger'),
  V('z1', 'food', 'Slice of Colombo Pizza', 1501.8, 4816.4, -0.9475, 0.3197, 17.5, 17.4, 6.8, 'pizza'),
  V('z2', 'food', 'Slice of Colombo Pizza', 3819.6, 2413.1, 0.9998, 0.0189, 15.9, 20.9, 6.8, 'pizza'),
  V('i1', 'food', 'Saffron Tandoor', 2093.8, 6981.4, 0.9771, -0.2127, 17.4, 15.4, 6.8, 'indian'),
  V('i2', 'food', 'Saffron Tandoor', 2286.6, -937.6, 0.3762, 0.9265, 14.4, 17.1, 6.8, 'indian'),
  V('l1', 'food', 'Kos Gaha Rice & Curry', 2442.6, 742.9, -0.7345, 0.6786, 14.3, 12.2, 6.8, 'lankan'),
  V('l2', 'food', 'Kos Gaha Rice & Curry', 3757.9, 4817.9, 0.9996, 0.0274, 14.6, 16.6, 6.8, 'lankan'),
  V('c1', 'clothes', 'Olcott Garment Corner', 1095.7, -33.3, 0.2832, 0.9591, 15.5, 23.8, 7, 'market'),
  V('c2', 'clothes', 'Dissa & Sons Tailors', 728.5, 2435.4, -0.9536, 0.3011, 15.9, 14.5, 7, 'suits'),
  V('c3', 'clothes', 'Union Street Wear', 1589.5, 1537.3, -0.465, 0.8853, 15.7, 12.6, 7, 'street'),
  V('c4', 'clothes', 'Havelock Batik House', 2220.9, 4759.9, -0.6949, 0.7191, 16.5, 23.8, 7, 'batik'),
  V('c5', 'clothes', 'Stratford Sports', 3329.6, 6261.6, -0.9613, 0.2755, 17.1, 15.4, 7, 'sports'),
];
/** the ones whose plot was there to build on */
export const venues: Venue[] = [];

/** the inside's own axes: u along the front, d inwards */
export const venueFrame = (v: Venue): Frame => frame(v.x, v.z, -v.nz, v.nx, -v.nx, -v.nz);
/** the outside's: d out towards the road */
const outward = (v: Venue): Frame => frame(v.x, v.z, v.nz, -v.nx, v.nx, v.nz);

/** Takes over the plots. Call before shops and street fronts pick their buildings. */
export function prepareVenues(city: CityData) {
  venues.length = 0;
  const mid = (b: Building) => { let x = 0, z = 0; for (let i = 0; i < b.p.length; i += 2) { x += b.p[i]; z += b.p[i + 1]; } return [(x * 2) / b.p.length, (z * 2) / b.p.length]; };
  for (const v of ALL) {
    const f = venueFrame(v), cx = px(f, 0, v.d / 2), cz = pz(f, 0, v.d / 2);
    const b = city.buildings.find((q) => { if (q.p.length !== 8 || q.model) return false; const [x, z] = mid(q); return Math.hypot(x - cx, z - cz) < 1.5; });
    if (!b) { console.warn('No plot for', v.id); continue; }
    b.model = true;
    // nothing may stand between the front and the road
    const t = city.trees, keep: number[] = [];
    for (let i = 0; i < t.length; i += 4) {
      const x = t[i] - v.x, z = t[i + 1] - v.z, u = x * f.ux + z * f.uz, d = x * f.dx + z * f.dz;
      if (Math.abs(u) > v.w / 2 + 1 || d > v.d + 1 || d < -13) keep.push(t[i], t[i + 1], t[i + 2], t[i + 3]);
    }
    city.trees = keep;
    venues.push(v);
  }
  // the hospitals, police stations and schools of the map data are ordinary buildings here
  for (const b of city.buildings) if (b.n && ((/hospital|police/i.test(b.n) && !/dutch/i.test(b.n)) || /school|vidyala|college|kindergarten|montessori/i.test(b.n))) b.n = undefined;
  for (const r of city.roads) if (r.n) { if (/hospital.*inside road/i.test(r.n)) r.n = 'Hospital Road'; else if (/nawaloka/i.test(r.n)) r.n = r.n.replace(/nawaloka/i, 'Hospital'); }
  for (const b of city.buildings) if (b.n && /nawaloka/i.test(b.n)) b.n = b.n.replace(/\s*(by )?nawaloka/i, '');
}
/** where no street tree may hide a front */
export const venueFronts = () => venues.flatMap((v) => { const f = outward(v), out: { x: number; z: number }[] = []; for (let u = -v.w / 2; u <= v.w / 2; u += 5) for (const d of [4, 9]) out.push({ x: px(f, u, d), z: pz(f, u, d) }); return out; });
/** on the plot or its forecourt, where no grass grows */
export const onVenue = (x: number, z: number) => venues.some((v) => { const f = outward(v), a = x - v.x, b = z - v.z, d = a * f.dx + b * f.dz; return Math.abs(a * f.ux + b * f.uz) < v.w / 2 + 0.4 && d > -v.d - 0.4 && d < 5; });

// ---------------------------------------------------------------- inside

const F0 = 0.16;
/** the size of the ground floor hall that can be walked into: half its width, and its depth */
const hall = (v: Venue) => ({ W: Math.min(v.w / 2 - 0.3, 14), D: Math.min(v.d - 0.4, 17.5) });
const DOOR: Record<VenueKind, number> = { hospital: 3.2, police: 2.4, gym: 2, food: 2, clothes: 2 };
const HIGH: Record<VenueKind, number> = { hospital: 3.3, police: 3.3, gym: 3.3, food: 3.2, clothes: 3.2 };

/** x, z: where he stands to do it. at: where he is while he trains, and the way he faces */
export interface Spot { v: Venue; act: Act; x: number; z: number; at?: { x: number; z: number; h: number } }
export function venueSpots(): Spot[] {
  return venues.flatMap((v) => {
    const f = venueFrame(v), { D } = hall(v), at = (act: Act, u: number, d: number): Spot => ({ v, act, x: px(f, u, d), z: pz(f, u, d) });
    if (v.kind === 'gym') return stations(v).map((s) => ({ ...at(s.act, s.pu, s.pd), at: { x: px(f, s.u, s.d), z: pz(f, s.u, s.d), h: Math.atan2(f.ux * s.fu + f.dx * s.fd, f.uz * s.fu + f.dz * s.fd) } }));
    if (v.kind === 'food') return [at('menu', 0, D - 4)];
    if (v.kind === 'clothes') return [at('wardrobe', 0, D - 3.6)];
    return v.kind === 'hospital' ? [at('doctor', -8, D - 5.2), at('doctor', 0, 5.2)] : [at('desk', 0, 5)];
  });
}

interface Tone { floor: RGB; wall: RGB; band: RGB; frame: RGB }
/** floor, ceiling, walls and a glass front that shows the room to the street */
function room(k: Kit, v: Venue, t: Tone) {
  const { W, D } = hall(v), y = F0, h = HIGH[v.kind], dw = DOOR[v.kind] / 2, a = dw + 0.7, b = W - 0.7, y0 = y + 0.5, y1 = y + 2.75;
  k.entrance('', dw * 2, 2.6, 0.35, y, { canopy: false, frame: t.frame, floor: t.floor, wall: t.wall, apron: 1.2 });
  k.room(-W - 0.3, W + 0.3, y - 0.6, y + h + 0.35, 0.05, D + 0.3);
  k.ceilingLights(-W + 0.6, W - 0.6, 1, D - 0.8, y + h, y, 4.4, 0.55, hex(0xf6f4ea));
  k.floor(-W, W, 0.35, D, y, t.floor, { tile: 0.9 }); k.floor(-W, W, 0.35, D, y + h + 0.4, hex(0xe9e8e2), { tile: 0 });
  const side = (s: Kit, q: number) => { s.box(-q, q, y, y + h, -0.02, 0.25, t.wall); s.deco(-q, q, y, y + 0.12, -0.05, -0.02, t.band); s.deco(-q, q, y + 1.05, y + 1.2, -0.04, -0.02, t.band); };
  side(k.sub(0, D, 0), W); side(k.sub(-W, (D + 0.35) / 2, 1), (D - 0.35) / 2); side(k.sub(W, (D + 0.35) / 2, 3), (D - 0.35) / 2);
  k.box(-dw, dw, y + 2.6, y + h, 0.1, 0.35, t.wall);
  for (const s of [-1, 1]) {
    const q = (m: number, n: number, p: number, r: number) => k.box(Math.min(s * m, s * n), Math.max(s * m, s * n), p, r, 0.1, 0.35, t.wall);
    q(dw, a, y, y + h); q(b, W, y, y + h); q(a, b, y, y0); q(a, b, y1, y + h);
    const l = Math.min(s * a, s * b), r = Math.max(s * a, s * b);
    k.window(l, r, y0, y1, 0.12, 2.2); k.mask(l, r, y0, y1, -0.05, 0.5);
  }
  return { W, D, y, h };
}
const WOOD = made('wood', 0x8a6a48), STEEL = made('metal', 0xb9bfc2), DARK = hex(0x23282d), LINEN = made('cloth', 0xf2f4f4), PAPER = hex(0xf6f2e4);
/** a counter with staff behind it, facing the door */
const counter = (k: Kit, u: number, d: number, w: number, y: number, c: RGB, top: RGB) => {
  k.box(u - w / 2, u + w / 2, y, y + 1.02, d, d + 0.6, made('gloss', c)); k.deco(u - w / 2 - 0.05, u + w / 2 + 0.05, y + 1.02, y + 1.07, d - 0.06, d + 0.66, top);
};
const desk = (k: Kit, u: number, d: number, y: number) => {
  k.box(u - 0.75, u + 0.75, y + 0.7, y + 0.75, d - 0.38, d + 0.38, WOOD); for (const s of [-1, 1]) k.box(u + s * 0.68 - 0.05, u + s * 0.68 + 0.05, y, y + 0.7, d - 0.34, d + 0.34, WOOD);
  k.deco(u - 0.3, u + 0.12, y + 0.86, y + 1.14, d - 0.02, d + 0.02, DARK); k.deco(u - 0.12, u - 0.06, y + 0.75, y + 0.88, d - 0.02, d + 0.02, DARK); k.deco(u - 0.28, u + 0.1, y + 0.88, y + 1.12, d + 0.02, d + 0.03, hex(0x9cc4dc), 0.8);
  k.deco(u + 0.3, u + 0.56, y + 0.75, y + 0.78, d - 0.2, d + 0.16, PAPER);
};
/** a row of joined seats facing -d (or turned) */
const seats = (k: Kit, u: number, d: number, y: number, n: number, rot: number, c: RGB) => {
  const s = k.sub(u, d, rot), w = n * 0.56;
  for (let i = 0; i < n; i++) { const a = -w / 2 + i * 0.56; s.deco(a + 0.03, a + 0.53, y + 0.42, y + 0.47, -0.24, 0.24, c); s.deco(a + 0.03, a + 0.53, y + 0.5, y + 0.9, 0.2, 0.25, c); }
  s.deco(-w / 2, w / 2, y + 0.36, y + 0.4, -0.04, 0.04, STEEL); for (const a of [-w / 2 + 0.1, w / 2 - 0.1]) s.deco(a - 0.03, a + 0.03, y, y + 0.38, -0.22, 0.22, STEEL);
  s.col(-w / 2, w / 2, y, y + 0.85, -0.26, 0.26);
};
const bed = (k: Kit, u: number, d: number, y: number, rot: number, cover: RGB) => {
  // head at +d
  const s = k.sub(u, d, rot);
  s.deco(-0.46, 0.46, y + 0.42, y + 0.5, -1, 1, STEEL); s.deco(-0.44, 0.44, y + 0.5, y + 0.66, -0.98, 0.98, LINEN); s.deco(-0.46, 0.46, y + 0.66, y + 0.69, -1, 0.35, cover); s.deco(-0.3, 0.3, y + 0.66, y + 0.77, 0.52, 0.92, hex(0xffffff));
  s.deco(-0.46, 0.46, y + 0.3, y + 1.08, 0.98, 1.02, STEEL); s.deco(-0.46, 0.46, y + 0.3, y + 0.82, -1.02, -0.98, STEEL);
  for (const a of [-0.42, 0.42]) for (const c of [-0.92, 0.92]) s.deco(a - 0.03, a + 0.03, y, y + 0.44, c - 0.03, c + 0.03, DARK);
  s.col(-0.5, 0.5, y, y + 0.8, -1.02, 1.02);
  // a drip stand and the locker
  s.deco(0.62, 0.65, y, y + 1.9, 0.7, 0.73, STEEL); s.deco(0.57, 0.7, y + 1.55, y + 1.84, 0.68, 0.75, hex(0xd8ecef)); s.box(-1.0, -0.62, y, y + 0.7, 0.6, 1, hex(0xdfe5e4));
};

function hospitalHall(k: Kit, v: Venue) {
  const green = hex(0x7fb8a0), blue = hex(0x3f7fb0), { W, D, y, h } = room(k, v, { floor: hex(0xdde3e1), wall: hex(0xf1f4f2), band: green, frame: hex(0xe8ecea) });
  // reception
  counter(k, 0, 6, 5.4, y, hex(0xe6ece9), hex(0x4f8f78)); k.deco(-2.6, 2.6, y + 0.3, y + 0.62, 5.97, 6, green);
  k.text('RECEPTION', -1.6, 1.6, y + 0.33, y + 0.6, 5.95, '#ffffff');
  k.box(-2.6, 2.6, y, y + h, 8.9, 9.05, hex(0xe3ebe8)); k.text('COLOMBO HOSPITAL', -2.4, 2.4, y + 2.1, y + 2.6, 8.86, '#12603f'); k.text('Everybody is treated free', -2, 2, y + 1.65, y + 1.95, 8.86, '#2d4a5c');
  k.person(-1.1, y, 7.5, 0, -1, undefined, 'nurse'); k.person(1.2, y, 7.5, 0.1, -1, undefined, 'nurse');
  // waiting, on the left of the way in
  for (const d of [2.2, 4.1]) { seats(k, -5.6, d, y, 5, 0, blue); if (W > 11) seats(k, -9.3, d, y, 5, 0, blue); }
  k.person(-5.1, y, 3.1, 1, 0); k.person(-3.6, y, 5.2, 0.4, 1); k.person(3.6, y, 3.2, -1, 0.3);
  // the doctor's room, open towards the hall
  k.box(-W, -10.6, y, y + 2.5, D - 7.4, D - 7.3, hex(0xdce8e4)); k.box(-5.2, -5.1, y, y + 2.5, D - 7.4, D, hex(0xdce8e4));
  desk(k, -8, D - 3.4, y); k.person(-8, y, D - 2.5, 0, -1, undefined, 'doctor'); bed(k, -W + 0.8, D - 1.5, y, 0, green);
  k.sub(-8, D, 0).text('DOCTOR ON DUTY', -1.6, 1.6, y + 2.2, y + 2.6, -0.05, '#ffffff', '#12805a');
  k.box(-5.9, -5.25, y, y + 1.9, D - 1.3, D - 0.2, hex(0xe9eeed)); k.deco(-5.92, -5.9, y + 0.2, y + 1.7, D - 0.78, D - 0.74, DARK);
  // the ward: beds along the right-hand wall and the back, with curtains between
  k.sub(W, 6, 3).text('WARD 1', -1, 1, y + 2.3, y + 2.65, -0.05, '#ffffff', '#1463b0');
  for (let d = 2.4, i = 0; d < D - 4; d += 2.9, i++) { bed(k, W - 1.15, d, y, 3, i % 2 ? hex(0x8fb7d6) : green); if (d + 1.45 < D - 4) { k.deco(W - 2.4, W, y + 0.35, y + 2.1, d + 1.42, d + 1.46, hex(0xbfdcd2)); k.deco(W - 2.42, W, y + 2.1, y + 2.14, d + 1.42, d + 1.46, STEEL); } }
  for (let u = 4.6, i = 0; u < W - 3.4; u += 2.7, i++) bed(k, u, D - 1.2, y, 0, i % 2 ? green : hex(0x8fb7d6));
  k.person(W - 3.6, y, 3.4, 1, 0, [W - 3.6, D - 4.2], 'nurse'); k.person(5.6, y, D - 3, 0, 1, undefined, 'doctor');
  for (const u of [-W + 0.6, W - 0.6]) k.plant(u, y, 0.9, 1.6);
}

function policeHall(k: Kit, v: Venue) {
  const navy = hex(0x1d3a86), { W, D, y, h } = room(k, v, { floor: hex(0xb9b1a0), wall: hex(0xefeadb), band: navy, frame: hex(0xe9e4d6) });
  counter(k, 0, 6, 6, y, WOOD, hex(0x5b4229)); k.text('INFORMATION', -1.7, 1.7, y + 0.4, y + 0.72, 5.97, '#f6e7bd');
  k.box(-3.4, 3.4, y, y + h, 9.1, 9.25, hex(0xe7e0cc)); k.text('SRI LANKA POLICE', -2.8, 2.8, y + 2.25, y + 2.75, 9.06, '#1d3a86'); k.text(v.name, -2.8, 2.8, y + 1.85, y + 2.15, 9.06, '#3a3428');
  k.person(-1.2, y, 7.4, 0, -1, undefined, 'police'); k.person(1.3, y, 7.5, -0.1, -1, undefined, 'police');
  // benches, and the notice board
  seats(k, -W + 2.6, 2.4, y, 5, 0, hex(0x6f5538)); seats(k, -W + 2.6, 4.3, y, 5, 0, hex(0x6f5538)); k.person(-W + 5, y, 3.4, 0.3, 1);
  const n = k.sub(-W, 7.2, 1);
  n.deco(-1.5, 1.5, y + 1.25, y + 2.35, -0.09, -0.04, hex(0x8a6a48)); for (let i = 0; i < 8; i++) n.deco(-1.35 + (i % 4) * 0.7, -0.83 + (i % 4) * 0.7, y + 1.32 + (i > 3 ? 0.52 : 0), y + 1.76 + (i > 3 ? 0.52 : 0), -0.11, -0.09, i % 3 ? PAPER : hex(0xe8d38a));
  n.text('NOTICES', -0.7, 0.7, y + 2.4, y + 2.66, -0.05, '#1d3a86');
  // desks for statements
  for (const [u, d] of [[6, 3], [9.4, 3], [6, 6.4], [9.4, 6.4]]) if (u < W - 1) { desk(k, u, d, y); if (d < 5 || u > 7) k.person(u, y, d + 0.95, 0, -1, undefined, 'police'); }
  k.person(6.1, y, 1.8, 0, 1);
  // the cells along the back wall: bars from floor to ceiling
  const c0 = D - 3.1, bar = (u: number, d: number) => k.deco(u - 0.022, u + 0.022, y, y + h, d - 0.022, d + 0.022, DARK);
  for (const [a, b] of [[-W, -3.6], [3.6, W]] as const) {
    const m = Math.max(1, Math.round((b - a) / 3.4));
    for (let i = 0; i < m; i++) {
      const u0 = a + ((b - a) * i) / m, u1 = a + ((b - a) * (i + 1)) / m;
      for (let u = u0 + 0.1; u < u1; u += 0.16) bar(u, c0);
      for (const q of [0.06, 1.15, 2.3]) k.deco(u0, u1, y + q, y + q + 0.06, c0 - 0.03, c0 + 0.03, DARK);
      k.col(u0, u1, y, y + h, c0 - 0.08, c0 + 0.08);
      if (i) k.box(u0 - 0.06, u0 + 0.06, y, y + h, c0, D, hex(0xd9d2bd));
      k.box(u0 + 0.3, u1 - 0.3, y, y + 0.45, D - 0.75, D - 0.05, hex(0x9a937f)); k.text(`CELL ${i + 1 + (a > 0 ? 3 : 0)}`, (u0 + u1) / 2 - 0.5, (u0 + u1) / 2 + 0.5, y + 2.45, y + 2.7, c0 - 0.06, '#ffffff', '#1d3a86');
    }
  }
  k.box(-3.6, -3.45, y, y + h, c0, D, hex(0xe7e0cc)); k.box(3.45, 3.6, y, y + h, c0, D, hex(0xe7e0cc));
  k.person(-6, y, c0 - 1, 1, 0, [6, c0 - 1], 'police');
  for (const u of [-W + 0.6, W - 0.6]) k.plant(u, y, 0.9, 1.5);
}

interface Station { act: Exclude<Task, 'eat'>; /** where he trains and which way he faces */ u: number; d: number; fu: number; fd: number; /** where he stands before */ pu: number; pd: number }
/** where everything is in a gym */
function stations(v: Venue): Station[] {
  const { W, D } = hall(v);
  return [
    { act: 'cardio', u: -W + 2, d: 2.6, fu: 0, fd: -1, pu: -W + 2, pd: 4.1 }, { act: 'cardio', u: -W + 3.8, d: 2.6, fu: 0, fd: -1, pu: -W + 3.8, pd: 4.1 },
    { act: 'press', u: W - 2, d: 3.4, fu: 1, fd: 0, pu: W - 2.2, pd: 3.4 }, { act: 'press', u: W - 2, d: 5.8, fu: 1, fd: 0, pu: W - 2.2, pd: 5.8 },
    { act: 'bench', u: -W + 2.2, d: D - 3.6, fu: 0, fd: -1, pu: -W + 3.6, pd: D - 4 }, { act: 'bench', u: -W + 5.4, d: D - 3.6, fu: 0, fd: -1, pu: -W + 6.8, pd: D - 4 },
    { act: 'triceps', u: W - 2.4, d: D - 1.35, fu: 0, fd: 1, pu: W - 2.4, pd: D - 1.7 },
  ];
}

function gymHall(k: Kit, v: Venue) {
  const red = hex(0xb3262b), { W, D, y } = room(k, v, { floor: hex(0x3a3d42), wall: hex(0xd9d7d1), band: red, frame: hex(0x24262a) }), iron = hex(0x1b1d21);
  for (const s of stations(v)) {
    if (s.act === 'cardio') {
      const u = s.u, d = s.d;
      k.deco(u - 0.42, u + 0.42, y + 0.02, y + 0.15, d - 0.95, d + 0.95, iron); k.deco(u - 0.3, u + 0.3, y + 0.15, y + 0.165, d - 0.9, d + 0.9, hex(0x4a4d52));
      for (const a of [-0.4, 0.4]) { k.deco(u + a - 0.03, u + a + 0.03, y + 0.1, y + 1.25, d - 0.92, d - 0.86, STEEL); k.deco(u + a - 0.025, u + a + 0.025, y + 0.98, y + 1.03, d - 0.9, d - 0.3, iron); }
      k.deco(u - 0.4, u + 0.4, y + 1.2, y + 1.5, d - 0.96, d - 0.9, iron); k.deco(u - 0.22, u + 0.22, y + 1.26, y + 1.45, d - 0.9, d - 0.89, hex(0x57d0c0), 0.9);
      k.col(u - 0.42, u + 0.42, y, y + 1.2, d - 1, d + 0.95);
    } else if (s.act === 'bench') {
      const u = s.u, d = s.d;
      k.deco(u - 0.15, u + 0.15, y + 0.36, y + 0.44, d - 0.18, d + 0.92, red); for (const c of [d - 0.05, d + 0.75]) k.deco(u - 0.22, u + 0.22, y, y + 0.36, c - 0.03, c + 0.03, iron);
      for (const a of [-0.52, 0.52]) { k.deco(u + a - 0.035, u + a + 0.035, y, y + 1.25, d + 0.82, d + 0.89, iron); k.deco(u + a - 0.06, u + a + 0.06, y, y + 0.05, d + 0.4, d + 1.1, iron); }
      k.col(u - 0.55, u + 0.55, y, y + 1.1, d - 0.2, d + 1);
    } else if (s.act === 'triceps') {
      const u = s.u;
      for (const a of [-0.45, 0.45]) k.deco(u + a - 0.05, u + a + 0.05, y, y + 2.3, D - 0.7, D - 0.6, iron);
      k.deco(u - 0.5, u + 0.5, y + 2.2, y + 2.32, D - 0.9, D - 0.6, iron); for (let i = 0; i < 9; i++) k.deco(u - 0.18, u + 0.18, y + 0.1 + i * 0.1, y + 0.18 + i * 0.1, D - 0.6, D - 0.3, i % 2 ? iron : STEEL);
      k.col(u - 0.5, u + 0.5, y, y + 2.3, D - 0.72, D);
    }
  }
  // the mirror and the dumbbells under it
  const m = k.sub(W, 4.6, 3), c = [0x2f6fdb, 0xd9a21b, 0x2f8f46, 0xb3262b, 0x1b1d21];
  m.deco(-3, 3, y + 1.2, y + 2.7, -0.06, -0.03, hex(0xaebfc6), 0.35); m.deco(-3.05, 3.05, y + 1.14, y + 1.2, -0.08, -0.03, STEEL); m.deco(-3.05, 3.05, y + 2.7, y + 2.76, -0.08, -0.03, STEEL);
  for (const r of [0.35, 0.75]) { m.deco(-2.4, 2.4, y + r - 0.04, y + r, -0.6, -0.15, iron); for (let i = 0; i < 9; i++) { const u = -2.15 + i * 0.53; for (const e of [-0.5, -0.24]) m.deco(u - 0.08, u + 0.08, y + r, y + r + 0.15, e - 0.06, e + 0.06, hex(c[(i + (r > 0.5 ? 2 : 0)) % 5])); m.deco(u - 0.02, u + 0.02, y + r + 0.06, y + r + 0.09, -0.5, -0.24, STEEL); } }
  m.col(-2.45, 2.45, y, y + 0.95, -0.65, 0);
  // the middle of the floor: a cage for squats, a punch bag, mats and kettlebells
  const e = D * 0.52, bagU = Math.min(3.6, W - 4.2);
  k.deco(-1.9, 1.5, y + 0.005, y + 0.03, e - 1, e + 1, hex(0x6d2a2c));
  for (const a of [-0.65, 0.65]) for (const b of [-0.6, 0.6]) k.deco(-0.2 + a - 0.04, -0.2 + a + 0.04, y, y + 2.35, e + b - 0.04, e + b + 0.04, iron);
  for (const b of [-0.6, 0.6]) k.deco(-0.89, 0.49, y + 2.27, y + 2.35, e + b - 0.04, e + b + 0.04, red); for (const a of [-0.65, 0.65]) k.deco(-0.2 + a - 0.04, -0.2 + a + 0.04, y + 2.27, y + 2.35, e - 0.6, e + 0.6, red);
  k.deco(-1.3, 0.9, y + 1.38, y + 1.41, e - 0.68, e - 0.65, STEEL); for (const s of [-1, 1]) k.deco(-0.2 + s * 0.98 - 0.05, -0.2 + s * 0.98 + 0.05, y + 1.18, y + 1.6, e - 0.87, e - 0.45, iron);
  k.col(-1.25, 0.85, y, y + 2.3, e - 0.85, e + 0.65);
  k.deco(bagU - 0.17, bagU + 0.17, y + 0.65, y + 1.75, e + 1.2, e + 1.54, red); k.deco(bagU - 0.012, bagU + 0.012, y + 1.75, y + 3.3, e + 1.36, e + 1.38, STEEL); k.col(bagU - 0.2, bagU + 0.2, y, y + 1.8, e + 1.17, e + 1.57);
  for (let i = 0; i < 3; i++) k.deco(-W + 0.4 + i * 0.95, -W + 1.15 + i * 0.95, y + 0.005, y + 0.03, e - 1.1, e + 0.7, hex(c[i]));
  // the rack of plates at the back, the board, and the people
  for (let i = 0; i < 5; i++) k.deco(-0.9 + i * 0.4, -0.84 + i * 0.4, y + 0.1, y + 0.6 - i * 0.05, D - 0.7, D - 0.15, hex(c[i]));
  k.sub(0, D, 0).text(v.name.toUpperCase(), -3.2, 3.2, y + 2.1, y + 2.6, -0.05, '#b3262b'); k.sub(0, D, 0).text('Sweat now, shine later', -2.4, 2.4, y + 1.6, y + 1.95, -0.05, '#33363b');
  k.person(1.2, y, D - 1.6, 0, -1); k.person(W - 2.2, y, 8 < D - 3 ? 7.8 : 6.9, 1, 0.1); k.person(-W + 6.4, y, 3.4, -1, 0.2);
}

const FOOD: Record<'burger' | 'pizza' | 'indian' | 'lankan', { tone: Tone; colour: number; words: string; dishes: Dish[] }> = {
  burger: { tone: { floor: hex(0xe6ddd0), wall: hex(0xf6e7c6), band: hex(0xc8281e), frame: hex(0x2a1c16) }, colour: 0xc8281e, words: 'BURGERS · FRIES · SHAKES', dishes: [
    { name: 'Chicken burger', price: 950, fill: 0.5, fat: 0.7, protein: 0.6, color: 0xc98a3c }, { name: 'Double beef burger', price: 1600, fill: 0.75, fat: 1.2, protein: 0.9, color: 0x8a4a24 }, { name: 'Fries', price: 450, fill: 0.25, fat: 0.6, protein: 0, color: 0xe8b84a },
    { name: 'Chocolate shake', price: 700, fill: 0.25, fat: 0.8, protein: 0.1, color: 0x5a3422 }, { name: 'Grilled chicken salad', price: 1100, fill: 0.4, fat: 0.1, protein: 0.9, color: 0x6fa03c }] },
  pizza: { tone: { floor: hex(0xc9b9a2), wall: hex(0xf2ebdd), band: hex(0x2f7a45), frame: hex(0x5b2f1c) }, colour: 0x2f7a45, words: 'PIZZA FROM THE OVEN', dishes: [
    { name: 'Slice of cheese pizza', price: 550, fill: 0.3, fat: 0.6, protein: 0.3, color: 0xe3a93a }, { name: 'Devilled chicken pizza', price: 2300, fill: 0.85, fat: 1.1, protein: 0.8, color: 0xc2572b }, { name: 'Seafood pizza', price: 2800, fill: 0.8, fat: 0.8, protein: 0.9, color: 0xd98a4a },
    { name: 'Garlic bread', price: 480, fill: 0.25, fat: 0.6, protein: 0.1, color: 0xe0bd7a }, { name: 'Tomato soup', price: 520, fill: 0.3, fat: 0.1, protein: 0.1, color: 0xc8321e }] },
  indian: { tone: { floor: hex(0x8f4f36), wall: hex(0xf5d9a4), band: hex(0x9a2f5a), frame: hex(0x6b2b12) }, colour: 0xc4560f, words: 'INDIAN KITCHEN', dishes: [
    { name: 'Masala dosa', price: 480, fill: 0.45, fat: 0.4, protein: 0.3, color: 0xd9a04a }, { name: 'Tandoori chicken', price: 1500, fill: 0.6, fat: 0.3, protein: 1, color: 0xc9421e }, { name: 'Butter chicken and naan', price: 1700, fill: 0.8, fat: 1.1, protein: 0.8, color: 0xd9732b },
    { name: 'Dhal and chapati', price: 420, fill: 0.45, fat: 0.1, protein: 0.6, color: 0xd9a92b }, { name: 'Gulab jamun', price: 350, fill: 0.15, fat: 0.8, protein: 0, color: 0x7a3a1c }] },
  lankan: { tone: { floor: hex(0xa85f40), wall: hex(0xf0e6cd), band: hex(0x8a3b1d), frame: hex(0x4a2e1a) }, colour: 0x8a2f1c, words: 'RICE & CURRY · KOTTU · HOPPERS', dishes: [
    { name: 'Tea and a bun', price: 80, fill: 0.2, fat: 0.2, protein: 0.05, color: 0xc98a4a }, { name: 'Rice and curry with fish', price: 350, fill: 0.7, fat: 0.35, protein: 0.7, color: 0xd9a94a }, { name: 'Egg hoppers with lunu miris', price: 280, fill: 0.4, fat: 0.3, protein: 0.5, color: 0xe6c88a },
    { name: 'Chicken kottu', price: 650, fill: 0.85, fat: 1, protein: 0.7, color: 0xc9782b }, { name: 'String hoppers and dhal', price: 300, fill: 0.5, fat: 0.1, protein: 0.45, color: 0xe9ddc2 }, { name: 'Curd and treacle', price: 250, fill: 0.2, fat: 0.5, protein: 0.3, color: 0xf2ead8 }] },
};
export const dishesOf = (v: Venue) => FOOD[v.style as keyof typeof FOOD].dishes;

function foodHall(k: Kit, v: Venue) {
  const F = FOOD[v.style as keyof typeof FOOD], { W, D, y } = room(k, v, F.tone), c = hex(F.colour), b = D - 3.1;
  counter(k, 0, b, W * 1.3, y, c, hex(0xe9dfcb)); k.deco(-0.9, -0.5, y + 1.07, y + 1.36, b + 0.1, b + 0.4, DARK);
  k.deco(0.6, 2.6, y + 1.07, y + 1.5, b + 0.1, b + 0.5, hex(0xcfe0e4), 0.35); F.dishes.forEach((q, i) => k.deco(0.72 + i * 0.36, 0.96 + i * 0.36, y + 1.09, y + 1.18, b + 0.02, b + 0.09, hex(q.color)));
  // the board with the prices, over the hatch
  const back = k.sub(0, D, 0), w = Math.min(W - 0.6, 6);
  back.deco(-w, w, y + 1.75, y + 3.05, -0.12, -0.05, hex(0x20242a)); back.text(v.name, -w + 0.3, w - 0.3, y + 2.62, y + 3, -0.13, '#ffd98a');
  F.dishes.slice(0, 5).forEach((q, i) => { const u = -w + 0.2 + (i % 3) * ((2 * w - 0.4) / 3); back.text(`${q.name}  Rs ${q.price}`, u, u + (2 * w - 0.8) / 3, y + (i < 3 ? 2.28 : 1.9), y + (i < 3 ? 2.52 : 2.14), -0.13, '#ffffff'); });
  k.person(0, y, D - 1.6, 0, -1); k.person(-W * 0.45, y, D - 1.5, 0.3, -1);
  if (v.style === 'pizza') { k.box(W - 3.4, W - 0.8, y, y + 1.7, D - 1.5, D, hex(0xa3522f)); k.deco(W - 2.6, W - 1.6, y + 0.95, y + 1.35, D - 1.52, D - 1.5, hex(0xff8a2a), 1.4); }
  if (v.style === 'indian') for (const u of [-W + 1, W - 1]) k.box(u - 0.35, u + 0.35, y, y + 1, D - 1.4, D - 0.7, hex(0x8a4a2c));
  if (v.style === 'lankan') for (let i = 0; i < 6; i++) { const u = -W * 0.62 + i * 0.42; k.deco(u, u + 0.34, y + 1.07, y + 1.2, b + 0.12, b + 0.46, hex([0xa8431e, 0xd9a92b, 0x3f7a35, 0x7a3a1c, 0xe9ddc2, 0xc9782b][i])); }
  // tables on both sides of the way to the counter
  let n = 0;
  for (let d = 2.4; d < b - 2; d += 2.7) for (const s of [-1, 1]) for (let u = 2.7; u < W - 1; u += 2.7) { k.dining(s * u, y, d, v.style === 'lankan' ? hex(0x7f5a36) : hex(0xf3ede0), v.style === 'burger' ? c : hex(0x5b4229)); if (n++ % 4 === 1) k.person(s * (u - 1.2), y, d + 0.5, s, 0); }
  for (const u of [-W + 0.5, W - 0.5]) k.plant(u, y, 0.8, 1.5);
  k.sub(-W, D * 0.45, 1).painting(0, y + 1.9, -0.05, 1.8, 1.1, v.x); k.sub(W, D * 0.45, 3).painting(0, y + 1.9, -0.05, 1.8, 1.1, v.z);
}

const CLOTHES: Record<'market' | 'suits' | 'street' | 'batik' | 'sports', { tone: Tone; colour: number; words: string; cloth: number[] }> = {
  market: { tone: { floor: hex(0xc9c2b4), wall: hex(0xf3ecd8), band: hex(0xd98a1b), frame: hex(0xe9e4d6) }, colour: 0xd9730d, words: 'BEST PRICE · ALL SIZES', cloth: [0x1f45b5, 0xc0392b, 0xe9c53a, 0x2f8f46, 0xf2f2ee, 0x7b46b8] },
  suits: { tone: { floor: hex(0x8a5f3f), wall: hex(0x4a6156), band: hex(0xb08d4a), frame: hex(0x3a2718) }, colour: 0x1f2f28, words: 'SUITS MADE TO MEASURE', cloth: [0x1c2747, 0x2b2e36, 0x141519, 0xe4d9bd, 0x4a3a2c, 0x3c4a5e] },
  street: { tone: { floor: hex(0x55585c), wall: hex(0x23252a), band: hex(0xe8641b), frame: hex(0x111214) }, colour: 0x17181b, words: 'STREET WEAR', cloth: [0x15161a, 0xe8641b, 0x5d6340, 0xf2f1ec, 0x5e646c, 0xb5f03a] },
  batik: { tone: { floor: hex(0x9a6a42), wall: hex(0xf4e7c8), band: hex(0x1c3f78), frame: hex(0x6b4526) }, colour: 0x1c3f78, words: 'HANDMADE BATIK & SARONGS', cloth: [0x1c3f78, 0xe6b045, 0x1d5a45, 0xd9793a, 0x5b1f3f, 0xf4e7c8] },
  sports: { tone: { floor: hex(0x3f7f55), wall: hex(0xeff2f4), band: hex(0x1f5fd0), frame: hex(0xe8ecef) }, colour: 0x1f5fd0, words: 'KIT FOR EVERY GAME', cloth: [0x1f5fd0, 0xb3202c, 0xf7f6f0, 0x23262b, 0x2f8f46, 0xe9c53a] },
};
function clothesHall(k: Kit, v: Venue) {
  const S = CLOTHES[v.style as keyof typeof CLOTHES], { W, D, y } = room(k, v, S.tone), r = (i: number) => Math.abs(Math.sin(i * 12.9898 + v.x) * 43758.5) % 1, col = (i: number) => hex(S.cloth[((i % 6) + 6) % 6]);
  counter(k, 0, D - 2.7, 3.6, y, hex(S.colour), S.tone.band); k.person(0.3, y, D - 1.5, 0, -1); k.person(-W * 0.4, y, 4.4, 1, 0.3);
  const back = k.sub(0, D, 0); back.text(v.name, -3.4, 3.4, y + 2.2, y + 2.75, -0.05, v.style === 'suits' || v.style === 'street' ? '#ffffff' : '#1f2a44');
  // rails of clothes down both walls
  for (const s of [-1, 1]) {
    const R = k.sub(s * W, D / 2 + 0.6, s < 0 ? 1 : 3), L = D / 2 - 2.2;
    for (const [a, b] of [[-L, -0.3], [0.3, L]]) {
      R.deco(a, b, y + 1.72, y + 1.76, -0.42, -0.38, STEEL); for (const u of [a, b]) R.deco(u - 0.02, u + 0.02, y, y + 1.76, -0.42, -0.38, STEEL);
      for (let u = a + 0.12, i = 0; u < b - 0.1; u += 0.15, i++) R.deco(u, u + 0.07, y + 0.85 - 0.25 * r(i >> 2), y + 1.7, -0.62, -0.16, col((i >> 2) + (a < 0 ? 0 : 3)));
      R.deco(a, b, y + 2.15, y + 2.2, -0.45, 0, WOOD); for (let u = a + 0.15, i = 0; u < b - 0.4; u += 0.5, i++) for (let q = 0; q < 3; q++) R.deco(u, u + 0.38, y + 2.2 + q * 0.09, y + 2.28 + q * 0.09, -0.4, -0.06, col(i + q));
      R.col(a, b, y, y + 1.8, -0.65, 0);
    }
  }
  // tables of folded things, and figures dressed for the window
  for (const s of [-1, 1]) {
    const u = s * Math.min(3.4, W - 3), d = Math.min(5.2, D * 0.45);
    k.box(u - 0.9, u + 0.9, y, y + 0.82, d - 0.5, d + 0.5, WOOD);
    for (let i = 0; i < 6; i++) for (let q = 0; q < 4; q++) { const a = u - 0.8 + (i % 3) * 0.56, e = d - 0.42 + (i > 2 ? 0.46 : 0); k.deco(a, a + 0.42, y + 0.82 + q * 0.06, y + 0.87 + q * 0.06, e, e + 0.36, col(i * 2 + (q >> 1))); }
    for (let i = 0; i < 2; i++) {
      const m = s * (2.6 + i * 2.1), e = 1.25;
      if (Math.abs(m) > W - 0.8) continue;
      const top = col(i * 2 + (s > 0 ? 1 : 0)), low = col(i + 3), skin = hex(0xd8d2c6);
      k.deco(m - 0.3, m + 0.3, y, y + 0.05, e - 0.3, e + 0.3, STEEL);
      for (const q of [-0.1, 0.1]) { k.deco(m + q - 0.075, m + q + 0.075, y + 0.08, y + 0.9, e - 0.08, e + 0.08, low); k.deco(m + q * 2.6 - 0.05, m + q * 2.6 + 0.05, y + 0.85, y + 1.42, e - 0.06, e + 0.06, top); }
      k.deco(m - 0.21, m + 0.21, y + 0.86, y + 1.46, e - 0.11, e + 0.11, top); k.deco(m - 0.05, m + 0.05, y + 1.46, y + 1.55, e - 0.05, e + 0.05, skin); k.deco(m - 0.08, m + 0.08, y + 1.54, y + 1.78, e - 0.095, e + 0.095, skin);
      k.col(m - 0.3, m + 0.3, y, y + 1.7, e - 0.3, e + 0.3);
    }
  }
  // the mirror by the changing room
  const M = back; M.deco(W - 2.3, W - 1.3, y + 0.2, y + 2.05, -0.07, -0.03, hex(0xaebfc6), 0.35); M.deco(-W + 0.6, -W + 2.2, y, y + 2.15, -0.1, -0.05, hex(S.colour)); M.text('CHANGING ROOM', -W + 0.7, -W + 2.1, y + 2.2, y + 2.4, -0.06, v.style === 'suits' || v.style === 'street' ? '#ffffff' : '#1f2a44');
}
const HALLS: Record<VenueKind, (k: Kit, v: Venue) => void> = { hospital: hospitalHall, police: policeHall, gym: gymHall, food: foodHall, clothes: clothesHall };

export const venuePlans = () => venues.map((v) => ({ name: venues.some((q) => q !== v && q.name === v.name) ? `${v.name} (${v.id})` : v.name, f: venueFrame(v), draw: (k: Kit) => HALLS[v.kind](k, v) }));

// ---------------------------------------------------------------- outside

/** a part of the outside. Its back is left open: from indoors it isn't there, so the windows look straight out */
type Put = (u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, c: THREE.Color) => void;
const parts = (mb: MeshBuilder, f: Frame): Put => (u0, u1, y0, y1, d0, d1, c) => {
  const P = (u: number, y: number, d: number): [number, number, number] => [px(f, u, d), y, pz(f, u, d)];
  face(mb, [P(u0, y0, d1), P(u1, y0, d1), P(u1, y1, d1), P(u0, y1, d1)], [f.dx, 0, f.dz], c);
  if (d0 !== 0) face(mb, [P(u0, y0, d0), P(u1, y0, d0), P(u1, y1, d0), P(u0, y1, d0)], [-f.dx, 0, -f.dz], c);
  face(mb, [P(u0, y0, d0), P(u0, y0, d1), P(u0, y1, d1), P(u0, y1, d0)], [-f.ux, 0, -f.uz], c);
  face(mb, [P(u1, y0, d0), P(u1, y0, d1), P(u1, y1, d1), P(u1, y1, d0)], [f.ux, 0, f.uz], c);
  face(mb, [P(u0, y1, d0), P(u1, y1, d0), P(u1, y1, d1), P(u0, y1, d1)], [0, 1, 0], c);
  if (y0 > 0.05) face(mb, [P(u0, y0, d0), P(u1, y0, d0), P(u1, y0, d1), P(u0, y0, d1)], [0, -1, 0], c);
};

export class VenueFronts {
  group = new THREE.Group();
  private signs: THREE.MeshStandardMaterial[] = [];
  private panes: THREE.MeshStandardMaterial;
  private all: { v: Venue; g: THREE.Group }[] = [];
  constructor(private collision: Collision) {
    this.group.name = 'venues';
    const walls = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 });
    addLampLight(walls);
    this.panes = new THREE.MeshStandardMaterial({ color: 0x3a4a54, roughness: 0.12, metalness: 0.35, emissive: 0xffe2b0, emissiveIntensity: 0 });
    for (const v of venues) this.build(v, walls);
  }

  private build(v: Venue, walls: THREE.Material) {
    const g = new THREE.Group(), f = frame(0, 0, v.nz, -v.nx, v.nx, v.nz), at = outward(v), mb = solidBuilder(), gl = solidBuilder(), C = (h: number) => new THREE.Color(h), W = v.w / 2, D = v.d, H = v.h;
    const put = parts(mb, f), glass = parts(gl, f), GLASS = C(0xffffff);
    const solid = (u0: number, u1: number, d0: number, d1: number, h: number, y0 = 0) => this.collision.addPolygon(rectOf(at, u0, u1, d0, d1, 0, 0), undefined, h, y0);
    g.position.set(v.x, 0, v.z);
    const sign = (t: string, h: number, c: number, u: number, y: number, d: number, most: number) => {
      const s = lettering(t, h, c, f, u, y, d), w = (s.geometry as THREE.PlaneGeometry).parameters.width;
      if (w > most) s.scale.setScalar(most / w);
      this.signs.push(s.material as THREE.MeshStandardMaterial); g.add(s);
    };
    const shop = v.kind === 'gym' ? { colour: 0xb3262b, words: 'WEIGHTS · CARDIO · COACHING', wall: 0x2c2f35 } : v.kind === 'food' ? { ...FOOD[v.style as keyof typeof FOOD], wall: 0xf1e8d6 } : v.kind === 'clothes' ? { ...CLOTHES[v.style as keyof typeof CLOTHES], wall: v.style === 'street' ? 0x2a2c31 : v.style === 'suits' ? 0xd9cfb8 : 0xf0ece2 } : null;
    const hosp = v.kind === 'hospital', wall = C(shop ? shop.wall : hosp ? 0xf0f2f0 : 0xefe8d6), trim = C(shop ? shop.colour : hosp ? 0x1f8a63 : 0x1d3a86), white = C(0xfafaf7), grey = C(0x9b9c98), dark = C(0x23292e), pave = C(0xb4b0a6);
    // the block itself, only as deep as its plot
    put(-W, W, 0, H, -D, 0, wall); solid(-W, W, -D, 0, H);
    put(-W - 0.12, W + 0.12, H, H + 0.55, -D - 0.12, 0.12, white); put(-W - 0.14, W + 0.14, H - 0.35, H - 0.05, -0.02, 0.14, trim);
    put(-W, W, 0, 0.42, 0, 0.06, grey);
    const { W: Q } = hall(v), dw = DOOR[v.kind] / 2;
    // the ground floor's glass, where the hall behind it shows when he is near
    for (const s of [-1, 1]) { const a = s * (dw + 0.7), b = s * (Q - 0.7); glass(Math.min(a, b), Math.max(a, b), F0 + 0.5, F0 + 2.75, 0, 0.03, GLASS); }
    glass(-dw, dw, F0, F0 + 2.6, 0, 0.03, GLASS);
    // rows of windows above, and down the sides
    const lift = hosp ? 3.35 : 3.5, floors = shop ? 1 : Math.floor((H - 3.9) / lift + 0.2);
    for (let i = 0; i < floors; i++) {
      const y = (shop ? 5 : 4.75) + i * lift, n = Math.round((v.w - 1.6) / (hosp || shop ? 3 : 2.9)), step = (v.w - 1.6) / n;
      for (let j = 0; j < n; j++) {
        const u = -W + 0.8 + step * (j + 0.5), q = hosp ? 1.05 : 0.72;
        if (v.kind === 'police' && Math.abs(u) < 4.4) continue;
        if (shop) { put(u - 1.2, u + 1.2, y - 0.06, H - 0.55, 0, 0.05, white); glass(u - 1.12, u + 1.12, y, H - 0.62, 0, 0.07, GLASS); continue; }
        put(u - q - 0.09, u + q + 0.09, y - 0.09, y + 1.6, 0, 0.05, white); glass(u - q, u + q, y, y + 1.5, 0, 0.07, GLASS);
        put(u - 0.03, u + 0.03, y, y + 1.5, 0.05, 0.09, white); put(u - q - 0.25, u + q + 0.25, y + 1.72, y + 1.82, 0, hosp ? 0.5 : 0.62, hosp ? white : trim);
      }
      if (hosp) put(-W, W, y - 0.75, y - 0.5, 0, 0.09, trim);
      for (const e of [-1, 1]) for (let d = -D + 1.6; d < -2; d += 3.4) { const a = e > 0 ? W : -W - 0.05; glass(a, a + 0.05, y, y + 1.5, d, d + 1.9, GLASS); }
    }
    // paving out to the pavement
    put(-W, W, 0, 0.05, 0, 3.6, pave);
    if (shop) {
      // the board with the name over the whole front, an awning under it, and a bracket sign for people walking by
      put(-W, W, 3.5, 4.85, 0, 0.28, trim); put(-W - 0.02, W + 0.02, 4.85, 4.95, 0, 0.34, white); put(-W - 0.02, W + 0.02, 3.42, 3.5, 0, 0.34, white); solid(-W, W, 0, 0.3, 4.95, 3.4);
      sign(v.name.toUpperCase(), 0.78, 0xffffff, 0, 4.32, 0.31, v.w - 1.6); sign(shop.words, 0.34, 0xffe9b8, 0, 3.72, 0.31, v.w - 3);
      const n = Math.round(v.w / 0.9), s = v.w / n;
      for (let i = 0; i < n; i++) { const a = -W + i * s, c = i % 2 ? white : trim; for (let q = 0; q < 4; q++) put(a, a + s, 3.2 - q * 0.1, 3.32 - q * 0.1, q * 0.34, (q + 1) * 0.34, c); put(a, a + s, 2.68, 2.94, 1.34, 1.38, c); }
      put(W - 0.5, W - 0.4, 5.2, 6.3, 0.05, 1.05, trim); solid(W - 0.55, W - 0.35, 0, 1.05, 6.3, 5.2);
      for (const u of [-W * 0.4, W * 0.35]) { put(u - 0.9, u + 0.9, H + 0.55, H + 1.5, -D * 0.6, -D * 0.6 + 1.2, C(0xc9cdcb)); }
    } else if (hosp) {
      // a wide porch that an ambulance can stop under
      const w = 7.5, out = 5.2;
      put(-w, w, 3.5, 4.05, 0, out, white); put(-w - 0.03, w + 0.03, 3.62, 3.92, 0.02, out + 0.03, trim); solid(-w, w, 0, out, 4.05, 3.5);
      for (const u of [-w + 0.5, w - 0.5]) { put(u - 0.24, u + 0.24, 0, 3.5, out - 0.75, out - 0.27, white); put(u - 0.27, u + 0.27, 0, 0.5, out - 0.78, out - 0.24, trim); solid(u - 0.24, u + 0.24, out - 0.75, out - 0.27, 3.5); }
      put(-4.6, 4.6, 4.05, 5.05, out - 0.4, out - 0.2, C(0xc9211e)); sign('ACCIDENT & EMERGENCY', 0.62, 0xffffff, 0, 4.55, out - 0.17, 8.6);
      // the tower for the lifts, with the big H, and the name along the roof
      const T = W - 3.4; put(T - 2.6, T + 2.6, 0, H + 3.2, 0, 1.1, C(0xdfe9e5)); solid(T - 2.6, T + 2.6, 0, 1.1, H + 3.2);
      put(T - 1.5, T + 1.5, H - 0.6, H + 2.4, 1.1, 1.2, C(0x1463b0)); for (const s of [-1, 1]) put(T + s * 0.72 - 0.25, T + s * 0.72 + 0.25, H, H + 1.8, 1.2, 1.27, white); put(T - 0.5, T + 0.5, H + 0.68, H + 1.12, 1.2, 1.27, white);
      glass(T - 0.6, T + 0.6, 4.6, H - 1.6, 1.1, 1.14, GLASS);
      put(-W + 2, T - 3.4, H + 0.55, H + 0.65, -0.5, -0.3, grey); sign('COLOMBO HOSPITAL', 1.7, 0x12805a, (-W + T - 1.4) / 2, H + 1.6, -0.35, v.w - 11);
      sign('රෝහල  ·  வைத்தியசாலை', 0.7, 0x12603f, (-W + T - 1.4) / 2, 4.3 - 0.4, 0.12, 6);
      // plant and water tanks on the roof
      for (const [u, d] of [[-W * 0.5, -D * 0.6], [W * 0.2, -D * 0.7]]) { put(u - 2, u + 2, H + 0.55, H + 2.3, d - 1.4, d + 1.4, C(0xc9cdcb)); put(u + 3, u + 4.6, H + 0.55, H + 2, d - 0.8, d + 0.8, dark); }
    } else {
      // a portico two storeys high, with the board over it
      const w = 5, out = 3;
      for (const u of [-w + 0.4, -1.95, 1.95, w - 0.4]) { put(u - 0.24, u + 0.24, 0.05, 5.9, out - 0.6, out - 0.12, white); put(u - 0.32, u + 0.32, 0.05, 0.55, out - 0.68, out - 0.04, trim); solid(u - 0.24, u + 0.24, out - 0.6, out - 0.12, 5.9); }
      put(-w, w, 5.9, 7.4, 0, out, wall); put(-w - 0.15, w + 0.15, 7.4, 7.7, 0, out + 0.15, white); put(-w - 0.02, w + 0.02, 5.9, 6.05, 0.02, out + 0.02, trim); solid(-w, w, 0, out, 7.7, 5.9);
      put(-w + 0.3, w - 0.3, 6.15, 7.3, out, out + 0.08, C(0x17389a)); sign('ශ්‍රී ලංකා පොලිසිය  ·  இலங்கை பொலிஸ்', 0.36, 0xffffff, 0, 7.03, out + 0.1, 8.6); sign('SRI LANKA POLICE', 0.6, 0xffffff, 0, 6.5, out + 0.1, 8.6);
      put(-3.6, 3.6, 3.05, 3.65, 0, 0.12, trim); sign(v.name, 0.4, 0xffffff, 0, 3.35, 0.15, 6.8);
      // the blue lamps, the radio mast, and the wall round the yard
      for (const u of [-w + 0.4, w - 0.4]) { put(u - 0.13, u + 0.13, 3.2, 3.6, out - 0.12, out + 0.14, C(0x2f62ff)); }
      const m = W - 3; for (const [a, b] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) put(m + a - 0.05, m + a + 0.05, H + 0.5, H + 11, -4 + b - 0.05, -4 + b + 0.05, C(0xc0392b));
      for (let y = H + 1.6; y < H + 11; y += 1.6) for (const b of [-4.5, -3.5]) put(m - 0.5, m + 0.5, y, y + 0.07, b - 0.03, b + 0.03, y % 3.2 < 1.6 ? white : C(0xc0392b));
      for (const s of [-1, 1]) { const a = s * (w + 0.8), b = s * W, l = Math.min(a, b), r = Math.max(a, b); put(l, r, 0, 0.75, 2.9, 3.15, white); put(l - 0.03, r + 0.03, 0.75, 0.85, 2.86, 3.19, trim); solid(l, r, 2.9, 3.15, 0.85); }
    }
    const m = new THREE.Mesh(mb.build(), walls), w = new THREE.Mesh(gl.build(), this.panes);
    m.castShadow = m.receiveShadow = true;
    g.add(m, w);
    this.group.add(g); this.all.push({ v, g });
  }
  update(x: number, z: number, night: number) {
    this.panes.emissiveIntensity = night * 0.42;
    for (const m of this.signs) m.emissiveIntensity = night * 0.8;
    for (const { v, g } of this.all) g.visible = Math.hypot(x - v.x, z - v.z) < 1500;
  }
}
