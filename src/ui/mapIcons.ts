import type { CityData } from '../types';

/** One sign for each kind of place, white on a coloured disc, drawn on a 24 by 24 grid. */
const KINDS = {
  sight: ['Sights', '#c9700a', 'M12 4l2.4 5.2 5.6.7-4.1 3.9 1.1 5.6-5-2.8-5 2.8 1.1-5.6L4 9.9l5.6-.7z'],
  museum: ['Museums and heritage', '#7a5a3a', 'M12 4l8 4v1.6H4V8zM5.6 11h2.2v5.6H5.6zM10.9 11h2.2v5.6h-2.2zM16.2 11h2.2v5.6h-2.2zM4 17.8h16v2H4z'],
  park: ['Parks and lakes', '#2f8f46', 'M12 3.5l5 6.2h-2.3l3.6 4.6h-5.1V20h-2.4v-5.7H5.7l3.6-4.6H7z'],
  mall: ['Malls', '#2f6fdb', 'M8.2 8V7.4a3.8 3.8 0 0 1 7.6 0V8H18.6l.9 11.5h-15L5.4 8zM9.9 8h4.2v-.6a2.1 2.1 0 0 0-4.2 0z'],
  hotel: ['Hotels', '#c2417c', 'M3.5 6.5h2v6h13a2 2 0 0 1 2 2v4h-2v-2.3h-13v2.3h-2zM8.6 7.6a1.9 1.9 0 1 1 0 3.8 1.9 1.9 0 0 1 0-3.8zM11.4 8h6a2 2 0 0 1 2 2v1.4h-8z'],
  temple: ['Buddhist temples', '#8a5a00', 'M11.4 3h1.2l.7 4.2h-2.6zM10 8h4v1.6h-4zM6.4 16.4C6.4 12.8 8.6 10.6 12 10.6s5.6 2.2 5.6 5.8zM4.5 17.6h15v2.2h-15z'],
  mosque: ['Mosques', '#11735c', 'M14.8 4.6A8 8 0 1 0 19.4 15 6.3 6.3 0 1 1 14.8 4.6zM17 7.4l.8 1.8 1.9.2-1.4 1.3.4 1.9-1.7-1-1.7 1 .4-1.9-1.4-1.3 1.9-.2z'],
  church: ['Churches', '#5f6b86', 'M10.6 3.5h2.8v4.6h4.4v2.8h-4.4v9.6h-2.8v-9.6H6.2V8.1h4.4z'],
  kovil: ['Hindu kovils', '#b0432a', 'M10.4 3.4h3.2V6h-3.2zM9.2 7h5.6v2.6H9.2zM7.8 10.6h8.4v2.8H7.8zM6 14.4h12v5.4h-4v-3.4h-4v3.4H6z'],
  stage: ['Theatres and cinemas', '#7b46b8', 'M4 6h16v3.6a2.4 2.4 0 0 0 0 4.8V18H4v-3.6a2.4 2.4 0 0 0 0-4.8zM10.2 8.8v6.4l5-3.2z'],
  sport: ['Stadiums', '#3a7d2c', 'M7 4h10v1.6h3v2.6a4 4 0 0 1-3.6 4 5 5 0 0 1-3.2 2.5v2.5h2.9V20H7.9v-2.8h2.9v-2.5a5 5 0 0 1-3.2-2.5A4 4 0 0 1 4 8.2V5.600h3zM5.600 7.200v1a2.300 2.300 0 0 0 1.400 2.100V7.200zM18.400 7.200H17v3.100a2.300 2.300 0 0 0 1.400-2.100z'],
  office: ['Government and offices', '#3d4f6d', 'M6 4h12v16h-4.4v-3.400h-3.200V20H6zM8.400 6.600v2h2.200v-2zM13.400 6.600v2h2.200v-2zM8.400 10.200v2h2.200v-2zM13.400 10.200v2h2.200v-2z'],
  study: ['University', '#5a4fb0', 'M12 5l10 4.500-10 4.500L2 9.500zM6 12.800l6 2.700 6-2.700v3.700c-1.600 1.500-3.600 2.200-6 2.200s-4.400-.7-6-2.200z'],
  police: ['Police stations', '#1b3f9c', 'M12 3.200l7.500 2.600v5.400c0 4.700-3 8.100-7.500 9.800-4.500-1.700-7.500-5.100-7.500-9.800V5.800zM12 7.300l-1.300 2.700-2.900.4 2.100 2-.5 2.900 2.600-1.400 2.600 1.400-.5-2.900 2.100-2-2.900-.4z'],
  hospital: ['Hospitals', '#d3302f', 'M9.800 4.500h4.400v5.300h5.300v4.400h-5.300v5.300H9.800v-5.300H4.500V9.800h5.300z'],
  bridge: ['Bridges', '#4b7285', 'M3 15.200h18v2.300h-2.400V20h-2.200v-2.500H7.600V20H5.400v-2.500H3zM5.400 5h2.200v1.800c2 3.400 6.800 3.400 8.800 0V5h2.200v9h-2.200V9.900c-2.500 2.500-6.300 2.500-8.800 0V14H5.400z'],
  train: ['Railway stations', '#44505e', 'M7.500 4h9A2.500 2.500 0 0 1 19 6.500v7.700a2.500 2.500 0 0 1-2 2.400l1.800 2.900h-2.300l-1.700-2.800H9.200l-1.700 2.800H5.200L7 16.600a2.500 2.500 0 0 1-2-2.400V6.500A2.500 2.500 0 0 1 7.500 4zM7.200 6.600v4h9.600v-4zM8.600 12.400a1.200 1.200 0 1 0 0 2.400 1.200 1.200 0 0 0 0-2.400zM15.400 12.400a1.200 1.200 0 1 0 0 2.400 1.200 1.200 0 0 0 0-2.400z'],
  bus: ['Bus stations and bus jobs', '#5b3fa8', 'M6 4.500h12A1.800 1.800 0 0 1 19.800 6.300V17h-1.600v2.200h-2.600V17H8.400v2.200H5.800V17H4.200V6.300A1.800 1.800 0 0 1 6 4.500zM6 6.800v5h12v-5zM7.700 13.300a1.100 1.100 0 1 0 0 2.200 1.100 1.100 0 0 0 0-2.200zM16.300 13.300a1.100 1.100 0 1 0 0 2.200 1.100 1.100 0 0 0 0-2.200z'],
  super: ['Supermarkets', '#1d7a4c', 'M2.800 4.500h2.900l.6 2.400h14l-1.900 7.300H8.100L8.500 16h10v1.800H7L4.300 6.300H2.800zM9 18.300a1.500 1.500 0 1 1 0 3 1.500 1.500 0 0 1 0-3zM16.800 18.300a1.500 1.500 0 1 1 0 3 1.500 1.500 0 0 1 0-3z'],
  meat: ['Meat shops', '#97302a', 'M14.500 4a5.500 5.500 0 0 1 2.200 10.500c-1.700.8-3.400.700-4.900.300l-2.900 2.900a2 2 0 1 1-2.900 1.700A2 2 0 1 1 6.400 15.200l2.800-2.900C8 8.500 10.500 4 14.500 4z'],
  fish: ['Fish markets', '#0d86a3', 'M3 7.500l4.300 3C9 8.300 11.400 7 14 7c3.200 0 5.900 1.900 7.500 5-1.600 3.100-4.300 5-7.500 5-2.600 0-5-1.300-6.700-3.500l-4.300 3 1.300-4.500zM16.800 9.900a1.200 1.200 0 1 0 0 2.400 1.200 1.200 0 0 0 0-2.400z'],
  gym: ['Gyms', '#b3262b', 'M3 10h1.8V8h2.400v3.200h9.600V8h2.400v2H21v4h-1.800v2h-2.400v-3.200H7.200V16H4.800v-2H3z'],
  food: ['Restaurants', '#d9730d', 'M6.200 3.500h1.300v5h1V3.500h1.300v5h1V3.500h1.300v5.800a2.600 2.600 0 0 1-1.800 2.400V20.500H8v-8.800a2.600 2.600 0 0 1-1.800-2.400zM15 3.500c1.900.6 3 2.900 3 5.600v4.400h-1.200v7H15z'],
  clothes: ['Clothes shops', '#8a3fa8', 'M8.800 4c.6 1.300 1.700 2 3.200 2s2.600-.7 3.200-2l5.800 3-2 4.200-2.200-.9V20H7.200v-9.700l-2.200.9L3 7z'],
  fuel: ['Fuel', '#d1481f', 'M5 4.500h9v7h1.200a1.800 1.800 0 0 1 1.800 1.800v3a.7.7 0 0 0 1.400 0v-5.500L16 8.500l1.300-1.300 2.900 2.900v6.200a2.500 2.500 0 0 1-5 0v-3H14V19.500H5zM7 6.500v3.500h5V6.500z'],
  charge: ['Charging points', '#12966f', 'M13.500 3L6 13.300h4.700L9.500 21 18 10.200h-5.200z'],
  plane: ['Airports', '#1d6fb8', 'M12 3c.9 0 1.400 1 1.400 2.300V9.400l7 4.300v2l-7-2.200v3.700l2 1.500V20L12 19l-3.400 1v-1.300l2-1.500v-3.700l-7 2.200v-2l7-4.300V5.300C10.600 4 11.100 3 12 3z'],
  heli: ['Helipads', '#6b7683', 'M7 5h2.800v5.600h4.400V5H17v14h-2.800v-5.600H9.800V19H7z'],
  showroom: ['Car showrooms', '#1f1f24', 'M7.600 6h8.800a2 2 0 0 1 1.900 1.400l1.200 3.700a2 2 0 0 1 1 1.700V18h-2.600v-1.800H6.100V18H3.500v-5.200a2 2 0 0 1 1-1.700l1.200-3.700A2 2 0 0 1 7.600 6zM7.800 7.900l-.9 2.900h10.200l-.9-2.900zM6.900 12.600a1.200 1.200 0 1 0 0 2.400 1.200 1.200 0 0 0 0-2.400zM17.100 12.600a1.200 1.200 0 1 0 0 2.400 1.200 1.200 0 0 0 0-2.400z'],
  race: ['Race track', '#c1121f', 'M5 3.500h1.800V21H5zM7.600 4.500h11.900v9.500H7.600zM9.600 6.400v1.900h2V6.400zM13.600 6.400v1.900h2V6.400zM11.600 8.300v1.900h2V8.300zM15.600 8.300v1.900h2V8.300zM9.600 10.200v1.900h2v-1.900zM13.600 10.200v1.900h2v-1.900z'],
  estate: ['Your property', '#0b8f5a', 'M12 4l9 7.600h-2.600V20h-4.700v-5h-3.400v5H5.600v-8.400H3z'],
  sale: ['Property for sale', '#a8781c', 'M12 4l9 7.600h-2.600V20H5.600v-8.400H3zM8.300 12v5.800h7.400V12zM9.600 13.200h4.800v1.200H9.600zM9.600 15.400h4.800v1.200H9.600z'],
  boat: ['Boats', '#0a9a88', 'M11.500 3.500v10H5zM13 6l5 7.500h-5zM3.500 15h17l-2.600 4.500H6.100z'],
} as const;
export type MapKind = keyof typeof KINDS;
export const kindName = (k: MapKind) => KINDS[k][0];

