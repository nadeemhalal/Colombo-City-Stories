import type { CityData, Flat, Road } from '../types';
import { northEnd } from './outline';
import type { LandMask } from './landmask';
import { frame, type Frame } from './towerKit';

// Where the two airports lie. Bandaranaike International is the real one's plan (OpenStreetMap: runway 04/22, the
// terminal with its long pier on the south-east side, the aprons on both sides of the pier), brought from Katunayake to
// the empty land north of Mattakkuliya and drawn a little smaller. The domestic one is made up, on the open land
// beside Model Farm Road.

/** u runs along the runway from the end where aircraft come in, v across it towards the terminal */
export interface Site { x: number; z: number; dx: number; dz: number; vx: number; vz: number; len: number; half: number }
const site = (x: number, z: number, dx: number, dz: number, side: number, len: number, half: number): Site => {
  const l = Math.hypot(dx, dz);
  return { x, z, dx: dx / l, dz: dz / l, vx: (-dz / l) * side, vz: (dx / l) * side, len, half };
};
export const BIA = site(3640, -6080, 0.608, -0.794, 1, 2400, 22.5);
export const DOM = site(4272, 3824, 0.545, -0.839, -1, 786, 12);
export const at = (s: Site, u: number, v: number): [number, number] => [s.x + s.dx * u + s.vx * v, s.z + s.dz * u + s.vz * v];
export const uv = (s: Site, x: number, z: number): [number, number] => [(x - s.x) * s.dx + (z - s.z) * s.dz, (x - s.x) * s.vx + (z - s.z) * s.vz];
/** the site as a frame for the building blocks in towerKit.ts */
export const siteFrame = (s: Site, u = 0, v = 0): Frame => { const [x, z] = at(s, u, v); return frame(x, z, s.dx, s.dz, s.vx, s.vz); };
/** the heading of a direction given along and across the runway */
export const head = (s: Site, du: number, dv: number) => Math.atan2(s.dx * du + s.vx * dv, s.dz * du + s.vz * dv);

/** Bandaranaike: the middle of the pier along the runway, and where everything lies across it */
export const PLAN = {
  mid: 760, taxi: 150, tip: 230, back: 430, front: 486, road: 509, pier: 13, hall: 75,
  /** middle of the lane on each side of the pier, from the pier's middle */
  lane: 125,
  /** stands: side of the pier, across the runway, size, gate number */
  gates: [
    { n: 6, s: 1, v: 398, wide: false }, { n: 7, s: 1, v: 340, wide: true }, { n: 8, s: 1, v: 272, wide: true },
    { n: 10, s: -1, v: 398, wide: false }, { n: 11, s: -1, v: 340, wide: true }, { n: 12, s: -1, v: 272, wide: true },
  ],
  /** the open stands, where nobody has boarded: [u, v] */
  remote: [[500, 262], [432, 258], [388, 258], [346, 254]] as [number, number][],
  hold: 95,
};
/** the domestic one */
export const SMALL = { lane: 56, stand: 330, in: 560, out: 250, apron: [215, 600, 34, 112], hall: [322, 382, 114, 130], road: 142, parked: [[430, 92], [486, 90], [530, 90]] as [number, number][] };

/** the northern extension of the map: everything from here to the old border can be walked on */
export const NORTH = { minX: 3400, maxX: 5541, minZ: -8480 };
let border = -Infinity;
/** Is the international airport's land open here, past the northern border? */
export const inNorth = (x: number, z: number) => z < border + 20 && z > NORTH.minZ && x > (z < -5960 ? 3560 : NORTH.minX) && x < NORTH.maxX;
/** keeps somebody on foot on the map */
export function keepOnMap(p: { x: number; z: number }, B: CityData['bounds']) {
  const north = p.z < B.minZ + 4;
  const x0 = north ? (p.z < -5960 ? 3560 : NORTH.minX) : B.minX - 400, x1 = north ? NORTH.maxX : B.maxX - 4;
  const wasX = p.x;
  // (at the old border only the stretch in front of the airport is open)
  if (north && p.z > B.minZ - 6 && (wasX < NORTH.minX || wasX > NORTH.maxX)) { p.z = B.minZ + 4; p.x = Math.min(B.maxX - 4, Math.max(B.minX - 400, p.x)); return; }
  p.x = Math.min(x1, Math.max(x0, p.x));
  p.z = Math.min(B.maxZ - 4, Math.max(NORTH.minZ, northEnd(p.x) + 12, p.z));
}

