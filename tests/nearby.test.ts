import { describe, expect, it } from 'vitest';
import { BUILD, GO, gone, next, NOW, ROOMS, urgent, type Spot } from '../src/world/nearby';

const spot = (name: string, x: number, o: Partial<Spot> = {}): Spot => ({ name, x, z: 0, built: false, ...o });
const at = (x: number) => [{ x, z: 0 }];

describe('the insides a phone keeps', () => {
  it('are built before he can see them, the nearest first', () => {
    const l = [spot('far', 2000), spot('second', 250), spot('first', 200)];
    expect(next(l, at(0))?.name).toBe('first'); l[2].built = true;
    expect(next(l, at(0))?.name).toBe('second'); l[1].built = true;
    expect(next(l, at(0))).toBeNull();
  });
  it('are there at once when he is put down beside one', () => {
    const l = [spot('here', NOW - 10), spot('near', NOW + 30)];
    expect(urgent(l, at(0)).map((s) => s.name)).toEqual(['here']);
  });
  it('count from their outermost room too, as at an airport', () => {
    const l = [spot('airport', 600, { reach: { x: 300, z: 0, r: 200 } })];
    expect(next(l, at(0))?.name).toBe('airport'); expect(next(l, at(-(ROOMS - 90)))).toBeNull();
  });
  it('go when he is far away, but not home, and not while he is indoors', () => {
    const l = [spot('home', 0, { built: true, keep: true }), spot('mall', 0, { built: true })];
    expect(gone(l, at(GO - 5), false)).toBeNull();
    expect(gone(l, at(GO + 5), true)).toBeNull();
    expect(gone(l, at(GO + 5), false)?.name).toBe('mall');
  });
  it('are not built and let go by turns at the same place', () => {
    for (let x = 0; x < 900; x += 5) for (const r of [10, 60, 250]) {
      const s = spot('hall', 0, { reach: { x: 40, z: 0, r } });
      const wants = !!next([s], at(x)); s.built = true;
      expect(wants && !!gone([s], at(x), false)).toBe(false);
    }
    expect(GO).toBeGreaterThan(BUILD + 100);
  });
  it('are left alone while he only races past', () => { expect(next([spot('hotel', 200)], at(0), true)).toBeNull(); });
});
