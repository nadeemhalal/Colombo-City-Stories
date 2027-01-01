import * as THREE from 'three';
import { BUILDING_STYLES, type CityData } from '../types';
import type { Look } from '../people/looks';
import { ACC, HAIR, HEAD, LOWER, TOP } from '../people/models';
import type { Collision } from './collision';
import { hex, made, type Kit, type Person } from './interiorKit';
import { addLampLight } from './lamplight';
import { inRoom, type P3 } from './carve';
import { box, frame, px, pz, rectOf, solidBuilder } from './towerKit';

// Midan's mother's house in Maradana, where he lives. The plot is a real one on 2nd Maligakanda Mawatha; the
// house on it, and everybody in it, is invented.

const A = Math.atan2(-0.356, -0.934);
/** the front door: u runs along the front, d inwards */
export const HOME = frame(2834.1, 991.3, Math.cos(A), -Math.sin(A), Math.sin(A), Math.cos(A));
export const HOME_NAME = 'Home';
const F0 = 0.16, H = 2.8, W = 4.9, D = 9.7;
const at = (u: number, d: number) => ({ x: px(HOME, u, d), z: pz(HOME, u, d) });
export const HOME_DOOR = at(0, -3.4), HOME_BED = at(-0.9, 8), HOME_FLOOR = F0;
/** where his mother rests, and where he stands on the first morning, looking at her */
export const HOME_AMMA = { ...at(-4.3, 8.85), y: F0 }, HOME_WAKE = at(-1.6, 6.3);
/** resting in her bed; and once her heart is mended, up and down between the kitchen and the front room */
export const AMMA_BED: Partial<Person> & { u: number; d: number } = { u: -4.3, d: 8.85, lie: 0.56, to: undefined, turn: Math.atan2(HOME.dx, HOME.dz) };
export const AMMA_WALK: Partial<Person> = { u: 2, d: 8.4, lie: undefined, to: [0.7, 2.4], turn: Math.atan2(-HOME.dx, -HOME.dz) };
/** Grace: by the front door when she comes, and in the house from then on: in the front room, or in the kitchen of a morning */
export const GRACE_DOOR = at(1.5, -3.05), GRACE_SIT = at(-1.5, 1.75), CUP = { u: -2.22, d: 2.62, y: F0 + 0.42 };
export const GRACE_ROOM: Partial<Person> = { u: -1.1, d: 3.6, turn: Math.atan2(-HOME.dx, -HOME.dz) }, GRACE_KITCHEN: Partial<Person> = { u: 3.7, d: 8.35, turn: Math.atan2(HOME.dx, HOME.dz) };
/** looking out of the door */
export const HOME_OUT = Math.atan2(-HOME.dx, -HOME.dz);
/** would a vehicle put down at (x, z), `half` its length, stand on the veranda or in front of the way up to the blue door? */
export function onVeranda(x: number, z: number, heading: number, half: number): boolean {
  if (Math.hypot(x - HOME.ox, z - HOME.oz) > half + 9) return false;
  const s = Math.sin(heading), c = Math.cos(heading);
  for (let f = -half; f <= half + 0.2; f += 0.25) for (let e = -1.3; e <= 1.3; e += 0.26) {
    const X = x + s * f + c * e - HOME.ox, Z = z + c * f - s * e - HOME.oz, u = Math.abs(X * HOME.ux + Z * HOME.uz), d = X * HOME.dx + Z * HOME.dz;
    if (d < 0.3 && ((u < 5.1 && d > -2.6) || (u < 1.6 && d > -4.2))) return true;
  }
  return false;
}

export const AMMA: Look = { kind: 'saree', lower: LOWER.sareeSkirt, top: TOP.saree, hair: HAIR.bun, head: HEAD.none, acc: ACC.sandals, skin: 0x8b5d40, topC: 0xd9cfb4, lowerC: 0x6f8f86, hairC: 0x9a948c, accent: 0x3f6a60, shoe: 0x3a2618, fem: 1, stoop: 0.3, height: 1.53, girth: 1.08, speed: 0.7 };

/** Call before the buildings are built: the mapped house becomes a low one with a tiled roof. */
export function prepareHome(city: CityData) {
  const b = city.buildings.find((q) => q.p.length === 8 && Math.hypot((q.p[0] + q.p[2] + q.p[4] + q.p[6]) / 4 - px(HOME, 0, 5.2), (q.p[1] + q.p[3] + q.p[5] + q.p[7]) / 4 - pz(HOME, 0, 5.2)) < 1.5);
  if (!b) return;
  b.h = 4; b.s = BUILDING_STYLES.indexOf('house'); b.hotel = true; b.paint = 0xe6dcc0;
  city.home = { x: HOME.ox, z: HOME.oz };
}

