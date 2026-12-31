import { expect, it } from 'vitest';
import { getsIn } from '../src/player/vehicle';
import { VEHICLE_TYPES } from '../src/traffic/models';

const type = (n: string) => VEHICLE_TYPES.find((t) => t.name === n)!;

it('says "Get in" for cars and tuk-tuks, and "Get on" for bicycles and buses', () => {
  for (const n of ['tuktuk', 'car', 'hatch', 'suv', 'van', 'bugatti', 'f1', 'ambulance']) expect(getsIn(type(n)), n).toBe('Get in');
  for (const n of ['moto', 'bicycle', 'escooter', 'bus', 'metrobus']) expect(getsIn(type(n)), n).toBe('Get on');
});

it('has a name of its own for every vehicle', () => { const all = VEHICLE_TYPES.map((t) => t.label); expect(new Set(all).size).toBe(all.length); });
