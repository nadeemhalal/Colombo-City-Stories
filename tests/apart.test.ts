// Vehicles stay out of each other, whoever is driving and wherever the player is looking
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { depth, partFrom, wayOut } from '../src/traffic/outline';
import { Traffic, type Box } from '../src/traffic/traffic';
import { RoadGraph } from '../src/traffic/roadGraph';
import { VEHICLE_TYPES } from '../src/traffic/models';
import { Vehicle } from '../src/player/vehicle';
import { Input } from '../src/player/input';
import { Collision } from '../src/world/collision';
import type { Sight } from '../src/world/sight';
import type { LandMask } from '../src/world/landmask';
import type { CityData } from '../src/types';

const mask = { res: 50, w: 40, h: 40, minX: -1000, minZ: -1000, data: new Uint8Array(1600).fill(255) } as LandMask;
const type = (n: string) => VEHICLE_TYPES.findIndex((t) => t.name === n);
const box = (x: number, z: number, h = 0, l = 2, w = 1): Box => ({ x, z, hx: Math.sin(h), hz: Math.cos(h), l, w });

describe('two outlines', () => {
  it('are clear, or know the shortest way out', () => {
    expect(wayOut(box(0, 0), box(2.1, 0))).toBeNull(); expect(wayOut(box(0, 0), box(0, 4.1))).toBeNull();
    const o = wayOut(box(0, 0), box(1.8, 0))!; expect(o.d).toBeCloseTo(0.2); expect(o.x).toBe(-1);
  });
  it('come apart, also from two at once', () => {
    const a = box(0, 0), others = [box(1.7, 0), box(0.5, 3.8)]; expect(partFrom(a, others, 0)).toBe(true); expect(depth(a, others)).toBeLessThan(0.04);
  });
});

/** full throttle at a car left standing, a little to one side of it, from a few metres off */
function hit(mine: string, his: string, side: number, h = 0) {
  const a = new Vehicle(type(mine), 0xffffff), b = new Vehicle(type(his), 0xffffff), input = new Input(document.createElement('div')), c = new Collision();
  input.isDown = () => false; input.axis = () => ({ f: 1, r: 0 });
  a.place(side, -14, 0); b.place(0, 0, h);
  let worst = 0;
  for (let i = 0; i < 240; i++) { a.drive(1 / 20, input, c, mask, b.circles(), [b.box]); worst = Math.max(worst, depth(a.box, [b.box])); }
  return worst;
}
it.each(['bus', 'metrobus', 'hatch', 'tuktuk', 'moto'])('does not let what he drives into another one, corners included: %s', (mine) => {
  for (const side of [0, 0.9, -1.3]) for (const h of [0, 0.5, Math.PI / 2]) expect(hit(mine, 'hatch', side, h), `${mine} ${side} ${h}`).toBeLessThan(0.06);
}, 20000);

describe('the traffic', () => {
  /** a small town of crossing roads, full of cars */
  const town = () => {
    const roads = []; for (let i = -3; i <= 3; i++) { roads.push({ t: 2, w: 9, p: [-240, i * 80, 240, i * 80] }, { t: 2, w: 9, p: [i * 80, -240, i * 80, 240] }); }
    for (const r of roads) { const p: number[] = []; for (let k = 0; k <= 6; k++) p.push(r.p[0] + ((r.p[2] - r.p[0]) * k) / 6, r.p[1] + ((r.p[3] - r.p[1]) * k) / 6); r.p = p; }
    return new RoadGraph({ roads, bounds: { minX: -300, maxX: 300, minZ: -300, maxZ: 300 } } as unknown as CityData);
  };
  for (const looking of [true, false]) it(`never drives through itself, a car left in the road or him (${looking ? 'looking on' : 'looking away'})`, () => {
    const at = new THREE.Vector3(2, 0, 3), t = new Traffic(town(), at.clone()), left = new Vehicle(type('hatch'), 0xffffff), bus = new Vehicle(type('bus'), 0xffffff);
    expect(t.agents.filter((a) => a.edge >= 0).length).toBeGreaterThan(40);
    t.sight = { sees: () => looking, ahead: () => looking } as unknown as Sight;
    left.place(82, 20, 0.3); bus.place(-20, 2, 1.4);
    for (const v of [left, bus]) for (const a of t.agents) if (Math.hypot(a.x - v.pos.x, a.z - v.pos.z) < 14) a.edge = -1;
    t.solids = [left.box, bus.box];
    let bad = 0, run = 0;
    for (let i = 0; i < 20 * 60; i++) {
      const was = t.agents.map((a) => a.d); t.update(1 / 20, at, 0.45, left.circles(bus.circles()));
      t.agents.forEach((a, k) => { if (a.edge >= 0 && a.d > was[k]) run++; });
      if (i > 40 && i % 10 === 0) { bad += t.tangled().length; for (const b of t.solids) bad += depth(b, t.around(b.x, b.z, 14)) > 0.12 ? 1 : 0; }
    }
    expect(bad).toBe(0); expect(run).toBeGreaterThan(5000);
  }, 30000);
});
