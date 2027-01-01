// What comes after him at four and five stars: closed roads and the helicopter
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ahead, close, GAP } from '../src/game/roadblock';
import { covered, Eye } from '../src/game/eye';
import { RoadGraph } from '../src/traffic/roadGraph';
import { wayOut } from '../src/traffic/outline';
import { Collision } from '../src/world/collision';
import type { CityData } from '../src/types';

const car = (c: { x: number; z: number; h: number }) => ({ x: c.x, z: c.z, hx: Math.sin(c.h), hz: Math.cos(c.h), l: 2.45, w: 0.95 });

describe('a closed road', () => {
  it('always leaves a way past that a car fits through, and its own cars are apart', () => {
    for (let w = 5; w <= 16; w += 0.5) for (const [dx, dz] of [[1, 0], [0, 1], [0.6, 0.8]]) for (const side of [1, -1]) {
      const s = close(0, 0, dx, dz, w, 100, side);
      if (s.cars.length > 1) expect(wayOut(car(s.cars[0]), car(s.cars[1])), `w ${w}`).toBeNull();
      // somewhere between the kerbs (and a little of the verge) a car 1.9 m wide can go straight on
      let free = false;
      for (let l = -w / 2 + 0.95 - 0.3; l <= w / 2 - 0.65 && !free; l += 0.1) free = s.cars.every((c) => { for (let k = -8; k <= 8; k += 0.5) if (wayOut({ x: dz * l + dx * k, z: -dx * l + dz * k, hx: dx, hz: dz, l: 2.2, w: 0.95 }, car(c))) return false; return true; });
      expect(free, `w ${w} side ${side} ${dx}`).toBe(true); expect(GAP).toBeGreaterThan(2);
    }
  });
  it('is on the road in front of him and never behind', () => {
    const p: number[] = []; for (let i = 0; i <= 10; i++) p.push(i * 60, 0);
    const g = new RoadGraph({ roads: [{ t: 2, w: 9, p }], bounds: { minX: -900, maxX: 900, minZ: -900, maxZ: 900 } } as unknown as CityData);
    const east = ahead(g, 200, 2, Math.PI / 2, 95, 250), west = ahead(g, 400, -2, -Math.PI / 2, 95, 250);
    expect(east.length).toBeGreaterThan(3); for (const s of east) { expect(s.x - 200).toBeGreaterThan(90); expect(s.x - 200).toBeLessThan(255); }
    expect(west.length).toBeGreaterThan(3); for (const s of west) expect(400 - s.x).toBeGreaterThan(90);
    expect(ahead(g, 200, 80, Math.PI / 2, 95, 250)).toEqual([]);
  });
});

describe('the helicopter', () => {
  // (no drawing here: its lamps are painted on a canvas)
  const brush: unknown = new Proxy(() => {}, { get: (_, k) => (k === 'data' ? new Uint8ClampedArray(4) : brush), apply: () => brush, set: () => true });
  beforeEach(() => { vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(brush as never); });
  const world = () => { const c = new Collision(); c.addPolygon([40, -10, 60, -10, 60, 10, 40, 10], undefined, 6, 4); return c; };
  const fly = (e: Eye, secs: number, x: number, z: number, hidden = false) => { for (let i = 0; i < secs * 20; i++) e.update(0.05, x, z, { x, y: 0, z, hidden }, 1); };
  it('comes, and sees him in the open', () => {
    const e = new Eye(world()); e.come(0, 0); expect(e.sees).toBe(false); fly(e, 25, 0, 0); expect(e.sees).toBe(true);
    expect(Math.hypot(e.pos.x, e.pos.z)).toBeLessThan(60); expect(e.pos.y).toBeGreaterThan(30);
  });
  it('loses him under a roof and indoors, and finds him again outside', () => {
    const c = world(), e = new Eye(c); expect(covered(c, 50, 0, 0)).toBe(true); expect(covered(c, 20, 0, 0)).toBe(false);
    e.come(50, 0); fly(e, 25, 50, 0); expect(e.sees).toBe(false); fly(e, 2, 30, 0); expect(e.sees).toBe(true); fly(e, 1, 30, 0, true); expect(e.sees).toBe(false);
  });
  it('goes over a tower and not through it, and leaves when it is over', () => {
    const c = new Collision(); c.addPolygon([-30, -30, 30, -30, 30, 30, -30, 30], undefined, 150); const e = new Eye(c); e.come(0, 45); let inside = 0;
    for (let i = 0; i < 900; i++) { e.update(0.05, 0, 45, { x: 0, y: 0, z: 45, hidden: false }, 0); if (c.pointBlocked(e.pos.x, e.pos.y, e.pos.z)) inside++; }
    expect(inside).toBe(0); e.leave(); fly(e, 40, 0, 45); expect(e.on).toBe(false); expect(e.group.visible).toBe(false);
  });
});
