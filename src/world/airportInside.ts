import * as THREE from 'three';
import { BIA, DOM, PLAN, SMALL, at, uv } from './airportSite';
import { gateSpot } from './airports';
import { doorOf } from '../player/airliners';
import { frame, type Frame } from './towerKit';
import { hex, indoor, PALETTE, type Kit, type RGB } from './interiorKit';
import type { BoardRow } from './flights';
import type { Plan } from './interiors';

// Inside the airports. Bandaranaike: check-in and security on one side, baggage and arrivals on the other, escalators in
// the middle up to the long pier with its pitched white ceiling, blue ribs and skylight, and a way down to the apron at
// its far end. Shop and airline names are made up, apart from SriLankan.

const Y = 0.16, UP = 4.9, H = 8.8, LOW = 4.3;
const STONE = hex(0xd8ccb6), WALL = hex(0xecebe6), BLUE = hex(0x2a5fae), RED = hex(0xb4232c), GREY = hex(0xb5b9bb), YELLOW = '#f2c230', INK = '#1c1c1c', NAVY = '#17335e', CEIL = hex(0xf3f3ef);

// ---------- the screens ----------
const screens = new Map<string, { c: HTMLCanvasElement; t: THREE.CanvasTexture; m: THREE.MeshBasicMaterial; said: string }>();
function screen(key: string) {
  let s = screens.get(key);
  if (!s) {
    const c = document.createElement('canvas'); c.width = 768; c.height = 384;
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    screens.set(key, (s = { c, t, m: new THREE.MeshBasicMaterial({ map: t }), said: '' }));
  }
  return s;
}
const TONE: Record<string, string> = { Boarding: '#6fe08a', Landed: '#6fe08a', 'Gate closed': '#ff8a70', Departing: '#ffd35c', Landing: '#ffd35c', Holding: '#ff8a70' };
/** writes the flights on the screens, when anything has changed */
export function showFlights(big: boolean, b: { out: BoardRow[]; in: BoardRow[] }, clock: string) {
  for (const [side, rows] of [['out', b.out], ['in', b.in]] as const) {
    const s = screen(`${big ? 'big' : 'small'}-${side}`), said = clock + JSON.stringify(rows);
    if (s.said === said) continue;
    s.said = said;
    const g = s.c.getContext('2d')!, W = 768;
    g.fillStyle = '#0c1a30'; g.fillRect(0, 0, W, 384);
    g.fillStyle = side === 'out' ? '#f2c230' : '#2f7fd6'; g.fillRect(0, 0, W, 54);
    g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = side === 'out' ? '#141414' : '#fff'; g.font = '700 32px "Segoe UI", Arial, sans-serif'; g.fillText(side === 'out' ? 'Departures' : 'Arrivals', 18, 28);
    g.textAlign = 'right'; g.fillText(clock, W - 18, 28); g.textAlign = 'left';
    g.font = '600 17px "Segoe UI", Arial, sans-serif'; g.fillStyle = '#8fa9cc'; for (const [t, x] of [['Flight', 60], [side === 'out' ? 'To' : 'From', 190], ['Airline', 385], [big ? 'Gate' : '', 540], ['Status', 610]] as const) g.fillText(t, x, 72);
    rows.slice(0, 7).forEach((r, i) => {
      const y = 108 + i * 40;
      if (i % 2 === 0) { g.fillStyle = '#132644'; g.fillRect(0, y - 20, W, 40); }
      g.fillStyle = r.color; g.fillRect(18, y - 12, 28, 24); g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 1; g.strokeRect(18, y - 12, 28, 24);
      g.fillStyle = '#fff'; g.font = '600 23px "Segoe UI", Arial, sans-serif';
      g.fillText(r.no, 60, y); g.fillText(r.place, 190, y, 185); g.fillText(big ? r.gate : '', 550, y);
      g.font = '400 19px "Segoe UI", Arial, sans-serif'; g.fillText(r.airline, 385, y, 145);
      g.fillStyle = TONE[r.status] ?? '#cfe0f5'; g.fillText(r.status, 610, y, 145);
    });
    s.t.needsUpdate = true;
  }
}
/** a screen facing -d, twice as wide as it is high */
function board(k: Kit, key: string, u: number, y: number, d: number, w: number) {
  const h = w / 2, m = screen(key).m, p = [k.P(u + w / 2, y, d), k.P(u - w / 2, y, d), k.P(u - w / 2, y + h, d), k.P(u + w / 2, y + h, d)].flat(), g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const q = new THREE.Mesh(g, m);
  m.side = THREE.DoubleSide; q.renderOrder = -19;
  k.b.group.add(q);
  k.deco(u - w / 2 - 0.08, u + w / 2 + 0.08, y - 0.08, y + h + 0.08, d + 0.02, d + 0.14, PALETTE.BLACK);
}

