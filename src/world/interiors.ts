import { GALADARI_DOOR, HILTON_DOOR } from './fort';
import { stillWhenHidden } from './geom';
import { HAVELOCK, HAVELOCK_H, MAJESTIC, MAJESTIC_DOOR, hasHavelock, hasMajestic } from './malls';
import { HOTEL, HOTEL_DOOR, hasGalleFaceHotel } from './galleFaceHotel';
import * as THREE from 'three';
import { BUILDING_STYLES, ROAD_TYPES, type CityData, type Flat } from '../types';
import type { Collision } from './collision';
import { frame, px, pz, type Frame } from './towerKit';
import { Interior, Kit, addIndoorLight, indoor, finishFittings, hex, made, PALETTE, type Lift, type RGB, type Stop } from './interiorKit';
import { DETAIL_LEVELS, personGeometry, personMaterial } from '../people/models';
import { gone, next, urgent, type Spot } from './nearby';
import { PHONE } from '../ui/device';
import { dress, faithful, looks, MAYOR_OUTFITS, soloLook, type Look } from '../people/looks';
import { TOWN_HALL } from './townHall';
import { airportPlans } from './airportInside';
import { venuePlans } from './venues';
import { hallPlans } from './greatHalls';
import { EXTRA } from '../story/extra';
import { GRACE } from '../story/people';
import { AMMA, AMMA_BED, AMMA_WALK, CUP, GRACE_KITCHEN, GRACE_ROOM, HOME, HOME_NAME, homeRooms } from './home';

// The places you can walk into: One Galle Face, Altair, the Lotus Tower, ITC Ratnadipa and the big hotels.
// Lobbies, shops and lounges are imagined; only the buildings around them follow the map.

const F0 = 0.16; // ground floor, just clear of the paving outside

const UP = new THREE.Vector3(0, 1, 0);

type Rect = [number, number, number, number]; // u0, u1, d0, d1
type Kind = 'lobby' | 'dining' | 'lounge' | 'suite' | 'gallery' | 'bare';
interface Style { stone: RGB; wall: RGB; accent: RGB; wood: RGB; seat: RGB }
interface Level { name: string; y: number; h: number; r: Rect; kind: Kind; glass?: string; door?: number; doorH?: number; holes?: number[][]; keep?: Rect[]; open?: boolean; gap?: [number, number, number] }

const STYLE: Record<string, Style> = {
  gold: { stone: hex(0xd8cbb4), wall: hex(0xe9dfcc), accent: hex(0x9c6a2c), wood: made('wood', 0x7a5233), seat: made('cloth', 0x8a3b32) },
  sea: { stone: hex(0xd5d8d6), wall: hex(0xe8ebe9), accent: hex(0x2f6f7a), wood: made('wood', 0x9a7a55), seat: made('cloth', 0x2f5f72) },
  dark: { stone: hex(0xb9b2a6), wall: hex(0xcfc6b8), accent: hex(0x5a3b28), wood: made('wood', 0x5b4030), seat: made('cloth', 0x4b5a4a) },
  colonial: { stone: hex(0xcbb99a), wall: hex(0xf3ecdc), accent: hex(0x6b4a2c), wood: made('wood', 0x5a3a22), seat: made('cloth', 0xb58a4a) },
  lotus: { stone: hex(0xcfd0d6), wall: hex(0xe7e4ea), accent: hex(0x7a2f62), wood: made('wood', 0x8a6a7a), seat: made('cloth', 0x6d3a66) },
};

const overlaps = (r: Rect, u: number, d: number, m: number) => u > r[0] - m && u < r[1] + m && d > r[2] - m && d < r[3] + m;
/** footprint of a part placed at (u, d) and turned, in the kit's own axes */
const turned = (k: Kit, u: number, d: number, rot: number, r: Rect): Rect => {
  const t = new Kit(k.b, u, d, rot), [a, b] = t.map(r[0], r[2]), [c, e] = t.map(r[1], r[3]);
  return [Math.min(a, c), Math.max(a, c), Math.min(b, e), Math.max(b, e)];
};
const LIFT: Rect = [-1.45, 1.45, -1.35, 1.35];
const at = (r: Rect, u: number, d: number): Rect => [r[0] + u, r[1] + u, r[2] + d, r[3] + d];

/** an up and a down escalator side by side; returns the opening they need in the floor above */
function escalators(k: Kit, u: number, d: number, rot: number, y0: number, y1: number): Rect {
  const s = k.sub(u, d, rot);
  s.sub(-0.9, 0).escalator(y0, y1, true);
  const run = s.sub(0.9, 0).escalator(y0, y1, false);
  return turned(k, u, d, rot, [-1.75, 1.75, 0, run]);
}
/** railings round an opening, left open on the sides named (l, r = low and high u; f, b = low and high d) */
function railing(k: Kit, h: Rect, y: number, open: string) {
  const [a, b, c, d] = h;
  if (!open.includes('l')) k.rail(a, c, a, d, y);
  if (!open.includes('r')) k.rail(b, c, b, d, y);
  if (!open.includes('f')) k.rail(a, c, b, c, y);
  if (!open.includes('b')) k.rail(a, d, b, d, y);
}

/** one storey: floor, walls or windows, ceiling, lights and furniture */
function storey(k: Kit, L: Level, lifts: Rect[], st: Style) {
  const [u0, u1, d0, d1] = L.r, { y, h } = L, holes = [...lifts, ...(L.holes ?? [])], W = u1 - u0, D = d1 - d0;
  const keep: Rect[] = [...lifts.map((r): Rect => [r[0], r[1], r[2] - 2.6, r[3]]), ...(L.holes ?? []).map((r) => [r[0] - 1.6, r[1] + 1.6, r[2] - 1.6, r[3] + 1.6] as Rect), ...(L.keep ?? [])];
  if (L.door) keep.push([-L.door / 2 - 0.6, L.door / 2 + 0.6, d0, d0 + 5]);
  k.room(u0 - 0.3, u1 + 0.3, y - 0.6, y + h + 0.35, d0 - 0.3, d1 + 0.3);
  k.ceilingLights(u0 + 0.8, u1 - 0.8, d0 + 0.8, d1 - 0.8, y + h, y, 5, 0.5);
  k.floor(u0, u1, d0, d1, y, st.stone, { holes, tile: 1.2 });
  if (!L.open) k.floor(u0, u1, d0, d1, y + h + 0.4, st.wall, { holes: lifts, tile: 0 });
  // walls; glazed ones look straight out at the city
  const cu = (u0 + u1) / 2, cd = (d0 + d1) / 2;
  const side = (name: string, s: Kit, a: number, b: number) => {
    if (name === 'l' && L.gap) {
      // a wide opening on the low-u side
      const [ga, gb, gh] = L.gap;
      s.box(a, ga - cd, y, y + h, -0.02, 0.25, st.wall); s.box(gb - cd, b, y, y + h, -0.02, 0.25, st.wall); s.box(ga - cd, gb - cd, y + gh, y + h, -0.02, 0.25, st.wall);
      return;
    }
    if (!L.glass?.includes(name)) { s.box(a, b, y, y + h, -0.02, 0.25, st.wall); s.deco(a, b, y, y + 0.14, -0.05, -0.02, st.wood); return; }
    if (h > 5.2) s.box(a, b, y + 4.6, y + h, -0.02, 0.25, st.wall);
    s.window(a, b, y, y + Math.min(h, 4.6), 0);
  };
  if (L.door) {
    const w = L.door / 2, f = k.sub(0, d0, 2);
    side('f', f, -u1, -w - 0.12); side('f', f, w + 0.12, -u0);
    const top = L.doorH ?? 3.2;
    if (h > top) f.box(-w - 0.12, w + 0.12, y + top, y + h, -0.02, 0.25, st.wall);
  } else side('f', k.sub(cu, d0, 2), -W / 2, W / 2);
  side('b', k.sub(cu, d1, 0), -W / 2, W / 2);
  side('l', k.sub(u0, cd, 1), -D / 2, D / 2);
  side('r', k.sub(u1, cd, 3), -D / 2, D / 2);
  furnish(k, L, keep, st);
}

