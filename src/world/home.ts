import * as THREE from 'three';
import { BUILDING_STYLES, type CityData } from '../types';
import type { Look } from '../people/looks';
import { ACC, HAIR, HEAD, LOWER, TOP } from '../people/models';
import type { Collision } from './collision';
import { hex, type Kit, type Person } from './interiorKit';
import { addLampLight } from './lamplight';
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
  const y = F0, wall = hex(0xe9e2cc), band = hex(0x4f9a94), wood = hex(0x5e3b22), red = hex(0x8a3a2c), cloth = hex(0xc9a45a), dark = hex(0x2a2521), steel = hex(0xb9bdbd);
  k.entrance('', 1.3, 2.2, 0.4, y, { canopy: false, frame: hex(0xf0ead8), floor: red, wall, leaves: false, apron: 0.9 });
  k.room(-W - 0.3, W + 0.3, y - 0.6, y + H + 0.35, 0.05, D + 0.3);
  k.ceilingLights(-W + 1, W - 1, 1, D - 1, y + H, y, 5, 0.55, hex(0xffe2b4));
  k.floor(-W, W, 0.35, D, y, red, { tile: 0.6 });
  k.floor(-W, W, 0.35, D, y + H + 0.4, hex(0xded6c2), { tile: 0 });
  const side = (s: Kit, a: number, b: number) => { s.box(a, b, y, y + H, -0.02, 0.25, wall); s.deco(a, b, y, y + 1.05, -0.03, -0.02, band); s.deco(a, b, y + 1.05, y + 1.1, -0.04, -0.02, wood); };
  const f = k.sub(0, 0.35, 2);
  side(f, -W, -0.77); side(f, 0.77, W); f.box(-0.77, 0.77, y + 2.2, y + H, -0.02, 0.25, wall);
  side(k.sub(0, D, 0), -W, W); side(k.sub(-W, (D + 0.35) / 2, 1), -(D - 0.35) / 2, (D - 0.35) / 2); side(k.sub(W, (D + 0.35) / 2, 3), -(D - 0.35) / 2, (D - 0.35) / 2);
  // daylight behind thin curtains
  for (const [s, u] of [[f, -2.9], [f, 2.9], [k.sub(W, 7, 3), 0], [k.sub(-W, 7.4, 1), 0]] as const) {
    s.deco(u - 0.62, u + 0.62, y + 1.15, y + 2.25, -0.06, -0.02, wood); s.deco(u - 0.55, u + 0.55, y + 1.22, y + 2.18, -0.07, -0.05, hex(0xf6e6bd), 0.7);
    for (const e of [-1, 1]) s.deco(u + e * 0.45 - 0.16, u + e * 0.45 + 0.16, y + 1.05, y + 2.3, -0.12, -0.07, cloth);
  }
  // the wall between the front room and the beds
  k.box(-W, -0.6, y, y + H, 4.9, 5.05, wall); k.deco(-W, -0.6, y, y + 1.05, 4.88, 4.9, band); k.deco(-W, -0.6, y, y + 1.05, 5.05, 5.07, band);
  k.deco(-0.62, -0.5, y, y + H, 4.86, 5.09, wood);
  // Ruwan's photo, with a garland, and a lamp on the shelf below
  {
    const u = -2.6, d = 4.86, m = hex(0xe0862a);
    k.deco(u - 0.32, u + 0.32, y + 1.35, y + 2.15, d - 0.03, d + 0.04, dark); k.deco(u - 0.26, u + 0.26, y + 1.41, y + 2.09, d - 0.04, d - 0.02, hex(0xb9a27e));
    k.deco(u - 0.17, u + 0.17, y + 1.41, y + 1.6, d - 0.05, d - 0.035, hex(0xf0ece0)); k.deco(u - 0.09, u + 0.09, y + 1.63, y + 1.89, d - 0.05, d - 0.035, hex(0x7a4e34)); k.deco(u - 0.1, u + 0.1, y + 1.84, y + 1.93, d - 0.055, d - 0.035, hex(0x1a1512));
    for (let i = -6; i <= 6; i++) { const g = 2.2 - 0.62 * (1 - (i / 6) ** 2); k.deco(u + i * 0.062 - 0.035, u + i * 0.062 + 0.035, y + g - 0.035, y + g + 0.035, d - 0.09, d - 0.04, m); }
    k.deco(u - 0.4, u + 0.4, y + 1.14, y + 1.18, d - 0.22, d + 0.04, wood); k.deco(u - 0.05, u + 0.05, y + 1.18, y + 1.26, d - 0.15, d - 0.05, hex(0xb98a3a)); k.deco(u - 0.015, u + 0.015, y + 1.26, y + 1.32, d - 0.115, d - 0.085, hex(0xffc870), 3);
  }
  // front room
  k.deco(-3.9, -1.2, y + 0.004, y + 0.016, 1.5, 4.1, hex(0x9c8a5c));
  k.sofa(-4.3, y, 2.8, 3, hex(0x7a5a3a), 2); k.lowTable(-2.5, y, 2.8, wood, 0.42);
  k.box(W - 0.6, W - 0.05, y, y + 0.55, 1.7, 3.3, wood); k.deco(W - 0.45, W - 0.36, y + 0.62, y + 1.22, 2, 3, dark); k.deco(W - 0.47, W - 0.45, y + 0.66, y + 1.18, 2.04, 2.96, hex(0x24424a), 0.3);
  for (const [u, d] of [[2.1, 1.3], [3, 4.4]]) { k.box(u - 0.22, u + 0.22, y + 0.38, y + 0.44, d - 0.22, d + 0.22, hex(0x2f6fa8)); k.deco(u - 0.22, u + 0.22, y + 0.44, y + 0.9, d + 0.18, d + 0.22, hex(0x2f6fa8)); for (const a of [-1, 1]) for (const c of [-1, 1]) k.deco(u + a * 0.19 - 0.02, u + a * 0.19 + 0.02, y, y + 0.38, d + c * 0.19 - 0.02, d + c * 0.19 + 0.02, hex(0x2f6fa8)); }
  k.plant(W - 0.45, y, 0.85, 1.2);
  // two beds: hers by the wall, his under the window
  const bed = (u: number, c: THREE.Color) => {
    k.box(u - 0.48, u + 0.48, y + 0.2, y + 0.45, 7.5, D - 0.1, hex(0xe8e2d2)); k.deco(u - 0.5, u + 0.5, y + 0.45, y + 0.5, 7.48, D - 0.75, c); k.deco(u - 0.33, u + 0.33, y + 0.45, y + (u < -4 ? 0.635 : 0.58), D - 0.65, D - 0.25, hex(0xf6f3ea));
    k.deco(u - 0.52, u + 0.52, y, y + 0.85, D - 0.1, D - 0.03, wood); for (const s of [-1, 1]) k.deco(u + s * 0.45 - 0.03, u + s * 0.45 + 0.03, y, y + 0.2, 7.52, 7.58, wood);
  };
  // his mother rests in hers all day, with a blanket up to her chest
  const blanket = hex(0x8a4a5c), ease = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  k.b.drape(-4.79, -3.81, 7.47, 8.74, 28, 32, (u, d) => {
    const c = Math.abs(u + 4.3), wide = 0.17 + 0.09 * ease(7.8, 8.5, d);
    // her feet, her knees and her chest; folds where it falls to the mattress
    const high = ease(7.5, 7.66, d) * (0.25 + 0.05 * (1 - ease(7.72, 7.95, d)) + 0.085 * ease(8.3, 8.66, d));
    return y + 0.505 + high * (1 - ease(wide - 0.06, wide + 0.19, c)) + 0.007 * Math.sin(d * 21 + u * 13) * ease(0.1, 0.3, c);
  }, blanket);
  k.col(-W, -3.78, y, y + 1, 7.42, D); // nobody climbs over her
  bed(-4.3, blanket); bed(-1.9, hex(0x3f6a8a));
  k.box(-W + 0.05, -W + 0.6, y, y + 1.9, 5.3, 6.4, hex(0x6b7f7a)); k.deco(-W + 0.6, -W + 0.62, y + 0.1, y + 1.8, 5.83, 5.86, dark);
  // his bag, which is all there is of it
  k.deco(-1.2, -0.85, y, y + 0.28, 8.9, 9.4, hex(0x33402f));
  // kitchen along the back
  k.box(1.2, W - 0.05, y, y + 0.86, D - 0.62, D - 0.03, hex(0xcfc6b0)); k.deco(1.16, W - 0.03, y + 0.86, y + 0.9, D - 0.66, D - 0.03, hex(0x6d6a64));
  k.deco(2.1, 2.8, y + 0.9, y + 1, D - 0.55, D - 0.15, steel); k.deco(2.2, 2.42, y + 1, y + 1.2, D - 0.46, D - 0.24, hex(0x8a4a2a)); k.deco(2.5, 2.72, y + 1, y + 1.14, D - 0.46, D - 0.24, dark);
  k.deco(3.5, 4.1, y + 0.905, y + 0.915, D - 0.52, D - 0.16, steel); k.deco(1.4, 3.4, y + 1.62, y + 1.66, D - 0.3, D - 0.03, wood);
  for (let i = 0; i < 9; i++) k.deco(1.5 + i * 0.21, 1.62 + i * 0.21, y + 1.66, y + 1.8 + (i % 3) * 0.05, D - 0.24, D - 0.1, hex([0xb5483a, 0xd8b24a, 0x5a7a4a, 0xe8e2d2][i % 4]));
  k.box(W - 0.72, W - 0.05, y, y + 1.55, 7.9, 8.6, hex(0xe6e8e6)); k.deco(W - 0.74, W - 0.72, y + 1, y + 1.02, 7.92, 8.58, dark);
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