/** the part of the world the maps show in detail: a little past the edges, where the roads go on */
export const mapBounds = (B: CityData['bounds']) => ({ ...B, maxX: B.maxX + 750, minZ: NORTH.minZ - 60, maxZ: B.maxZ + 500 });

const within = (q: [number, number], u0: number, u1: number, v0: number, v1: number) => q[0] > u0 && q[0] < u1 && q[1] > v0 && q[1] < v1;
/** on the paved part of the domestic airport, or close beside it */
const onDom = (x: number, z: number) => { const q = uv(DOM, x, z); return within(q, -34, 820, -31, 33) || within(q, 205, 610, 30, 150); };
/** on the ground of an airport that is kept clear: no weeds, no overhead cables */
export const kept = (x: number, z: number) => { const q = uv(BIA, x, z); return within(q, -110, 2510, -120, 620) || onDom(x, z); };
export const onAirport = (x: number, z: number, m = 0) => { const q = uv(BIA, x, z); return within(q, -110 - m, 2510 + m, -120 - m, 500 + m) || onDom(x, z); };
/** nothing tall may stand under the way in and out */
export function approach(x: number, z: number) {
  const a = uv(BIA, x, z), b = uv(DOM, x, z);
  return within(a, -420, 0, -70, 70) || within(b, -190, 1000, -36, 36);
}

/** cuts the stretches of small ways out where `gone` says so */
function cut(roads: Road[], gone: (x: number, z: number) => boolean, which: (r: Road) => boolean): Road[] {
  return roads.flatMap((r) => {
    if (!which(r) || !r.p.some((_, i) => i % 2 === 0 && i + 3 < r.p.length && [0, 0.25, 0.5, 0.75, 1].some((t) => gone(r.p[i] + (r.p[i + 2] - r.p[i]) * t, r.p[i + 1] + (r.p[i + 3] - r.p[i + 1]) * t)))) return [r];
    const out: Road[] = [];
    let run: Flat = [];
    const end = () => { if (run.length > 3) out.push({ ...r, p: run }); run = []; };
    for (let i = 0; i + 3 < r.p.length; i += 2) {
      const [ax, az, bx, bz] = r.p.slice(i, i + 4), n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 3));
      for (let k = 0; k < n; k++) {
        const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n, x1 = ax + ((bx - ax) * (k + 1)) / n, z1 = az + ((bz - az) * (k + 1)) / n;
        if (gone(x, z)) { end(); continue; }
        if (!run.length || k === 0) run.push(Math.round(x * 10) / 10, Math.round(z * 10) / 10);
        if (gone(x1, z1)) { run.push(Math.round(x * 10) / 10 + 0.1, Math.round(z * 10) / 10); end(); } else if (i + 5 > r.p.length && k === n - 1) run.push(bx, bz);
      }
    }
    end();
    return out;
  });
}