// ---------- parts ----------
const ceiling = (k: Kit, u0: number, u1: number, d0: number, d1: number, y: number, col: RGB = CEIL) => {
  const [a, b] = k.map(u0, d0), [c, e] = k.map(u1, d1);
  k.b.panel([Math.min(a, c), y, Math.min(b, e)], [Math.abs(c - a), 0, 0], [0, 0, Math.abs(e - b)], [0, -1, 0], col, 0, 1.2, 3);
};
/** a row of seats on a steel beam, facing -d */
function bench(k: Kit, u: number, y: number, d: number, rot: number, n: number, col = RED) {
  const s = k.sub(u, d, rot), W = n * 0.56;
  s.deco(-W / 2, W / 2, y + 0.32, y + 0.38, -0.05, 0.08, PALETTE.METAL);
  for (const a of [-W / 2 + 0.3, W / 2 - 0.36]) { s.deco(a, a + 0.06, y, y + 0.34, -0.02, 0.05, PALETTE.METAL); s.deco(a - 0.02, a + 0.08, y, y + 0.03, -0.28, 0.3, PALETTE.METAL); }
  for (let i = 0; i < n; i++) { const a = -W / 2 + i * 0.56 + 0.03; s.deco(a, a + 0.5, y + 0.4, y + 0.46, -0.26, 0.2, col); s.deco(a, a + 0.5, y + 0.5, y + 0.95, 0.18, 0.24, col); }
  s.col(-W / 2, W / 2, y, y + 0.92, -0.28, 0.26);
}
/** an up and a down escalator beside each other */
function moving(k: Kit, u: number, d: number, rot: number, y0: number, y1: number) {
  const s = k.sub(u, d, rot);
  s.sub(-0.9, 0).escalator(y0, y1, true);
  return s.sub(0.9, 0).escalator(y0, y1, false);
}
/** check-in desks on both sides of a belt, running along +d */
function island(k: Kit, u: number, d: number, n: number, letter: string, left: string, right: string) {
  const L = n * 2.3, s = k.sub(u, d);
  s.box(-0.5, 0.5, Y, Y + 0.42, 0, L, hex(0x6f7579)); s.deco(-0.42, 0.42, Y + 0.42, Y + 0.45, 0.1, L - 0.1, PALETTE.BLACK);
  for (let i = 0, c = 0; i < L / 1.5; i++, c++) if (c % 3 !== 1) s.deco(-0.3, 0.26, Y + 0.45, Y + 0.95 + (i % 3) * 0.08, 0.5 + i * 1.45, 1.2 + i * 1.45, hex([0x2b3f63, 0x7a2430, 0x33383d, 0x4d6b4a, 0x8a6a3a][i % 5]));
  s.box(-0.09, 0.09, Y, Y + 4.4, -0.7, -0.5, GREY); s.box(-0.9, 0.9, Y + 3.4, Y + 4.9, -0.75, -0.45, hex(0xf2c230)); s.text(letter, -0.8, 0.8, Y + 3.5, Y + 4.8, -0.77, INK, YELLOW); s.textFlip(letter, -0.8, 0.8, Y + 3.5, Y + 4.8, -0.43, INK, YELLOW);
  for (const q of [1, -1]) {
    const name = q > 0 ? left : right;
    for (let i = 0; i < n; i++) {
      const t = s.sub(q * 2.1, 1.15 + i * 2.3, q > 0 ? 3 : 1);
      // (each desk faces away from the belt)
      const f = t.sub(0, 0, 2);
      f.box(-0.85, 0.35, Y, Y + 1.08, -0.35, 0.3, hex(0xe4e6e6)); f.deco(-0.9, 0.4, Y + 1.08, Y + 1.13, -0.42, 0.34, BLUE); f.deco(-0.9, 0.4, Y + 0.12, Y + 0.3, -0.37, -0.35, BLUE);
      f.box(0.4, 1.05, Y, Y + 0.3, -0.35, 1.1, hex(0x8c9296)); f.deco(-0.5, -0.1, Y + 1.13, Y + 1.5, -0.02, 0.02, PALETTE.BLACK);
      f.deco(-0.85, 1.05, Y + 2.35, Y + 2.95, 0, 0.1, hex(0x14284a)); f.text(name, -0.75, 0.95, Y + 2.45, Y + 2.85, -0.02, '#ffffff');
      if ((i * 3 + (q > 0 ? 0 : 1) + letter.charCodeAt(0)) % 4 !== 2) f.person(-0.25, Y, 0.75, 0, -1);
    }
    s.deco(q * 2.05 - 0.04, q * 2.05 + 0.04, Y + 2.9, Y + 3, 0, L, PALETTE.METAL);
    for (const e of [0.1, L - 0.2]) s.box(q * 2.05 - 0.05, q * 2.05 + 0.05, Y, Y + 2.95, e, e + 0.1, PALETTE.METAL, { sub: 6 });
  }
  // people waiting between ropes
  for (const q of [1, -1]) for (let i = 0; i < 2; i++) s.person(q * (3.9 + i * 0.95), Y, 2.2 + i * 2.6 + (q > 0 ? 0 : 1.2), -q, 0);
}
/** an oval baggage belt; the cases really go round */
function carousel(k: Kit, u: number, d: number, L: number, no: string, from: string) {
  const s = k.sub(u, d), R = 1.5;
  s.box(-R - 0.55, R + 0.55, Y, Y + 0.38, -L / 2 - R - 0.4, L / 2 + R + 0.4, hex(0x9da3a6), { sub: 3 });
  s.deco(-R - 0.45, R + 0.45, Y + 0.38, Y + 0.42, -L / 2 - R - 0.3, L / 2 + R + 0.3, PALETTE.BLACK);
  s.box(-R + 0.5, R - 0.5, Y + 0.38, Y + 0.95, -L / 2, L / 2, hex(0xd7dadb));
  s.box(-0.12, 0.12, Y, Y + 3.2, -0.12, 0.12, GREY); s.box(-1.3, 1.3, Y + 2.3, Y + 3.3, -0.2, 0.2, hex(0x14284a));
  for (const f of [s, s.sub(0, 0, 2)]) { f.text(no, -1.25, -0.5, Y + 2.4, Y + 3.2, -0.22, INK, YELLOW); f.text(from, -0.4, 1.25, Y + 2.55, Y + 3.05, -0.22, '#ffffff'); }
  for (const [a, b] of [[R + 1.4, -3], [R + 1.5, 1.5], [-R - 1.4, -1], [-R - 1.5, 3.4]]) s.person(a, Y, b, a > 0 ? -1 : 1, 0);
  if (k.b.known) {
    const N = 13, geo = new THREE.BoxGeometry(0.5, 0.42, 0.75), mat = new THREE.MeshBasicMaterial(), mesh = new THREE.InstancedMesh(geo, mat, N), m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), c = new THREE.Color(), Yax = new THREE.Vector3(0, 1, 0);
    // (light from above: the tops are brighter than the sides)
    const n = geo.getAttribute('normal'), col = new Float32Array(n.count * 3); for (let i = 0; i < n.count; i++) col.fill(n.getY(i) > 0.5 ? 1 : Math.abs(n.getX(i)) > 0.5 ? 0.62 : 0.74, i * 3, i * 3 + 3);
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); mat.vertexColors = true;
    indoor.mats.push(mat);
    for (let i = 0; i < N; i++) mesh.setColorAt(i, c.setHex([0x2b3f63, 0x8a2430, 0x3a3f44, 0x4d6b4a, 0x9a7a3a, 0x2f7a86, 0xb8b4aa, 0x5b3a6a][(i * 3) % 8]));
    mesh.frustumCulled = false; mesh.renderOrder = -19;
    k.b.group.add(mesh);
    const P = 2 * L + 2 * Math.PI * R, turn = k.b.f, base = Math.atan2(turn.dx, turn.dz);
    k.b.movers.push((t) => {
      for (let i = 0; i < N; i++) {
        let e = (t * 0.45 + (i / N) * P + ((i * 7) % 5) * 0.12) % P, x: number, z: number, a: number;
        if (e < L) { x = R; z = -L / 2 + e; a = 0; } else if ((e -= L) < Math.PI * R) { a = e / R; x = Math.cos(a) * R; z = L / 2 + Math.sin(a) * R; } else if ((e -= Math.PI * R) < L) { x = -R; z = L / 2 - e; a = Math.PI; } else { a = Math.PI + (e - L) / R; x = Math.cos(a) * R; z = -L / 2 + Math.sin(a) * R; }
        const p = s.P(x, Y + 0.64, z);
        mesh.setMatrixAt(i, m.compose(v.set(...p), q.setFromAxisAngle(Yax, base - a * (turn.ux * turn.dz - turn.uz * turn.dx > 0 ? -1 : 1)), one));
      }
      mesh.instanceMatrix.needsUpdate = true;
    });
  }
}
/** the seated Buddha in a lit niche, on a lotus base, with flowers before it */
function shrine(k: Kit, u: number, d: number) {
  const s = k.sub(u, d), gold = hex(0xe0b04a), W = hex(0xf6f3ea), pink = hex(0xe0a0a8), y = Y;
  s.box(-1.9, 1.9, y, y + 0.9, -1.3, 0, hex(0xc9b99a)); s.deco(-1.95, 1.95, y + 0.9, y + 0.97, -1.36, 0, W);
  s.deco(-1.9, -1.6, y + 0.9, y + 4.1, -0.7, 0, W); s.deco(1.6, 1.9, y + 0.9, y + 4.1, -0.7, 0, W); s.deco(-1.9, 1.9, y + 3.8, y + 4.15, -0.7, 0, W); s.deco(-1.6, 1.6, y + 0.97, y + 3.8, -0.06, -0.02, hex(0x2d5f9a));
  s.deco(-0.75, 0.75, y + 1.7, y + 3.35, -0.1, -0.07, hex(0xf6dc8c), 1.25);
  const ball = (rx: number, ry: number, rz: number, x: number, yy: number, z: number, col: RGB) => {
    // turned from flat faces: small enough that they read as round
    const b = k.b, N = 14, M = 8, row = (j: number, i: number): [number, number, number, number, number, number] => { const t = (j / M) * Math.PI, a = (i / N) * Math.PI * 2, nx = Math.sin(t) * Math.cos(a), ny = Math.cos(t), nz = Math.sin(t) * Math.sin(a); return [x + nx * rx, yy + ny * ry, z + nz * rz, nx, ny, nz]; };
    const i0 = b.mb.count;
    for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) { const [a, e, c, nx, ny, nz] = row(j, i), p = s.P(a, e, c), [mu, md] = s.map(a, c), [du, dd] = s.dir(nx, nz), w = b.N(du, ny, dd); b.mb.vert(p[0], p[1], p[2], w[0], w[1], w[2], col.clone().multiplyScalar(Math.max(0.55, b.shade(mu, e, md, du, ny, dd)) * (0.8 + 0.2 * ny)), { aTile: [0] }); }
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const q = i0 + j * (N + 1) + i, [, , , nx, ny, nz] = row(j + 0.5, i + 0.5), [du, dd] = s.dir(nx, nz), w = b.N(du, ny, dd); b.mb.triFacing(q, q + 1, q + N + 1, ...w); b.mb.triFacing(q + 1, q + N + 2, q + N + 1, ...w); }
  };
  for (let i = 0; i < 9; i++) { const a = (i / 8) * Math.PI; ball(0.2, 0.16, 0.12, Math.cos(a) * 0.72, y + 1.1, -0.55 - Math.sin(a) * 0.3, pink); }
  ball(0.8, 0.14, 0.42, 0, y + 1.2, -0.5, hex(0xe9b7bd));
  ball(0.66, 0.17, 0.36, 0, y + 1.42, -0.52, gold); ball(0.34, 0.46, 0.22, 0, y + 1.85, -0.42, gold); ball(0.4, 0.14, 0.2, 0, y + 2.16, -0.42, gold);
  for (const q of [1, -1]) { ball(0.11, 0.36, 0.13, q * 0.4, y + 1.86, -0.44, gold); ball(0.26, 0.09, 0.11, q * 0.2, y + 1.6, -0.68, gold); }
  ball(0.1, 0.12, 0.1, 0, y + 2.32, -0.42, gold); ball(0.18, 0.23, 0.19, 0, y + 2.56, -0.43, gold); ball(0.08, 0.1, 0.08, 0, y + 2.82, -0.42, gold);
  for (let i = 0; i < 9; i++) s.deco(-1.35 + i * 0.32, -1.2 + i * 0.32, y + 0.97, y + 1.05 + (i % 2) * 0.04, -1.2, -1.05, hex([0xf4f1ea, 0xe58aa0, 0xf0c94c][i % 3]));
  const [LU, LD] = s.map(0, -1.6); k.b.light(LU, y + 3.6, LD, 0.9, y - 0.3, y + 4.4);
}

