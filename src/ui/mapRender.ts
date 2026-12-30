import { CIRCUIT } from '../world/circuit';
import { PHONE } from './device';
import type { CityData, Flat } from '../types';
import { ROAD_TYPES, AREA_KINDS } from '../types';
import type { LandMask } from '../world/landmask';
import { SEA_BLUE, around, paintAround, trimOutside } from './mapLand';
import { mapBounds } from '../world/airportSite';
import { airportShapes } from '../world/airports';

/** metres per pixel of the pre-rendered map: 2, or coarser for a big map so the canvas stays under ~14 Mpx */
export let MAP_MPP = 2;

export interface RoadLabel { x: number; z: number; a: number; n: string; major: boolean }

/** The whole city on one canvas, used by both the minimap and the full map. It is empty until `paint` has been run through. */
export function renderCityMap(city: CityData, mask: LandMask) {
  const { minX, minZ, maxX, maxZ } = mapBounds(city.bounds);
  MAP_MPP = Math.max(2, Math.sqrt(((maxX - minX) * (maxZ - minZ)) / (PHONE ? 6e6 : 14.5e6)));
  const W = Math.ceil((maxX - minX) / MAP_MPP), H = Math.ceil((maxZ - minZ) / MAP_MPP);
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // in some fifty short pieces, so that nothing has to wait for the whole of it
  const paint = function* () {
    // land / water from the mask
    const mc = document.createElement('canvas');
    // (every second cell on a phone: iPhones draw nothing at all on a canvas of more than 16.7 million dots)
    const S = PHONE ? 2 : 1, mw = Math.floor(mask.w / S), mh = Math.floor(mask.h / S);
    mc.width = mw; mc.height = mh;
    const mctx = mc.getContext('2d')!;
    const img = mctx.createImageData(mw, mh);
    // whole dots at a time: there are millions
    const dots = new Uint32Array(img.data.buffer), [LAND, WATER] = new Uint32Array(new Uint8Array([226, 222, 212, 255, 128, 176, 200, 255]).buffer);
    for (let r = 0, i = 0; r < mh; r++) for (let c = 0, at = r * S * mask.w; c < mw; c++, at += S) dots[i++] = mask.data[at] > 127 ? LAND : WATER;
    mctx.putImageData(img, 0, 0);
    // past the borders the land goes on, with the real coast
    ctx.fillStyle = SEA_BLUE; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.scale(1 / MAP_MPP, 1 / MAP_MPP); ctx.translate(-minX, -minZ); paintAround(ctx, around(city)); ctx.restore();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(mc, (mask.minX - minX) / MAP_MPP, (mask.minZ - minZ) / MAP_MPP, (mw * S * mask.res) / MAP_MPP, (mh * S * mask.res) / MAP_MPP);
    mc.width = mc.height = 0; // gives its memory back at once
    yield;

    const tx = (x: number) => (x - minX) / MAP_MPP;
    const tz = (z: number) => (z - minZ) / MAP_MPP;
    const path = (p: Flat, close: boolean) => {
      ctx.moveTo(tx(p[0]), tz(p[1]));
      for (let i = 2; i < p.length; i += 2) ctx.lineTo(tx(p[i]), tz(p[i + 1]));
      if (close) ctx.closePath();
    };

    const areaCol: Record<string, string> = {
      grass: '#b9d39a', park: '#a9cd8c', wood: '#93bb78', sand: '#eee0b8', paved: '#d6d1c6', pitch: '#a5d08e', cemetery: '#bcc9a6',
    };
    for (const a of city.areas) {
      ctx.beginPath();
      path(a.p, true);
      for (const h of a.holes ?? []) path(h, true);
      ctx.fillStyle = areaCol[AREA_KINDS[a.k]] ?? '#ccc';
      ctx.fill('evenodd');
    }
    yield;

    for (const { p, c } of airportShapes()) { ctx.beginPath(); path(p, true); ctx.fillStyle = c; ctx.fill(); }

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#8fb6c9';
    for (const w of city.waterways) { ctx.lineWidth = w.w / MAP_MPP; ctx.beginPath(); path(w.p, false); ctx.stroke(); }

    const edge = (s: number) => 190 + 90 * Math.sin(s / 310) + 70 * Math.sin(s / 127 + 1.7) + 40 * Math.sin(s / 53);
    ctx.fillStyle = '#c9c1b3';
    ctx.strokeStyle = '#b3aa9a';
    ctx.lineWidth = 0.6;
    // in batches: one path with tens of thousands of outlines is extremely slow to fill and stroke
    for (let i = 0; i < city.buildings.length; i += 400) {
      ctx.beginPath();
      for (let k = i; k < Math.min(i + 400, city.buildings.length); k++) {
        const p = city.buildings[k].p;
        // towards the edges they thin out in an uneven line: the real city doesn't stop at a ruler
        if (p.length && Math.min(city.bounds.maxX - p[0], city.bounds.maxZ - p[1], p[0] > 2900 ? p[1] - city.bounds.minZ : 1e9) < edge(p[0] + p[1] * 1.3) * (0.55 + 0.45 * ((k * 0.618) % 1))) continue;
        path(p, true);
      }
      ctx.fill();
      ctx.stroke();
      if (i % 3200 === 0) yield;
    }

    // rails
    ctx.strokeStyle = '#8a8580';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 3]);
    for (const r of [...city.rails, ...(city.trains?.routes ?? [])]) { ctx.beginPath(); path(r, false); ctx.stroke(); }
    ctx.setLineDash([]);

    // roads: casing then fill, minor first
    const order = [7, 6, 5, 4, 3, 2, 1, 0];
    const fill = ['#f6c36b', '#f6c36b', '#fbe08a', '#fdf0b8', '#ffffff', '#ffffff', '#f4f2ee', '#efe9de'];
    for (const pass of [0, 1]) {
      for (const t of order) {
        for (const r of t === CIRCUIT.t ? [...city.roads, CIRCUIT] : city.roads) {
          if (r.t !== t) continue;
          const w = Math.max(t === 7 ? 1.2 : 2.2, r.w / MAP_MPP);
          if (pass === 0) {
            if (t === 7) continue;
            ctx.strokeStyle = '#a49c8e';
            ctx.lineWidth = w + 1.6;
          } else {
            ctx.strokeStyle = fill[t];
            ctx.lineWidth = w;
          }
          ctx.beginPath();
          path(r.p, false);
          ctx.stroke();
        }
        yield;
      }
    }
    ctx.save(); ctx.scale(1 / MAP_MPP, 1 / MAP_MPP); ctx.translate(-minX, -minZ); trimOutside(ctx, around(city)); ctx.restore();
  };

  // street name anchors (drawn live so they stay upright)
  const labels: RoadLabel[] = [];
  const named = new Map<string, Flat[]>();
  const majorNames = new Set<string>();
  for (const r of city.roads) {
    if (!r.n || ROAD_TYPES[r.t] === 'footway' || ROAD_TYPES[r.t] === 'service') continue;
    let a = named.get(r.n);
    if (!a) named.set(r.n, (a = []));
    a.push(r.p);
    if (r.t <= 3) majorNames.add(r.n);
  }
  for (const [n, parts] of named) {
    const major = majorNames.has(n);
    const mine: RoadLabel[] = [];
    let since = 261;
    for (const p of parts) {
      for (let i = 0; i < p.length / 2 - 1; i++) {
        const ax = p[i * 2], az = p[i * 2 + 1], bx = p[i * 2 + 2], bz = p[i * 2 + 3];
        const L = Math.hypot(bx - ax, bz - az);
        since += L;
        if (since > 260 && L > 25) {
          const x = (ax + bx) / 2, z = (az + bz) / 2;
          // not beside a label on the other half of a dual road
          if (mine.some((l) => Math.hypot(l.x - x, l.z - z) < 200)) continue;
          mine.push({ x, z, a: Math.atan2(bz - az, bx - ax), n, major });
          since = 0;
        }
      }
    }
    labels.push(...mine);
  }
  return { canvas, labels, W, H, paint };
}