/** Call right after loading the city, before the land is worked out. */
export function prepareAirports(city: CityData) {
  border = city.bounds.minZ;
  const r1 = (v: number) => Math.round(v * 10) / 10, P = (s: Site, l: [number, number][]) => l.flatMap(([u, v]) => at(s, u, v).map(r1));
  const mid = (p: Flat): [number, number] => { let x = 0, z = 0; for (let i = 0; i < p.length; i += 2) { x += p[i]; z += p[i + 1]; } return [(x * 2) / p.length, (z * 2) / p.length]; };

  city.buildings = city.buildings.filter((b) => { if (!b.p.length) return true; const m = mid(b.p), q = uv(DOM, ...m); return !onAirport(...m) && !within(q, -205, 0, -27, 27); });
  city.water = city.water.filter((p) => { const [x, z] = mid(p); return p.length > 200 || !onDom(x, z); });
  const keep: number[] = [], t = city.trees;
  for (let i = 0; i < t.length; i += 4) if (!onAirport(t[i], t[i + 1], 12) && !approach(t[i], t[i + 1])) keep.push(t[i], t[i + 1], t[i + 2], t[i + 3]);
  city.trees = keep;
  city.roads = cut(city.roads, onDom, (r) => r.t >= 6);
  // the lanes that ran on across the fields to the north end there now
  city.roads = cut(city.roads, (x, z) => z < -5795 && x > 3530, (r) => r.t > 2);
  // Canal Road goes on to a barrier beyond the turning to the airport
  const M = PLAN.mid, canal = city.roads.find((r) => r.n?.startsWith('Canal Road') && r.p.some((v, i) => i % 2 && v < -5700));
  const nego = city.roads.filter((r) => r.n === 'Negombo Road' && Math.min(...r.p.filter((_, i) => i % 2)) < city.bounds.minZ - 40);
  if (canal) {
    let k = -1;
    for (let i = 0; i < canal.p.length; i += 2) if (canal.p[i + 1] < -5800 && canal.p[i + 1] > -5930) { k = i; break; }
    if (k < 0) for (let i = 0; i + 3 < canal.p.length; i += 2) if ((canal.p[i + 1] + 5860) * (canal.p[i + 3] + 5860) < 0) {
      const s = (-5860 - canal.p[i + 1]) / (canal.p[i + 3] - canal.p[i + 1]);
      canal.p.splice(i + 2, 0, r1(canal.p[i] + (canal.p[i + 2] - canal.p[i]) * s), -5860); k = i + 2; break;
    }
    if (k >= 0) {
      const x = canal.p[k], z = canal.p[k + 1];
      const way: Flat = [x, z, x + 60, z - 2, 3760, -5862, 3900, -5856, 4010, -5868, ...P(BIA, [[250, 440], [330, 478], [400, 500], [470, PLAN.road], [M - 130, PLAN.road], [M, PLAN.road], [M + 130, PLAN.road], [M + 210, PLAN.road + 3], [M + 262, PLAN.road + 30], [M + 276, PLAN.road + 82], [M + 250, PLAN.road + 150]])];
      const road: Road = { t: 2, w: 10, n: 'Canada Friendship Road', p: way.map(r1) };
      if (nego.length) {
        // round by the east to Negombo Road, whose two halves come together there
        const ends = nego.map((r) => { const a = r.p, n = a.length; return a[1] < a[n - 1] ? [a[0], a[1]] : [a[n - 2], a[n - 1]]; }), e = ends.reduce((p, q) => (q[1] < p[1] ? q : p));
        const w = road.p, wx = w[w.length - 2], wz = w[w.length - 1];
        for (const [f, dx, dz] of [[0.3, 20, 30], [0.6, 30, 20], [0.85, 10, -5]] as const) w.push(r1(wx + (e[0] - wx) * f + dx), r1(wz + (e[1] - wz) * f + dz));
        w.push(e[0], e[1]);
        for (const q of ends) if (q !== e && Math.hypot(q[0] - e[0], q[1] - e[1]) < 90 && (q[0] !== e[0] || q[1] !== e[1])) city.roads.push({ t: 2, w: 7, p: [q[0], q[1], e[0], e[1]] });
      }
      city.roads.push(road);
    }
  }
  city.roads.push({ t: 7, w: 3, p: P(BIA, [[M - 120, PLAN.road - 7.5], [M + 120, PLAN.road - 7.5]]) });
  // the lane from Model Farm Road to the front of the domestic terminal
  const spur = city.roads.find((r) => r.t === 6 && r.n === 'Model Farm Road');
  if (spur) {
    let b = 0, d = 1e9;
    for (let i = 0; i < spur.p.length; i += 2) { const [u, v] = uv(DOM, spur.p[i], spur.p[i + 1]), q = Math.hypot(u - 684, v - 157); if (q < d) { d = q; b = i; } }
    city.roads.push({ t: 5, w: 6.5, n: 'Airport Road', p: [spur.p[b], spur.p[b + 1], ...P(DOM, [[655, 152], [610, SMALL.road + 4], [570, SMALL.road], [470, SMALL.road], [380, SMALL.road], [300, SMALL.road]])] });
  }

  // palms along the forecourt and round the car park
  for (let u = M - 150; u <= M + 150; u += 15) for (const v of [PLAN.road + 11, 612]) { const [x, z] = at(BIA, u, v); if (v < 600 || Math.abs(u - M) < 110) city.trees.push(x, z, 0, 0.9 + 0.2 * Math.abs(Math.sin(u))); }
  for (let v = 535; v < 605; v += 14) for (const u of [M - 112, M + 112]) { const [x, z] = at(BIA, u, v); city.trees.push(x, z, 0, 1); }
  for (let u = 300; u <= 410; u += 13) if (Math.abs(u - 352) > 18) { const [x, z] = at(DOM, u, SMALL.road + 7); city.trees.push(x, z, 0, 0.85); }

  const [bx, bz] = at(BIA, M, PLAN.front + 6), [dx, dz] = at(DOM, 352, SMALL.hall[3] + 3);
  city.landmarks.push({ id: 'airport', n: 'Bandaranaike International Airport', info: 'Sri Lanka’s first airport, at Katunayake. Walk in, look round the gates, or fly one of the empty airliners.', x: r1(bx), z: r1(bz), osm: false },
    { id: 'domestic', n: 'Colombo Domestic Airport', info: 'Made up for this game: small aeroplanes to the rest of the island.', x: r1(dx), z: r1(dz), osm: false });
  city.places.push({ n: 'Katunayake', x: 4620, z: -6010, kind: 'suburb' });
}

