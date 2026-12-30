import type { CityData } from '../types';
import type { PartName } from './facadeKit';
import { pavedFort } from './fortStreets';

// Pettah, the old bazaar by the harbour: each street has a trade of its own. Cloth along Main Street and Keyzer Street,
// electrical goods in First Cross Street, toys and bags in Prince Street, paper in Maliban Street, rice, onions and
// spices in Fourth and Fifth Cross Streets, gold in Sea Street, herbs in Gabo's Lane, tools in Dam Street.

export const TRADE_NAMES = ['cloth', 'electric', 'toys', 'paper', 'food', 'gold', 'herbs', 'tools'] as const;
type Trade = (typeof TRADE_NAMES)[number];

const STREETS: Record<string, Trade> = {
  'Main Street': 'cloth', 'Keyzer Street': 'cloth', '2nd Cross Street': 'cloth', '3rd Cross Street': 'cloth', "Sameera's Lane": 'cloth',
  '1st Cross Street': 'electric', 'Kosala Lane': 'electric',
  'Prince Street': 'toys', '1st Rohini Lane': 'toys', '2nd Rohini Lane': 'toys', 'Keerthi Lane': 'toys',
  'Maliban Street': 'paper', 'Mayuri Lane': 'paper', 'Bankshall Street': 'paper', 'China Street': 'paper',
  '4th Cross Street': 'food', '5th Cross Street': 'food', 'St John Street': 'food', 'Market Street': 'food', 'Old Butcher Street': 'food',
  'Sea Street': 'gold', 'Gabos Lane': 'herbs', 'Dam Street': 'tools',
};
/** (other parts of the city have cross streets too) */
const AREA = { minX: 640, maxX: 2000, minZ: -1080, maxZ: 60 };

export function pettahTrade(name: string | undefined, x: number, z: number): number {
  const t = name === undefined ? undefined : STREETS[name];
  return t && x > AREA.minX && x < AREA.maxX && z > AREA.minZ && z < AREA.maxZ ? TRADE_NAMES.indexOf(t) : -1;
}
/** spots along the middle of its streets and those of Fort, `step` metres apart */
export function pettahSpots(city: CityData, step: number): number[] {
  const out: number[] = [78, 103]; // (the square before the Dutch Hospital)
  for (const r of city.roads) for (let k = 0; k + 3 < r.p.length; k += 2) {
    const [ax, az, bx, bz] = [r.p[k], r.p[k + 1], r.p[k + 2], r.p[k + 3]];
    if (pettahTrade(r.n, (ax + bx) / 2, (az + bz) / 2) < 0 && !pavedFort(r.n, ax, az)) continue;
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / step));
    for (let i = 0; i <= n; i++) out.push(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n);
  }
  return out;
}

/** part, how common, and the signs that suit it (scripts/build-signs.ts) */
type Shop = [PartName, number, number[]];
export const SHUT_SIGNS = [2, 19, 22, 26, 27, 28, 34, 41];
/** shops with goods out on the pavement, and the colours of the hawkers' sunshades */
export const SPILLS = new Set<PartName>(['shop_sarees', 'shop_electric', 'shop_toys', 'shop_paper', 'shop_sacks', 'shop_grocery', 'shop_hardware']);
/** the businesses on the floors above: tailors, printers, a dentist, wholesalers */
export const UPSTAIRS = [11, 19, 25, 30, 14, 34, 21, 42, 39, 47, 10];
/** the lane of Episode 1: its shutters are closed and nobody trades before them */
export const quietLane = (x: number, z: number) => Math.hypot(x - 875, z + 262) < 10;
export const SUNSHADES = [0xd8402a, 0x2a6fc0, 0x1f8a5a, 0xf0b428];
const SHUT: Shop = ['shop_shutter', 1, SHUT_SIGNS], TEA: Shop = ['shop_cafe', 0.7, [4, 5, 9, 20, 24]];
export const BAZAAR: Record<Trade, Shop[]> = {
  cloth: [['shop_sarees', 7, [32, 33, 34, 35, 6]], ['shop_clothes', 2.4, [35, 6, 11, 18]], ['shop_toys', 0.8, [41, 27]], TEA, SHUT],
  electric: [['shop_electric', 7, [39, 40, 12]], ['shop_phones', 3, [7, 21, 40]], ['shop_hardware', 0.7, [8, 23]], TEA, SHUT],
  toys: [['shop_toys', 6, [27, 41, 47]], ['shop_electric', 1.5, [39, 40]], ['shop_clothes', 1.4, [18, 35]], ['shop_paper', 1, [42, 3]], TEA, SHUT],
  paper: [['shop_paper', 6, [42, 43, 3, 19]], ['shop_toys', 2, [27, 41, 47]], ['shop_hardware', 0.8, [8, 23]], TEA, SHUT],
  food: [['shop_sacks', 7, [44, 45, 17]], ['shop_grocery', 1.6, [0, 15, 31]], ['shop_hardware', 0.6, [8, 47]], TEA, SHUT],
  gold: [['shop_gold', 7, [36, 37, 38, 2]], ['shop_sarees', 1, [32, 33]], ['shop_paper', 0.7, [43]], TEA, SHUT],
  herbs: [['shop_sacks', 6, [46, 45, 13]], ['shop_pharmacy', 1, [46]], TEA, SHUT],
  tools: [['shop_hardware', 5, [8, 16, 23]], ['shop_electric', 1.6, [12, 39]], ['shop_grocery', 1, [0, 31]], ['shop_toys', 0.8, [47, 41]], TEA, SHUT],
};
export const pickShop = (trade: number, r: number): Shop => {
  const list = BAZAAR[TRADE_NAMES[trade]];
  let left = r * list.reduce((s, l) => s + l[1], 0);
  for (const s of list) if ((left -= s[1]) < 0) return s;
  return list[0];
};
/** house fronts there: washed-out sea greens, pinks and yellows between the plain ones */
export const BAZAAR_PAINT = [0xf1ead8, 0xe9d59a, 0x9fc9c0, 0xe3b0a0, 0xc9d9a8, 0xf0e4c4, 0x8fb8cc, 0xecc4a4, 0xe8e4da, 0xd8c0d4, 0xf2d27a, 0xb8d4c8, 0xdcd8cc, 0xe0a890];