function furnish(k: Kit, L: Level, keep: Rect[], st: Style) {
  const [u0, u1, d0, d1] = L.r, { y, h } = L, cu = (u0 + u1) / 2, W = u1 - u0;
  const ok = (u: number, d: number, m: number) => u - m > u0 && u + m < u1 && d - m > d0 && d + m < d1 && !keep.some((r) => overlaps(r, u, d, m));
  const claim = (u: number, d: number, m: number) => { if (!ok(u, d, m)) return false; keep.push([u - m, u + m, d - m, d + m]); return true; };
  /** a sitting group: two sofas facing over a low table on a rug */
  const seats = (u: number, d: number) => {
    if (!claim(u, d, 1.9)) return;
    k.deco(u - 1.7, u + 1.7, y + 0.005, y + 0.02, d - 1.8, d + 1.8, made('cloth', st.accent.clone().lerp(PALETTE.WHITE, 0.25)));
    k.sofa(u, y + 0.02, d + 1.25, 0, st.seat); k.sofa(u, y + 0.02, d - 1.25, 2, st.seat); k.lowTable(u, y + 0.02, d, st.wood);
  };
  const counter = (u: number, d: number, w: number, rot: number, back: boolean, title: string) => {
    const r = turned(k, u, d, rot, [-w / 2 - 0.3, w / 2 + 0.3, -2, 1.6]);
    if (keep.some((q) => r[0] < q[1] && r[1] > q[0] && r[2] < q[3] && r[3] > q[2]) || r[0] < u0 - 0.1 || r[1] > u1 + 0.1 || r[2] < d0 - 0.1 || r[3] > d1 + 0.1) return;
    keep.push(r);
    const s = k.sub(u, d, rot);
    s.box(-w / 2, w / 2, y, y + 1.05, -0.35, 0.35, st.wood); s.deco(-w / 2 - 0.06, w / 2 + 0.06, y + 1.05, y + 1.12, -0.42, 0.42, hex(0xf0ebe0));
    s.deco(-w / 2, w / 2, y + 0.08, y + 0.12, -0.38, -0.35, hex(0xffd9a0), 1.4);
    if (title) s.text(title, -w / 2, w / 2, y + 0.4, y + 0.8, -0.37, '#ffe9b8');
    if (back) for (let i = 0; i < Math.floor(w / 0.24); i++) if (i % 5) s.deco(-w / 2 + i * 0.24, -w / 2 + i * 0.24 + 0.08, y + 1.5 + (i % 3) * 0.36, y + 1.78 + (i % 3) * 0.36, 1.38, 1.46, hex([0x4f7a3a, 0x9a5a22, 0xb8c4c8, 0x7a2430][i % 4]));
    for (let i = 0; i < Math.max(1, Math.floor(w / 3.4)); i++) s.person(-w / 2 + 1.4 + i * 3.2, y, 0.85, 0, -1);
  };
  const plants = () => { for (const u of [u0 + 0.7, u1 - 0.7]) for (const d of [d0 + 0.8, d1 - 0.8]) if (claim(u, d, 0.3)) k.plant(u, y, d, 1.9); };

  if (L.kind === 'lobby') {
    counter(u1 - 2, (d0 + d1) / 2, Math.min(7, d1 - d0 - 4), 3, false, 'Reception');
    k.chandelier(0, y + h, d0 + 7.5, 1.5, 1.3);
    // big hotels put a pair of columns either side of the way in
    for (const d of [d0 + 5.4, d0 + 10.4]) for (const s of [-1, 1]) if (claim(s * 4.4, d, 0.5)) k.column(s * 4.4, y, y + h, d, st.wall.clone().multiplyScalar(0.92));
    for (const d of [d0 + 2.6, d0 + 7.9, d0 + 13]) for (const u of [cu - W * 0.33, cu + W * 0.22]) seats(u, d);
    for (const u of [-3.2, 3.2]) if (claim(u, d0 + 0.8, 0.35)) k.plant(u, y, d0 + 0.8, 2.1);
    plants();
    for (const [i, u] of [u0 + 3, u0 + 6.4, u1 - 6.4].entries()) if (!keep.some((r) => overlaps(r, u, d1 - 0.3, 1.2))) k.painting(u, y + 2.1, d1 - 0.02, 2.2, 1.4, i + 1);
    k.person(-2.6, y, d0 + 6.2, 0, -1); k.person(2.4, y, d0 + 9, 0.4, -1, [1.6, d0 + 13]);
  } else if (L.kind === 'dining') {
    counter(cu + W * 0.16, d1 - 1.7, Math.min(9, W * 0.4), 0, false, 'Buffet');
    let n = 0;
    for (let d = d0 + 2; d < d1 - 2; d += 3.1) for (let u = u0 + 2; u < u1 - 1.6; u += 3.1) if (claim(u, d, 1.15)) { k.dining(u, y, d, hex(0xf3eee2), st.seat); if (n++ % 6 === 2) k.person(u + 1.45, y, d, -1, 0); }
    plants();
  } else if (L.kind === 'lounge') {
    counter(u1 - 2, (d0 + d1) / 2, Math.min(8, d1 - d0 - 3), 3, true, 'Bar');
    for (let d = d0 + 2.4; d < d1 - 2; d += 4.6) for (let u = u0 + 2.3; u < u1 - 2; u += 4.6) seats(u, d);
    k.person(cu, y, d0 + 0.9, 0, -1); k.person(cu - 1.1, y, d0 + 1, 0.2, -1);
    plants();
  } else if (L.kind === 'suite') {
    // bed against the side wall, desk, wardrobe, armchairs by the window
    const s = k.sub(u0 + 0.1, (d0 + d1) / 2, 1);
    s.col(-1.1, 1.1, y, y + 0.55, -2.3, -0.1); s.soft(-1.1, 1.1, y + 0.12, y + 0.57, -2.3, -0.1, 0.07, made('cloth', 0xe9e4d8)); s.soft(-1.14, 1.14, y + 0.3, y + 0.61, -2.34, -1, 0.05, st.seat); s.deco(-1.5, 1.5, y, y + 1.35, -0.12, 0, st.wood);
    for (const a of [-0.55, 0.55]) s.soft(a - 0.38, a + 0.38, y + 0.54, y + 0.68, -0.72, -0.25, 0.06, made('cloth', 0xf2efe6), 0.05);
    for (const a of [-1.55, 1.55]) { s.box(a - 0.25, a + 0.25, y, y + 0.5, -0.6, -0.12, st.wood); s.deco(a - 0.12, a + 0.12, y + 0.65, y + 0.95, -0.45, -0.22, hex(0xffe0ac), 1.5); }
    keep.push([u0, u0 + 3, (d0 + d1) / 2 - 2, (d0 + d1) / 2 + 2]);
    if (claim(u1 - 2.4, d0 + 2.4, 1.5)) { k.sofa(u1 - 2.4, y, d0 + 2.9, 0, st.seat); k.lowTable(u1 - 2.4, y, d0 + 1.6, st.wood, 0.4); }
    k.box(u1 - 0.7, u1 - 0.1, y, y + 0.75, d1 - 4.6, d1 - 3, st.wood); k.deco(u1 - 0.14, u1 - 0.06, y + 1, y + 1.9, d1 - 4.6, d1 - 3, PALETTE.BLACK);
    plants();
  } else if (L.kind === 'gallery') {
    for (let d = d0 + 3; d < d1 - 2; d += 4.2) for (let u = u0 + 3; u < u1 - 2; u += 4.6) if (claim(u, d, 1.3)) {
      const s = k.sub(u, d, 0);
      s.box(-1.2, 1.2, y, y + 2.5, -0.08, 0.08, st.wall); s.painting(0, y + 1.55, -0.08, 1.7, 1.2, Math.round(u * 3 + d)); s.sub(0, 0, 2).painting(0, y + 1.55, -0.08, 1.7, 1.2, Math.round(u + d * 5) + 40);
    }
    k.person(cu + 2.4, y, d0 + 1.8, 0, 1); k.person(cu - 2.6, y, d0 + 1.6, 0, 1);
    plants();
  }
}

/** made-up shop names */
const SHOPS = ['Ceylon Thread', 'Cinnamon & Co', 'Kopi Kade', 'Batik House', 'Leaf & Lotus Tea', 'Isle Roasters', 'Monsoon Wear', 'Page & Palm Books', 'Juice Junction', 'Indigo Loom', 'Spice Route', 'Harbour Bakery',
  'Little Lanka Toys', 'Gem & Tide', 'Hopper Hut', 'Coast Outfitters', 'Paper Boat', 'Mango Tree Cafe', 'Saree Street', 'Tuk Tuk Gifts', 'Island Scoops', 'Sole Mates', 'Pixel Bay', 'Noodle Bar'];

export interface Plan { name: string; f: Frame; roof?: number; /** small, and looked at closely */ fine?: boolean; draw(k: Kit): void; signs?: string }

