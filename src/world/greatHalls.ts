import { type P3, carver, inRoom, turnedTo } from './carve';
import { type Kit, type RGB, hex, made } from './interiorKit';
import type { Plan } from './interiors';
import { MUSEUM, MUSEUM_DOOR, hasMuseum } from './museum';
import { THEATRE, THEATRE_DOOR, hasTheatre } from './nelumPokuna';
import { MOSQUE, MOSQUE_DOOR, hasRedMosque } from './redMosque';

// Inside the Red Mosque, the National Museum and the Nelum Pokuna theatre. The rooms are imagined, only the buildings
// around them follow the map. The mosque is a place of prayer: nothing in it is a game, and its rows face Mecca.

const F0 = 0.16;
const RED = hex(0xa9493c), CREAM = hex(0xf1e9dc), WHITE = hex(0xf5f2ea), WOOD = made('wood', 0x6b4427), GOLD = hex(0xc9992f), DARK = hex(0x2a2521);

/** a wall with its skirting; `along` says which way it runs, `face` which side the room is on */
const wall = (k: Kit, u0: number, u1: number, d0: number, d1: number, y0: number, y1: number, c: RGB) => k.box(u0, u1, y0, y1, d0, d1, c);

// ---------------------------------------------------------------- the Red Mosque

/** Mecca lies west by north-west of Colombo (bearing 295 degrees): that way in the axes of the building */
const MECCA = (() => {
  const a = (295 * Math.PI) / 180, x = Math.sin(a), z = -Math.cos(a), f = MOSQUE_DOOR;
  return { u: x * f.ux + z * f.uz, d: x * f.dx + z * f.dz };
})();