/** the inside: a front room, a corner with two beds, and a kitchen */
export function homeRooms(k: Kit) {
  const y = F0, wall = made('wall', 0xe6dcc0), band = made('gloss', 0x6b958c), wood = made('wood', 0x63422a), red = made('cement', 0x86402f), cloth = made('cloth', 0xb9975c), dark = hex(0x2a2521), steel = made('metal', 0xb9bdbd), cream = made('gloss', 0xd8cfb8);
  k.entrance('', 1.3, 2.2, 0.4, y, { canopy: false, frame: hex(0xf0ead8), floor: red, wall, leaves: false, apron: 0.9 });
  k.room(-W - 0.3, W + 0.3, y - 0.6, y + H + 0.35, 0.05, D + 0.3);
  k.floor(-W, W, 0.35, D, y, red, { tile: 0 });
  k.floor(-W, W, 0.35, D, y + H + 0.4, hex(0xded6c2), { tile: 0, under: hex(0xd9d4c6) });
  // bulbs under enamel shades, and the timbers that carry the roof
  for (const u of [-1.95, 1.95]) for (const d of [2.925, 6.775]) {
    k.b.light(u, y + H - 0.15, d, 0.55, y - 0.5, y + H + 0.05);
    k.deco(u - 0.006, u + 0.006, y + 2.5, y + H, d - 0.006, d + 0.006, dark);
    k.lathe(u, d, [[0.03, y + 2.54], [0.04, y + 2.5], [0.19, y + 2.42], [0.195, y + 2.405], [0.18, y + 2.41], [0.035, y + 2.49]], 24, made('gloss', 0x5d7c70), 0);
    k.lathe(u, d, [[0, y + 2.345], [0.03, y + 2.36], [0.042, y + 2.395], [0.032, y + 2.43], [0.016, y + 2.48]], 14, hex(0xffe2b4), 2.2);
  }
  for (let d = 0.95; d < D; d += 1.12) k.deco(-W, W, y + H - 0.11, y + H, d - 0.035, d + 0.035, made('wood', 0x54402f));
  const side = (s: Kit, a: number, b: number) => { s.box(a, b, y, y + H, -0.02, 0.25, wall); s.deco(a, b, y, y + 1.05, -0.03, -0.02, band); s.deco(a, b, y + 1.05, y + 1.1, -0.04, -0.02, wood); };
  const f = k.sub(0, 0.35, 2);
  side(f, -W, -0.77); side(f, 0.77, W); f.box(-0.77, 0.77, y + 2.2, y + H, -0.02, 0.25, wall);
  side(k.sub(0, D, 0), -W, W); side(k.sub(-W, (D + 0.35) / 2, 1), -(D - 0.35) / 2, (D - 0.35) / 2); side(k.sub(W, (D + 0.35) / 2, 3), -(D - 0.35) / 2, (D - 0.35) / 2);
  // daylight behind thin curtains
  for (const [s, u] of [[f, -2.9], [f, 2.9], [k.sub(W, 7, 3), 0], [k.sub(-W, 7.4, 1), 0]] as const) {
    for (const [a, b, c, e] of [[-0.64, -0.55, 1.13, 2.27], [0.55, 0.64, 1.13, 2.27], [-0.64, 0.64, 2.18, 2.27], [-0.68, 0.68, 1.13, 1.22], [-0.025, 0.025, 1.22, 2.18]]) s.deco(u + a, u + b, y + c, y + e, c === 1.13 && a < -0.65 ? -0.12 : -0.075, -0.02, wood);
    s.deco(u - 0.55, u + 0.55, y + 1.22, y + 2.18, -0.045, -0.03, hex(0xf3e6c6), 0.72);
    for (let i = 0; i < 6; i++) s.deco(u - 0.55, u + 0.55, y + 1.36 + i * 0.14, y + 1.372 + i * 0.14, -0.06, -0.048, hex(0x6a6456)); // burglar bars
    s.deco(u - 0.8, u + 0.8, y + 2.33, y + 2.355, -0.14, -0.115, wood);
    for (const e of [-1, 1]) s.curtain(u + e * 0.52 - 0.22, u + e * 0.52 + 0.22, y + 0.98, y + 2.35, -0.09, cloth, 6);
  }
  // wiring on the wall, as in every old house
  f.deco(-1.13, -1.03, y + 1.3, y + 1.42, -0.035, -0.02, hex(0xeae6da)); f.deco(-1.09, -1.07, y + 1.42, y + H, -0.03, -0.02, hex(0xdcd6c6)); f.deco(-1.1, -1.06, y + 1.335, y + 1.385, -0.045, -0.035, hex(0xf6f3ea));
  // the wall between the front room and the beds
  k.box(-W, -0.6, y, y + H, 4.9, 5.05, wall); k.deco(-W, -0.6, y, y + 1.05, 4.88, 4.9, band); k.deco(-W, -0.6, y, y + 1.05, 5.05, 5.07, band);
  k.deco(-0.62, -0.5, y, y + H, 4.86, 5.09, wood);
  // Ruwan's photo, with a garland, and a lamp on the shelf below
  {
    const u = -2.6, d = 4.86, put = inRoom(k), Y = y + 1.75;
    const oval = (x: number, h: number, a: number, b: number, z: number, c: THREE.Color, from = 0, to = 2) => { const q: P3[] = []; for (let i = 0; i <= 20; i++) { const t = (from + ((to - from) * i) / 20) * Math.PI; q.push([x + Math.cos(t) * a, h + Math.sin(t) * b, z]); } put(q, [0, 0, -1], c); };
    for (const [a, b, c, e] of [[-0.33, -0.27, -0.41, 0.41], [0.27, 0.33, -0.41, 0.41], [-0.27, 0.27, 0.35, 0.41], [-0.27, 0.27, -0.41, -0.35]]) k.deco(u + a, u + b, Y + c, Y + e, d - 0.035, d + 0.04, wood);
    k.deco(u - 0.27, u + 0.27, Y - 0.35, Y + 0.35, d - 0.02, d, hex(0xcdbf9f)); k.deco(u - 0.22, u + 0.22, Y - 0.29, Y + 0.29, d - 0.023, d, hex(0x8d8672));
    oval(u, Y - 0.29, 0.19, 0.15, d - 0.024, hex(0xe4dfd2), 0, 1); put([[u - 0.045, Y - 0.17, d - 0.0245], [u + 0.045, Y - 0.17, d - 0.0245], [u + 0.04, Y - 0.05, d - 0.0245], [u - 0.04, Y - 0.05, d - 0.0245]], [0, 0, -1], hex(0x946346));
    oval(u, Y + 0.055, 0.092, 0.118, d - 0.0252, hex(0x17120f)); oval(u, Y + 0.02, 0.079, 0.108, d - 0.0258, hex(0xa87352)); oval(u, Y + 0.085, 0.084, 0.07, d - 0.0264, hex(0x17120f), 0.06, 0.94);
    for (const e of [-1, 1]) { oval(u + e * 0.03, Y + 0.035, 0.012, 0.006, d - 0.0268, hex(0x1a1210)); oval(u + e * 0.03, Y + 0.056, 0.017, 0.004, d - 0.0268, hex(0x1f1611)); }
    oval(u, Y - 0.032, 0.024, 0.006, d - 0.0268, hex(0x6a3a2e)); oval(u, Y + 0.002, 0.009, 0.006, d - 0.0266, hex(0x926044));
    for (let i = -11; i <= 11; i++) { const g = y + 2.2 - 0.66 * (1 - (i / 11) ** 2), r = 0.03 + 0.005 * Math.abs(Math.sin(i * 3.7)); k.lathe(u + i * 0.03, d - 0.065, [[0, g - r], [r * 0.8, g - r * 0.6], [r, g], [r * 0.8, g + r * 0.6], [0, g + r]], 8, made('cloth', i % 4 ? 0xcf7a2a : 0xd9a53a)); }
    k.deco(u - 0.4, u + 0.4, y + 1.14, y + 1.17, d - 0.22, d + 0.04, wood); for (const e of [-0.3, 0.3]) k.deco(u + e - 0.012, u + e + 0.012, y + 1, y + 1.14, d - 0.16, d, wood);
    k.lathe(u, d - 0.11, [[0.05, y + 1.17], [0.05, y + 1.18], [0.014, y + 1.2], [0.014, y + 1.24], [0.05, y + 1.265], [0.052, y + 1.275], [0.012, y + 1.268]], 16, made('metal', 0xc08f3e)); k.lathe(u, d - 0.11, [[0, y + 1.27], [0.009, y + 1.285], [0.006, y + 1.305], [0, y + 1.33]], 8, hex(0xffc870), 3);
  }
  // front room: a reed mat with a border, chairs, and the television on its cabinet
  const reed = made('weave', 0x9a8a62), edge = made('weave', 0x6d3a30);
  k.deco(-3.9, -1.2, y + 0.004, y + 0.014, 1.5, 4.1, reed);
  for (const [a, b, c, e] of [[-3.86, -1.24, 1.56, 1.68], [-3.86, -1.24, 3.92, 4.04], [-3.84, -3.72, 1.68, 3.92], [-1.38, -1.26, 1.68, 3.92]]) k.deco(a, b, y + 0.006, y + 0.017, c, e, edge);
  k.deco(-0.5, 0.5, y + 0.004, y + 0.022, 0.55, 1.15, made('weave', 0x6b5138));
  k.sofa(-4.3, y, 2.8, 1, hex(0x7a5f45), 2); k.lowTable(-2.5, y, 2.8, wood, 0.42);
  for (const d of [2.15, 3.45]) k.soft(-4.4, -4.22, y + 0.49, y + 0.8, d - 0.19, d + 0.19, 0.075, made('cloth', d < 3 ? 0x8a4438 : 0xa98a4e));
  {
    k.col(W - 0.6, W - 0.05, y, y + 0.55, 1.7, 3.3);
    k.deco(W - 0.57, W - 0.05, y + 0.06, y + 0.52, 1.73, 3.27, wood); k.soft(W - 0.61, W - 0.04, y + 0.52, y + 0.55, 1.68, 3.32, 0.012, wood); k.deco(W - 0.52, W - 0.08, y, y + 0.06, 1.78, 3.22, dark);
    for (const d of [1.78, 2.52]) { k.deco(W - 0.585, W - 0.57, y + 0.1, y + 0.48, d, d + 0.7, wood); k.deco(W - 0.6, W - 0.585, y + 0.27, y + 0.31, d < 2 ? d + 0.64 : d + 0.04, d < 2 ? d + 0.66 : d + 0.06, steel); }
    k.deco(W - 0.5, W - 0.16, y + 0.551, y + 0.556, 2.05, 2.95, made('weave', 0xd8d0bc));
    k.soft(W - 0.46, W - 0.38, y + 0.62, y + 1.22, 2, 3, 0.015, made('plastic', 0x24211f)); k.deco(W - 0.464, W - 0.46, y + 0.65, y + 1.19, 2.03, 2.97, made('metal', 0x1c2a30)); k.deco(W - 0.43, W - 0.4, y + 0.56, y + 0.64, 2.42, 2.58, dark); k.soft(W - 0.5, W - 0.34, y + 0.556, y + 0.57, 2.3, 2.7, 0.006, dark);
    k.lathe(W - 0.3, 3.14, [[0.04, y + 0.55], [0.06, y + 0.6], [0.05, y + 0.68], [0.025, y + 0.74], [0.035, y + 0.77], [0.02, y + 0.75]], 16, made('gloss', 0x7a8f9c)); k.leaves(W - 0.3, y + 0.74, 3.14, 6, 0.13, 0.2, 0.018);
  }
  const blue = made('plastic', 0x4c7296);
  for (const [u, d] of [[2.1, 1.3], [3, 4.4]]) {
    k.col(u - 0.22, u + 0.22, y + 0.38, y + 0.44, d - 0.22, d + 0.22);
    k.soft(u - 0.22, u + 0.22, y + 0.4, y + 0.44, d - 0.22, d + 0.22, 0.018, blue);
    for (const a of [-1, 1]) { for (const c of [-1, 1]) k.deco(u + a * 0.19 - 0.02, u + a * 0.19 + 0.02, y, y + 0.41, d + c * 0.19 - 0.02, d + c * 0.19 + 0.02, blue); k.deco(u + a * 0.2 - 0.02, u + a * 0.2 + 0.02, y + 0.42, y + 0.86, d + 0.19, d + 0.22, blue); k.soft(u + a * 0.22 - 0.025, u + a * 0.22 + 0.025, y + 0.62, y + 0.65, d - 0.2, d + 0.22, 0.012, blue); k.deco(u + a * 0.22 - 0.015, u + a * 0.22 + 0.015, y + 0.44, y + 0.63, d - 0.19, d - 0.16, blue); }
    k.soft(u - 0.22, u + 0.22, y + 0.82, y + 0.9, d + 0.185, d + 0.225, 0.018, blue); k.deco(u - 0.19, u + 0.19, y + 0.5, y + 0.54, d + 0.195, d + 0.215, blue);
    for (let i = -2; i <= 2; i++) k.deco(u + i * 0.07 - 0.02, u + i * 0.07 + 0.02, y + 0.53, y + 0.84, d + 0.197, d + 0.213, blue);
  }
  k.plant(W - 0.45, y, 0.85, 1.2);
  // a calendar from the shop on the corner
  {
    const s = k.sub(W, 4.4, 3), M = y + 1.5;
    s.deco(-0.2, 0.2, M, M + 0.56, -0.03, -0.022, hex(0xe9e3d2)); s.deco(-0.18, 0.18, M + 0.28, M + 0.53, -0.032, -0.03, hex(0xa9543c)); s.deco(-0.18, 0.18, M + 0.28, M + 0.38, -0.034, -0.032, hex(0x4f7a5e));
    s.text('JANUARY', -0.15, 0.15, M + 0.215, M + 0.265, -0.036, '#8a2a20'); ['1  2  3  4  5  6  7', '8  9 10 11 12 13 14', '15 16 17 18 19 20 21', '22 23 24 25 26 27 28', '29 30 31'].forEach((t, i) => s.text(t, -0.17, 0.17, M + 0.17 - i * 0.036, M + 0.205 - i * 0.036, -0.036, '#3a3530'));
  }
  // two beds: hers by the wall, his under the window
  const sheet = made('cloth', 0xe2dac8), slip = made('cloth', 0xeee8da);
  const bed = (u: number, c: THREE.Color) => {
    k.col(u - 0.48, u + 0.48, y + 0.2, y + 0.45, 7.5, D - 0.1);
    k.deco(u - 0.48, u + 0.48, y + 0.2, y + 0.29, 7.5, D - 0.1, wood);
    k.soft(u - 0.47, u + 0.47, y + 0.27, y + 0.455, 7.52, D - 0.11, 0.05, sheet);
    k.soft(u - 0.5, u + 0.5, y + 0.33, y + 0.5, 7.47, D - 0.75, 0.045, c); k.soft(u - 0.5, u + 0.5, y + 0.42, y + 0.515, D - 0.98, D - 0.72, 0.035, sheet);
    k.soft(u - 0.34, u + 0.34, y + 0.44, y + (u < -4 ? 0.6 : 0.555), D - 0.67, D - 0.22, 0.06, slip, 0.035);
    // turned posts, a rail and slats at the head, and short legs at the foot
    for (const s of [-1, 1]) {
      k.lathe(u + s * 0.49, D - 0.07, [[0.028, y], [0.035, y + 0.3], [0.024, y + 0.36], [0.035, y + 0.42], [0.032, y + 0.8], [0.02, y + 0.84], [0.036, y + 0.89], [0.02, y + 0.94], [0, y + 0.95]], 14, wood);
      k.lathe(u + s * 0.45, 7.55, [[0.022, y], [0.034, y + 0.2]], 12, wood);
    }
    k.soft(u - 0.48, u + 0.48, y + 0.72, y + 0.83, D - 0.1, D - 0.045, 0.02, wood); k.deco(u - 0.48, u + 0.48, y + 0.36, y + 0.44, D - 0.095, D - 0.05, wood);
    for (let i = -3; i <= 3; i++) k.deco(u + i * 0.13 - 0.03, u + i * 0.13 + 0.03, y + 0.44, y + 0.73, D - 0.085, D - 0.06, wood);
  };
  // her medicine, within reach
  {
    const u = -3.5, d = 9.38;
    k.col(u - 0.18, u + 0.18, y, y + 0.48, d - 0.18, d + 0.18);
    k.soft(u - 0.19, u + 0.19, y + 0.45, y + 0.48, d - 0.19, d + 0.19, 0.012, wood); for (const a of [-1, 1]) for (const c of [-1, 1]) k.deco(u + a * 0.15 - 0.02, u + a * 0.15 + 0.02, y, y + 0.45, d + c * 0.15 - 0.02, d + c * 0.15 + 0.02, wood);
    k.lathe(u - 0.08, d + 0.03, [[0.028, y + 0.48], [0.036, y + 0.6], [0.033, y + 0.6], [0.026, y + 0.5]], 14, made('metal', 0xc6ccce)); k.lathe(u + 0.08, d + 0.06, [[0.024, y + 0.48], [0.024, y + 0.55], [0.012, y + 0.57], [0.016, y + 0.57], [0.016, y + 0.595], [0, y + 0.595]], 12, made('plastic', 0x8a4a22));
    k.deco(u + 0.02, u + 0.13, y + 0.48, y + 0.505, d - 0.13, d - 0.06, hex(0xe6e6e0)); k.deco(u + 0.02, u + 0.13, y + 0.49, y + 0.497, d - 0.132, d - 0.058, hex(0x3f7a9a));
  }
  // his mother rests in hers all day, with a blanket up to her chest
  const blanket = made('cloth', 0x8a5058), ease = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  k.b.drape(-4.79, -3.81, 7.47, 8.74, 28, 32, (u, d) => {
    const c = Math.abs(u + 4.3), wide = 0.17 + 0.09 * ease(7.8, 8.5, d);
    // her feet, her knees and her chest; folds where it falls to the mattress
    const high = ease(7.5, 7.66, d) * (0.25 + 0.05 * (1 - ease(7.72, 7.95, d)) + 0.085 * ease(8.3, 8.66, d));
    return y + 0.505 + high * (1 - ease(wide - 0.06, wide + 0.19, c)) + 0.007 * Math.sin(d * 21 + u * 13) * ease(0.1, 0.3, c);
  }, blanket);
  k.col(-W, -3.78, y, y + 1, 7.42, D); // nobody climbs over her
  bed(-4.3, blanket); bed(-1.9, made('cloth', 0x4f6f88));
  // the steel almirah every family has
  {
    const c = made('gloss', 0x75867f);
    k.col(-W + 0.05, -W + 0.6, y, y + 1.9, 5.3, 6.4);
    k.soft(-W + 0.05, -W + 0.58, y + 0.08, y + 1.9, 5.3, 6.4, 0.015, c); for (const d of [5.36, 6.28]) k.deco(-W + 0.1, -W + 0.54, y, y + 0.08, d, d + 0.06, dark);
    for (const d of [5.33, 5.86]) { k.soft(-W + 0.56, -W + 0.6, y + 0.12, y + 1.86, d, d + 0.51, 0.01, c); for (let i = 0; i < 4; i++) k.deco(-W + 0.6, -W + 0.603, y + 1.66 + i * 0.03, y + 1.672 + i * 0.03, d + 0.17, d + 0.34, dark); }
    k.deco(-W + 0.6, -W + 0.604, y + 0.95, y + 1.6, 5.93, 6.3, made('metal', 0x9fb0b4)); k.deco(-W + 0.6, -W + 0.64, y + 0.98, y + 1.12, 5.79, 5.815, steel);
  }
  // his bag, which is all there is of it
  k.soft(-1.24, -0.84, y, y + 0.3, 8.86, 9.42, 0.12, made('cloth', 0x46513c)); for (const d of [9, 9.24]) k.soft(-1.25, -0.83, y + 0.02, y + 0.31, d, d + 0.04, 0.12, made('cloth', 0x2c2a22)); k.deco(-1.05, -1.03, y + 0.3, y + 0.306, 8.94, 9.34, steel);
  // kitchen along the back
  k.col(1.2, W - 0.05, y, y + 0.86, D - 0.62, D - 0.03); k.deco(1.2, W - 0.05, y + 0.08, y + 0.86, D - 0.58, D - 0.03, cream); k.deco(1.24, W - 0.05, y, y + 0.08, D - 0.52, D - 0.03, dark);
  k.soft(1.16, W - 0.03, y + 0.86, y + 0.9, D - 0.66, D - 0.03, 0.012, made('cement', 0x77726a)); k.deco(1.2, W - 0.03, y + 0.9, y + 1.35, D - 0.045, D - 0.02, hex(0xdfe0d8));
  for (let u = 1.35; u < W; u += 0.15) k.deco(u - 0.002, u + 0.002, y + 0.9, y + 1.35, D - 0.047, D - 0.045, hex(0x9a988e)); for (const h of [1.05, 1.2]) k.deco(1.2, W - 0.03, y + h - 0.002, y + h + 0.002, D - 0.047, D - 0.045, hex(0x9a988e));
  for (let i = 0; i < 6; i++) { const u = 1.24 + i * 0.6; k.soft(u, u + 0.57, y + 0.12, y + 0.82, D - 0.605, D - 0.58, 0.01, cream); k.deco(u + (i % 2 ? 0.05 : 0.49), u + (i % 2 ? 0.07 : 0.51), y + 0.62, y + 0.74, D - 0.625, D - 0.605, steel); }
  {
    // two gas rings, with the rice in a clay pot and a blackened pan
    const E = D - 0.36, iron = made('metal', 0x2f2c2a), clay = made('cement', 0x8f5334);
    k.soft(2.06, 2.84, y + 0.91, y + 0.99, E - 0.2, E + 0.2, 0.015, steel);
    for (const u of [2.27, 2.63]) { k.lathe(u, E, [[0.05, y + 0.99], [0.05, y + 1.005], [0, y + 1.005]], 14, iron); for (const a of [0, 1]) k.deco(u - (a ? 0.01 : 0.12), u + (a ? 0.01 : 0.12), y + 1.005, y + 1.02, E - (a ? 0.12 : 0.01), E + (a ? 0.12 : 0.01), iron); k.deco(u - 0.02, u + 0.02, y + 0.93, y + 0.97, E - 0.225, E - 0.2, dark); }
    k.lathe(2.27, E, [[0.06, y + 1.02], [0.13, y + 1.07], [0.145, y + 1.13], [0.115, y + 1.2], [0.13, y + 1.225], [0.13, y + 1.225], [0.1, y + 1.235], [0.03, y + 1.26], [0.02, y + 1.285], [0, y + 1.29]], 24, clay);
    k.lathe(2.63, E, [[0.09, y + 1.02], [0.125, y + 1.035], [0.14, y + 1.11], [0.135, y + 1.11], [0.12, y + 1.04], [0, y + 1.035]], 24, iron); k.soft(2.75, 2.97, y + 1.085, y + 1.105, E - 0.015, E + 0.015, 0.008, dark);
    // the sink and its tap
    k.deco(3.42, 4.12, y + 0.9, y + 0.912, D - 0.57, D - 0.13, steel); k.deco(3.48, 3.84, y + 0.912, y + 0.914, D - 0.52, D - 0.18, made('metal', 0x5f6568)); for (let i = 0; i < 6; i++) k.deco(3.88 + i * 0.035, 3.895 + i * 0.035, y + 0.912, y + 0.917, D - 0.52, D - 0.18, steel);
    k.lathe(3.66, D - 0.09, [[0.022, y + 0.9], [0.018, y + 0.92], [0.012, y + 1.16], [0, y + 1.17]], 12, steel); k.soft(3.648, 3.672, y + 1.145, y + 1.17, D - 0.3, D - 0.08, 0.011, steel); k.deco(3.652, 3.668, y + 1.11, y + 1.15, D - 0.298, D - 0.282, steel);
    // plates standing to dry, and the kettle
    for (let i = 0; i < 4; i++) k.deco(4.0 + i * 0.03, 4.008 + i * 0.03, y + 0.92, y + 1.11, D - 0.42, D - 0.2, made('gloss', i % 2 ? 0xdfe3e0 : 0xb9c8d0));
    k.lathe(1.62, E, [[0.1, y + 0.9], [0.11, y + 0.94], [0.095, y + 1.03], [0.05, y + 1.07], [0.045, y + 1.08], [0.012, y + 1.09], [0.014, y + 1.11], [0, y + 1.115]], 20, steel); k.soft(1.48, 1.54, y + 1, y + 1.04, E - 0.012, E + 0.012, 0.01, steel); k.soft(1.53, 1.71, y + 1.14, y + 1.16, E - 0.012, E + 0.012, 0.008, dark); for (const e of [1.535, 1.69]) k.deco(e, e + 0.012, y + 1.03, y + 1.15, E - 0.006, E + 0.006, dark);
  }
  k.deco(1.4, 3.4, y + 1.62, y + 1.65, D - 0.3, D - 0.03, wood); for (const u of [1.6, 3.2]) k.deco(u - 0.015, u + 0.015, y + 1.45, y + 1.62, D - 0.22, D - 0.03, wood);
  for (let i = 0; i < 10; i++) {
    const u = 1.52 + i * 0.19 + 0.02 * Math.sin(i * 5), h = y + 1.65, r = 0.045 + 0.012 * Math.sin(i * 2.3), t = 0.13 + 0.05 * (i % 3), c = made(i % 3 === 1 ? 'gloss' : 'plastic', [0x8f4a34, 0xc2a04e, 0x6b4a2c, 0xd9d2bf, 0x62754c][i % 5]), e = D - 0.16 + 0.02 * Math.cos(i * 7);
    k.lathe(u, e, [[r * 0.94, h], [r, h + 0.01], [r, h + t * 0.85], [r * 0.8, h + t]], 16, c); k.lathe(u, e, [[r * 0.86, h + t], [r * 0.86, h + t + 0.022], [r * 0.86, h + t + 0.022], [0, h + t + 0.024]], 16, made('metal', i % 2 ? 0xa03a30 : 0xb0aca0));
  }
  {
    const c = made('plastic', 0xd9dcd6);
    k.col(W - 0.72, W - 0.05, y, y + 1.55, 7.9, 8.6);
    k.soft(W - 0.68, W - 0.05, y + 0.04, y + 1.55, 7.9, 8.6, 0.03, c); k.soft(W - 0.735, W - 0.67, y + 0.1, y + 1.02, 7.905, 8.595, 0.022, c); k.soft(W - 0.735, W - 0.67, y + 1.035, y + 1.545, 7.905, 8.595, 0.022, c);
    k.soft(W - 0.765, W - 0.73, y + 0.72, y + 0.98, 8.5, 8.53, 0.012, steel); k.soft(W - 0.765, W - 0.73, y + 1.08, y + 1.3, 8.5, 8.53, 0.012, steel);
    for (const [d, h, q] of [[8.05, 1.38, 0xa8433a], [8.17, 1.3, 0xc9a23c], [8.1, 1.2, 0x3f7a66]]) k.deco(W - 0.74, W - 0.735, y + h, y + h + 0.05, d, d + 0.06, made('gloss', q));
  }
  k.person(AMMA_BED.u, y, AMMA_BED.d, 0, 1, undefined, 'amma', AMMA_BED.lie);
  // (not in the house until her part of the story brings her)
  k.person(GRACE_ROOM.u!, y, GRACE_ROOM.d!, 0, -1, undefined, 'grace');
  k.b.people[k.b.people.length - 1].away = true;
}