/** the mall: four floors of shops round an atrium, with escalators crossing it */
interface Mall { name: string; style: keyof typeof STYLE; /** floors by name, the food court last */ floors: string[]; roof?: [number, string]; canopy?: boolean }
function mall(k: Kit, o: Mall) {
  const st = STYLE[o.style], Y = [F0, 6.4, 12.64, 18.88].slice(0, o.floors.length), H = 5.84, TOP = Y.length - 1, N = o.floors.length, RUN = (Y[1] - Y[0]) * 1.732;
  const R: Rect = [-26, 26, 0.35, 44], V0 = 17, V1 = V0 + RUN, well: Rect = [-11, 11, V0, V1], L: [number, number] = [0, V1 + 4.6], lift = at(LIFT, ...L);
  k.entrance(o.name, 7, 4.2, 1.2, F0, { canopy: o.canopy });
  k.b.light(k.map(0, 0)[0], Y[TOP] + 4.6, k.map(0, (V0 + V1) / 2)[1], 2.2, 0, 26);
  let shop = 0;
  Y.forEach((y, i) => {
    k.room(R[0] - 0.3, R[1] + 0.3, y - 0.6, y + H + 0.35, R[2] - 0.3, R[3] + 0.3);
    const holes: number[][] = [lift, ...(i ? [well] : [])];
    k.ceilingLights(-25, -11.5, 1, 43, y + (i === TOP ? 5.4 : H), y, 6, 0.55); k.ceilingLights(11.5, 25, 1, 43, y + (i === TOP ? 5.4 : H), y, 6, 0.55);
    k.ceilingLights(-11, 11, 1, V0 - 0.5, y + (i === TOP ? 5.4 : H), y, 5.4, 0.55); k.ceilingLights(-11, 11, V1 + 0.5, 36, y + (i === TOP ? 5.4 : H), y, 5.4, 0.55);
    k.floor(R[0], R[1], R[2], R[3], y, st.stone, { holes, tile: 1.2 });
    // outer walls: glass to the street in front
    const f = k.sub(0, R[2], 2);
    if (i === 0) { f.window(-26, -3.7, y, y + 4.4, 0, 3); f.window(3.7, 26, y, y + 4.4, 0, 3); f.box(-26, 26, y + 4.4, y + H, -0.02, 0.25, st.wall); } else f.window(-26, 26, y, y + H - 0.4, 0, 3);
    k.sub(0, R[3], 0).box(-26, 26, y, y + H, -0.02, 0.25, st.wall); k.sub(R[0], 22, 1).box(-22, 22, y, y + H, -0.02, 0.25, st.wall); k.sub(R[1], 22, 3).box(-22, 22, y, y + H, -0.02, 0.25, st.wall);
    const acc = () => hex([0x7a3b2e, 0x2f5a66, 0x6b5a2a, 0x4a3a66, 0x2f6a4a, 0x8a4a5a][shop % 6]);
    const put = (u: number, d: number, rot: number, w: number, deep: number) => { k.sub(u, d, rot).shop(w, deep, y, 4.2, SHOPS[shop % SHOPS.length], shop, acc()); shop++; };
    for (let j = 0; j < 4; j++) { put(16.5, 10 + j * 8.2, 3, 8, 9); put(-16.5, 10 + j * 8.2, 1, 8, 9); }
    for (const u of [-10.5, 0, 10.5]) put(u, 36.4, 0, 9, 7.2);
    // bulkhead over the shopfronts
    for (const [u, r] of [[16.5, 3], [-16.5, 1]]) k.sub(u, 22.3, r).box(-16.4, 16.4, y + 4.2, y + H, 0, 0.3, st.wall, { sub: 4 });
    k.box(-15.2, 15.2, y + 4.2, y + H, 36.4, 36.7, st.wall, { sub: 4 });
    if (i) {
      // which edges of the well an escalator meets on this floor
      const gapsF = i !== 2 ? [] : TOP > 2 ? [-5, 5] : [5], gapsB = i === 1 ? [-5, 5] : i === 3 ? [-5] : [];
      const edge = (d: number, gaps: number[]) => { let u = -11; for (const g of gaps) { k.rail(u, d, g - 1.8, d, y); u = g + 1.8; } k.rail(u, d, 11, d, y); };
      edge(V0, gapsF); edge(V1, gapsB); k.rail(-11, V0, -11, V1, y); k.rail(11, V0, 11, V1, y);
    }
    if (i === TOP) for (let d = 3; d < 15; d += 3.2) for (let u = -9.6; u < 10; u += 3.2) if (Math.abs(u) > 1.5) k.dining(u, y, d, hex(0xe9e2d4), hex([0xc8623a, 0x2f7a6a, 0xd9a441][Math.abs(Math.round(u + d)) % 3]));
    if (i === 0) {
      for (const u of [-8, 8]) { k.box(u - 1.4, u + 1.4, y, y + 0.5, 8.6, 11.4, st.wood); k.plant(u, y + 0.1, 10, 3.2); k.sofa(u, y, 7.8, 2, st.seat); }
      k.sub(0, 13.5, 0).box(-0.9, 0.9, y, y + 1.7, -0.1, 0.1, PALETTE.DARK); k.sub(0, 13.5, 0).text('WELCOME', -0.8, 0.8, y + 1.2, y + 1.55, -0.12, '#ffe9b8');
      o.floors.slice(1).map((t, n) => `${n + 1}  ${t}`).forEach((t, n) => k.sub(0, 13.5, 0).text(t, -0.8, 0.8, y + 0.85 - n * 0.27, y + 1.07 - n * 0.27, -0.12));
    }
    for (const [u, d, a, b] of [[13.6, 14, 13.8, 34], [-13.4, 30, -13.7, 8], [4, 33.6 - (i % 2) * 2, 12.5, 32], [-3, 4.6 + i, 8, 5]]) if (i !== TOP || d > 18) k.person(u, y, d, 0, 1, [a, b]);
    k.person(9.5, y, V0 - 0.7, 0, 1); k.person(8.6, y, V0 - 0.7, 0.2, 1);
  });
  k.floor(R[0], R[1], R[2], R[3], Y[TOP] + 5.8, st.wall, { holes: [lift], tile: 0 });
  k.deco(-10, 10, Y[TOP] + 5.32, Y[TOP] + 5.38, V0 + 0.5, V1 - 0.5, hex(0xdff0ff), 1.5); // skylight
  escalators(k, -5, V0, 0, Y[0], Y[1]); escalators(k, 5, V1, 2, Y[1], Y[2]); if (N > 3) escalators(k, -5, V0, 0, Y[2], Y[3]);
  k.sub(...L).lift([...o.floors.map((n, i) => ({ y: Y[i], name: i ? `Level ${i} · ${n}` : n })), ...(o.roof ? [{ y: o.roof[0], name: o.roof[1] }] : [])], { glass: true, heights: [...Y.map((_, i) => (i === TOP ? 5.4 : H)), ...(o.roof ? [3.2] : [])] });
  if (o.roof) k.sub(...L).roofHut(o.roof[0]);
}

interface Tower { sign: string; style: keyof typeof STYLE; lobby: Rect; lobbyH?: number; dep?: number; into?: number; canopy?: boolean; back?: number; doorH?: number; doorW?: number; lift: [number, number]; up?: Level[]; roof?: number; mezzanine?: boolean }
/** a hotel or tower: lobby, escalators to a restaurant, a lift to the floors above and the roof */
function tower(k: Kit, t: Tower) {
  const st = STYLE[t.style], h = t.lobbyH ?? 4.6, y1 = F0 + h + 0.4, w = t.doorW ?? 5, [u0, , d0, d1] = t.lobby;
  const lift = at(LIFT, ...t.lift), stops: Stop[] = [{ y: F0, name: 'Lobby' }], heights = [h];
  k.entrance(t.sign, w, t.doorH ?? 3.2, t.dep ?? 1.2, F0, { canopy: t.canopy, back: t.back, into: t.into ?? d0 });
  let hole: Rect | null = null;
  if (t.mezzanine) {
    // along the wall on the left of the way in
    const run = (y1 - F0) * 1.732;
    hole = escalators(k, u0 + 2.6, d0 + 3, 0, F0, y1);
    if (d0 + 3 + run > d1 - 2) throw new Error(`${t.sign}: no room for the escalators`);
  }
  storey(k, { name: 'Lobby', y: F0, h, r: t.lobby, kind: 'lobby', glass: 'f', door: w, doorH: t.doorH ?? 3.2, keep: hole ? [[hole[0] - 0.3, hole[1] + 0.3, hole[2] - 2.4, hole[3]]] : [], open: !!hole }, [lift], st);
  if (hole) {
    storey(k, { name: 'Restaurant', y: y1, h: 3.8, r: t.lobby, kind: 'dining', glass: 'f', holes: [hole] }, [lift], st);
    railing(k, hole, y1, 'b');
    stops.push({ y: y1, name: 'Restaurant' }); heights.push(3.8);
  }
  for (const l of t.up ?? []) { storey(k, l, [lift], st); stops.push({ y: l.y, name: l.name }); heights.push(l.h); }
  if (t.roof) { stops.push({ y: t.roof, name: 'Roof' }); heights.push(3.2); const hut = k.sub(...t.lift); hut.roofHut(t.roof); if ((t.up ?? []).some((l) => t.lift[1] - l.r[2] < 9)) hut.rail(-3.9, -4.6, 3.9, -4.6, t.roof); }
  k.sub(...t.lift).lift(stops, { heights, wall: st.accent.clone().lerp(PALETTE.WHITE, 0.35) });
}

/** the Lotus Tower: a round hall in the podium, and two round floors up in the bud */
function lotus(k: Kit) {
  const st = STYLE.lotus, C = 34.4, stops: Stop[] = [], heights: number[] = [], lift = at(LIFT, 0, C - 6);
  const disc = (name: string, y: number, h: number, r: number, kind: Kind, door = 0) => {
    // strips of floor cut to the circle
    const N = Math.round(r * 1.2), step = (2 * r) / N;
    for (let y_ = 0; y_ < 2; y_++) for (let i = 0; i < N; i++) {
      const a = -r + i * step, half = Math.sqrt(Math.max(0, r * r - (a + step / 2) ** 2));
      if (half > 0.6) k.floor(a, a + step, C - half, C + half, y_ ? y + h + 0.4 : y, y_ ? st.wall : st.stone, { holes: [lift], tile: y_ ? 0 : 1.2 });
    }
    k.room(-r, r, y - 0.6, y + h + 0.35, C - r, C + r);
    k.b.space.round.push({ u: k.map(0, C)[0], d: k.map(0, C)[1], r: r - 0.3, y0: y - 0.6, y1: y + h + 0.5 });
    for (const q of [0.35, 0.75]) for (let i = 0; i < (q < 0.5 ? 6 : 14); i++) { const a = (i / (q < 0.5 ? 6 : 14)) * Math.PI * 2, u = Math.sin(a) * r * q, d = C + Math.cos(a) * r * q; k.ceilingLights(u - 0.5, u + 0.5, d - 0.5, d + 0.5, y + h, y, 9, 0.6); }
    // glass all the way round, with posts and a rail to lean on
    const P = 40, p = (i: number, q: number): [number, number] => [Math.sin(((i + 0.5) / P) * Math.PI * 2) * q, C - Math.cos(((i + 0.5) / P) * Math.PI * 2) * q];
    for (let i = 0; i < P; i++) {
      const [a, b] = p(i, r - 0.15), [c, e] = p(i + 1, r - 0.15);
      if (door && b < C && Math.abs((a + c) / 2) < door / 2 + 0.6) continue;
      k.pane(a, c, y, y + h, b, e); k.deco(a - 0.07, a + 0.07, y, y + h, b - 0.07, b + 0.07, PALETTE.DARK);
    }
    const keep: Rect[] = [[lift[0] - 0.5, lift[1] + 0.5, lift[2] - 3, lift[3] + 0.4], [-3.2, 3.2, C - r, C - 9]];
    const q = r * 0.7; // furniture in the square that fits the circle
    furnish(k, { name, y, h, r: [-q, q, C - q, C + q], kind }, keep, st);
    stops.push({ y, name }); heights.push(h);
  };
  k.entrance('LOTUS TOWER', 6, 3.9, 1.6, F0, { canopy: false, into: 1.4, apron: 2.6, frame: hex(0xdedbd6) });
  k.text('LOTUS TOWER', -4, 4, 5.14, 6.2, -7.9, '#ffe3f4', '#4a2147');
  disc('Ground hall', F0, 5.8, 33.6, 'gallery', 6);
  k.chandelier(0, F0 + 5.8, C - 22, 2.2, 1.4);
  disc('Sky restaurant', 226, 4.4, 15.6, 'dining');
  disc('Observation deck', 236, 5, 17.2, 'bare');
  for (let i = 0; i < 10; i++) { const a = ((i + 0.5) / 10) * Math.PI * 2, u = Math.sin(a) * 15.4, d = C + Math.cos(a) * 15.4; k.box(u - 0.1, u + 0.1, 236, 237.15, d - 0.1, d + 0.1, PALETTE.METAL, { sub: 6 }); k.deco(u - 0.16, u + 0.16, 237.15, 237.42, d - 0.16, d + 0.16, PALETTE.DARK); }
  for (const s of [-1, 1]) { k.sofa(s * 6, 236, C - 1.5, s < 0 ? 1 : 3, st.seat, 3); k.plant(s * 6, 236, C + 2.4, 2); k.person(s * 4 + 1, 236, C - 14.4, 0, -1); k.person(s * 13.6, 236, C + 5, s, 0); }
  k.sub(0, C - 6).lift(stops, { heights, wall: hex(0x8a5a7c) });
}