function mosque(k: Kit) {
  const put = inRoom(k), c = carver(put), y = F0, green = hex(0x2f6a56), carpet = made('cloth', 0x8c2f2c), H1 = 5.1, H2 = 7.6;
  // ---------- the way in, under the clock tower ----------
  k.room(-1.35, 1.35, y - 0.6, y + 3.6, -1.25, 0.2); k.room(-2.8, 2.8, y - 0.6, y + 4.6, -0.3, 5.6);
  k.col(-1.6, 1.6, y - 1, y, -1.35, 0);
  k.floor(-2.5, 2.5, -0.3, 5.5, y, hex(0xd9d2c4), { tile: 0.8 }); k.deco(-1, 1, y - 0.1, y, -0.46, -0.3, hex(0xd9d2c4));
  k.floor(-2.5, 2.5, -0.3, 5.5, y + 4.4, WHITE, { tile: 0 });
  k.ceilingLights(-2, 2, 0.5, 5, y + 4, y, 3, 0.6);
  for (const s of [-1, 1]) { wall(k, Math.min(s, s * 2.5), Math.max(s, s * 2.5), -0.3, -0.1, y, y + 4, WHITE); k.col(Math.min(s, s * 3), Math.max(s, s * 3), y, y + 5, -0.7, -0.1); wall(k, Math.min(s * 2.5, s * 2.7), Math.max(s * 2.5, s * 2.7), -0.3, 5.4, y, y + 4, WHITE); }
  wall(k, -1, 1, -0.3, -0.1, y + 3, y + 4, WHITE);
  // where the shoes are left
  for (const s of [-1, 1]) {
    const q = k.sub(s * 2.5, 2.7, s > 0 ? 3 : 1);
    q.box(-1.7, 1.7, y, y + 1.35, -0.36, -0.02, WOOD);
    for (let r = 0; r < 4; r++) { q.deco(-1.62, 1.62, y + 0.1 + r * 0.31, y + 0.36 + r * 0.31, -0.375, -0.36, DARK); for (let i = 0; i < 9; i++) if ((i * 7 + r * 5 + (s > 0 ? 1 : 0)) % 4) for (const e of [0, 0.12]) q.deco(-1.5 + i * 0.34 + e, -1.41 + i * 0.34 + e, y + 0.1 + r * 0.31, y + 0.18 + r * 0.31, -0.46, -0.37, hex([0x3a2a1e, 0x1f1f22, 0x7a5a3a, 0x5b6b7a][(i + r) % 4])); }
    q.text(s > 0 ? 'PLEASE LEAVE YOUR SHOES HERE' : 'PLEASE DRESS MODESTLY AND SPEAK SOFTLY', -1.6, 1.6, y + 1.7, y + 1.98, -0.04, '#ffffff', '#2f6a56');
  }
  // ---------- the hall of 1909 ----------
  const A: [number, number, number, number] = [-8.6, 8.6, 5.6, 15.7], B: [number, number, number, number] = [-11.6, 13.7, 16.2, 31.2];
  k.room(A[0] - 0.2, A[1] + 0.2, y - 0.6, y + H1 + 0.35, 5.3, 16.3); k.room(B[0] - 0.2, B[1] + 0.2, y - 0.6, y + H2 + 0.35, 16.1, B[3] + 0.2);
  k.ceilingLights(-8, 8, 6, 15.4, y + H1, y, 4.4, 0.55); k.ceilingLights(-11, 13, 16.8, 31, y + H2, y, 5, 0.62);
  const marble = hex(0xdfd9cc);
  k.floor(A[0], A[1], 5.5, 16.2, y, marble, { tile: 0.9 }); k.floor(B[0], B[1], 16.2, B[3], y, marble, { tile: 0.9 });
  k.floor(A[0], A[1], 5.5, 16.2, y + H1 + 0.4, WHITE, { tile: 0 }); k.floor(B[0], B[1], 16.2, B[3], y + H2 + 0.4, WHITE, { tile: 0 });
  /** white walls with a band of red and white stones and a green line, facing along the kit's -d */
  const clad = (q: Kit, a: number, b: number, h: number) => {
    q.box(a, b, y, y + h, 0, 0.2, WHITE); q.deco(a, b, y, y + 1.1, -0.02, 0, hex(0xe6ddcc)); q.deco(a, b, y + 1.1, y + 1.18, -0.04, 0, green);
    for (let r = 0; r < 3; r++) q.deco(a, b, y + h - 0.75 + r * 0.22, y + h - 0.64 + r * 0.22, -0.02, 0, RED);
  };
  /** a pointed window of coloured glass, with the day behind it */
  const window = (q: Kit, u: number, w: number, h: number) => {
    const p = inRoom(q), hue = [0x9fd0c4, 0xe7c56a, 0xd98a6a, 0x8fb4d8].map(hex), top = (t: number) => y + 1.7 + h * 0.62 + h * 0.38 * Math.cos((t * Math.PI) / 2) ** 0.8;
    for (let i = 0; i < 8; i++) { const a = -1 + i / 4, b = a + 0.25; p([[u + a * w, y + 1.7, -0.035], [u + b * w, y + 1.7, -0.035], [u + b * w, top(Math.abs(b)), -0.035], [u + a * w, top(Math.abs(a)), -0.035]], [0, 0, -1], hue[(i % 2) + (i > 1 && i < 6 ? 2 : 0)], 1.05); }
    for (let i = 0; i <= 4; i++) { const a = -1 + i / 2; q.deco(u + a * w - 0.03, u + a * w + 0.03, y + 1.7, top(Math.abs(a)), -0.06, -0.03, RED); }
    for (const v of [0, 0.31, 0.62]) q.deco(u - w, u + w, y + 1.67 + h * v, y + 1.73 + h * v, -0.06, -0.03, RED);
  };
  for (const [u, r] of [[A[0], 1], [A[1], 3]] as const) { const q = k.sub(u, 10.8, r); clad(q, -5.4, 5.4, H1); for (const e of [-2.8, 2.8]) window(q, e, 0.7, 2); }
  for (const s of [-1, 1]) { const q = k.sub(0, 5.5, 2); clad(q, Math.min(s * 1.7, s * 8.6), Math.max(s * 1.7, s * 8.6), H1); }
  k.sub(0, 5.5, 2).box(-1.7, 1.7, y + 3.4, y + H1, 0, 0.2, WHITE);
  { const q = k.sub(0, B[3], 0); clad(q, B[0], B[1], H2); for (const e of [-8.6, -3.6, 1.4, 6.4, 11.2]) window(q, e, 0.9, 3.4); }
  { const q = k.sub(B[0], 23.7, 1); clad(q, -7.5, 7.5, H2); for (const e of [-4.6, 0, 4.6]) window(q, e, 0.9, 3.4); }
  { const q = k.sub(B[1], 23.7, 3); clad(q, -7.5, 7.5, H2); for (const e of [1.4, 5.4]) window(q, -e, 0.9, 3.4); }
  { const q = k.sub(0, 16.2, 2); clad(q, 8.6, 11.6, H2); clad(q, -13.7, -8.6, H2); q.box(-8.6, 8.6, y + H1, y + H2, 0, 0.2, WHITE); }

  // ---------- striped columns and arches ----------
  const stones: [RGB, RGB] = [RED, CREAM];
  const column = (u: number, d: number, top: number, r = 0.3) => {
    c.round(u, d, [[r * 1.45, y], [r * 1.45, y + 0.3], [r * 1.1, y + 0.4]], 10, CREAM);
    const line: [number, number][] = [], n = Math.round((top - 0.85 - (y + 0.4)) / 0.32);
    for (let i = 0; i <= n; i++) line.push([r, y + 0.4 + ((top - 0.85 - y - 0.4) * i) / n]);
    c.round(u, d, line, 10, (i) => stones[i % 2]);
    c.round(u, d, [[r, top - 0.85], [r * 1.2, top - 0.75], [r * 1.05, top - 0.65], [r * 1.55, top - 0.15], [r * 1.6, top]], 10, GOLD);
    k.col(u - r, u + r, y, top, d - r, d + r);
  };
  for (const [d, t] of [[10.6, 0.22], [15.95, 0.26]] as const) {
    for (const u of [-5.73, 0, 5.73]) c.arch(u, 2.87, 2.4, y + 2.3, y + H1, d - t, d + t, WHITE, stones);
    for (const u of [-2.87, 2.87]) column(u, d, y + 2.3); for (const u of [-8.45, 8.45]) column(u, d, y + 2.3, 0.26);
  }
  for (const d of [21.2, 26.2]) {
    for (let i = 0; i < 5; i++) c.arch(B[0] + 2.53 + i * 5.06, 2.53, 2.1, y + 3.9, y + H2, d - 0.22, d + 0.22, WHITE, stones);
    for (let i = 1; i < 5; i++) column(B[0] + i * 5.06, d, y + 3.9);
  }

  // ---------- the carpet: rows across the building, square to Mecca ----------
  const l = Math.hypot(MECCA.u, MECCA.d), q0 = MECCA.u / l, q1 = MECCA.d / l;
  for (const [a, b, e, f] of [[A[0] + 0.3, A[1] - 0.3, 6.6, 15.5], [B[0] + 0.35, B[1] - 0.35, 16.5, B[3] - 0.35]]) {
    k.deco(a, b, y + 0.004, y + 0.014, e, f, carpet); k.deco(a + 0.12, b - 0.12, y + 0.006, y + 0.017, e + 0.12, f - 0.12, GOLD); k.deco(a + 0.18, b - 0.18, y + 0.008, y + 0.02, e + 0.18, f - 0.18, carpet);
    const p0 = a + 0.25, p1 = b - 0.25, r0 = e + 0.25, r1 = f - 0.25;
    /** a line across the carpet at distance m along the way to Mecca, w wide */
    const line = (m: number, w: number, col: RGB) => {
      let lo = -99, hi = 99;
      // points are m * q + t * (-q1, q0)
      for (const [o, v, n0, n1] of [[m * q0, -q1, p0, p1], [m * q1, q0, r0, r1]]) { const s = (n0 - o) / v, t = (n1 - o) / v; lo = Math.max(lo, Math.min(s, t)); hi = Math.min(hi, Math.max(s, t)); }
      if (hi - lo < 0.3) return;
      const at = (n: number, t: number): P3 => [(m + n) * q0 - t * q1, y + 0.026, (m + n) * q1 + t * q0];
      put([at(-w, lo), at(w, lo), at(w, hi), at(-w, hi)], [0, 1, 0], col);
    };
    for (let m = -40; m < 20; m += 1.25) { line(m, 0.035, CREAM); line(m - 0.12, 0.015, GOLD); }
  }

  // ---------- the niche that shows the way to Mecca, across the corner, and the steps for the Friday sermon ----------
  {
    const C0: P3 = [B[1], 0, B[2] + 4.6], C1: P3 = [B[1] - 4.6, 0, B[2]], a = Math.atan2(-1, 1), N = carver(turnedTo(put, (C0[0] + C1[0]) / 2, (C0[2] + C1[2]) / 2, a)), half = 3.25;
    // (d looks into the room)
    const top = y + H2, w = 0.95, sp = y + 2.1;
    for (const s of [-1, 1]) { N.box(Math.min(s * w, s * half), Math.max(s * w, s * half), y, sp, -0.05, 0, WHITE); N.box(Math.min(s * 2.3, s * half), Math.max(s * 2.3, s * half), sp, top, -0.05, 0, WHITE); }
    N.arch(0, 2.3, w, sp, top, -0.05, 0, WHITE, stones, 0.42, 16);
    // the hollow, tiled in green and gold
    const M = 10, tile = [green, hex(0x3b8069)];
    for (let i = 0; i < M; i++) {
      const t0 = (i / M) * Math.PI, t1 = ((i + 1) / M) * Math.PI, m = (t0 + t1) / 2, p = (t: number, h: number, r = 1): P3 => [-Math.cos(t) * w * r, h, -Math.sin(t) * w * r];
      for (let h = 0; h < 5; h++) N.put([p(t0, y + (sp - y) * (h / 5)), p(t1, y + (sp - y) * (h / 5)), p(t1, y + (sp - y) * ((h + 1) / 5)), p(t0, y + (sp - y) * ((h + 1) / 5))], [Math.cos(m), 0, Math.sin(m)], tile[(i + h) % 2]);
      for (let h = 0; h < 4; h++) { const e0 = (h / 4) * (Math.PI / 2), e1 = ((h + 1) / 4) * (Math.PI / 2), P = (t: number, e: number) => p(t, sp + Math.sin(e) * w, Math.max(0.001, Math.cos(e))); N.put([P(t0, e0), P(t1, e0), P(t1, e1), P(t0, e1)], [Math.cos(m) * Math.cos(e0), -Math.sin(e0), Math.sin(m) * Math.cos(e0)], h % 2 ? GOLD : green); }
      N.put([p(t0, y + 0.03), p(t1, y + 0.03), [0, y + 0.03, 0]], [0, 1, 0], carpet);
    }
    for (const s of [-1, 1]) { N.round(s * 1.2, 0.12, [[0.16, y], [0.16, y + 0.2], [0.1, y + 0.3], [0.1, sp - 0.3], [0.18, sp - 0.05], [0.18, sp + 0.02]], 10, GOLD); N.box(s * 1.75 - 0.32, s * 1.75 + 0.32, y + 1.2, y + 1.9, 0, 0.03, green); N.box(s * 1.75 - 0.24, s * 1.75 + 0.24, y + 1.28, y + 1.82, 0.03, 0.05, CREAM); }
    N.box(-half, half, y + 4.6, y + 4.72, 0, 0.06, green); N.box(-half, half, y + 5.5, y + 5.62, 0, 0.06, green);
    for (let i = 0; i < 13; i++) { const u = -3 + i * 0.5; N.put([[u - 0.2, y + 5.1, 0.03], [u, y + 5.38, 0.03], [u + 0.2, y + 5.1, 0.03], [u, y + 4.82, 0.03]], [0, 0, 1], i % 2 ? RED : GOLD); }
    // the wooden steps beside it
    const S = carver(turnedTo(put, (C0[0] + C1[0]) / 2 + 2.2, (C0[2] + C1[2]) / 2 + 2.9, a));
    for (let i = 0; i < 4; i++) S.box(-0.45, 0.45, y, y + 0.28 * (i + 1), 0.9 - i * 0.32, 1.25 - i * 0.32, WOOD);
    S.box(-0.45, 0.45, y, y + 1.12, -0.9, -0.05, WOOD); for (const s of [-1, 1]) for (const d of [-0.85, -0.08]) S.box(s * 0.42 - 0.04, s * 0.42 + 0.04, y + 1.12, y + 3, d - 0.04, d + 0.04, WOOD);
    S.box(-0.52, 0.52, y + 3, y + 3.12, -0.97, 0.02, WOOD); S.round(0, -0.47, [[0.42, y + 3.12], [0.46, y + 3.3], [0.36, y + 3.55], [0.12, y + 3.75], [0, y + 3.95]], 12, green);
    for (let i = 0; i < 5; i++) { const t = (i + 0.5) / 5; k.col(C1[0] + 4.6 * t - 0.5, B[1], y, top, B[2], C1[2] + 4.6 * t + 0.1); }
    k.col(B[1] - 1.5, B[1], y, y + 3, B[2] + 4.2, B[2] + 6.6);
  }
  k.chandelier(-1.5, y + H2, 23.7, 1.25, 1.9); k.chandelier(8.6, y + H2, 23.7, 1.0, 1.9); k.chandelier(0, y + H1, 8.4, 0.7, 0.9);
  // books on their shelves, and the board of prayer times
  for (const e of [-3.4, 3.4]) { const q = k.sub(0, B[3], 0); q.box(e - 1, e + 1, y, y + 1.5, -0.34, -0.02, WOOD); for (let r = 0; r < 3; r++) for (let i = 0; i < 14; i++) q.deco(e - 0.9 + i * 0.13, e - 0.8 + i * 0.13, y + 0.16 + r * 0.46, y + 0.48 + r * 0.46, -0.37, -0.34, hex([0x2f6a56, 0x7a2430, 0x1f3f6a, 0x8a6a2a][(i + r) % 4])); }
  { const q = k.sub(A[0], 10.8, 1); q.deco(-1, 1, y + 1.5, y + 3.2, -0.06, -0.02, green); ['PRAYER TIMES', 'FAJR   DHUHR', 'ASR   MAGHRIB', 'ISHA   JUMU’AH'].forEach((t, i) => q.text(t, -0.9, 0.9, y + 2.82 - i * 0.4, y + 3.1 - i * 0.4, -0.07, i ? '#ffffff' : '#ffe3a0')); }
  // a few men talking quietly after prayers
  k.person(-6.4, y, 8.2, 1, 0.3, undefined, 'faithful'); k.person(-5.3, y, 8.5, -1, -0.2, undefined, 'faithful'); k.person(-9.4, y, 28.4, 0.6, -1, undefined, 'faithful'); k.person(4.2, y, 28.9, -1, 0.2, undefined, 'faithful'); k.person(3.1, y, 29.1, 1, 0, undefined, 'faithful');
}

