import { describe, expect, it } from 'vitest';
import { HOME, HOME_DOOR, onVeranda } from '../src/world/home';
import { px, pz } from '../src/world/towerKit';

describe('an ordered vehicle at home', () => {
  const on = (u: number, d: number, turn: number, half: number) => onVeranda(px(HOME, u, d), pz(HOME, u, d), Math.atan2(HOME.dx, HOME.dz) + turn, half);
  it('never stands on the veranda, whichever way it is turned', () => {
    for (const half of [0.9, 2.5, 6.3]) for (let u = -4.8; u <= 4.8; u += 0.4) for (let d = -2.3; d <= 0; d += 0.3) for (let t = 0; t < 3.2; t += 0.4) expect(on(u, d, t, half)).toBe(true);
  });
  it('leaves the way up to the door free', () => {
    for (let t = 0; t < 3.2; t += 0.4) expect(onVeranda(HOME_DOOR.x, HOME_DOOR.z, t, 0.9)).toBe(true);
    // a bus across the front, its middle off to one side
    expect(on(5, -3.5, Math.PI / 2, 6)).toBe(true);
  });
  it('may stand out in front, beside the house and anywhere else', () => {
    expect(on(0, -6, Math.PI / 2, 2.5)).toBe(false);
    expect(on(8.5, -1, 0, 2.5)).toBe(false);
    expect(onVeranda(0, 0, 0, 6)).toBe(false);
  });
});