/** the Town Hall: one tall hall behind the porch, with the mayor's desk at the far end */
function townHall(k: Kit) {
  const st = STYLE.colonial, H = 7, D = 20;
  k.entrance('COLOMBO TOWN HALL', 5, 4, 1.4, F0, { canopy: false, frame: hex(0xe9e6dd) });
  k.text('COLOMBO MUNICIPAL COUNCIL', -4.6, 4.6, F0 + 4.7, F0 + 5.5, -0.5, '#f6ecd2', '#5a3a22');
  storey(k, { name: 'Hall', y: F0, h: H, r: [-11, 11, 0.35, D], kind: 'lobby', door: 5, doorH: 4, keep: [[-4.6, 4.6, 9.6, D]] }, [], st);
  // a red carpet to the desk, and the desk itself
  k.deco(-1.3, 1.3, F0 + 0.004, F0 + 0.018, 1.2, 14.2, hex(0x8a2430));
  k.box(-1.7, 1.7, F0, F0 + 0.78, 15.2, 16.1, st.wood); k.deco(-1.78, 1.78, F0 + 0.78, F0 + 0.84, 15.1, 16.2, hex(0x3f2616));
  k.deco(0.9, 1.3, F0 + 0.84, F0 + 0.9, 15.4, 15.8, hex(0xf3eee2)); k.deco(-1.3, -0.8, F0 + 0.84, F0 + 0.96, 15.4, 15.8, hex(0x7a2430));
  k.deco(-0.45, 0.45, F0 + 0.4, F0 + 1.5, 17.1, 17.25, hex(0x6b3a24)); k.box(-0.45, 0.45, F0 + 0.4, F0 + 0.5, 16.6, 17.2, hex(0x6b3a24));
  k.text('COLOMBO MUNICIPAL COUNCIL', -4.2, 4.2, F0 + 4.3, F0 + 5, D - 0.05, '#ffe9b8', '#5a3a22');
  for (const s of [-1, 1]) { k.painting(s * 3, F0 + 2.4, D - 0.04, 1.5, 2, s + 4); k.plant(s * 4, F0, 16.4, 2.1); }
  k.person(0, F0, 13.6, 0, -1, undefined, 'mayor');
  k.person(-6.4, F0, 12, 1, 0.4); k.person(6, F0, 5, -0.3, -1, [6, 15]);
}

/** ITC Ratnadipa: lobby in the hotel tower, and the bridge in the sky to the residences */
function itc(k: Kit) {
  // the plan is square with the bridge, which runs towards low u along d = 31.8 from u = -18 to -73
  const st = STYLE.gold, LU = -2, LD = 31.8, lift = at(LIFT, LU, LD), Y = 95.35, ROOF = 135.6, A = LD - 4.1, B = LD + 4.1;
  k.entrance('ITC RATNADIPA', 5, 3.6, 1.4, F0, { into: 8 });
  storey(k, { name: 'Lobby', y: F0, h: 7, r: [-8.5, 6, 8, LD + 1.4], kind: 'lobby', glass: 'f', door: 5, doorH: 3.6 }, [lift], st);
  storey(k, { name: 'Sky lounge', y: Y, h: 3.8, r: [-17, 5, LD - 7, LD + 6.6], kind: 'lounge', glass: 'fb', gap: [A, B, 2.1], keep: [[-17, -3, A, B]] }, [lift], st);
  // through the tower's outer wall, then the glass tube
  k.room(-22.4, -16.9, Y - 0.6, Y + 2.2, A, B); k.room(-71, -22.2, Y - 0.6, Y + 5, A - 0.6, B + 0.6);
  k.ceilingLights(-70, -23, LD - 0.6, LD + 0.6, Y + 4.7, Y, 5, 0.8, hex(0xffe6bd));
  k.floor(-71, -17, A, B, Y, hex(0xc9b28e), { tile: 0.6, thick: 0.2 });
  k.box(-22.3, -17, Y + 2.02, Y + 2.8, A, B, st.wall); for (const d of [A, B - 0.12]) k.box(-22.3, -17, Y, Y + 2.1, d, d + 0.12, st.wall);
  k.sub(-22.35, LD, 3).mask(-5.6, 5.6, Y - 0.05, Y + 5.4, 0, 0.6);
  for (const [d, r] of [[A, 2], [B, 0]] as const) {
    const s = k.sub(-46.6, d, r);
    s.pane(-24.3, 24.3, Y, Y + 3.6, 0, 0); s.col(-24.3, 24.3, Y - 0.2, Y + 5, -0.05, 0.4); s.deco(-24.3, 24.3, Y + 1, Y + 1.07, -0.2, -0.12, PALETTE.METAL);
    for (let u = -24; u <= 24; u += 4) s.deco(u - 0.06, u + 0.06, Y, Y + 4.4, -0.02, 0.1, PALETTE.DARK);
  }
  k.deco(-71, -22.4, Y + 4.8, Y + 4.9, LD - 0.9, LD + 0.9, st.wood);
  k.box(-71.2, -71, Y, Y + 5, A - 1, B + 1, st.wall); k.sub(-70.98, LD, 1).painting(0, Y + 1.8, 0, 3.4, 1.8, 5);
  for (const u of [-34, -46, -58]) { k.sofa(u, Y, B - 0.7, 0, st.seat); k.plant(u + 2.2, Y, B - 0.5, 1.6); }
  k.person(-40, Y, A + 0.7, 0, -1); k.person(-41, Y, A + 0.7, 0, -1); k.person(-28, Y, LD - 1, -1, 0, [-66, LD - 1]);
  k.sub(LU, LD).lift([{ y: F0, name: 'Lobby' }, { y: Y, name: 'Sky bridge' }, { y: ROOF, name: 'Roof · Helipad' }], { heights: [7, 3.8, 3.2], wall: hex(0xb08a55) });
  k.sub(LU, LD).roofHut(ROOF);
}

// ---------- finding the front door ----------

const insideRing = (x: number, z: number, p: Flat) => {
  let r = false;
  for (let i = 0, n = p.length / 2, j = n - 1; i < n; j = i++) {
    const a = p[i * 2], b = p[i * 2 + 1], c = p[j * 2], e = p[j * 2 + 1];
    if (b > z !== e > z && x < ((c - a) * (z - b)) / (e - b) + a) r = !r;
  }
  return r;
};

/** the best wall of an outline for a front door: near a street, clear outside, and with room for the lobby inside */
function frontDoor(p: Flat, w: number, deep: number, roads: Flat[], collision: Collision, want?: [number, number]): Frame | null {
  let best: Frame | null = null, score = Infinity, area = 0;
  const n = p.length / 2;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; area += p[i * 2] * p[j * 2 + 1] - p[j * 2] * p[i * 2 + 1]; }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, ax = p[i * 2], az = p[i * 2 + 1], ex = p[j * 2] - ax, ez = p[j * 2 + 1] - az, L = Math.hypot(ex, ez);
    if (L < 9) continue;
    const s = Math.sign(area), dx = (-ez / L) * s, dz = (ex / L) * s; // inwards
    for (let t = 4; t <= L - 4; t += 2) {
      const ox = ax + (ex * t) / L, oz = az + (ez * t) / L, f = frame(ox, oz, dz, -dx, dx, dz);
      const X = (u: number, d: number) => ox + f.ux * u + dx * d, Z = (u: number, d: number) => oz + f.uz * u + dz * d;
      let ok = true;
      for (let u = -w / 2 - 0.5; ok && u <= w / 2 + 0.6; u += w / 8) for (let d = 0.8; d <= deep + 0.5; d += deep / 6) if (!insideRing(X(u, d), Z(u, d), p)) { ok = false; break; }
      for (let d = 1.5; ok && d <= 9; d += 1.5) for (const u of [-3, 0, 3]) if (collision.pointBlocked(X(u, -d), 0.5, Z(u, -d))) { ok = false; break; }
      if (!ok) continue;
      let q = 1e9;
      const x = X(0, -5), z = Z(0, -5);
      if (!want) for (const r of roads) for (let k = 0; k + 3 < r.length; k += 2) {
        // too far off to be the nearest
        if (Math.min(r[k], r[k + 2]) - x > q || x - Math.max(r[k], r[k + 2]) > q || Math.min(r[k + 1], r[k + 3]) - z > q || z - Math.max(r[k + 1], r[k + 3]) > q) continue;
        const vx = r[k + 2] - r[k], vz = r[k + 3] - r[k + 1], m = Math.max(0, Math.min(1, ((x - r[k]) * vx + (z - r[k + 1]) * vz) / (vx * vx + vz * vz || 1)));
        q = Math.min(q, Math.hypot(x - r[k] - vx * m, z - r[k + 1] - vz * m));
      }
      if (want) q = Math.hypot(x - want[0], z - want[1]);
      q += Math.abs(t - L / 2) * 0.15;
      if (q < score) { score = q; best = f; }
    }
  }
  return best;
}

