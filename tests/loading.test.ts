import { describe, expect, it } from 'vitest';
import type { CityData } from '../src/types';
import { nearest, TRACK } from '../src/world/circuit';
import { buildWalkMask } from '../src/world/landmask';
import { shoreMap } from '../src/world/water';
import { slowShore } from './slowShore';
import { readFileSync } from 'node:fs';
import { prepareDecks, type DeckLine } from '../src/world/decks';

// Loading takes short cuts: these hold them to the plain, slow way of working out the same thing.

describe('the nearest point of the race track', () => {
  const plain = (x: number, z: number, from = 0, span = TRACK.n >> 1) => {
    let best = from, bd = Infinity;
    for (let j = -span; j <= span; j++) { const i = (from + j + TRACK.n) % TRACK.n, d = (TRACK.x[i] - x) ** 2 + (TRACK.z[i] - z) ** 2; if (d < bd) { bd = d; best = i; } }
    return { i: best, d: Math.sqrt(bd) };
  };
  it('is the one found by looking at them all', () => {
    for (let i = 0; i < 1500; i++) {
      const x = -1750 + ((i * 37) % 950), z = -340 + ((i * 53) % 780), from = (i * 17) % TRACK.n;
      expect(nearest(x, z)).toEqual(plain(x, z));
      expect(nearest(x, z, from, 40)).toEqual(plain(x, z, from, 40));
    }
  });
});

describe('the shoreline', () => {
  // a coast with a bay, an island, a lake and a pier; sea to the west
  const city = {
    bounds: { minX: -1500, maxX: 1500, minZ: -1200, maxZ: 1200 },
    coast: [[-300, -1300, -260, -500, 100, -300, 80, 100, -280, 260, -340, 1300]],
    water: [[600, -200, 900, -160, 940, 240, 640, 300]],
    land: [[-900, 300, -800, 280, -780, 420, -880, 440]],
    piers: [{ w: 14, p: [-300, 700, -620, 690] }], roads: [], rails: [], areas: [], buildings: [], trees: [],
  } as unknown as CityData;
  const mask = buildWalkMask(city, 2.5), s = shoreMap(city, mask);
  const at = (x: number, z: number, k: number) => s.data[(Math.floor((z - s.box.y) / 5) * s.w + Math.floor((x - s.box.x) / 5)) * 4 + k];

  it('is the one found by going over every cell', () => { // (the last of each four, how steep the ground goes in, is worked out apart)
    expect(Buffer.from(s.data.map((v, i) => (i % 4 === 3 ? 255 : v))).equals(Buffer.from(slowShore(city, mask)))).toBe(true); });
  it('is as far away as it really is', () => {
    // straight out from the island, and from the west bank of the lake
    const isle = at(-950, 360, 0), off = at(-1200, 360, 0);
    expect((isle / 255) * 127 - 17).toBeGreaterThan(45); expect((isle / 255) * 127 - 17).toBeLessThan(75);
    expect(off).toBe(255);
    expect(at(1300, 0, 0)).toBe(0); expect(at(300, 0, 0)).toBe(0);
    expect(at(780, 40, 0)).toBeGreaterThan(200);
  });
  it('lets the ocean in from the west and keeps the lake quiet', () => {
    expect(at(-1300, -600, 1)).toBe(255);
    expect(at(780, 40, 1)).toBe(0);
    expect(at(1300, 0, 1)).toBe(0);
    // in the lee of the island: less than out at sea
    expect(at(-740, 360, 1)).toBeLessThan(255);
  });
  it('knows the pier', () => { expect(at(-500, 694, 2)).toBe(255); expect(at(-500, 600, 2)).toBe(0); });
});

describe('the raised roads of the real map', () => {
  const lines = prepareDecks(JSON.parse(readFileSync('public/data/city.json', 'utf8')) as CityData).lines;
  const gaps: number[] = [];
  const pair = (A: DeckLine, B: DeckLine) => {
    for (let i = 0; i + 1 < A.x.length; i++) for (let j = 0; j + 1 < B.x.length; j++) {
      const rx = A.x[i + 1] - A.x[i], rz = A.z[i + 1] - A.z[i], sx = B.x[j + 1] - B.x[j], sz = B.z[j + 1] - B.z[j], D = rx * sz - rz * sx;
      if (Math.abs(D) < 1e-6) continue;
      const t = ((B.x[j] - A.x[i]) * sz - (B.z[j] - A.z[i]) * sx) / D, u = ((B.x[j] - A.x[i]) * rz - (B.z[j] - A.z[i]) * rx) / D;
      if (t > 0.01 && t < 0.99 && u > 0.01 && u < 0.99) gaps.push(Math.abs(A.y[i] + (A.y[i + 1] - A.y[i]) * t - B.y[j] - (B.y[j + 1] - B.y[j]) * u));
    }
  };
  for (let a = 0; a < lines.length; a++) for (let b = a + 1; b < lines.length; b++) pair(lines[a], lines[b]);
  it('are all there, and cross with room to drive between', () => {
    expect(lines.length).toBe(28);
    expect(gaps.length).toBeGreaterThan(3);
    for (const g of gaps) expect(g < 0.2 || g > 5).toBe(true);
  });
  it('climb no more steeply than they should', () => {
    expect(Math.max(...lines.flatMap((l) => l.y.slice(1).map((y, i) => Math.abs(y - l.y[i]) / (l.s[i + 1] - l.s[i]))))).toBeLessThan(0.08);
  });
});