export interface MapPlace { x: number; z: number; name: string; kind: MapKind; /** the lower, the longer it stays when the map is crowded */ rank: number; /** the landmark it is, if it is one */ id?: string }

const sprites = new Map<string, HTMLCanvasElement>();
/** the round sign for a kind of place, R across the middle to the edge, in screen pixels */
/** the player's own marker, its point at (x, y) */
export function drawPin(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y - r * 2, r, Math.PI * 0.85, Math.PI * 2.15);
  ctx.quadraticCurveTo(x + r * 0.35, y - r * 0.9, x, y);
  ctx.quadraticCurveTo(x - r * 0.35, y - r * 0.9, x + Math.cos(Math.PI * 0.85) * r, y - r * 2 + Math.sin(Math.PI * 0.85) * r);
  ctx.closePath();
  ctx.fillStyle = '#ff3b2f'; ctx.fill(); ctx.lineWidth = Math.max(1.4, r * 0.2); ctx.strokeStyle = '#fff'; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y - r * 2, r * 0.38, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
}
export function sprite(kind: MapKind, R: number, dpr: number) {
  const key = `${kind}${R}${dpr}`;
  let c = sprites.get(key);
  if (!c) {
    c = document.createElement('canvas');
    c.width = c.height = Math.ceil((R * 2 + 4) * dpr);
    const g = c.getContext('2d')!;
    g.scale(c.width / (R * 2 + 4), c.width / (R * 2 + 4)); g.translate(R + 2, R + 2);
    g.shadowColor = 'rgba(0,0,0,0.35)'; g.shadowBlur = 2 * dpr; g.shadowOffsetY = 0.5 * dpr;
    g.beginPath(); g.arc(0, 0, R, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill();
    g.shadowColor = 'transparent';
    g.beginPath(); g.arc(0, 0, R - 1.3, 0, Math.PI * 2); g.fillStyle = KINDS[kind][1]; g.fill();
    const s = (R * 1.32) / 24; g.scale(s, s); g.translate(-12, -12);
    g.fillStyle = '#fff'; g.fill(new Path2D(KINDS[kind][2]), 'evenodd');
    sprites.set(key, c);
  }
  return c;
}

const LANDMARKS: Partial<Record<MapKind, string>> = {
  museum: 'oldparliament clocktower dutchhospital khanclock museum independencehall kaymansgate dutchmuseum',
  park: 'gallefacegreen viharamahadevi beiralake racecourse',
  mall: 'arcade floatingmarket libertyplaza majesticcity',
  hotel: 'gallefacehotel cinnamonlife',
  temple: 'gangaramaya seemamalaka sambodhi',
  mosque: 'redmosque dewatagaha',
  church: 'wolvendaal stanthonys stlucias',
  kovil: 'ponnambalavaneswaram kathiresan',
  stage: 'nelumpokuna',
  sport: 'premadasa sugathadasa',
  office: 'wtc townhall bmich',
  study: 'unicolombo',
  bridge: 'kelanibridge kalyani portbridge',
  train: 'fortstation',
  plane: 'airfield airport domestic',
  race: 'circuit',
};
const kindOf = new Map(Object.entries(LANDMARKS).flatMap(([k, ids]) => ids.split(' ').map((id) => [id, k as MapKind] as const)));
/** on the map however far out it is zoomed */
const FIRST = new Set(['lotus', 'redmosque', 'gallefacegreen', 'independencehall', 'airport', 'domestic', 'airfield', 'kalyani', 'circuit']);
export const landmarkKind = (id: string): MapKind => kindOf.get(id) ?? 'sight';

// other places the map data knows by name
const NAMED: [MapKind, number, RegExp, RegExp?][] = [
  ['mall', 2, /^One Galle Face$|^Havelock City Mall$|^The Mall at Port City/],
  ['hotel', 4, /hotel|^hilton colombo$|^cinnamon (grand|lakeside|red)/i, /plaza/i],
  ['stage', 6, /cinema|^savoy 3d|^lionel wendt/i],
  ['mosque', 7, /mosque|masjid/i],
  ['temple', 7, /viharaya|^alan.*temple/i],
  ['church', 7, /church|cathedral of christ/i],
  ['kovil', 7, /kovil/i],
  ['museum', 5, /maritime museum|natural history|planetarium|economic history/i],
  ['office', 6, /^president's house$|^supreme courts/i],
];

/** everything that stands still on the map; the same place never twice */
export function mapPlaces(city: CityData, shops: { x: number; z: number; name: string; kind: string }[], stands: { x: number; z: number; name: string }[], pads: { x: number; z: number; name?: string }[]): MapPlace[] {
  const out: MapPlace[] = [];
  const add = (p: MapPlace, apart: number) => { if (!out.some((q) => q.kind === p.kind && Math.hypot(q.x - p.x, q.z - p.z) < apart)) out.push(p); };
  for (const l of city.landmarks) out.push({ x: l.x, z: l.z, name: l.n, kind: landmarkKind(l.id), rank: FIRST.has(l.id) ? 0 : 1, id: l.id });
  for (const s of city.trains?.stations ?? []) add({ x: s.x, z: s.z, name: `${s.n} Railway Station`, kind: 'train', rank: 2 }, 250);
  for (const q of shops) if (q.kind === 'police' || q.kind === 'hospital') out.push({ x: q.x, z: q.z, name: q.name, kind: q.kind, rank: 3 });
  for (const b of city.buildings) {
    if (!b.n) continue;
    for (const [kind, rank, yes, no] of NAMED) {
      if (!yes.test(b.n) || no?.test(b.n)) continue;
      let x = 0, z = 0;
      for (let i = 0; i < b.p.length; i += 2) { x += b.p[i]; z += b.p[i + 1]; }
      add({ x: (x * 2) / b.p.length, z: (z * 2) / b.p.length, name: b.n.split(';')[0], kind, rank }, 120);
      break;
    }
  }
  const KIND: Record<string, MapKind> = { super: 'super', meat: 'meat', fish: 'fish', office: 'office', fuel: 'fuel', charge: 'charge', showroom: 'showroom', gym: 'gym', food: 'food', clothes: 'clothes' };
  for (const q of shops) if (q.kind !== 'police' && q.kind !== 'hospital') out.push({ x: q.x, z: q.z, name: q.name, kind: KIND[q.kind] ?? 'office', rank: q.kind === 'office' ? 2 : q.kind === 'fuel' || q.kind === 'fish' ? 4 : 5 });
  for (const q of stands) out.push({ x: q.x, z: q.z, name: `Bus job: ${q.name}`, kind: 'bus', rank: 3 });
  for (const q of city.busStations ?? []) add({ x: q.x, z: q.z, name: /^\d+$/.test(q.n) ? `Bus stand (${q.n})` : q.n, kind: 'bus', rank: 5 }, 150);
  for (const p of pads) out.push({ x: p.x, z: p.z, name: p.name ? `Helipad: ${p.name}` : 'Helipad', kind: 'heli', rank: 3 });
  return out;
}