/** Call before the buildings are built: hotels get hotel fronts, without shops or a verandah across the door. */
export function prepareHotels(city: CityData) {
  const S = (n: string) => BUILDING_STYLES.indexOf(n as (typeof BUILDING_STYLES)[number]);
  const set = (n: string, s: string) => { const b = city.buildings.find((q) => q.n === n); if (b) { b.s = S(s); b.hotel = true; } };
  set('Hilton Colombo', 'glass'); set('Cinnamon Grand Colombo', 'plain'); set('Grand Oriental Hotel', 'colonial');
  const gf = city.landmarks.find((l) => l.id === 'gallefacehotel');
  if (gf) for (const b of city.buildings) if (!b.n && b.h > 7 && Math.hypot(b.p[0] - gf.x, b.p[1] - gf.z) < 75) { b.s = S('colonial'); b.hotel = true; }
}

/** somebody indoors. hold: stopped to talk to the player, lag: how long they have stood talking in all */
interface Guest { p: Interior['people'][number]; b: Interior; ph: number; k: number; look: Look; hold: boolean; lag: number; h: number }

/** the two everybody comes to talk to */
const ON_BACK = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2), CHEST = 1.25;
const leads = (w: Guest) => w.p.who === 'mayor' || w.p.who === 'amma' || w.p.who === 'grace';

export interface Doorway { name: string; x: number; z: number; facing: number }

const NEAR = 260;
export class Interiors {
  group = new THREE.Group();
  readonly doorways: Doorway[] = [];
  private list: { b: Interior; near: boolean }[] = [];
  private crowd: {
    bodies: { mesh: THREE.InstancedMesh; at: Record<'anim' | 'opt' | 'ca' | 'cb' | 'acc', THREE.InstancedBufferAttribute> }[];
    who: Guest[];
    spots: THREE.InstancedMesh; /** how many there is room for */ room: number; look: Record<'opt' | 'ca' | 'cb' | 'acc', Float32Array>;
  } | null = null;
  private m4 = new THREE.Matrix4();
  private quat = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  /** the building whose turn it is to be drawn once, out of sight or not (-1: none) */
  private warm = -1;
  private t = 0;
  /** the lift the player is standing in, and the one whose closed doors they are standing at */
  inLift: Lift | null = null;
  atLift: { lift: Lift; stop: number } | null = null;
  inside: string | null = null;
  /** the camera's exposure, set by the game every frame */
  exposure = 1;
  private roofY = 1e4;
  onArrive = () => {};

  /** the ones still to be built, and the lights of the next one if they are gathered already */
  private rest: Plan[] = [];
  private lamps: { p: Plan; lights: Interior['lights']; solids: Interior['solids'] } | null = null;

  /** on a phone: every one of them, there or not (null: they are all built and stay) */
  private spots: (Spot & { p: Plan })[] | null = null;
  /** the looks of the people in the ones that are gone, for when they are back */
  private faces = new Map<string, Look[]>();
  private from = { x: 0, z: 0 };
  private stepT = 0;
  private sampled = false;

  /** Only what is near `at` is built now. Call `more` until it says no for the others; whoever comes near one before that gets it at once.
   * few: only those near him are kept (phones) */
  constructor(city: CityData, private collision: Collision, at: THREE.Vector3, few = PHONE) {
    if (few) this.spots = [];
    this.group.name = 'interiors';
    for (const p of this.plans(city, collision)) {
      this.doorways.push({ name: p.name, x: p.f.ox - p.f.dx * 6, z: p.f.oz - p.f.dz * 6, facing: Math.atan2(p.f.dx, p.f.dz) });
      this.note(p);
      if (Math.hypot(p.f.ox - at.x, p.f.oz - at.z) < NEAR) this.furnish(p); else this.rest.push(p);
    }
    this.people();
  }

  private note(p: Plan) { this.spots?.push({ name: p.name, x: p.f.ox, z: p.f.oz, built: false, keep: p.name === HOME_NAME, p }); }
  private gather(p: Plan) {
    const first = new Interior(p.name, p.f, true);
    first.fine = !!p.fine;
    p.draw(first.kit());
    const spot = this.spots?.find((s) => s.p === p);
    if (spot && !spot.reach) { first.space.finish(); spot.reach = first.space.centre; }
    return (this.lamps = { p, lights: first.lights, solids: first.solids });
  }
  private furnish(p: Plan) {
    const b = new Interior(p.name, p.f);
    const seen = this.lamps?.p === p ? this.lamps : this.gather(p);
    b.lights = seen.lights; b.solids = seen.solids; b.fine = !!p.fine; b.known = true;
    this.lamps = null;
    p.draw(b.kit());
    finishFittings(b);
    b.build();
    this.collision.spaces.push(b.space);
    this.group.add(stillWhenHidden(b.group));
    this.list.push({ b, near: true });
    const spot = this.spots?.find((s) => s.p === p);
    if (spot) spot.built = true;
  }

  // ---- phones: only the ones near him
  /** has whatever stands at (x, z) there before he is put down in it */
  ensure(x: number, z: number) { if (this.spots) this.build(urgent(this.spots, [{ x, z }])); }
  private build(l: { p: Plan }[]) {
    if (!l.length) return;
    this.rest = this.rest.filter((q) => !l.some((s) => s.p === q));
    for (const s of l) this.furnish(s.p);
    this.people();
  }
  private drop(s: Spot & { p: Plan }) {
    s.built = false;
    const l = this.crowd?.who.filter((w) => w.b.space.name === s.name && w.b.space.f === s.p.f);
    if (l?.length) this.faces.set(s.name, l.map((w) => w.look));
    this.let(s.name);
    this.rest.push(s.p);
    this.people();
  }
  /** one small step at a time, so that nothing is felt of it */
  private keepNear(dt: number, p: THREE.Vector3, c: THREE.Vector3, indoors: boolean) {
    const list = this.spots!, at = [p, c], moved = Math.hypot(p.x - this.from.x, p.z - this.from.z);
    this.from.x = p.x; this.from.z = p.z;
    // (in the air, say; a jump across the city isn't speed)
    const fast = moved < 60 && moved / Math.max(dt, 1e-3) > 45;
    if (!fast) this.build(urgent(list, at));
    if ((this.stepT -= dt) > 0) return;
    this.stepT = 0.15;
    if (this.warm >= 0) return;
    const old = gone(list, at, indoors || !!this.crowd?.who.some((w) => w.hold));
    if (old) return this.drop(old);
    const n = next(list, at, fast);
    if (!n) return;
    if (this.lamps?.p !== n.p) { this.gather(n.p); return; }
    this.build([n]);
    // drawn once while it is still out of sight
    this.warm = this.list.length - 1;
  }
  /** one of each kind of surface, never shown: it has their shaders worked out before the first of them is needed, and keeps them */
  private sample() {
    const b = new Interior('sample', this.spots![0].p.f), k = b.kit();
    b.known = true;
    k.entrance('A', 3, 3, 1, F0); k.sub(0, 8).lift([{ y: F0, name: 'A' }, { y: 5, name: 'B' }], {}); k.sub(6, 8).lift([{ y: F0, name: 'A' }, { y: 5, name: 'B' }], { glass: true }); k.sub(-6, 8).escalator(F0, 5, true);
    k.pane(-1, 1, F0, 3, 4, 0); k.text('A', 0, 1, 1, 2, 1, '#ffffff');
    b.build();
    b.group.visible = false;
    this.group.add(stillWhenHidden(b.group));
  }
  private moreNear(): boolean {
    const home = this.spots!.find((s) => s.keep && !s.built);
    if (home) { if (this.lamps?.p !== home.p) this.gather(home.p); else this.build([home]); return true; }
    // how far the others reach
    const s = this.spots!.find((q) => !q.reach);
    if (s) { this.gather(s.p); return true; }
    if (!this.sampled) { this.sampled = true; this.sample(); }
    return false;
  }
  /** one that can be walked into from now on, and one that can't any more */
  add(p: Plan) {
    this.doorways.push({ name: p.name, x: p.f.ox - p.f.dx * 6, z: p.f.oz - p.f.dz * 6, facing: Math.atan2(p.f.dx, p.f.dz) });
    this.rest.push(p);
    this.note(p);
  }
  remove(name: string) {
    if (this.spots) this.spots = this.spots.filter((s) => s.name !== name);
    this.faces.delete(name);
    this.rest = this.rest.filter((p) => p.name !== name);
    if (this.lamps?.p.name === name) this.lamps = null;
    const i = this.doorways.findIndex((d) => d.name === name); if (i >= 0) this.doorways.splice(i, 1);
    this.let(name);
  }
  private let(name: string) {
    this.collision.spaces = this.collision.spaces.filter((s) => s.name !== name);
    this.list = this.list.filter(({ b }) => {
      if (b.space.name !== name) return true;
      this.group.remove(b.group);
      // (the materials aren't told: their shaders would go with the last of them)
      b.group.traverse((o) => {
        const m = o as THREE.InstancedMesh;
        if (!m.isMesh) return;
        m.geometry.dispose();
        if (m.isInstancedMesh) m.dispose();
        for (const q of [m.material].flat() as THREE.MeshBasicMaterial[]) { q.map?.dispose(); const i = indoor.mats.indexOf(q); if (i >= 0) indoor.mats.splice(i, 1); }
      });
      return false;
    });
  }
  /** a little more of the rest: true while there is any left */
  more(): boolean {
    if (this.spots) return this.moreNear();
    const p = this.rest[0];
    if (!p) return false;
    if (this.lamps?.p !== p) { this.gather(p); return true; }
    this.rest.shift();
    this.furnish(p);
    if (!this.rest.length) this.people();
    return this.rest.length > 0;
  }

