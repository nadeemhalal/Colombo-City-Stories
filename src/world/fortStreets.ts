import type { Building } from '../types';
import type { PartName } from './facadeKit';

// The streets of Fort: banks, shipping offices, jewellers and cafés in white, cream and red brick, with arcades to walk
// under and offices of the last fifty years in between.

/** what alongStreets marks its buildings with (Pettah's trades come before it) */
export const FORT = 20;
const STREETS = new Set(['York Street', 'Chatham Street', 'Upper Chatham Street', 'Hospital Street', 'Sir Baron Jayatilake Mawatha', 'Mudalige Mawatha', 'Janadhipathi Mawatha',
  'Bank of Ceylon Road', 'Canal Row', 'Church Street', 'York Arcade Road', 'Duke Street', 'Leyden Bastian Road', 'Sir Razik Fareed Mawatha']);
export const inFort = (name: string | undefined, x: number, z: number) => !!name && STREETS.has(name) && x > -150 && x < 480 && z > -400 && z < 270;
/** (the President's House keeps its garden) */
export const pavedFort = (name: string | undefined, x: number, z: number) => inFort(name, x, z) && !/^(Janadhipathi|Upper Chatham|Church)/.test(name!);

export interface Front {
  /** the bays of the upper floors, the ground floor, and what runs along the roof */
  bay: PartName; base: 'arcade' | 'stone'; top: PartName;
  paint: number; trim: number;
  /** shaped gables every so often, and domed lanterns on the corners towards the street */
  gables?: boolean; turrets?: boolean;
}
const WHITE = 0xf6f3ea, BRICK = 0xa8584a;
const front = (bay: PartName, base: Front['base'], paint: number, more: Partial<Front> = {}): Front => ({ bay, base, top: 'top_colonial', paint, trim: WHITE, ...more });
/** those everyone knows; the brick store on York Street is the grandest of them */
const KNOWN: [RegExp, Front][] = [
  [/^Historic Cargills/, front('bay_brick', 'arcade', BRICK, { gables: true, turrets: true, top: 'top_modern' })],
  [/^Grand Oriental/, front('bay_loggia', 'arcade', 0xf4f1e8)],
  [/^Lloyds/, front('bay_order', 'stone', 0xeadfc4)],
  [/^The Central Point/, front('bay_order', 'stone', 0xf4f2ec)],
  [/^Standard Chartered/, front('bay_order', 'stone', 0xe6dcc6)],
  [/^White Triangle/, front('bay_loggia', 'arcade', 0xf4f2ec)],
  [/^York Arcade/, front('bay_loggia', 'arcade', 0xefe2c0)],
];
const PAINT = [0xf4f0e4, 0xf0e4c6, 0xe8d6a8, 0xe2e6de, 0xf2e8da, 0xead4bc, 0xf4f0e4];
export function fortFront(b: Building, r: (k: number) => number): Front {
  for (const [name, f] of KNOWN) if (b.n && name.test(b.n)) return f;
  const p = r(31), base = r(32) < 0.62 ? 'arcade' : 'stone';
  if (p < 0.13) return front('bay_brick', base, [BRICK, 0xb06a54][Math.floor(r(33) * 2)], { gables: r(34) < 0.6, top: 'top_modern' });
  return front(p < 0.48 ? 'bay_order' : p < 0.76 ? 'bay_colonial' : 'bay_loggia', base, PAINT[Math.floor(r(33) * PAINT.length)], { turrets: r(34) < 0.12 && b.h > 12 });
}

/** under the arches, and in the newer blocks: part, how common, signs (scripts/build-signs.ts) */
type Shop = [PartName, number, number[]];
export const ARCADE: Shop[] = [['shop_arcade', 5, [48, 49, 59, 62, 36]], ['shop_arcbank', 3, [50, 57, 58, 54]], ['shop_arcafe', 2.6, [52, 53, 55, 61]]];
export const OFFICES: Shop[] = [['shop_gold', 2, [48, 49, 62, 38]], ['shop_cafe', 2.4, [52, 53, 61, 9]], ['shop_phones', 1.6, [51, 50, 7]], ['shop_clothes', 1.2, [56, 11]], ['shop_pharmacy', 1.4, [1, 14, 63]], ['shop_paper', 1, [60, 3]], ['shop_shutter', 1.6, [57, 51, 58, 19]]];
export const pick = (list: Shop[], r: number): Shop => {
  let left = r * list.reduce((s, l) => s + l[1], 0);
  for (const s of list) if ((left -= s[1]) < 0) return s;
  return list[0];
};
