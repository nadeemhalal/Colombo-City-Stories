import type { Building, CityData, Flat, Landmark } from '../types';
import { HALF, OFFICE, nearest } from '../world/circuit';
import { onHolyGround } from '../world/temples';

/**
 * When a place counts as visited: only once he has really been in it. Going past never does.
 * A building with rooms: through its door. A park, temple or stadium: on foot in its grounds. A bridge: on it. The lake:
 * on the water. A building that is shut (the clock tower, a church): on foot, right up at its walls, standing still for a moment.
 */
export interface Where { x: number; y: number; z: number; /** the building he is in */ inside: string | null; /** not in or on anything, nor swimming */ foot: boolean; /** in the air */ air: boolean; /** swimming or in a boat: the name of the water */ water: string; /** water below him, on a bridge or not */ over: boolean }
type Rule = (w: Where, still: boolean) => boolean;

/** the names of the insides, as they are in src/world/interiors.ts */
const ROOMS: Record<string, string[]> = {
  lotus: ['Lotus Tower'], gallefacehotel: ['Galle Face Hotel'], redmosque: ['Red Mosque'], altair: ['Altair'], townhall: ['Colombo Town Hall'], museum: ['National Museum'], cinnamonlife: ['Cinnamon Life'],
  nelumpokuna: ['Nelum Pokuna Theatre'], majesticcity: ['Majestic City'], airport: ['Bandaranaike Airport', 'Departure gates'], domestic: ['Colombo Domestic Airport'],
};
const GROUNDS = ['gallefacegreen', 'viharamahadevi', 'floatingmarket', 'premadasa', 'sugathadasa', 'unicolombo'];
const BRIDGES = ['kelanibridge', 'kalyani', 'portbridge'];
/** where the building itself is, for those whose mark on the map is out in front */
const MIDDLE: Record<string, [number, number]> = { independencehall: [2728.8, 3384.6], fortstation: [797.7, 109.6] };
/** how near to the walls of a shut one, in metres */
const CLOSE = 5;

const within = (x: number, z: number, p: Flat) => {
  let c = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > z !== p[j + 1] > z && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) c = !c;
  return c;
};
const toEdge = (x: number, z: number, p: Flat) => {
  let d = Infinity;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const dx = p[i] - p[j], dz = p[i + 1] - p[j + 1], u = Math.max(0, Math.min(1, ((x - p[j]) * dx + (z - p[j + 1]) * dz) / (dx * dx + dz * dz || 1)));
    d = Math.min(d, Math.hypot(p[j] + dx * u - x, p[j + 1] + dz * u - z));
  }
  return d;
};

export class Entered {
  private rules = new Map<string, Rule>();
  private last = { x: 0, z: 0 };
  private still = 0;

  constructor(private city: CityData, private doors: () => { name: string; x: number; z: number; facing: number }[]) { for (const l of city.landmarks) this.rules.set(l.id, this.rule(l)); }

  /** on or beside a street that goes past, or through its grounds (paths and drives don't count) */
  private streets(l: Landmark) {
    const near: number[][] = [];
    for (const r of this.city.roads) if (r.t < 6) for (let i = 0; i + 3 < r.p.length; i += 2) {
      const q = r.p.slice(i, i + 4);
      if (toEdge(l.x, l.z, q) < 400) near.push([...q, r.w / 2 + 2.5]);
    }
    return (w: Where) => near.some((q) => toEdge(w.x, w.z, q.slice(0, 4)) < q[4]);
  }

  private rule(l: Landmark): Rule {
    const { id } = l, near = (w: Where, r: number) => Math.hypot(w.x - l.x, w.z - l.z) < r;
    // well past the door, not just in the porch (the doorway is marked 6 m out in front)
    if (ROOMS[id]) return (w) => {
      if (!w.inside || !w.foot || !ROOMS[id].includes(w.inside)) return false;
      const d = this.doors().find((q) => q.name === w.inside);
      return !d || w.y > 3 || (w.x - d.x) * Math.sin(d.facing) + (w.z - d.z) * Math.cos(d.facing) > 11;
    };
    // up on the platforms over the lake, and past the wall by the road
    if (id === 'seemamalaka') return (w) => w.foot && w.y > 0.9 && near(w, 90) && onHolyGround(w.x, w.z);
    if (id === 'gangaramaya') { const street = this.streets(l); return (w) => w.foot && w.z > 1992 && near(w, 90) && onHolyGround(w.x, w.z) && !street(w); }
    if (id === 'beiralake') return (w) => w.water === 'Beira Lake';
    if (id === 'portcity') return (w) => !w.air && !w.water && near(w, 120);
    if (id === 'airfield') return (w) => w.foot && near(w, 45);
    if (id === 'circuit') return (w) => !w.air && ((w.foot && Math.hypot(w.x - OFFICE.x, w.z - OFFICE.z) < 13) || (near(w, 1200) && nearest(w.x, w.z).d < HALF));
    if (BRIDGES.includes(id)) return (w) => !w.air && !w.water && (w.over || w.y > 1.5) && near(w, 60);
    if (GROUNDS.includes(id)) {
      const all = this.city.areas.filter((a) => within(l.x, l.z, a.p)).map((a) => a.p);
      const street = this.streets(l);
      if (all.length) return (w) => w.foot && all.some((p) => within(w.x, w.z, p)) && !street(w);
    }
    const [x, z] = MIDDLE[id] ?? [l.x, l.z], here: Building[] = [];
    for (const b of this.city.buildings) if (b.p.length && Math.hypot(b.p[0] - x, b.p[1] - z) < 200 && (within(x, z, b.p) || toEdge(x, z, b.p) < 3)) here.push(b);
    // nothing on the map there but its own small model
    if (!here.length) return (w, still) => still && w.foot && near(w, 9);
    const street = this.streets(l);
    return (w, still) => w.foot && Math.abs(w.x - x) < 200 && Math.abs(w.z - z) < 200 && here.some((b) => (within(w.x, w.z, b.p) && !street(w)) || (still && toEdge(w.x, w.z, b.p) < CLOSE));
  }

  /** the place he is in now, if any that isn't known yet; to be asked about four times a second */
  now(w: Where, known: Set<string>): Landmark | null {
    this.still = Math.hypot(w.x - this.last.x, w.z - this.last.z) < 0.15 ? this.still + 1 : 0;
    this.last.x = w.x; this.last.z = w.z;
    for (const l of this.city.landmarks) if (!known.has(l.id)) {
      let r = this.rules.get(l.id);
      if (!r) this.rules.set(l.id, r = this.rule(l)); // (some are put on the map later)
      if (r(w, this.still >= 5)) return l;
    }
    return null;
  }

  /** the way in, for whoever is being shown there */
  static door(l: Landmark, doors: { name: string; x: number; z: number }[]): Landmark {
    const d = doors.find((q) => ROOMS[l.id]?.[0] === q.name);
    return d ? { ...l, x: d.x, z: d.z } : l;
  }
}