  private plans(city: CityData, collision: Collision): Plan[] {
    const out: Plan[] = [], find = (n: string) => city.buildings.find((b) => b.n === n && b.p.length);
    const street = city.roads.filter((r) => !['footway', 'path', 'steps', 'pedestrian'].includes(ROAD_TYPES[r.t]));
    const roadsBy = (x: number, z: number) => street.filter((r) => r.p.some((v, i) => i % 2 === 0 && Math.abs(v - x) < 160 && Math.abs(r.p[i + 1] - z) < 160)).map((r) => r.p);
    const add = (name: string, f: Frame, draw: (k: Kit) => void) => out.push({ name, f, draw });
    /** frame at a point, looking in along (dx, dz) */
    const face = (x: number, z: number, dx: number, dz: number) => { const l = Math.hypot(dx, dz); return frame(x, z, dz / l, -dx / l, dx / l, dz / l); };

    if (find('One Galle Face')) {
      // the long front towards Galle Face Green
      add('One Galle Face', face(177.4, 796, 0.951, -0.31), (k) => mall(k, { name: 'ONE GALLE FACE', style: 'gold', floors: ['Ground floor', 'Fashion', 'Books and gifts', 'Food court'], roof: [28, 'Roof · Helipad'] }));
      if (find('Shangri-La Hotel Colombo')) add('Shangri-La Hotel', face(142.2, 696, 0.9622, -0.2722), (k) => {
        // the tower stands 18 m behind the front; the lift comes up just inside it
        const FRONT = 19.4;
        tower(k, { sign: 'SHANGRI-LA', style: 'gold', lobby: [-13, 13, 0.35, 27], lift: [6, 25.6], mezzanine: true, lobbyH: 5.2, roof: 134,
          up: [{ name: 'Suite', y: 74, h: 3.2, r: [-4, 9, FRONT, 27], kind: 'suite', glass: 'f' }, { name: 'Sky bar', y: 117, h: 3.8, r: [-15, 12, FRONT, FRONT + 15], kind: 'lounge', glass: 'f' }] });
      });
    }
    if (hasMajestic()) {
      const m = MAJESTIC;
      add('Majestic City', face(px(m, MAJESTIC_DOOR, 0), pz(m, MAJESTIC_DOOR, 0), -m.dx, -m.dz), (k) => mall(k, { name: 'MAJESTIC CITY', style: 'dark', floors: ['Ground floor', 'Fashion', 'Food court'], canopy: false }));
    }
    if (hasHavelock()) {
      const m = HAVELOCK;
      add('Havelock City Mall', face(m.ox, m.oz, -m.dx, -m.dz), (k) => mall(k, { name: 'HAVELOCK CITY MALL', style: 'sea', floors: ['Ground floor', 'Fashion', 'Home and books', 'Food court'], roof: [HAVELOCK_H, 'Roof garden'] }));
    }
    if (find('Altair Building')) {
      // under the straight tower, from the road on its north side; the plan follows the tower's own axes
      const u = (a: number, d: number) => [1267.6 + 0.9305 * a + 0.3664 * d, 1789.7 - 0.3664 * a + 0.9305 * d];
      const [x, z] = u(84, -54.2);
      add('Altair', face(x, z, 0.3664, 0.9305), (k) => tower(k, { sign: 'ALTAIR', style: 'sea', lobby: [-13, 13, 3.3, 24], back: 0.8, dep: 1.7, lift: [-8, 22.6], mezzanine: true, lobbyH: 5.2, roof: 236,
        up: [{ name: 'Apartment 30', y: 122, h: 3.1, r: [-12, 3, 8.7, 24], kind: 'suite', glass: 'f' }, { name: 'Sky club', y: 228, h: 4, r: [-15.4, 15.4, 8.7, 33.7], kind: 'lounge', glass: 'flrb' }] }));
    }
    const cl = find('Cinnamon Life at City of Dreams');
    if (cl) {
      // u of the model runs south along the eastern edge: 86 m down, facing west
      const X = 592.8 + 0.2247 * 86, Z = 963.8 + 0.9744 * 86;
      add('Cinnamon Life', face(X, Z, -0.9744, 0.2247), (k) => tower(k, { sign: 'CINNAMON LIFE', style: 'sea', lobby: [-16, 16, 0.35, 30], lift: [-6, 28.4], mezzanine: true, lobbyH: 5.6, roof: 140,
        up: [{ name: 'Suite', y: 66, h: 3.2, r: [-12, 4, 18.6, 30], kind: 'suite', glass: 'f' }, { name: 'Sky lounge', y: 112, h: 4, r: [-20, 10, 18.5, 47.4], kind: 'lounge', glass: 'fb' }] }));
    }
    if (city.buildings.some((b) => b.model && /^sapphire residenc/i.test(b.n ?? ''))) {
      add('ITC Ratnadipa', face(257.3, 1033, 0.9662, -0.2577), itc);
    }
    const lt = city.landmarks.find((l) => l.id === 'lotus');
    if (lt) {
      const a = Math.atan2(-73, -145);
      add('Lotus Tower', face(lt.x + Math.cos(a) * 34.4, lt.z + Math.sin(a) * 34.4, -Math.cos(a), -Math.sin(a)), lotus);
    }

    out.push(...airportPlans(), ...venuePlans(), ...hallPlans(), ...(EXTRA?.plans() ?? []));
    if (find('Town Hall, Colombo')) add('Colombo Town Hall', TOWN_HALL, townHall);
    if (city.home) out.push({ name: HOME_NAME, f: HOME, draw: homeRooms, fine: true });

    // the other big hotels: their outlines come from the map, so the way in is worked out
    const hotels: [string, string, keyof typeof STYLE, boolean][] = [
      ['Hilton Colombo', 'HILTON COLOMBO', 'sea', true], ['Taj Samudra Hotel', 'TAJ SAMUDRA', 'gold', true], ['Cinnamon Grand Colombo', 'CINNAMON GRAND', 'dark', true],
      ['Cinnamon Lakeside Colombo', 'CINNAMON LAKESIDE', 'sea', true], ['Galadari Hotel', 'GALADARI HOTEL', 'gold', true], ['Mövenpick Hotel Colombo', 'MÖVENPICK', 'dark', true], ['Grand Oriental Hotel', 'GRAND ORIENTAL HOTEL', 'colonial', false],
    ];
    const plan = (name: string, sign: string, style: keyof typeof STYLE, p: Flat, h: number, roofed: boolean, want?: [number, number]) => {
      for (const [w, deep] of [[24, 20], [20, 17], [16, 17], [15, 15.5]]) {
        const f = frontDoor(p, w, deep, roadsBy(p[0], p[1]), collision, want);
        if (!f) continue;
        const r: Rect = [-w / 2, w / 2, 0.35, deep], up: Level[] = [];
        if (h > 32) up.push({ name: 'Suite', y: Math.round(h * 0.5), h: 3.2, r: [-w / 2, w / 2 - 3, 0.35, deep], kind: 'suite', glass: 'f' });
        if (h > 24) up.push({ name: 'Sky lounge', y: h - 5.6, h: 4, r, kind: 'lounge', glass: 'f' });
        add(name, f, (k) => tower(k, { sign, style, lobby: r, lift: [w / 2 - 6, deep - 1.4], mezzanine: h > 10.4, lobbyH: 4.6, dep: 1.4, up, roof: roofed ? h : undefined }));
        return true;
      }
      console.warn(`${name}: no wall wide enough for a front door`);
      return false;
    };
    for (const [n, sign, style, roofed] of hotels) { const b = find(n); if (b) plan(n.replace(/ Hotel$| Colombo$/, ''), sign, style, b.p, b.h, roofed, n === 'Hilton Colombo' ? HILTON_DOOR : n === 'Galadari Hotel' ? GALADARI_DOOR : undefined); }
    if (hasGalleFaceHotel()) {
      const H = HOTEL, D = HOTEL_DOOR;
      add('Galle Face Hotel', face(px(H, D.u, D.d), pz(H, D.u, D.d), -H.dx, -H.dz), (k) => tower(k, { sign: 'GALLE FACE HOTEL', style: 'colonial', lobby: [-7, 7, 0.35, 19.4], lift: [1, 18], mezzanine: true, lobbyH: 4.6, dep: 0.5, doorW: 3.2, doorH: 3.2, canopy: false,
        up: [{ name: 'Suite', y: 10.9, h: 3.2, r: [-7, 4, 0.35, 19.4], kind: 'suite', glass: 'f' }] }));
    }
    return out;
  }