// ---------- Bandaranaike: the main building ----------
function hall(k: Kit) {
  const D = 55.9, S = 26, W = 74.9;
  k.room(-W, W, Y - 0.6, H + 0.6, 0.05, S + 0.2); k.room(-W, W, Y - 0.6, LOW + 0.3, S, D); k.room(-13, 13, Y - 0.6, H + 0.6, S, D + 0.1);
  k.floor(-W, W, 0.3, D, Y, STONE, { tile: 1.2 });
  // lights and ceilings: high over the two halls and the escalators, low behind them
  for (const [a, b] of [[-W + 1, -1], [1, W - 1]]) k.ceilingLights(a, b, 1, S - 1, H, Y, 7.2, 1.15, hex(0xfdf6e8));
  for (const [a, b] of [[-W + 1, -13.5], [13.5, W - 1]]) k.ceilingLights(a, b, S + 1, D - 1, LOW, Y, 6, 0.62);
  k.ceilingLights(-12, 12, S + 1, 43, H, Y, 6, 1.1); k.ceilingLights(-11, 11, 44.6, 55.4, H, UP, 5.5, 0.7);
  ceiling(k, -W, W, 0.3, S, H); ceiling(k, -13, 13, S, D, H);
  for (const [a, b] of [[-W, -13], [13, W]]) ceiling(k, a, b, S, D, LOW);
  for (let u = -70; u <= 70; u += 10) if (Math.abs(u) > 2) k.deco(u - 0.12, u + 0.12, H - 0.25, H, 0.4, S, BLUE);
  // outer walls
  const front = k.sub(0, 0.3, 2), doors = [-49, -25, 25, 49];
  let last = -W;
  for (const u of [...doors, 1e3]) { const e = u > 100 ? W : u - 2.65; front.window(-e, -last, Y, Y + 4.5, 0, 2.5); last = u + 2.65; }
  front.box(-W, W, Y + 4.5, H, -0.02, 0.25, WALL);
  for (const u of doors) front.box(-u - 2.65, -u + 2.65, Y + 3.2, Y + 4.5, -0.02, 0.25, WALL);
  for (const u of doors) k.sub(u, 0).entrance('', 5, 3.2, 1.0, Y, { canopy: false, frame: hex(0xe6e7e5), apron: 1.6 });
  for (const [u, t] of [[37, 'DEPARTURES'], [-37, 'ARRIVALS']] as const) k.text(t, u - 8, u + 8, Y + 4.75, Y + 5.4, 1.5 - 1.75, '#ffffff', NAVY);
  k.sub(-W, D / 2, 1).box(-D / 2, D / 2, Y, H, -0.02, 0.2, WALL); k.sub(W, D / 2, 3).box(-D / 2, D / 2, Y, H, -0.02, 0.2, WALL);
  for (const [a, b] of [[-W, -13], [13, W]]) k.box(a, b, Y, H, D - 0.05, D + 0.15, WALL, { sub: 4 });
  // between the halls: a wall with a wide opening near the doors
  k.box(-0.15, 0.15, Y, H, 0.4, 5, WALL); k.box(-0.15, 0.15, Y, H, 13, 44.1, WALL); k.box(-0.15, 0.15, Y + 3.4, H, 5, 13, WALL);
  // the two sides of the inner wall, open for security and for the customs channel
  k.frontWall(13, W, Y, H, S + 0.1, [27, 45, 3.4], WALL); k.frontWall(0.15, 13, Y, H, S + 0.1, null, WALL);
  k.frontWall(-W, -13, Y, H, S + 0.1, [-47, -33, 3.4], WALL); k.frontWall(-13, -0.15, Y, H, S + 0.1, null, WALL);
  for (const q of [1, -1]) { k.box(q * 13 - 0.12, q * 13 + 0.12, LOW, H, S, 44, WALL); k.box(q * 13 - 0.12, q * 13 + 0.12, Y, H, 44, D, WALL); }
  k.box(-13, 13, Y, UP - 0.4, 44.02, 44.3, WALL, { sub: 3 });

  // square columns under the high ceilings and the low ones, and lit advertisements
  for (const q of [1, -1]) for (let u = 21; u < 74; u += 14.5) { k.box(q * u - 0.4, q * u + 0.4, Y, H, 23.4, 24.2, WALL, { sub: 3 }); k.deco(q * u - 0.44, q * u + 0.44, Y, Y + 0.3, 23.36, 24.24, PALETTE.METAL); if (q > 0 || Math.abs(u - 50) < 1) { k.box(q * u - 0.4, q * u + 0.4, Y, LOW, 36.6, 37.4, WALL, { sub: 3 }); k.deco(q * u - 0.44, q * u + 0.44, Y, Y + 0.3, 36.56, 37.44, PALETTE.METAL); } }
  const advert = (s: Kit, u: number, w: number, y0: number, y1: number, t: string, sub: string, c: number, c2: number) => { s.deco(u - w / 2 - 0.08, u + w / 2 + 0.08, y0 - 0.08, y1 + 0.08, -0.12, -0.02, PALETTE.METAL); s.deco(u - w / 2, u + w / 2, y0, y1, -0.15, -0.12, hex(c), 1); s.deco(u - w / 2, u + w / 2, y0, y0 + (y1 - y0) * 0.3, -0.17, -0.15, hex(c2), 1); s.text(t, u - w / 2 + 0.2, u + w / 2 - 0.2, y0 + (y1 - y0) * 0.5, y0 + (y1 - y0) * 0.8, -0.18, '#ffffff'); s.text(sub, u - w / 2 + 0.2, u + w / 2 - 0.2, y0 + (y1 - y0) * 0.07, y0 + (y1 - y0) * 0.24, -0.18, '#ffffff'); };
  const east = k.sub(W, 13, 3), west = k.sub(-W, 13, 1);
  advert(east, 0, 11, 3, 6.6, 'PURE CEYLON TEA', 'from the hills to your cup', 0x1f6d4b, 0x8a5a1c); advert(west, 0, 11, 3, 6.6, 'SEE THE WHOLE ISLAND', 'trains · beaches · elephants', 0x1b6f9c, 0xd98a2c);
  advert(k.sub(W, 40, 3), 0, 9, 1.2, 3.6, 'SMALL ISLAND, BIG HEART', 'come back soon', 0x7a2430, 0xd9a441); advert(k.sub(-W, 46, 1), 0, 9, 1.2, 3.6, 'KANDY · GALLE · ELLA', 'ask at the arrivals hall', 0x2f7a86, 0x1f4d5a);
  advert(k.sub(0.15, 33, 1), 0, 9, 1.6, 4.4, 'LOTUS TOWER', 'see Colombo from above', 0x5a2f7a, 0xc04a8a); advert(k.sub(-0.15, 33, 3), 0, 9, 1.6, 4.4, 'AYUBOWAN', 'may you live long', 0xb4532f, 0xe0a81f);

  // ----- departures
  k.text('CHECK-IN', 27, 45, 4.35, 5.5, S - 0.17, '#ffffff', NAVY); k.text('SECURITY · GATES 6 – 12', 29, 43, 3.72, 4.25, S - 0.17, INK, YELLOW);
  board(k, 'big-out', 19, 3.1, S - 0.2, 9.4); board(k, 'big-out', 54, 3.1, S - 0.2, 9.4);
  island(k, 14, 9.5, 5, 'A', 'SriLankan', 'SriLankan'); island(k, 28, 9.5, 5, 'B', 'Taprobane', 'SriLankan'); island(k, 43.5, 9.5, 5, 'C', 'Merlion', 'Gulf Pearl'); island(k, 58, 9.5, 5, 'D', 'Kokis Air', 'Everpeak');
  for (const [u, n] of [[8, 5], [68, 5], [71.5, 5]]) bench(k, u, Y, 6, 1, n);
  for (const u of [18, 32, 43, 56, 66]) k.plant(u, Y, 1.4, 2.3);
  for (const [u, d] of [[21, 5], [36, 6.4], [50.5, 4.8]]) k.person(u, Y, d, 0, 1, [u + 3, d + 12]);
  k.box(20.6, 23.4, Y, Y + 1.05, 3.2, 4, BLUE); k.deco(20.5, 23.5, Y + 1.05, Y + 1.1, 3.1, 4.1, PALETTE.WHITE); k.sub(22, 3.6, 0).text('INFORMATION', -1.3, 1.3, Y + 0.45, Y + 0.8, -0.42, '#ffffff'); k.person(22, Y, 4.6, 0, -1);
  // security: arches and X-ray machines
  for (let i = 0; i < 3; i++) {
    const s = k.sub(31 + i * 5.6, S + 2.6);
    s.box(-0.55, -0.42, Y, Y + 2.2, -0.3, 0.3, hex(0xd9dcdd), { sub: 6 }); s.box(0.42, 0.55, Y, Y + 2.2, -0.3, 0.3, hex(0xd9dcdd), { sub: 6 }); s.deco(-0.55, 0.55, Y + 2.2, Y + 2.4, -0.3, 0.3, BLUE); s.deco(-0.1, 0.1, Y + 2.26, Y + 2.34, -0.33, -0.3, hex(0x52e07a), 1.5);
    s.box(1.0, 2.0, Y, Y + 0.75, -2.2, 3, hex(0x8f969a)); s.box(0.9, 2.1, Y + 0.7, Y + 1.7, -0.6, 1.2, hex(0xe8eaea)); s.deco(1.05, 1.95, Y + 0.76, Y + 1.35, -0.63, -0.6, PALETTE.BLACK); s.text('X-RAY', 1.0, 2.0, Y + 1.42, Y + 1.62, -0.62, NAVY);
    for (const d of [-1.9, -1.2]) s.deco(1.2, 1.8, Y + 0.78, Y + 0.92, d, d + 0.5, hex(0x5a6a80));
    s.person(-1.0, Y, 1.5, 0.2, -1); if (i === 1) s.person(0, Y, -1.4, 0, 1);
  }
  for (let i = 0; i < 4; i++) k.box(28 + i * 5.3, 28.12 + i * 5.3, Y, Y + 1, S - 3, S - 0.4, PALETTE.METAL, { sub: 6 });
  // duty free
  const duty = ['Ceylon Duty Free', 'Gem & Tide', 'Leaf & Lotus Tea', 'Cinnamon & Co', 'Paper Boat Books'];
  duty.forEach((n, i) => k.sub(20 + i * 11.6, 46).shop(11, 9.6, Y, 4.1, n.toUpperCase(), [1, 0, 1, 2, 1][i], [BLUE, hex(0x6b2f5a), hex(0x2f6a4a), hex(0x8a4a2c), hex(0x2f5a66)][i]));
  for (const u of [22, 32, 44, 56]) { bench(k, u, Y, 39.4, 0, 5); bench(k, u, Y, 40, 2, 5); }
  board(k, 'big-out', 68, 1.9, S + 0.2 + 18.6, 4); k.box(65.8, 70.2, Y, 1.75, 44.86, 45.0, WALL);
  for (const [u, d, a, b] of [[16, 34, 60, 34.6], [24, 43.4, 50, 43], [66, 36, 40, 36.4]]) k.person(u, Y, d, 0, 1, [a, b]);
  shrine(k, 9.7, 44); k.text('↑  GATES 6 – 12', 2.2, 7.4, 6.2, 6.9, 43.98, INK, YELLOW); k.box(2, 7.6, 6.1, 7, 44, 44.12, hex(0xf2c230)); for (const u of [2.1, 7.4]) k.deco(u, u + 0.1, 7, H, 44, 44.1, PALETTE.METAL);

  // ----- up and down
  for (const u of [5, -5]) moving(k, u, 35.8, 0, Y, UP);
  k.floor(-13, 13, 44, D, UP, STONE, { tile: 1.2 });
  for (const [a, b] of [[-12.9, -6.85], [-3.15, 3.15], [6.85, 12.9]]) k.rail(a, 44.05, b, 44.05, UP);
  k.plant(0, UP, 45, 2.2); board(k, 'big-out', 0, UP + 1.9, D - 0.06 - 5, 4.4); for (const u of [-1.6, 1.5]) k.deco(u, u + 0.1, UP + 4.1, H, D - 5, D - 4.9, PALETTE.METAL);

  // ----- arrivals
  carousel(k, -24, 41, 12, '1', 'SriLankan'); carousel(k, -40, 41, 12, '2', 'Gulf Pearl'); carousel(k, -56, 41, 12, '3', 'Kokis Air');
  k.sub(-70, 55.7).text('BAGGAGE CLAIM', -4, 4, 2.6, 3.4, -0.1, '#ffffff', NAVY); k.text('←  BAGGAGE CLAIM', -12, -0.4, 3.3, 3.9, 43.9, INK, YELLOW);
  for (const u of [-68, -70.4, -72.8]) for (let i = 0; i < 5; i++) { k.deco(u - 0.3, u + 0.3, Y + 0.3, Y + 0.36, 30 + i * 0.5, 30.4 + i * 0.5, PALETTE.METAL); k.deco(u - 0.3, u + 0.3, Y + 0.95, Y + 1, 30.4 + i * 0.5, 30.44 + i * 0.5, BLUE); }
  k.col(-73.2, -67.6, Y, Y + 1, 29.9, 32.6);
  k.sub(-40, S + 0.12, 2).text('EXIT · NOTHING TO DECLARE', -6, 6, 3.62, 4.2, -0.02, '#ffffff', '#1f7a45');
  for (const u of [-46.4, -34.6]) { k.box(u - 0.4, u + 0.4, Y, Y + 0.95, S + 1.6, S + 4, hex(0x4c6f5a)); k.person(u + (u < -40 ? -0.9 : 0.9), Y, S + 2.8, u < -40 ? 1 : -1, 0); }
  board(k, 'big-in', -20, 3.1, S - 0.2, 9.4); board(k, 'big-in', -60, 3.1, S - 0.2, 9.4);
  k.text('AYUBOWAN · WELCOME TO SRI LANKA', -50, -30, 4.2, 5.3, S - 0.17, '#f7e6b0', '#7a2430');
  // the rail where people wait, with names on boards
  k.rail(-47, 17.5, -33, 17.5, Y); k.rail(-47, 17.5, -47, 24.5, Y); k.rail(-33, 17.5, -33, 24.5, Y);
  ['MR SILVA', 'ISLAND TOURS', 'FAMILY PERERA', 'GRAND HOTEL', 'DR KHAN'].forEach((n, i) => { const u = -45.6 + i * 2.8; k.person(u, Y, 16.7, 0, 1); const s = k.sub(u, 17.1, 2); s.deco(-0.42, 0.42, Y + 1.0, Y + 1.42, -0.02, 0.02, PALETTE.WHITE); s.text(n, -0.4, 0.4, Y + 1.06, Y + 1.36, -0.04, '#1c1c1c'); });
  k.person(-40, Y, 30, 0, -1, [-49, 6]); k.person(-37, Y, 24, 0, -1, [-26, 5]); k.person(-52, Y, 12, 1, 0, [-18, 9]);
  const desk = (u: number, d: number, name: string, col: RGB, w = 4) => { const s = k.sub(u, d); s.box(-w / 2, w / 2, Y, Y + 1.05, -0.35, 0.3, col); s.deco(-w / 2 - 0.05, w / 2 + 0.05, Y + 1.05, Y + 1.1, -0.42, 0.34, PALETTE.WHITE); s.box(-w / 2, w / 2, Y, Y + 3.2, 1.8, 2, WALL); s.deco(-w / 2, w / 2, Y + 2.45, Y + 3.1, 1.7, 1.8, col); s.text(name, -w / 2 + 0.2, w / 2 - 0.2, Y + 2.52, Y + 3.02, 1.68, '#ffffff'); s.person(-0.6, Y, 0.9, 0, -1); };
  desk(-9, 21.5, 'MONEY EXCHANGE', hex(0x1f7a45), 5); desk(-27.4, 21.5, 'CAR HIRE', hex(0xb4532f)); desk(-52, 21.5, 'AIRPORT TAXI', hex(0x8a6a10)); desk(-68, 21.5, 'SIM CARDS', hex(0x6b2f7a), 5);
  k.sub(-66, 8, 3).box(-3, 3, Y, Y + 1.05, -0.35, 0.35, hex(0x7a5233)); k.sub(-66, 8, 3).text('KOPI KADE', -2, 2, Y + 0.4, Y + 0.85, -0.37, '#ffe9b8'); k.person(-67.2, Y, 8, 1, 0);
  for (const [u, d] of [[-62, 4], [-62, 8], [-62, 12], [-58.4, 6], [-58.4, 10]]) k.dining(u, Y, d, hex(0xefe6d6), hex(0x7a5233));
  for (const [u, n] of [[-15, 6], [-12, 6], [-6, 5]]) bench(k, u, Y, 7.5, u === -12 ? 3 : 1, n);
  for (const u of [-18, -32, -43, -56]) k.plant(u, Y, 1.4, 2.3);
}