/** the veranda, the blue door and the bulb over it */
export function buildHome(city: CityData, collision: Collision) {
  const group = new THREE.Group();
  group.name = 'home';
  if (!city.home) return { group, update(_night: number, _dt: number, _p: { x: number; z: number }) {} };
  const F = HOME, L = { ...F, ox: 0, oz: 0 }, mb = solidBuilder(), white = new THREE.Color(0xf0ead8), red = new THREE.Color(0x8a3a2c), tile = new THREE.Color(0xa5533a), blue = new THREE.Color(0x35617f), clay = new THREE.Color(0xa8623e), green = new THREE.Color(0x3f6d34);
  const bx = (u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, c: THREE.Color) => box(mb, L, u0, u1, y0, y1, d0, d1, c);
  bx(-5, 5, 0, 0.13, -2.4, 0, red);
  for (const u of [-4.8, -1.5, 1.5, 4.8]) { bx(u - 0.1, u + 0.1, 0.1, 2.62, -2.3, -2.1, white); collision.addPolygon(rectOf(L, u - 0.1, u + 0.1, -2.3, -2.1, F.ox, F.oz), undefined, 2.6); }
  for (const s of [-1, 1]) { const a = s < 0 ? -4.8 : 1.5; bx(a, a + 3.3, 0.1, 0.72, -2.27, -2.13, white); bx(a - 0.04, a + 3.34, 0.72, 0.78, -2.32, -2.08, red); collision.addPolygon(rectOf(L, a, a + 3.3, -2.27, -2.13, F.ox, F.oz), undefined, 0.78); }
  // lean-to roof of tiles
  const slope = (d: number) => 3.25 + d * 0.24, P = (u: number, y: number, d: number): [number, number, number] => [px(L, u, d), y, pz(L, u, d)];
  for (const [o, n, c] of [[0.03, 1, tile], [0, -1, white]] as const) {
    const b = mb.count, l = Math.hypot(1, 0.24), q: [number, number, number] = [(-L.dx * 0.24 * n) / l, n / l, (-L.dz * 0.24 * n) / l];
    for (const [u, d] of [[-5.3, -2.75], [5.3, -2.75], [5.3, 0.05], [-5.3, 0.05]]) mb.vert(...P(u, slope(d) + o, d), ...q, c);
    mb.triFacing(b, b + 1, b + 2, ...q); mb.triFacing(b, b + 2, b + 3, ...q);
  }
  bx(-5.3, 5.3, slope(-2.75) - 0.1, slope(-2.75) + 0.02, -2.8, -2.72, new THREE.Color(0x5b4632));
  // half-round clay tiles, each row lying over the one below it, no two burnt quite the same
  let seed = 77;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, K = 44, ROWS = 9, tw = 10.6 / K, tl = 2.9 / ROWS, shade = new THREE.Color();
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < K; i++) {
    const u0 = -5.3 + i * tw, d0 = -2.84 + j * tl + (rnd() - 0.5) * 0.025, d1 = d0 + tl + 0.05;
    shade.copy(tile).offsetHSL((rnd() - 0.5) * 0.02, (rnd() - 0.5) * 0.12, (rnd() - 0.5) * 0.09);
    if (rnd() < 0.13) shade.lerp(new THREE.Color(0x4c443a), 0.55);
    const b = mb.count, prof: [number, number, number][] = [[0, 0, -0.75], [0.22, 0.048, -0.5], [0.5, 0.066, 0], [0.78, 0.048, 0.5], [1, 0, 0.75]];
    for (const [f, h, lean] of prof) for (const [d, up] of [[d0, 0.055], [d1, 0.03]]) { const nl = Math.hypot(lean, 1, 0.24); mb.vert(...P(u0 + f * tw, slope(d) + up + h, d), (L.ux * lean - L.dx * 0.24) / nl, 1 / nl, (L.uz * lean - L.dz * 0.24) / nl, shade); }
    for (let q = 0; q < prof.length - 1; q++) { mb.triFacing(b + q * 2, b + q * 2 + 1, b + q * 2 + 2, 0, 1, 0); mb.triFacing(b + q * 2 + 1, b + q * 2 + 3, b + q * 2 + 2, 0, 1, 0); }
  }
  // a shoe rack's worth of life beside the door
  bx(-4.4, -2.4, 0.5, 0.58, -0.62, -0.12, new THREE.Color(0x6b4a2c)); for (const u of [-4.3, -2.5]) bx(u - 0.05, u + 0.05, 0.1, 0.5, -0.58, -0.16, new THREE.Color(0x4a3220));
  for (const [u, r] of [[-3.9, 0.3], [-2.4, 0.24], [2.3, 0.26], [3.3, 0.32], [4.2, 0.25]]) {
    // a round clay pot with a lip, earth in it, and a plant of long hanging leaves
    const N = 12, ring = (y: number, rad: number, c: THREE.Color, out: number) => { const b = mb.count; for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2, x = Math.cos(a), z = Math.sin(a); mb.vert(px(L, u, -2.2) + x * rad, y, pz(L, u, -2.2) + z * rad, x * out, 1 - out, z * out, c); } return b; };
    const wall = (lo: number, hi: number) => { for (let i = 0; i < N; i++) { const j = (i + 1) % N, a = ((i + 0.5) / N) * Math.PI * 2; mb.triFacing(lo + i, lo + j, hi + i, Math.cos(a), 0, Math.sin(a)); mb.triFacing(lo + j, hi + j, hi + i, Math.cos(a), 0, Math.sin(a)); } };
    wall(ring(0.78, 0.085, clay, 1), ring(0.97, 0.125, clay, 1)); wall(ring(0.97, 0.145, clay, 1), ring(1.01, 0.145, clay, 1));
    const earth = ring(1, 0.14, new THREE.Color(0x33261a), 0);
    for (let i = 1; i < N - 1; i++) mb.triFacing(earth, earth + i, earth + i + 1, 0, 1, 0);
    const leaves = 34, leaf = new THREE.Color();
    for (let i = 0; i < leaves; i++) {
      const a = i * 2.39996 + rnd() * 0.5, up = 0.35 + 0.65 * rnd(), len = r * (1.1 + 0.7 * rnd()), cx = Math.cos(a), cz = Math.sin(a), w = 0.022 + 0.02 * rnd();
      leaf.copy(green).offsetHSL((rnd() - 0.5) * 0.05, (rnd() - 0.5) * 0.15, (rnd() - 0.4) * 0.12);
      const b = mb.count, X = px(L, u, -2.2), Z = pz(L, u, -2.2);
      // out and up, then bending over under its own weight
      for (let k = 0; k <= 4; k++) { const t = k / 4, o = 0.03 + len * t * (0.45 + 0.4 * (1 - up)), y = 1 + len * (1.5 * up * t - 1.05 * t * t * (0.5 + 0.5 * up)), e = w * Math.sin(Math.PI * (0.12 + 0.85 * t)); for (const s of [-1, 1]) mb.vert(X + cx * o - cz * e * s, y, Z + cz * o + cx * e * s, cx * 0.35 * (t * 2 - 0.6), 0.9, cz * 0.35 * (t * 2 - 0.6), leaf); }
      for (let k = 0; k < 4; k++) { mb.triFacing(b + k * 2, b + k * 2 + 1, b + k * 2 + 2, 0, 1, 0); mb.triFacing(b + k * 2 + 1, b + k * 2 + 3, b + k * 2 + 2, 0, 1, 0); }
    }
  }
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide, emissive: 0xffd9a0, emissiveIntensity: 0 });
  addLampLight(mat);
  const m = new THREE.Mesh(mb.build(), mat);
  m.position.set(F.ox, 0, F.oz); m.castShadow = m.receiveShadow = true;
  // the blue door, the only one: it fills the doorway, and swings out onto the veranda for whoever comes near
  const lb = solidBuilder(), part = (u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, c: THREE.Color) => box(lb, L, u0, u1, y0, y1, d0, d1, c), inset = blue.clone().multiplyScalar(0.75), brass = new THREE.Color(0xb98a3a);
  part(0, 1.38, 0.17, 2.39, -0.025, 0.025, blue);
  for (const y of [0.36, 1.38]) for (const s of [-1, 1]) part(0.16, 1.22, y, y + 0.82, s * 0.028 - 0.006, s * 0.028 + 0.006, inset);
  part(1.25, 1.31, 1.16, 1.3, -0.07, 0.07, brass);
  const door = new THREE.Mesh(lb.build(), mat);
  door.position.set(px(F, -0.69, -0.45), 0, pz(F, -0.69, -0.45)); door.castShadow = door.receiveShadow = true;
  group.add(door);
  const way = at(0, -0.4);
  let open = 0;
  const glow = new THREE.MeshBasicMaterial({ color: 0x8a8272, toneMapped: false }), bulb = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), glow);
  bulb.position.set(px(F, 1.1, -0.7), 2.85, pz(F, 1.1, -0.7));
  group.add(m, bulb);
  const off = new THREE.Color(0x8a8272), on = new THREE.Color(0xffd08a);
  return { group, update(night: number, dt: number, p: { x: number; z: number }) { open = THREE.MathUtils.clamp(open + (Math.hypot(p.x - way.x, p.z - way.z) < 3.6 ? 2.2 : -1.6) * dt, 0, 1); door.rotation.y = open * open * (3 - 2 * open) * 2.95; mat.emissiveIntensity = night * 0.1; glow.color.lerpColors(off, on, night); } };
}
