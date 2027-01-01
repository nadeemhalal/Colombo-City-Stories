import { describe, it, expect, beforeAll } from 'vitest';
import * as THREE from 'three';
import { shoreDepth } from '../src/world/shore';
import { SeaLife, type SeaScene } from '../src/world/seaLife';

describe('the ground going down into the water', () => {
  const run = (steep: number, to = 110) => Array.from({ length: to * 4 }, (_, i) => shoreDepth(i / 4, steep));
  it('starts level with the land and never climbs again', () => {
    for (const s of [0, 0.25, 0.5, 0.75, 1]) { const d = run(s); expect(d[0]).toBeCloseTo(-0.38, 1); d.forEach((v, i) => { if (i) expect(v).toBeGreaterThanOrEqual(d[i - 1] - 1e-6); }); }
  });
  it('is a gentle beach by the sea: no sudden drop anywhere', () => {
    const d = run(0);
    for (let i = 1; i < d.length; i++) expect((d[i] - d[i - 1]) / 0.25).toBeLessThan(0.07);
    expect(shoreDepth(6, 0)).toBeLessThan(0.1); expect(shoreDepth(20, 0)).toBeLessThan(1.02); expect(shoreDepth(45, 0)).toBeGreaterThan(1.6);
  });
  it('goes in faster at a lake and straight down at a quay', () => {
    expect(shoreDepth(8, 0.5)).toBeGreaterThan(shoreDepth(8, 0) + 0.4); expect(shoreDepth(3, 1)).toBeGreaterThan(3.5);
  });
});

describe('what lives in the sea', () => {
  let n = 0;
  const rand = () => { n = (n * 16807 + 11) % 2147483647; return n / 2147483647; };
  const deepAt = (x: number) => Math.max(0, -x * 0.03); // the shore at x = 0, deeper to the west
  let bites = 0, warned = 0;
  const go = (life: SeaLife, s: Partial<SeaScene>, seconds: number, each: () => void) => {
    const scene: SeaScene = { cam: new THREE.Vector3(-900, 2, 0), deep: deepAt, level: () => -0.4, me: null, warm: false, ...s };
    for (let t = 0; t < seconds; t += 1 / 30) { life.update(1 / 30, scene); each(); }
  };
  beforeAll(() => { n = 7; bites = warned = 0; });
  const make = () => { const l = new SeaLife(rand); l.onBite = () => bites++; l.onShark = () => warned++; return l; };

  it('keeps to water deep enough for it, and never turns into nonsense', () => {
    const l = make(), seen = new Set<string>(), wrong: string[] = [];
    go(l, {}, 240, () => {
      for (const b of l.sharks) if (b.here && !(deepAt(b.x) > 2)) wrong.push(`shark in ${deepAt(b.x)} m`);
      for (const b of l.whales) if (b.here) { if (!(deepAt(b.x) > 12)) wrong.push(`whale in ${deepAt(b.x)} m`); seen.add(b.state); }
      for (const b of [...l.sharks, ...l.whales]) for (const v of [b.x, b.y, b.z, b.h, b.pitch, b.v]) if (!Number.isFinite(v)) wrong.push('not a number');
    });
    expect(wrong).toEqual([]);
    expect(l.sharks.some((b) => b.here)).toBe(true); expect(l.whales.some((b) => b.here)).toBe(true);
    for (const s of ['blow', 'fluke']) expect(seen.has(s)).toBe(true);
    expect(bites).toBe(0);
  });
  it('a whale comes right out of the water when it leaps', () => {
    const l = make(); let top = -99;
    go(l, {}, 600, () => { for (const b of l.whales) if (b.here && b.state === 'leap') top = Math.max(top, b.y); });
    expect(top).toBeGreaterThan(3);
  });
  it('sharks give warning before they bite, and bite seldom', () => {
    bites = warned = 0;
    const l = make(), me = { x: -900, y: -1.4, z: 0, depth: 0 }; let first = -1, t = 0, bit = -1;
    go(l, { me }, 120, () => { t += 1 / 30; if (warned && first < 0) first = t; if (bites && bit < 0) bit = t; });
    expect(warned).toBeGreaterThan(0); expect(first).toBeGreaterThan(8); expect(bit - first).toBeGreaterThan(8); expect(bites).toBeLessThanOrEqual(4);
  });
  it('nobody is bitten close to the beach', () => {
    bites = 0;
    go(make(), { cam: new THREE.Vector3(-100, 2, 0), me: { x: -100, y: -1.4, z: 0, depth: 0 } }, 120, () => {});
    expect(bites).toBe(0);
  });
  it('octopuses sit on the floor and are only there for a diver', () => {
    const l = make(); go(l, { me: { x: -300, y: -1.4, z: 0, depth: 0 }, cam: new THREE.Vector3(-300, 2, 0) }, 5, () => {});
    expect(l.octopuses.some((b) => b.here)).toBe(false);
    go(l, { me: { x: -300, y: -6, z: 0, depth: 5 }, cam: new THREE.Vector3(-300, -5, 0) }, 20, () => {});
    const o = l.octopuses.filter((b) => b.here); expect(o.length).toBeGreaterThan(0);
    for (const b of o) expect(b.y).toBeLessThan(-0.4 - deepAt(b.x) + 1.7);
  });
});