  /** everyone indoors: guests, staff and shoppers, drawn as one mesh */
  private people() {
    const all = this.list.flatMap(({ b }) => b.people.map((p) => ({ p, b })));
    if (!all.length) { if (this.crowd) this.crowd.who = []; return; }
    // (built once more when there are more of them: whoever was there already stays as they are)
    const old = this.crowd, was = new Map(old?.who.map((w) => [w.p, w]));
    const clear = () => { if (old) for (const m of [...old.bodies.map((q) => q.mesh), old.spots]) { this.group.remove(m); m.geometry.dispose(); m.dispose(); } };
    let s = 7;
    const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const KINDS = [() => looks.officeMan(rand), () => looks.officeWoman(rand), () => looks.sareeLady(rand), () => looks.casualMan(rand), () => looks.dressLady(rand), () => looks.tourist(rand, rand() < 0.5), () => soloLook(rand)];
    const palTex = this.palette, pal = palTex.image.data as Float32Array, idx = new Map<number, number>(), c = new THREE.Color();
    const ci = (h: number) => { let i = idx.get(h); if (i === undefined) { i = idx.size % 256; idx.set(h, i); c.setHex(h); pal.set([c.r, c.g, c.b, 1], i * 4); } return i; };
    const worn = { lower: new Set<number>(), top: new Set<number>(), hair: new Set<number>(), head: new Set<number>(), acc: 0 };
    const N = all.length, opt = new Float32Array(N * 4), ca = new Float32Array(N * 4), cb = new Float32Array(N * 4), acc = new Float32Array(N);
    // a dozen outfits are enough for a crowd that is never all in one place
    const closet = Array.from({ length: 21 }, (_, i) => { const l = KINDS[i % KINDS.length](); dress(rand, l, false); l.acc &= ~16; return l; });
    const STAFF: Record<string, Look[]> = { police: [looks.officer(rand), looks.officer(rand, true)], doctor: [looks.medical(rand), looks.medical(rand)], nurse: [looks.medical(rand, true), looks.medical(rand, true)], faithful: [faithful(rand), faithful(rand)] };
    const put = (i: number, l: Look) => { opt.set([l.lower, l.top, l.hair, l.head], i * 4); ca.set([ci(l.skin), ci(l.topC), ci(l.lowerC), ci(l.hairC)], i * 4); cb.set([ci(l.accent), ci(l.shoe), l.fem, l.stoop], i * 4); acc[i] = l.acc; };
    for (const { look: l } of MAYOR_OUTFITS) { ci(l.topC); ci(l.lowerC); }
    for (const c of [AMMA.skin, AMMA.topC, AMMA.lowerC, AMMA.hairC, AMMA.accent, AMMA.shoe, GRACE.skin, GRACE.topC, GRACE.lowerC, GRACE.hairC, GRACE.accent, GRACE.shoe]) ci(c);
    const nth = new Map<Interior, number>();
    const who = all.map(({ p, b }, i) => {
      const j = nth.get(b) ?? 0; nth.set(b, j + 1);
      const l = was.get(p)?.look ?? this.faces.get(b.space.name)?.[j] ?? (p.who === 'mayor' ? MAYOR_OUTFITS[0].look : p.who === 'amma' ? AMMA : p.who === 'grace' ? GRACE : p.who && STAFF[p.who] ? STAFF[p.who][i % 2] : closet[(i * 5 + 3) % closet.length]);
      put(i, l);
      worn.lower.add(l.lower); worn.top.add(l.top); worn.hair.add(l.hair); worn.head.add(l.head); worn.acc |= l.acc;
      return was.get(p) ?? { p, b, ph: i * 1.7, k: l.height / 1.73, look: l, hold: false, lag: 0, h: p.turn };
    });
    // (staff wear what goes with the job)
    palTex.needsUpdate = true;
    const mat = (this.skin ??= addIndoorLight(personMaterial(palTex), indoor.always));
    this.wear = (n) => { this.worn = n; const i = all.findIndex(({ p }) => p.who === 'mayor'); if (i >= 0 && MAYOR_OUTFITS[n]) put(i, MAYOR_OUTFITS[n].look); };
    // on a phone people come and go with the buildings: bodies that everybody fits, with places to spare
    const room = this.spots ? Math.max(120, Math.ceil(N * 1.4)) : N;
    if (this.spots) for (const l of [...closet, ...Object.values(STAFF).flat(), ...MAYOR_OUTFITS.map((o) => o.look), AMMA, GRACE]) { worn.lower.add(l.lower); worn.top.add(l.top); worn.hair.add(l.hair); worn.head.add(l.head); worn.acc |= l.acc; }
    if (old && this.spots && old.room >= N) { this.crowd = { ...old, who, look: { opt, ca, cb, acc } }; this.wear(this.worn); return; }
    clear();
    // two bodies, a good one for whoever is close and a light one for the rest, and the best one for the mayor, or for Amma and Grace (two at most are ever in sight); only people who can be seen are in them
    const M = MAYOR_OUTFITS[0].look, hers = { lower: new Set<number>([M.lower, AMMA.lower, GRACE.lower]), top: new Set<number>([M.top, AMMA.top, GRACE.top]), hair: new Set<number>([M.hair, AMMA.hair, GRACE.hair]), head: new Set<number>([M.head, AMMA.head, GRACE.head]), acc: M.acc | AMMA.acc | GRACE.acc };
    const bodies = [1, 2, 0].map((level) => {
      const N = level ? room : 2;
      const geo = personGeometry(false, Math.min(level, DETAIL_LEVELS - 1), level ? worn : hers), dyn = (size: number) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(N * size), size); a.setUsage(THREE.DynamicDrawUsage); return a; };
      const at = { anim: dyn(4), opt: dyn(4), ca: dyn(4), cb: dyn(4), acc: dyn(1) };
      geo.setAttribute('aAnim', at.anim); geo.setAttribute('aOpt', at.opt); geo.setAttribute('aColA', at.ca); geo.setAttribute('aColB', at.cb); geo.setAttribute('aAcc', at.acc);
      const mesh = new THREE.InstancedMesh(geo, mat, N);
      mesh.frustumCulled = false; mesh.renderOrder = -20;
      this.group.add(mesh);
      return { mesh, at };
    });
    // a soft dark spot under everyone's feet; the last one is the player's
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const g2 = cv.getContext('2d')!, gr = g2.createRadialGradient(32, 32, 2, 32, 32, 32);
    gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(0.5, 'rgba(0,0,0,0.28)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g2.fillStyle = gr; g2.fillRect(0, 0, 64, 64);
    const spots = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false }), room + 1);
    spots.frustumCulled = false; spots.renderOrder = 1;
    this.crowd = { bodies, who, spots, room, look: { opt, ca, cb, acc } };
    this.wear(this.worn);
    this.group.add(spots);
  }

  circles(x: number, y: number, z: number) {
    const out: { x: number; z: number; r: number }[] = [];
    if (!this.inside || !this.crowd) return out;
    for (const w of this.crowd.who) { if (w.p.lie || w.p.away) continue; const q = this.where(w); if (Math.abs(q.y - y) < 1 && Math.hypot(q.x - x, q.z - z) < 3) out.push({ x: q.x, z: q.z, r: 0.28 }); }
    return out;
  }
  private q = { x: 0, y: 0, z: 0, h: 0, walk: 0 };
  private where(w: Guest) {
    const { p, b } = w, q = this.q;
    let u = p.u, d = p.d;
    q.h = p.turn; q.walk = 0; q.y = p.y;
    if (p.to) {
      // up and down between two spots, with a pause at each end
      const L = Math.hypot(p.to[0] - u, p.to[1] - d), T = L / (p.who === 'amma' ? 0.6 : 0.9), P = 4 + (w.ph % 4), c = (this.t - w.lag + w.ph * 9) % (2 * (T + P)), back = c > T + P, s = Math.min(1, (back ? c - T - P : c) / T), f = back ? 1 - s : s;
      const du = p.to[0] - u, dd = p.to[1] - d;
      u += du * f; d += dd * f;
      q.walk = s < 1 ? 1 : 0;
      q.h = Math.atan2(b.f.ux * du + b.f.dx * dd, b.f.uz * du + b.f.dz * dd) + (back ? Math.PI : 0);
    }
    q.x = b.space.x(u, d); q.z = b.space.z(u, d);
    if (w.hold) q.walk = 0;
    return q;
  }

  /** whoever is standing in front of the player, or -1 */
  nearTalk(x: number, y: number, z: number, facing: number): number {
    let best = -1, bs = Infinity;
    if (this.inside) this.crowd?.who.forEach((w, i) => {
      if (w.b.space.name !== this.inside || w.p.away) return;
      const q = this.where(w), dx = q.x - x, dz = q.z - z, d = Math.hypot(dx, dz);
      if (Math.abs(q.y - y) > 1 || d > (leads(w) ? 3 : 2.1)) return;
      const ahead = (dx * Math.sin(facing) + dz * Math.cos(facing)) / (d || 1);
      if (ahead < 0.1 && d > 0.9) return;
      const s = d - ahead - (leads(w) ? 5 : 0);
      if (s < bs) { bs = s; best = i; }
    });
    return best;
  }
  guest(i: number) { const w = this.crowd!.who[i], q = this.where(w); return { x: q.x, z: q.z, kind: w.look.kind, fem: w.look.fem > 0, who: leads(w) ? (w.p.who as 'mayor' | 'amma' | 'grace') : undefined }; }
  private worn = 0;
  private palette = new THREE.DataTexture(new Float32Array(256 * 4), 256, 1, THREE.RGBAFormat, THREE.FloatType);
  private skin: THREE.MeshStandardMaterial | null = null;
  /** change the mayor's saree */
  wear: (n: number) => void = (n) => { this.worn = n; };
  /** Amma on her feet, walking between the kitchen and the front room, or resting in her bed; undefined before the house is there */
  up: boolean | undefined;
  rise(up: boolean) {
    const w = this.crowd?.who.find((q) => q.p.who === 'amma');
    if (!w || up === this.up) return;
    this.up = up;
    Object.assign(w.p, up ? AMMA_WALK : AMMA_BED);
    w.h = w.p.turn;
    if (w.b.blanket) w.b.blanket.visible = !up;
  }
  /** Grace in the house, in the front room or the kitchen, and his cup, once it is on the table; null: she isn't there */
  grace(at: 'room' | 'kitchen' | null, cup = false) {
    const w = this.crowd?.who.find((q) => q.p.who === 'grace');
    if (this.cup) this.cup.visible = cup;
    if (!w || at === this.graceAt) return;
    this.graceAt = at;
    w.p.away = !at;
    if (at) { Object.assign(w.p, at === 'room' ? GRACE_ROOM : GRACE_KITCHEN); w.h = w.p.turn; }
    if (at && !this.cup) {
      const m = addIndoorLight(new THREE.MeshStandardMaterial({ color: 0xe9e4d8, roughness: 0.5 }), indoor.always);
      this.cup = new THREE.Group();
      const ear = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.007, 8, 16), m), mug = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.038, 0.1, 20), m), coffee = new THREE.Mesh(new THREE.CircleGeometry(0.039, 20).rotateX(-Math.PI / 2), addIndoorLight(new THREE.MeshStandardMaterial({ color: 0x2c1a10, roughness: 0.4 }), indoor.always));
      mug.position.y = 0.05; ear.position.set(0.05, 0.05, 0); coffee.position.y = 0.1015;
      this.cup.add(mug, ear, coffee);
      this.cup.position.set(w.b.space.x(CUP.u, CUP.d), CUP.y, w.b.space.z(CUP.u, CUP.d));
      this.group.add(this.cup);
    }
    if (this.cup) this.cup.visible = cup;
  }
  private graceAt: 'room' | 'kitchen' | null = null;
  private cup: THREE.Group | null = null;
  /** the number of somebody with a name, or -1 */
  find(who: 'amma' | 'grace') { return this.crowd?.who.findIndex((q) => q.p.who === who && !q.p.away) ?? -1; }
  setTalk(i: number, on: boolean) { this.crowd!.who[i].hold = on; }

  /** press a lift button: floor number in the lift, or call it to where you stand */
  press(i: number) { this.inLift?.go(i); }
  call() { if (this.atLift) { this.atLift.lift.go(this.atLift.stop); return true; } return false; }

  /** draws everything once, wherever it is, so that walking up to a door never stalls */
  warmUp() { this.warm = 0; }

  update(dt: number, player: { pos: THREE.Vector3; velY: number; onGround: boolean }, camera: THREE.Camera) {
    this.t += dt;
    // (everybody indoors in the first turn)
    const turn = this.warm, warm = turn === 0;
    if (turn >= 0) {
      const all = (n: number, on: boolean) => this.list[n]?.b.group.traverse((o) => { if ((o as THREE.Mesh).isMesh && !(o as THREE.InstancedMesh).isInstancedMesh) o.frustumCulled = on; });
      all(turn - 1, true); all(turn, false);
      this.warm = turn < this.list.length ? turn + 1 : -1;
    }
    indoor.expose(this.exposure);
    const indoors = !!this.inside;
    this.inLift = null; this.atLift = null; this.inside = null;
    const p = player.pos, c = camera.position;
    // here before its turn came
    if (this.spots) this.keepNear(dt, p, c, indoors);
    const early = this.spots ? [] : this.rest.filter((q) => Math.min(Math.hypot(q.f.ox - c.x, q.f.oz - c.z), Math.hypot(q.f.ox - p.x, q.f.oz - p.z)) < NEAR);
    if (early.length) { this.rest = this.rest.filter((q) => !early.includes(q)); for (const q of early) this.furnish(q); this.people(); }
    for (const it of this.list) {
      const { b } = it, m = b.space.centre;
      it.near = it === this.list[turn] || Math.hypot(c.x - m.x, c.z - m.z) < m.r + 70;
      b.group.visible = it.near;
      if (!it.near) continue;
      const u = b.space.u(p.x, p.z), d = b.space.d(p.x, p.z);
      for (const e of b.belts) { const f = (((this.t * e.t) % 1) + 1) % 1; e.mesh.position.copy(e.dir).multiplyScalar(f); }
      for (const m of b.movers) m(this.t);
      for (const o of b.doors) {
        const x = o.kit.P(o.u, o.y, o.d), dist = Math.hypot(p.x - b.f.ox - x[0], p.z - b.f.oz - x[2]);
        const want = dist < 4.5 && Math.abs(p.y + 1 - o.y) < 4 ? 1 : 0;
        o.open += THREE.MathUtils.clamp(want - o.open, -dt * 1.6, dt * 1.6);
        const s = o.open * o.open * (3 - 2 * o.open) * (o.w - 0.1);
        for (const [mesh, side] of [[o.l, -1], [o.r, 1]] as const) { const q = o.kit.P(o.u + side * (o.w / 2 + s), o.y, o.d); mesh.position.set(q[0], q[1], q[2]); }
      }
      const here = b.space.contains(p.x, p.y + 0.3, p.z);
      if (here) { this.inside = b.space.name; this.roofY = Math.max(...b.lifts.flatMap((l) => l.stops.filter((q) => /^Roof/.test(q.name)).map((q) => q.y - 0.5)), -1); if (this.roofY < 0) this.roofY = 1e4; }
      for (const l of b.lifts) {
        const was = l.at, moving = l.moving;
        const aboard = l.update(dt, { u, y: p.y, d });
        if (aboard && here) {
          this.inLift = l;
          if (l.speed > 0 || l.at !== was) { p.y = l.y; player.velY = 0; player.onGround = true; }
        } else if (here && !this.atLift) {
          const s = l.landingNear(u, p.y, d);
          if (s >= 0 && !l.isOpenAt(s) && !l.moving) this.atLift = { lift: l, stop: s };
        }
        if (moving && !l.moving) this.onArrive();
      }
      if (here && player.onGround) {
        const v = b.space.belt(p.x, p.z, p.y);
        if (v) { p.x += v[0] * dt; p.z += v[1] * dt; }
      }
    }
    indoor.player.value += ((this.inside && p.y < this.roofY ? 1 : 0) - indoor.player.value) * Math.min(1, dt * 6);
    const C = this.crowd;
    if (C) {
      const m = this.m4, q = this.quat, v = this.v, s = this.s, L = C.look, n = [0, 0, 0];
      let spots = 0;
      for (let i = 0; i < C.who.length; i++) {
        const w = C.who[i], in_ = this.inside === w.b.space.name;
        if (w.p.away) continue;
        // from the street only those near the door can be seen
        if (!warm && Math.hypot(c.x - w.b.f.ox, c.z - w.b.f.oz) > (in_ ? 90 : 40)) continue;
        const o = this.where(w);
        // turn to whoever is talking to them, and back again
        if (w.hold) w.lag += dt;
        const lie = w.p.lie, want = w.hold && !lie ? Math.atan2(p.x - o.x, p.z - o.z) : o.h, turn = Math.atan2(Math.sin(want - w.h), Math.cos(want - w.h));
        w.h += turn * (w.hold || !w.p.to ? Math.min(1, dt * 5) : 1);
        const far = Math.hypot(o.x - c.x, o.z - c.z);
        if (!warm && (Math.abs(o.y - c.y) > (in_ ? 14 : 5) || far > (in_ ? 60 : 34))) continue;
        const k = far >= 9 ? 1 : leads(w) ? 2 : 0, B = C.bodies[k], j = n[k]++;
        s.set(w.k * w.look.girth, w.k, w.k * w.look.girth);
        // (on their back: the head goes where they are turned to, the face up)
        if (lie) m.compose(v.set(o.x - Math.sin(w.h) * CHEST * w.k, o.y + lie, o.z - Math.cos(w.h) * CHEST * w.k), q.setFromAxisAngle(UP, w.h + Math.PI).multiply(ON_BACK), s);
        else m.compose(v.set(o.x, o.y, o.z), q.setFromAxisAngle(UP, w.h), s);
        B.mesh.setMatrixAt(j, m);
        B.at.anim.setXYZW(j, this.t * 5.2 + w.ph, o.walk * 0.55, 0, 0);
        for (const [key, size] of [['opt', 4], ['ca', 4], ['cb', 4], ['acc', 1]] as const) for (let e = 0; e < size; e++) B.at[key].array[j * size + e] = L[key][i * size + e];
        if (lie) continue;
        v.y += 0.015; s.setScalar(0.95);
        C.spots.setMatrixAt(spots++, m.compose(v, q, s));
      }
      C.bodies.forEach((B, k) => {
        B.mesh.count = n[k]; B.mesh.visible = n[k] > 0;
        if (n[k]) { B.mesh.instanceMatrix.needsUpdate = true; for (const a of Object.values(B.at)) a.needsUpdate = true; }
      });
      if (this.inside) C.spots.setMatrixAt(spots++, m.compose(v.set(p.x, p.y + 0.015, p.z), q, s.setScalar(1.1)));
      C.spots.count = spots; C.spots.visible = spots > 0;
      C.spots.instanceMatrix.needsUpdate = true;
    }
  }
}