/** the canal and the pond at the northern border end there, or their water would run on across the airport */
export function closeBorder(mask: LandMask) { for (let c = Math.max(0, Math.floor((2960 - mask.minX) / mask.res)); c < mask.w; c++) mask.data[c] = 255; }

/** lights on masts over the aprons and the forecourt, for the street-light picture (see lamplight.ts) */
export function apronLamps(): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [], M = PLAN.mid, put = (s: Site, u0: number, u1: number, v0: number, v1: number, g: number) => {
    for (let u = u0 + g / 2; u < u1; u += g) for (let v = v0 + g / 2; v < v1; v += g) { const [x, z] = at(s, u, v); out.push({ x, z }); }
  };
  put(BIA, M - 165, M - 13, 200, 430, 13); put(BIA, M + 13, M + 165, 200, 430, 13); put(BIA, 310, 560, 200, 330, 13); put(BIA, M - 100, M + 100, 488, 600, 13);
  put(DOM, 215, 600, 36, 112, 13); put(DOM, 300, 420, 128, 150, 13);
  return out;
}
export const LAMP_NORTH = -6900;

/** a way through the points with its corners rounded off to radius r (or one each), as points about `step` apart */
export function bend(pts: [number, number][], r: number | number[], step: number): Flat {
  const out: Flat = [], add = (ax: number, az: number, bx: number, bz: number) => { const l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(l / step)); for (let i = 1; i <= n; i++) out.push(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n); };
  let [x, z] = pts[0];
  out.push(x, z);
  for (let i = 1; i + 1 < pts.length; i++) {
    const [px, pz] = pts[i], [ax, az] = pts[i - 1], [bx, bz] = pts[i + 1], la = Math.hypot(px - ax, pz - az), lb = Math.hypot(bx - px, bz - pz);
    const ux = (px - ax) / la, uz = (pz - az) / la, wx = (bx - px) / lb, wz = (bz - pz) / lb, turn = Math.acos(Math.max(-1, Math.min(1, ux * wx + uz * wz)));
    if (turn < 0.01) { add(x, z, px, pz); x = px; z = pz; continue; }
    const t = Math.min((Array.isArray(r) ? r[i - 1] : r) * Math.tan(turn / 2), la * 0.499, lb * 0.499), R = t / Math.tan(turn / 2), sx = px - ux * t, sz = pz - uz * t;
    if (Math.hypot(sx - x, sz - z) > 0.01) add(x, z, sx, sz);
    const side = Math.sign(ux * wz - uz * wx), cx = sx - uz * side * R, cz = sz + ux * side * R, a0 = Math.atan2(sz - cz, sx - cx), n = Math.max(2, Math.round((turn * R) / step));
    for (let k = 1; k <= n; k++) { const a = a0 + (side * turn * k) / n; out.push(cx + Math.cos(a) * R, cz + Math.sin(a) * R); }
    x = out[out.length - 2]; z = out[out.length - 1];
  }
  const [ex, ez] = pts[pts.length - 1];
  if (Math.hypot(ex - x, ez - z) > 0.01) add(x, z, ex, ez);
  return out;
}
