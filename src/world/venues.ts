import * as THREE from 'three';
import type { Building, CityData } from '../types';
import type { Collision } from './collision';
import { hex, type Kit, type RGB } from './interiorKit';
import { addLampLight } from './lamplight';
import type { MeshBuilder } from './geom';
import { face, frame, lettering, px, pz, rectOf, solidBuilder, type Frame } from './towerKit';

// Buildings made for the game on real plots beside the main roads, each with an inside to walk into through a glass
// front: the three hospitals and the three police stations. The names and the plans are invented.

export type VenueKind = 'hospital' | 'police';
/** things to do inside, each at its own spot */
export type Act = 'doctor' | 'desk';
export interface Venue {
  id: string; kind: VenueKind; name: string;
  /** middle of the front on the map, the way it faces, its width, depth and height */
  x: number; z: number; nx: number; nz: number; w: number; d: number; h: number;
}
const V = (id: string, kind: VenueKind, name: string, x: number, z: number, nx: number, nz: number, w: number, d: number, h: number): Venue => ({ id, kind, name, x, z, nx, nz, w, d, h });
const ALL: Venue[] = [
  V('h1', 'hospital', 'Colombo Hospital', 2097.2, 1210, 0.997, -0.0778, 36, 44, 17.2),
  V('h2', 'hospital', 'Colombo Hospital', 3791.9, 3157.8, 0.9977, 0.0681, 42.6, 32.7, 13.8),
  V('h3', 'hospital', 'Colombo Hospital', 2906.5, 6344.3, 0.1498, 0.9887, 40.1, 31.6, 13.8),
  V('p1', 'police', 'Fort Police Station', 790, 228.1, -0.1446, 0.9895, 31.1, 22.5, 7.8),
  V('p2', 'police', 'Cinnamon Gardens Police Station', 1763.3, 2250.8, 0.5047, 0.8633, 30.1, 20.4, 7.8),
  V('p3', 'police', 'Wellawatte Police Station', 2062, 5872.8, 0.9698, -0.244, 31.1, 17.6, 7.8),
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
const DOOR: Record<VenueKind, number> = { hospital: 3.2, police: 2.4 };
const HIGH: Record<VenueKind, number> = { hospital: 3.3, police: 3.3 };

export interface Spot { v: Venue; act: Act; x: number; z: number }
export function venueSpots(): Spot[] {
  return venues.flatMap((v) => {
    const f = venueFrame(v), { D } = hall(v), at = (act: Act, u: number, d: number): Spot => ({ v, act, x: px(f, u, d), z: pz(f, u, d) });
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
const WOOD = hex(0x8a6a48), STEEL = hex(0xb9bfc2), DARK = hex(0x23282d), LINEN = hex(0xf2f4f4), PAPER = hex(0xf6f2e4);
/** a counter with staff behind it, facing the door */
const counter = (k: Kit, u: number, d: number, w: number, y: number, c: RGB, top: RGB) => {
  k.box(u - w / 2, u + w / 2, y, y + 1.02, d, d + 0.6, c); k.deco(u - w / 2 - 0.05, u + w / 2 + 0.05, y + 1.02, y + 1.07, d - 0.06, d + 0.66, top);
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

export const venuePlans = () => venues.map((v) => ({ name: v.kind === 'hospital' ? `${v.name} (${v.id})` : v.name, f: venueFrame(v), draw: (k: Kit) => (v.kind === 'hospital' ? hospitalHall : policeHall)(k, v) }));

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
    const hosp = v.kind === 'hospital', wall = C(hosp ? 0xf0f2f0 : 0xefe8d6), trim = C(hosp ? 0x1f8a63 : 0x1d3a86), white = C(0xfafaf7), grey = C(0x9b9c98), dark = C(0x23292e), pave = C(0xb4b0a6);
    // the block itself, only as deep as its plot
    put(-W, W, 0, H, -D, 0, wall); solid(-W, W, -D, 0, H);
    put(-W - 0.12, W + 0.12, H, H + 0.55, -D - 0.12, 0.12, white); put(-W - 0.14, W + 0.14, H - 0.35, H - 0.05, -0.02, 0.14, trim);
    put(-W, W, 0, 0.42, 0, 0.06, grey);
    const { W: Q } = hall(v), dw = DOOR[v.kind] / 2;
    // the ground floor's glass, where the hall behind it shows when he is near
    for (const s of [-1, 1]) { const a = s * (dw + 0.7), b = s * (Q - 0.7); glass(Math.min(a, b), Math.max(a, b), F0 + 0.5, F0 + 2.75, 0, 0.03, GLASS); }
    glass(-dw, dw, F0, F0 + 2.6, 0, 0.03, GLASS);
    // rows of windows above, and down the sides
    const lift = hosp ? 3.35 : 3.5, floors = Math.floor((H - 3.9) / lift + 0.2);
    for (let i = 0; i < floors; i++) {
      const y = 4.75 + i * lift, n = Math.round((v.w - 1.6) / (hosp ? 3 : 2.9)), step = (v.w - 1.6) / n;
      for (let j = 0; j < n; j++) {
        const u = -W + 0.8 + step * (j + 0.5), q = hosp ? 1.05 : 0.72;
        if (!hosp && Math.abs(u) < 4.4) continue;
        put(u - q - 0.09, u + q + 0.09, y - 0.09, y + 1.6, 0, 0.05, white); glass(u - q, u + q, y, y + 1.5, 0, 0.07, GLASS);
        put(u - 0.03, u + 0.03, y, y + 1.5, 0.05, 0.09, white); put(u - q - 0.25, u + q + 0.25, y + 1.72, y + 1.82, 0, hosp ? 0.5 : 0.62, hosp ? white : trim);
      }
      if (hosp) put(-W, W, y - 0.75, y - 0.5, 0, 0.09, trim);
      for (const e of [-1, 1]) for (let d = -D + 1.6; d < -2; d += 3.4) { const a = e > 0 ? W : -W - 0.05; glass(a, a + 0.05, y, y + 1.5, d, d + 1.9, GLASS); }
    }
    // paving out to the pavement
    put(-W, W, 0, 0.05, 0, 3.6, pave);
    if (hosp) {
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