// ---------------------------------------------------------------- the National Museum

function museum(k: Kit) {
  const put = inRoom(k), c = carver(put), y = F0, H = 4.9, W = 21, D = 17.6, stone = hex(0xcfc6b4), maroon = made('cloth', 0x6d2430), cool = hex(0xe6e2d6);
  k.entrance('', 3.6, 3.2, 1.35, y, { canopy: false, frame: hex(0xf1eee4), floor: stone, wall: cool, apron: 1.6 });
  k.room(-W - 0.3, W + 0.3, y - 0.6, y + H + 0.35, 0.05, D + 0.3);
  k.ceilingLights(-W + 0.8, W - 0.8, 1, D - 0.8, y + H, y, 5, 0.5);
  k.floor(-W, W, 0.35, D, y, stone, { tile: 1 }); k.floor(-W, W, 0.35, D, y + H + 0.4, cool, { tile: 0 });
  const clad = (q: Kit, a: number, b: number, col: RGB) => { q.box(a, b, y, y + H, -0.02, 0.22, col); q.deco(a, b, y, y + 0.2, -0.06, -0.02, WOOD); q.deco(a, b, y + H - 0.35, y + H, -0.1, -0.02, WHITE); };
  clad(k.sub(0, 0.35, 2), -W, -1.8, cool); clad(k.sub(0, 0.35, 2), 1.8, W, cool); k.sub(0, 0.35, 2).box(-1.8, 1.8, y + 3.2, y + H, -0.02, 0.22, cool);
  clad(k.sub(-W, 9, 1), -8.7, 8.7, hex(0xc9d3cf)); clad(k.sub(W, 9, 3), -8.7, 8.7, hex(0xd8c3b6));
  clad(k.sub(0, D, 0), -W, -7.2, hex(0xc9d3cf)); clad(k.sub(0, D, 0), -7.2, 7.2, cool); clad(k.sub(0, D, 0), 7.2, W, hex(0xd8c3b6));
  // two arched walls between the three rooms
  for (const s of [-1, 1]) {
    const q = k.sub(s * 7.2, 9, 1), t = carver(inRoom(q));
    for (const e of [-5.8, 0, 5.8]) t.arch(e, 2.9, 2, y + 2.3, y + H, -0.2, 0.2, cool, [WHITE, hex(0xe4dccb)], 0.26);
    for (const [a, b] of [[-8.7, -7.8], [-3.8, -2], [2, 3.8], [7.8, 8.7]]) q.box(a, b, y, y + 2.3, -0.2, 0.2, cool);
  }
  /** a glass case: what lies in it goes on top of its plinth, at the height it returns */
  const glassCase = (u: number, d: number, w: number, l: number, h: number, foot = 0.8) => {
    k.box(u - w, u + w, y, y + foot, d - l, d + l, WOOD); k.deco(u - w + 0.05, u + w - 0.05, y + foot, y + foot + 0.015, d - l + 0.05, d + l - 0.05, maroon);
    for (const s of [-1, 1]) { k.pane(u - w, u + w, y + foot, y + foot + h, d + s * l, d + s * l); k.pane(u + s * w, u + s * w, y + foot, y + foot + h, d - l, d + l); }
    k.deco(u - w - 0.02, u + w + 0.02, y + foot + h, y + foot + h + 0.07, d - l - 0.02, d + l + 0.02, DARK); for (const a of [-1, 1]) for (const b of [-1, 1]) k.deco(u + a * w - 0.02, u + a * w + 0.02, y + foot, y + foot + h, d + b * l - 0.02, d + b * l + 0.02, DARK);
    k.col(u - w, u + w, y, y + foot + h, d - l, d + l);
    return y + foot + 0.015;
  };
  const label = (q: Kit, u: number, h: number, d: number, title: string, line: string) => { q.deco(u - 0.95, u + 0.95, y + h, y + h + 0.42, d - 0.03, d, WHITE); q.text(title, u - 0.9, u + 0.9, y + h + 0.21, y + h + 0.39, d - 0.035, '#2a2521'); q.text(line, u - 0.9, u + 0.9, y + h + 0.04, y + h + 0.18, d - 0.035, '#5a5248'); };

  // ---------- the middle: stone and bronze. The seated Buddha itself is placed in museum.ts ----------
  k.text('COLOMBO NATIONAL MUSEUM · 1877', -2.8, 2.8, y + 4.0, y + 4.35, D - 0.06, '#4a3a28');
  k.box(-1.7, 1.7, y, y + 0.9, 13.6, 16.4, hex(0x8f8a7e)); k.deco(-1.8, 1.8, y + 0.9, y + 1, 13.5, 16.5, hex(0xa39d90));
  c.put([[-2.2, y, D - 0.04], [2.2, y, D - 0.04], [2.2, y + 3.9, D - 0.04], [-2.2, y + 3.9, D - 0.04]], [0, 0, -1], maroon);
  for (const s of [-1, 1]) { k.box(s * 2.4 - 0.06, s * 2.4 + 0.06, y, y + 0.9, 12.5, 12.62, GOLD); k.deco(Math.min(0, s * 2.4), Math.max(0, s * 2.4), y + 0.76, y + 0.82, 12.54, 12.58, maroon); }
  k.col(-2.5, 2.5, y, y + 2, 12.5, 12.65); label(k, 0, 0.42, 13.5, 'SEATED BUDDHA', 'Stone, Anuradhapura period');
  // a moonstone let into the floor before it: half rings of flame, beasts, vine, geese and lotus
  { const R: [number, number][] = [[2.1, 0x8c8577], [1.85, 0xa69f90], [1.6, 0x857e70], [1.3, 0xaea797], [1.0, 0x8c8577], [0.65, 0xb8b1a1]];
    R.forEach(([r, col], j) => { for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI, b = ((i + 1) / 18) * Math.PI, h = y + 0.012 + j * 0.006; put([[0, h, 11.4], [-Math.cos(a) * r, h, 11.4 - Math.sin(a) * r], [-Math.cos(b) * r, h, 11.4 - Math.sin(b) * r]], [0, 1, 0], hex(col).multiplyScalar(i % 2 ? 0.92 : 1.04)); } });
    k.text('MOONSTONE', -0.8, 0.8, y + 0.05, y + 0.2, 11.42, '#2a2521', '#f1ecdf'); }
  // carved pillars and old stone inscriptions down the sides
  for (const s of [-1, 1]) for (const d of [3.4, 14.6]) { c.round(s * 5.4, d, [[0.42, y], [0.42, y + 0.35], [0.24, y + 0.45], [0.24, y + 1.5], [0.36, y + 1.7], [0.2, y + 1.85], [0.34, y + 2.05], [0.4, y + 2.12], [0, y + 2.13]], 8, hex(0x9a9484)); k.col(s * 5.4 - 0.4, s * 5.4 + 0.4, y, y + 2.1, d - 0.4, d + 0.4); }
  for (const s of [-1, 1]) { const u = s * 5.4, d = 9; k.box(u - 0.6, u + 0.6, y, y + 0.35, d - 0.3, d + 0.3, stone); k.box(u - 0.5, u + 0.5, y + 0.35, y + 2, d - 0.1, d + 0.1, hex(0x8a8476)); for (let i = 0; i < 9; i++) k.deco(u - 0.42, u + 0.42 - ((i * 5) % 4) * 0.07, y + 0.6 + i * 0.145, y + 0.64 + i * 0.145, d - 0.105, d - 0.1, hex(0x5d584d)); }

  // ---------- the kings of Kandy: throne, crown, swords ----------
  {
    const back = k.sub(0, D, 0); back.text('THE KINGS OF KANDY', 11.4, 17, y + 3.7, y + 4.1, -0.04, '#5a1e28');
    const h = glassCase(14.2, 14.4, 2, 1.5, 2.7, 0.35), t = carver(turnedTo(put, 14.2, 14.6, 0));
    t.box(-0.75, 0.75, h, h + 0.12, -0.55, 0.65, GOLD); t.box(-0.62, 0.62, h + 0.12, h + 0.6, -0.4, 0.6, GOLD); t.box(-0.56, 0.56, h + 0.6, h + 0.7, -0.38, 0.45, maroon);
    t.box(-0.62, 0.62, h + 0.7, h + 1.75, 0.45, 0.6, GOLD); t.box(-0.46, 0.46, h + 0.8, h + 1.6, 0.42, 0.45, maroon);
    for (const s of [-1, 1]) { t.box(s * 0.62 - 0.08, s * 0.62 + 0.08, h + 0.7, h + 1, -0.42, 0.5, GOLD); t.round(s * 0.62, -0.42, [[0, h + 0.86], [0.13, h + 0.92], [0.15, h + 1.02], [0.08, h + 1.14], [0, h + 1.18]], 8, GOLD); }
    // the sun over its back
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, b = ((i + 1) / 16) * Math.PI * 2, m = (a + b) / 2, r = 0.2, q = 0.38, at = (x: number, l: number): P3 => [Math.sin(x) * l, h + 1.95 + Math.cos(x) * l, 0.5]; t.put([[0, h + 1.95, 0.49], at(a, r), at(b, r)], [0, 0, -1], hex(0xe2b84a)); t.put([at(a, r), at(m, q), at(b, r)], [0, 0, -1], GOLD); }
    label(k, 14.2, 0.02, 12.88, 'THRONE OF THE KANDYAN KINGS', 'Gilt wood and crimson velvet, 1690s');
    const g = glassCase(10.2, 8.2, 0.55, 0.55, 0.9, 0.95); c.round(10.2, 8.2, [[0.2, g], [0.24, g + 0.05], [0.22, g + 0.16], [0.27, g + 0.2], [0.2, g + 0.3], [0.21, g + 0.36], [0.1, g + 0.46], [0.04, g + 0.52], [0.06, g + 0.57], [0, g + 0.66]], 16, (i) => (i === 2 || i === 4 ? maroon : hex(0xe2b84a))); label(k, 10.2, 0.4, 7.64, 'THE CROWN', 'Gold and stones, 18th century');
    const s = glassCase(16.4, 7.6, 1.5, 0.5, 0.45, 0.9);
    for (let i = 0; i < 3; i++) { const d = 7.35 + i * 0.25; k.deco(15.2, 16.9, s + 0.01, s + 0.03, d - 0.025, d + 0.025, hex(0xc4c8c8)); k.deco(16.9, 17.35, s + 0.01, s + 0.06, d - 0.03, d + 0.03, GOLD); k.deco(16.86, 16.92, s + 0.01, s + 0.07, d - 0.09, d + 0.09, GOLD); }
    label(k, 16.4, 0.4, 7.09, 'SWORDS OF THE COURT', 'Kastane with lion heads');
    for (const [d, seed] of [[4, 21], [8.8, 22], [13.6, 23]]) k.sub(W, d, 3).painting(0, y + 2.3, -0.06, 2, 1.5, seed);
    k.sub(0, 0.35, 2).painting(-12, y + 2.3, -0.06, 2.6, 1.6, 24);
    k.person(11.8, y, 10.8, 0.6, 1); k.person(13, y, 10.6, 0.3, 1); k.person(19.4, y, 5, -0.8, 0.4, undefined, 'faithful');
  }
  // ---------- masks, a boat, coins and palm-leaf books ----------
  {
    const back = k.sub(0, D, 0); back.text('MASKS AND CRAFTS', -17, -11.4, y + 3.7, y + 4.1, -0.04, '#1f4a44');
    const faces: [number, number][] = [[0xb8322a, 0xf0c23a], [0x2f7a4a, 0xf0e6d0], [0xe09a2a, 0xb8322a], [0x2a5a9a, 0xf0c23a], [0xd8d0c0, 0xb8322a], [0x7a2a5a, 0x7fb84a]];
    faces.forEach(([a, b], i) => {
      const u = -19.4 + i * 2.2, m = y + 1.95 + (i % 2) * 0.5, d = D - 0.12, face = hex(a), trim = hex(b), ring = (r: number, dd: number, col: RGB, s = 1.25) => { const p: P3[] = []; for (let j = 0; j < 14; j++) { const t = (j / 14) * Math.PI * 2; p.push([u + Math.sin(t) * r, m + Math.cos(t) * r * s, dd]); } put(p, [0, 0, -1], col); };
      // rays or cobras round the head, bulging eyes, teeth
      for (let j = 0; j < 11; j++) { const t = -1.75 + j * 0.35, x = Math.sin(t), h = Math.cos(t); put([[u + x * 0.36 - h * 0.09, m + h * 0.45 + x * 0.09, d], [u + x * 0.68, m + h * 0.8, d], [u + x * 0.36 + h * 0.09, m + h * 0.45 - x * 0.09, d]], [0, 0, -1], j % 2 ? trim : hex(0xb8322a)); }
      ring(0.42, d - 0.03, trim); ring(0.37, d - 0.06, face);
      for (const s of [-1, 1]) { k.deco(u + s * 0.15 - 0.09, u + s * 0.15 + 0.09, m + 0.06, m + 0.2, d - 0.14, d - 0.06, WHITE); k.deco(u + s * 0.15 - 0.035, u + s * 0.15 + 0.035, m + 0.09, m + 0.17, d - 0.16, d - 0.14, DARK); k.deco(u + s * 0.15 - 0.12, u + s * 0.15 + 0.12, m + 0.22, m + 0.27, d - 0.12, d - 0.06, trim); }
      k.deco(u - 0.05, u + 0.05, m - 0.1, m + 0.08, d - 0.18, d - 0.06, face); k.deco(u - 0.2, u + 0.2, m - 0.3, m - 0.16, d - 0.11, d - 0.06, maroon); for (let j = 0; j < 5; j++) k.deco(u - 0.17 + j * 0.075, u - 0.12 + j * 0.075, m - 0.24, m - 0.17, d - 0.13, d - 0.11, WHITE);
    });
    label(k, -14, 0.9, D - 0.06, 'RAKSHA AND SANNI MASKS', 'Danced in the villages of the south coast');
    // an outrigger boat on trestles
    { const d = 10.6, n = 12, X = (i: number) => -19 + (i / n) * 7.4, w = (i: number) => 0.3 * Math.sin((i / n) * Math.PI) ** 0.5 + 0.02, up = (i: number) => 0.3 * (Math.abs(i / n - 0.5) * 2) ** 3, hull = made('wood', 0x5f3d22);
      for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
        put([[X(i), y + 0.6 + up(i), d], [X(i + 1), y + 0.6 + up(i + 1), d], [X(i + 1), y + 0.95 + up(i + 1), d + s * w(i + 1)], [X(i), y + 0.95 + up(i), d + s * w(i)]], [0, -0.5, s * 0.86], hull);
        put([[X(i), y + 0.95 + up(i), d + s * w(i)], [X(i + 1), y + 0.95 + up(i + 1), d + s * w(i + 1)], [X(i + 1), y + 1.35 + up(i + 1), d + s * w(i + 1) * 0.8], [X(i), y + 1.35 + up(i), d + s * w(i) * 0.8]], [0, 0.1, s], hex(0x7a5232));
        put([[X(i), y + 1.3 + up(i), d + s * w(i) * 0.8], [X(i + 1), y + 1.3 + up(i + 1), d + s * w(i + 1) * 0.8], [X(i + 1), y + 0.65 + up(i + 1), d], [X(i), y + 0.65 + up(i), d]], [0, 0.4, -s * 0.9], hex(0x4a2f1a));
      }
      for (const u of [-17.2, -13.4]) { k.box(u - 0.08, u + 0.08, y, y + 0.68, d - 0.3, d + 0.3, WOOD); k.deco(u - 0.04, u + 0.04, y + 1.36, y + 1.43, d - 1.7, d + 0.35, hex(0x8a6a42)); k.deco(u - 0.04, u + 0.04, y + 0.85, y + 1.4, d - 1.72, d - 1.64, hex(0x8a6a42)); }
      k.deco(-18, -12.6, y + 0.68, y + 0.86, d - 1.8, d - 1.6, hull); k.col(-19, -11.6, y, y + 1.6, d - 1.85, d + 0.4); label(k, -15.3, 0.25, d - 1.86, 'OUTRIGGER CANOE', 'Sewn with coconut rope, no nails'); }
    // coins, and books written on palm leaves
    const p = glassCase(-10.4, 4.4, 1.3, 0.5, 0.35, 0.9); for (let i = 0; i < 27; i++) c.round(-11.4 + (i % 9) * 0.25, 4.15 + Math.floor(i / 9) * 0.25, [[0.07, p], [0.07, p + 0.02], [0, p + 0.021]], 9, hex([0xc9992f, 0xb8bcbc, 0x9a6a3a][Math.floor(i / 9)])); label(k, -10.4, 0.4, 3.89, 'COINS OF THE ISLAND', 'Roman, Chola, Dutch and British');
    const o = glassCase(-16, 4.4, 1.3, 0.5, 0.35, 0.9); for (let i = 0; i < 4; i++) { const u = -16.9 + i * 0.6; k.deco(u - 0.24, u + 0.24, o, o + 0.07, 4.05, 4.75, hex(0xc8ac74)); k.deco(u - 0.25, u + 0.25, o + 0.07, o + 0.1, 4.04, 4.76, hex([0x8a2a24, 0x2f5a3a, 0x8a6a2a, 0x3a3a6a][i])); for (let j = 0; j < 4; j++) k.deco(u - 0.2, u + 0.2, o + 0.1, o + 0.103, 4.15 + j * 0.14, 4.17 + j * 0.14, GOLD); } label(k, -16, 0.4, 3.89, 'OLA LEAF BOOKS', 'Written with a steel point on palm leaf');
    for (const [d, seed] of [[4, 31], [14, 33]]) k.sub(-W, d, 1).painting(0, y + 2.3, -0.06, 2, 1.5, seed);
    k.person(-13.4, y, 14.8, 0.2, 1); k.person(-17.2, y, 6.6, 0.5, 1); k.person(-9.6, y, 6.4, -0.4, -1, [-9.2, 14.6]);
  }
  k.box(3.2, 5.4, y, y + 1, 1.6, 2.2, WOOD); k.text('TICKETS', 3.5, 5.1, y + 0.45, y + 0.75, 1.58, '#ffe9b8'); k.person(4.3, y, 2.8, -0.3, -1); k.person(2.2, y, 8.6, -0.3, 1);
  for (const s of [-1, 1]) { k.plant(s * 6.3, y, 1.2, 2); const b = k.sub(s * 3.6, 7.2, 1); b.box(-0.9, 0.9, y + 0.38, y + 0.46, -0.25, 0.25, WOOD); for (const e of [-0.75, 0.75]) b.box(e - 0.05, e + 0.05, y, y + 0.38, -0.2, 0.2, WOOD); }
}

