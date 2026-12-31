// Which insides of buildings a phone keeps: only those close by. It hasn't the memory for all of them at once.

export interface Spot {
  name: string;
  /** the front door */
  x: number; z: number;
  /** how far the rooms reach, once that is known (an airport can be entered a long way from its front door) */
  reach?: { x: number; z: number; r: number };
  built: boolean;
  /** never let go */
  keep?: boolean;
}
type At = { x: number; z: number };

/** built from this close to the door or the outermost room, at once if it is about to be seen, and let go again beyond the last */
export const BUILD = 260, ROOMS = 170, NOW = 110, GO = 420;

/** metres from the door, and from the nearest edge of the rooms */
function gap(s: Spot, at: At[]) {
  let door = Infinity, room = Infinity;
  for (const p of at) {
    door = Math.min(door, Math.hypot(s.x - p.x, s.z - p.z));
    if (s.reach) room = Math.min(room, Math.hypot(s.reach.x - p.x, s.reach.z - p.z) - s.reach.r);
  }
  return { door, room, both: Math.min(door, room) };
}

/** the ones that must be there at once */
export const urgent = <T extends Spot>(list: T[], at: At[]): T[] => list.filter((s) => !s.built && gap(s, at).both < NOW);

/** the next one to build, the nearest first; none while he only races past */
export function next<T extends Spot>(list: T[], at: At[], fast = false): T | null {
  if (fast) return null;
  let best: T | null = null, bd = Infinity;
  for (const s of list) {
    if (s.built) continue;
    const g = gap(s, at);
    if ((g.door < BUILD || g.room < ROOMS) && g.both < bd) { bd = g.both; best = s; }
  }
  return best;
}

/** one that can go: far behind him, and never while he is indoors anywhere */
export function gone<T extends Spot>(list: T[], at: At[], indoors: boolean): T | null {
  if (indoors) return null;
  return list.find((s) => s.built && !s.keep && gap(s, at).both > GO) ?? null;
}