// ---------- the pier ----------
function pier(k: Kit) {
  // d runs from the main building out towards the runway
  const D = 199.9, W = 12.7, TOP = 8.2, RIDGE = 10.3, tile = hex(0xd6cbb8);
  k.room(-W, W, UP - 0.6, RIDGE + 0.5, -0.05, D); k.room(-6.5, 6.5, Y - 0.6, UP + 0.2, 180, D + 0.1);
  const hole = [-1.75, 1.75, 184.2, 192.45];
  k.floor(-W, W, -0.1, D, UP, tile, { holes: [hole], tile: 0.9 });
  for (let d = 4; d < D; d += 7.5) for (const u of [-6.5, 6.5]) k.b.light(...((): [number, number, number, number, number, number] => { const [a, b] = k.map(u, d); return [a, TOP - 0.1, b, 0.95, UP - 0.5, RIDGE + 0.2]; })());
  // glass on both sides, over a low sill
  for (const q of [1, -1]) {
    const s = k.sub(q * W, D / 2, q > 0 ? 3 : 1);
    s.window(-D / 2, D / 2, UP + 0.1, TOP, 0, 4); s.deco(-D / 2, D / 2, UP, UP + 0.22, -0.16, 0.06, GREY); s.deco(-D / 2, D / 2, TOP - 0.02, TOP + 0.14, -0.3, 0.1, PALETTE.WHITE);
    // the pitched ceiling, its blue ribs and lines of light
    const sl = (u0: number, y0: number, u1: number, y1: number, d0: number, d1: number, col: RGB, glow = 0, o = 0) => { const l = Math.hypot(u1 - u0, y1 - y0), n: [number, number, number] = [(-Math.abs(y1 - y0) / l) * Math.sign(u0 || u1), -Math.abs(u1 - u0) / l, 0]; k.b.panel([u0 + n[0] * o, y0 + n[1] * o, d0], [u1 - u0, y1 - y0, 0], [0, 0, d1 - d0], n, col, glow, 0, 3.6); };
    sl(q * W, TOP + 0.1, q * 2, RIDGE - 0.15, 0, D, hex(0xf6f6f3)); sl(q * 2, RIDGE - 0.15, 0, RIDGE, 0, D, hex(0x9fd0f0), 1.05);
    for (let d = 2; d < D; d += 6) { sl(q * W, TOP + 0.1, q * 2, RIDGE - 0.15, d - 0.13, d + 0.13, BLUE, 0, 0.12); sl(q * 2, RIDGE - 0.15, 0, RIDGE, d - 0.13, d + 0.13, BLUE, 0, 0.12); }
    sl(q * 7.1, TOP + 1.02, q * 6.8, TOP + 1.08, 0.5, D - 0.5, hex(0xfff4dc), 1.5, 0.03);
  }
  // both ends
  const end = k.sub(0, D, 0);
  end.window(-W, W, UP + 0.1, TOP, 0, 3.2); end.deco(-W, W, TOP, RIDGE + 0.2, 0, 0.1, PALETTE.WHITE);
  k.deco(-W, W, 8.6, RIDGE + 0.3, -0.15, -0.05, PALETTE.WHITE);
  // the gates
  for (const g of PLAN.gates) {
    const kind = g.wide ? 'wide' : 'narrow', p = gateSpot(g.n, kind), o = doorOf(kind), [, dv] = uv(BIA, p.x + Math.sin(p.h) * o[2] + Math.cos(p.h) * (o[0] + 1.5), p.z + Math.cos(p.h) * o[2] - Math.sin(p.h) * (o[0] + 1.5));
    const d = PLAN.back - (dv + Math.sign(dv - g.v) * 9), q = -g.s, s = k.sub(q * W, d, q > 0 ? 3 : 1);
    s.box(-1.9, 1.9, UP, UP + 3.1, -0.22, 0.06, hex(0xe9eaea), { sub: 3 }); for (const e of [-0.72, 0.72]) { s.deco(e - 0.68, e + 0.68, UP + 0.02, UP + 2.3, -0.26, -0.22, hex(0x33424d)); s.deco(e - 0.5, e + 0.5, UP + 1.0, UP + 2.0, -0.28, -0.26, hex(0x6f8a9a)); }
    s.text(`GATE ${g.n}`, -1.8, 1.8, UP + 2.45, UP + 3.0, -0.24, INK, YELLOW);
    // the number again on a board across the walkway
    s.deco(-0.75, 0.75, UP + 2.55, UP + 3.35, -6.1, -6, hex(0xf2c230)); for (const e of [-0.7, 0.66]) s.deco(e, e + 0.04, UP + 3.35, UP + 5, -6.07, -6.03, PALETTE.METAL);
    s.text(String(g.n), -0.7, 0.7, UP + 2.6, UP + 3.3, -6.12, INK, YELLOW); s.textFlip(String(g.n), -0.7, 0.7, UP + 2.6, UP + 3.3, -5.98, INK, YELLOW);
    s.box(2.6, 4.6, UP, UP + 1.05, -2.1, -1.5, BLUE); s.deco(2.55, 4.65, UP + 1.05, UP + 1.1, -2.16, -1.44, PALETTE.WHITE); s.deco(3.2, 3.7, UP + 1.1, UP + 1.45, -1.8, -1.76, PALETTE.BLACK); s.person(3.6, UP, -0.9, 0, -1);
    s.deco(-3.9, -2.2, UP + 1.5, UP + 2.4, -0.2, -0.14, hex(0x14284a)); s.text('BOARDING CLOSED', -3.85, -2.25, UP + 1.72, UP + 2.16, -0.22, '#ff9a80');
    s.box(-1.7, -1.6, UP, UP + 0.95, -1.7, -1.6, PALETTE.METAL, { sub: 6 }); s.box(1.6, 1.7, UP, UP + 0.95, -1.7, -1.6, PALETTE.METAL, { sub: 6 }); s.deco(-1.6, 1.6, UP + 0.84, UP + 0.9, -1.67, -1.63, RED); s.col(-1.6, 1.6, UP, UP + 1, -1.7, -1.6);
    for (const e of g.wide ? [-8.6, 9.2] : [9.2]) for (const r of [-2.4, -5.2]) { bench(s, e, UP, r, 0, 7); bench(s, e, UP, r - 0.62, 2, 7); }
    if (g.wide) { s.person(-8.2, UP, -3.8, 1, 0); s.person(6.6, UP, -4.2, 0.4, 1); }
  }
  // two islands down the middle: a cafe and a shop, and the screens
  for (const [d, name, col] of [[66, 'ISLE ROASTERS', 0x7a5233], [138, 'MONSOON KIOSK', 0x2f5a66]] as const) {
    const s = k.sub(0, d);
    s.box(-1.7, 1.7, UP, UP + 1.05, -2.2, 2.2, hex(col)); s.deco(-1.8, 1.8, UP + 1.05, UP + 1.12, -2.3, 2.3, hex(0xf0ebe0)); s.box(-0.8, 0.8, UP + 1.1, UP + 2.2, -1.2, 1.2, hex(0xd8d2c4));
    for (let i = 0; i < 6; i++) for (const q of [1, -1]) s.deco(q * 0.8 - 0.05, q * 0.8 + 0.05, UP + 1.3 + (i % 2) * 0.45, UP + 1.6 + (i % 2) * 0.45, -1 + i * 0.36, -0.75 + i * 0.36, hex([0xb5542c, 0xd9a441, 0x2f6d6a, 0x8e3a4e][i % 4]));
    s.deco(-1.8, 1.8, UP + 2.7, UP + 3.3, -2.3, 2.3, hex(col)); for (const a of [-1.6, 1.5]) for (const b of [-2.1, 2]) s.deco(a, a + 0.1, UP + 1.1, UP + 2.7, b, b + 0.1, PALETTE.METAL);
    for (const f of [s, s.sub(0, 0, 2)]) f.text(name, -1.7, 1.7, UP + 2.76, UP + 3.24, -2.32, '#ffe9b8');
    s.person(0, UP, 2.9, 0, 1); s.person(-2.4, UP, -1, 1, 0);
    board(k, 'big-out', 0, UP + 1.9, d - 14, 3.2); k.deco(-1.6, -1.5, UP, UP + 1.9, d - 13.95, d - 13.85, PALETTE.METAL); k.deco(1.5, 1.6, UP, UP + 1.9, d - 13.95, d - 13.85, PALETTE.METAL); k.col(-1.7, 1.7, UP, UP + 3.6, d - 14.02, d - 13.8);
  }
  for (const [u, d, a, b] of [[-3.2, 6, -3.4, 92], [3.4, 120, 3.2, 20], [-3, 178, -3.4, 110], [2.8, 60, 3.6, 170]]) k.person(u, UP, d, 0, 1, [a, b]);
  for (const d of [30, 100, 172]) for (const u of [-4.6, 4.6]) k.plant(u, UP, d, 2);
  for (const u of [-9, 9]) { bench(k, u, UP, 196.6, 2, 7, BLUE); bench(k, u, UP, 193, 2, 7, BLUE); }
  // down to the apron
  moving(k, 0, 192.45, 2, Y, UP);
  k.rail(-1.8, 184.3, -1.8, 192.4, UP); k.rail(1.8, 184.3, 1.8, 192.4, UP); k.rail(-1.8, 192.5, 1.8, 192.5, UP);
  k.sub(0, 183.9).text('APRON  ↓', -1.6, 1.6, UP + 2.3, UP + 2.85, 0, INK, YELLOW); for (const u of [-1.65, 1.6]) k.deco(u, u + 0.06, UP, UP + 2.9, 183.92, 183.98, PALETTE.METAL);
  k.floor(-6.5, 6.5, 180.2, D, Y, hex(0xb9b6ae), { tile: 0.6 }); k.ceilingLights(-5.5, -2.5, 182, D - 1, UP - 0.5, Y, 5, 0.8); k.ceilingLights(2.5, 5.5, 182, D - 1, UP - 0.5, Y, 5, 0.8);
  for (const q of [1, -1]) k.sub(q * 6.5, 190, q > 0 ? 3 : 1).box(-10, 10, Y, UP - 0.4, -0.02, 0.2, WALL);
  k.box(-6.5, 6.5, Y, UP - 0.4, 180, 180.2, WALL); k.box(-6.5, -2.12, Y, UP - 0.4, D - 0.2, D + 0.02, WALL); k.box(2.12, 6.5, Y, UP - 0.4, D - 0.2, D + 0.02, WALL); k.box(-2.12, 2.12, Y + 3, UP - 0.4, D - 0.2, D + 0.02, WALL);
  k.sub(0, D + 0.1, 2).entrance('', 4, 3, 0.7, Y, { canopy: false, frame: hex(0xf2c230), apron: 1.4 });
  k.sub(-4.4, 198.7, 2).box(-0.9, 0.9, Y, Y + 1, -0.3, 0.3, BLUE); k.person(-4.4, Y, 197.6, 0.3, -1);
}