// ---------------------------------------------------------------- the Nelum Pokuna theatre

function theatre(k: Kit) {
  const put = inRoom(k), c = carver(put), y = F0, HF = 6.2, HA = 11.5, blush = hex(0xe9d3cf), pale = hex(0xf0ebe4), wine = made('cloth', 0x7a1f2e), oak = made('wood', 0x9a6a3f), night = hex(0x2c2624);
  k.entrance('', 5.2, 3.4, 0.8, y, { canopy: false, frame: hex(0xd9d5cd), floor: hex(0xd8d0c4), wall: pale, apron: 2 });
  // ---------- the foyer, glass towards the garden ----------
  k.room(-17.8, 17.8, y - 0.6, y + HF + 0.35, 0.05, 12.2);
  k.ceilingLights(-17, 17, 1, 11.4, y + HF, y, 5, 0.6);
  k.floor(-17.5, 17.5, 0.35, 12, y, hex(0xdcd5ca), { tile: 1.2 }); k.floor(-17.5, 17.5, 0.35, 12, y + HF + 0.4, pale, { tile: 0 });
  { const f = k.sub(0, 0.35, 2); f.window(-17.5, -2.75, y, y + 4.6, 0, 2.4); f.window(2.75, 17.5, y, y + 4.6, 0, 2.4); f.box(-17.5, 17.5, y + 4.6, y + HF, -0.02, 0.25, pale); f.box(-2.75, 2.75, y + 3.4, y + 4.6, -0.02, 0.25, pale); }
  k.sub(-17.5, 6.2, 1).box(-5.9, 5.9, y, y + HF, -0.02, 0.25, blush); k.sub(17.5, 6.2, 3).box(-5.9, 5.9, y, y + HF, -0.02, 0.25, blush);
  // the wall to the auditorium, with a doorway either side
  const DO = 7.2;
  for (const [a, b] of [[-17.5, -DO - 1.5], [-DO + 1.5, DO - 1.5], [DO + 1.5, 17.5]]) k.box(a, b, y, y + HF, 12, 12.3, blush);
  for (const s of [-1, 1]) { k.box(s * DO - 1.5, s * DO + 1.5, y + 2.8, y + HF, 12, 12.3, blush); k.text(s > 0 ? 'STALLS LEFT' : 'STALLS RIGHT', s * DO - 1.3, s * DO + 1.3, y + 3, y + 3.35, 11.97, '#ffffff', '#7a1f2e'); }
  // a great lotus on the wall, after the flower the theatre is shaped like
  { const at = (a: number, r: number): P3 => [Math.sin(a) * r, y + 2.7 + Math.cos(a) * r, 11.96];
    for (const [n, r, w, q, col] of [[16, 2.2, 0.17, 0, 0xd98a9a], [16, 1.75, 0.17, 0.5, 0xeab0b8], [8, 1.2, 0.3, 0.25, 0xf6dcdc]] as const) for (let i = 0; i < n; i++) { const a = ((i + q) / n) * Math.PI * 2; put([[0, y + 2.7, 11.96 - (3 - r) * 0.02], at(a - w, r * 0.62), at(a, r), at(a + w, r * 0.62)].map((p): P3 => [p[0], p[1], 11.96 - (3 - r) * 0.02]), [0, 0, -1], hex(col).multiplyScalar(i % 2 ? 0.95 : 1.05)); }
    put(Array.from({ length: 12 }, (_, i): P3 => { const p = at((i / 12) * Math.PI * 2, 0.4); return [p[0], p[1], 11.9]; }), [0, 0, -1], GOLD); }
  k.text('NELUM POKUNA THEATRE', -3.4, 3.4, y + 5.3, y + 5.8, 11.95, '#7a1f2e');
  k.box(11, 16, y, y + 1.05, 8.2, 8.8, oak); k.text('BOX OFFICE', 12, 15, y + 0.4, y + 0.8, 8.18, '#ffffff'); k.person(12.4, y, 9.5, 0, -1); k.person(14.6, y, 9.5, 0.2, -1); k.person(13, y, 6.9, 0, 1);
  for (const [u, t] of [[-15.6, 0], [-12.4, 1]] as const) { k.box(u - 1, u + 1, y, y + 2.7, 10.4, 10.5, night); k.text(t ? 'KANDYAN DRUMS' : 'THE LAST TRAM', u - 0.9, u + 0.9, y + 1.9, y + 2.35, 10.38, '#ffd98a'); k.text(t ? 'Every Saturday, 7.00 pm' : 'A play about old Colombo', u - 0.9, u + 0.9, y + 1.45, y + 1.7, 10.38, '#ffffff'); k.deco(u - 0.8, u + 0.8, y + 0.3, y + 1.3, 10.37, 10.39, t ? hex(0xa8432e) : hex(0x3f6a78)); }
  for (const s of [-1, 1]) { k.sofa(s * 9, y, 3.2, 0, wine, 2.6); k.sofa(s * 13, y, 3.2, 0, wine, 2.6); k.plant(s * 16.6, y, 1.3, 2.4); k.plant(s * 3.6, y, 1.2, 2); }
  k.chandelier(0, y + HF, 5.6, 1.5, 1.2); k.person(-8.4, y, 5.2, 1, 0); k.person(-7.2, y, 5.3, -1, 0); k.person(3.2, y, 8, -0.4, 1, [-3.4, 8.6]);

  // ---------- the auditorium ----------
  const D0 = 12.3, D1 = 46, S = 34.6, W = 16;
  k.room(-W - 0.3, W + 0.3, y - 0.6, y + HA + 0.35, D0 - 0.4, D1 + 0.3);
  k.ceilingLights(-W + 1, W - 1, D0 + 0.6, S - 1, y + HA, y, 7, 0.55, hex(0xffe2b8)); k.ceilingLights(-9, 9, S + 1, D1 - 1, y + HA, y + 1, 5, 0.85);
  k.floor(-W, W, D0, D1, y, hex(0x5a3f33), { tile: 0 }); k.floor(-W, W, D0, D1, y + HA + 0.4, night, { tile: 0, under: night });
  k.box(-W, W, y, y + HA, D1 - 0.05, D1 + 0.2, night); for (const s of [-1, 1]) k.box(Math.min(s * 12.2, s * W), Math.max(s * 12.2, s * W), y + 1.05, y + HA, S + 2.05, S + 2.3, oak); k.box(-12.2, 12.2, y + 9.4, y + HA, S + 2.05, S + 2.3, oak, { solid: false });
  k.sub(0, D0, 2).box(-W, W, y + 2.8, y + HA, -0.02, 0.1, oak); for (const [a, b] of [[-W, -DO - 1.5], [-DO + 1.5, DO - 1.5], [DO + 1.5, W]]) k.sub(0, D0, 2).box(a, b, y, y + 2.8, -0.02, 0.1, oak);
  for (const [u, r] of [[-W, 1], [W, 3]] as const) { const q = k.sub(u, (D0 + D1) / 2, r), L = (D1 - D0) / 2; q.box(-L, L, y, y + HA, 0, 0.25, oak); for (let i = 0; i < 11; i++) { const e = -L + 1 + i * 2.05; q.deco(e, e + 1.5, y + 1.2, y + HA - 1, -0.22 - (i % 2) * 0.12, 0, oak.clone().multiplyScalar(i % 2 ? 1.12 : 0.9)); } }
  // curved boards under the ceiling, for the sound
  for (let i = 0; i < 5; i++) k.deco(-13, 13, y + HA - 1.5 + i * 0.12, y + HA - 1.42 + i * 0.12, D0 + 2.6 + i * 4, D0 + 5.4 + i * 4, oak);
  // three blocks of seats with two aisles between them
  for (let r = 0; r < 14; r++) {
    const d = 16 + r * 1.2;
    for (const [a, n] of [[-14.3, 9], [-5.13, 17], [8.9, 9]] as const) {
      for (let i = 0; i < n; i++) { const u = a + i * 0.6; k.deco(u + 0.04, u + 0.56, y + 0.38, y + 0.5, d, d + 0.48, wine); k.deco(u + 0.04, u + 0.56, y + 0.42, y + 1, d - 0.1, d, wine.clone().multiplyScalar(0.85)); }
      k.deco(a, a + n * 0.6, y, y + 0.38, d + 0.05, d + 0.35, night); k.col(a, a + n * 0.6, y, y + 0.95, d - 0.1, d + 0.5);
    }
  }
  // the stage: steps at both ends, a gilt frame, red curtains drawn aside and a painted city behind
  k.box(-12, 12, y, y + 1.05, S, D1, oak); k.deco(-12, 12, y + 1.05, y + 1.07, S, D1, hex(0xb98a58));
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) k.box(s * 13.4 - 1.3, s * 13.4 + 1.3, y, y + 0.35 * (i + 1), S + 0.4 + i * 0.5, i === 2 ? D1 : S + 0.9 + i * 0.5, oak);
  for (const s of [-1, 1]) { k.box(s * 11.6 - 0.6, s * 11.6 + 0.6, y + 1.05, y + 8.6, S + 2, S + 2.4, GOLD); for (let i = 0; i < 9; i++) c.round(s * (10.8 - i * 0.36), S + 2.7, [[0.2, y + 1.07], [0.17, y + 5], [0.22, y + 8.6]], 6, wine.clone().multiplyScalar(i % 2 ? 1.1 : 0.85)); }
  k.box(-12.2, 12.2, y + 8.2, y + 9.4, S + 2, S + 2.4, GOLD, { solid: false }); for (let i = 0; i < 24; i++) k.deco(-11 + i * 0.92, -10.12 + i * 0.92, y + 7.3 - (i % 2) * 0.12, y + 8.3, S + 2.5, S + 2.6, wine.clone().multiplyScalar(i % 2 ? 1.05 : 0.88));
  { const d = D1 - 0.3; put([[-12, y + 1.05, d], [12, y + 1.05, d], [12, y + 4, d], [-12, y + 4, d]], [0, 0, -1], hex(0xf0a868), 0.95); put([[-12, y + 4, d], [12, y + 4, d], [12, y + 9.4, d], [-12, y + 9.4, d]], [0, 0, -1], hex(0x6a78b0), 0.9);
    for (let i = 0; i < 22; i++) { const u = -11.6 + i * 1.06, h = 1.4 + ((i * 7) % 5) * 0.45; k.deco(u, u + 0.95, y + 1.05, y + 1.05 + h, d - 0.1, d - 0.05, hex(0x3a3350), 0.9); }
    k.deco(2.35, 2.65, y + 1.05, y + 6.2, d - 0.14, d - 0.1, hex(0x5a4a78), 0.95); c.round(2.5, d - 0.4, [[0.1, y + 6], [0.6, y + 6.4], [0.7, y + 6.9], [0.4, y + 7.4], [0.05, y + 7.6], [0, y + 8.4]], 10, hex(0xc85a96), 0.95); }
  // two pairs of Kandyan drums wait for the evening
  for (const u of [-4, -2.2, 5, 6.8]) { const d = S + 5.6, h = y + 1.07; k.deco(u - 0.35, u + 0.35, h, h + 0.42, d - 0.2, d + 0.2, oak); c.round(u, d, [[0, h + 0.42], [0.2, h + 0.42], [0.27, h + 0.75], [0.2, h + 1.08], [0, h + 1.08]], 12, (i) => (i === 0 || i === 3 ? CREAM : i === 1 ? hex(0xa8432e) : hex(0x8a3524))); k.col(u - 0.35, u + 0.35, h, h + 1.1, d - 0.3, d + 0.3); }
  k.person(-2.8, y + 1.07, S + 4.2, 0.2, -1); k.person(1, y + 1.07, S + 4.6, -0.1, -1); k.person(6, y, 14.4, 0, 1);
}

export function hallPlans(): Plan[] {
  const out: Plan[] = [];
  if (hasRedMosque()) out.push({ name: MOSQUE, f: MOSQUE_DOOR, draw: mosque });
  if (hasMuseum()) out.push({ name: MUSEUM, f: MUSEUM_DOOR, draw: museum });
  if (hasTheatre()) out.push({ name: THEATRE, f: THEATRE_DOOR, draw: theatre });
  return out;
}