// ---------- the domestic terminal ----------
function small(k: Kit) {
  const W = 29.8, D = 15.8, h = 4.3, wood = hex(0x7a5233), wall = hex(0xf3ead8), teal = hex(0x17617a);
  k.room(-W, W, Y - 0.6, h + 0.5, 0.05, D);
  k.floor(-W, W, 0.3, D - 0.1, Y, hex(0xc9a584), { tile: 0.45 });
  k.ceilingLights(-W + 1, W - 1, 1, D - 1, h, Y, 5, 0.7, hex(0xffecc8)); ceiling(k, -W, W, 0.3, D, h, hex(0xe9dcc2));
  for (let u = -27; u <= 27; u += 3) k.deco(u - 0.09, u + 0.09, h - 0.22, h, 0.3, D, wood);
  for (const [f, dd] of [[k.sub(0, 0.3, 2), [-14, 14]], [k.sub(0, D, 0), [0, 0]]] as const) {
    let last = -W;
    const ds = [...new Set(dd)], w = 1.95;
    for (const u of [...ds, 1e3]) {
      const e = u > 100 ? W : u - w;
      f.box(last, e, Y, Y + 0.9, -0.02, 0.25, wall); f.box(last, e, Y + 3.2, h, -0.02, 0.25, wall); f.window(last, e, Y + 0.9, Y + 3.2, 0, 2.5); f.col(last, e, Y, h, -0.02, 0.25);
      if (u < 100) f.box(u - w, u + w, Y + 2.8, h, -0.02, 0.25, wall);
      last = u + w;
    }
  }
  for (const u of [-14, 14]) k.sub(u, 0).entrance('', 3.6, 2.8, 0.8, Y, { canopy: false, frame: wood, apron: 1.6 });
  k.sub(0, D + 0.2, 2).entrance('', 3.6, 2.8, 0.8, Y, { canopy: false, frame: wood, apron: 1.6 });
  k.sub(-W, D / 2, 1).box(-D / 2, D / 2, Y, h, -0.02, 0.2, wall); k.sub(W, D / 2, 3).box(-D / 2, D / 2, Y, h, -0.02, 0.2, wall);
  // desks of the two airlines
  for (const [u, n, col] of [[-22, 'CEYLON HOPPER', 0x1f8a5b], [22, 'ISLAND LINK', 0x12a0b5]] as const) {
    const s = k.sub(u, 11);
    s.box(-3, 3, Y, Y + 1.05, -0.35, 0.35, wood); s.deco(-3.1, 3.1, Y + 1.05, Y + 1.1, -0.42, 0.4, hex(0xf0ebe0)); s.deco(-3, 3, Y + 2.35, Y + 2.95, 3.4, 3.5, hex(col)); s.box(-3, 3, Y, Y + 3.2, 3.5, 3.6, wall);
    s.text(n, -2.8, 2.8, Y + 2.42, Y + 2.88, 3.38, '#ffffff'); for (const e of [-1.4, 1.4]) { s.person(e, Y, 1.1, 0, -1); s.deco(e - 0.2, e + 0.2, Y + 1.1, Y + 1.45, -0.02, 0.02, PALETTE.BLACK); }
    s.person(1.3, Y, -1.4, 0, 1);
  }
  board(k, 'small-out', -8.4, 1.75, D - 0.3, 4.2); board(k, 'small-in', 8.4, 1.75, D - 0.3, 4.2);
  k.text('TO THE AIRCRAFT', -1.8, 1.8, Y + 3.0, Y + 3.5, D - 0.06, INK, YELLOW);
  for (const u of [-6, 6]) for (const d of [5, 8.6]) { bench(k, u, Y, d, 0, 7, teal); bench(k, u, Y, d + 0.62, 2, 7, teal); }
  k.sub(-27, 5, 3).box(-1.8, 1.8, Y, Y + 1.05, -0.35, 0.35, wood); k.person(-28.2, Y, 5, 1, 0); k.sub(-29.7, 5, 3).text('HOPPER HUT', -1.8, 1.8, Y + 2, Y + 2.6, -0.12, '#ffe9b8', '#7a3b2e');
  for (const [u, d] of [[-23.4, 3], [-23.4, 6.2]]) k.dining(u, Y, d, hex(0xefe6d6), wood);
  for (const [u, d] of [[-17, 1.2], [17, 1.2], [-28.8, 14], [28.8, 1.4], [3.2, 14.6], [-3.2, 14.6]]) k.plant(u, Y, d, 1.9);
  k.person(-12, Y, 4, 0, 1, [-1.4, 13]); k.person(4, Y, 12.4, 1, 0, [18, 7]); k.person(9.6, Y, 7, 0, 1);
}

export function airportPlans(): Plan[] {
  const face = (x: number, z: number, dx: number, dz: number): Frame => frame(x, z, dz, -dx, dx, dz);
  const [ax, az] = at(BIA, PLAN.mid, PLAN.front), [bx, bz] = at(BIA, PLAN.mid, PLAN.back), [cx, cz] = at(DOM, (SMALL.hall[0] + SMALL.hall[1]) / 2, SMALL.hall[3]);
  return [
    { name: 'Bandaranaike Airport', f: face(ax, az, -BIA.vx, -BIA.vz), draw: hall },
    { name: 'Departure gates', f: face(bx, bz, -BIA.vx, -BIA.vz), draw: pier },
    { name: 'Colombo Domestic Airport', f: face(cx, cz, -DOM.vx, -DOM.vz), draw: small },
  ];
}
