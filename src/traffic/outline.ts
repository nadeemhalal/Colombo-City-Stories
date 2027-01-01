import type { Box } from './traffic';

/** the way out of another vehicle: which way, and how far (m) */
export interface Out { x: number; z: number; d: number }

/** how far two outlines are into each other, and the shortest way out for the first one; null when they are clear */
export function wayOut(a: Box, b: Box): Out | null {
  const dx = a.x - b.x, dz = a.z - b.z, reach = a.l + a.w + b.l + b.w;
  if (Math.abs(dx) > reach || Math.abs(dz) > reach) return null;
  const k = Math.abs(a.hx * b.hx + a.hz * b.hz), q = Math.abs(a.hx * b.hz - a.hz * b.hx);
  let best: Out | null = null;
  // along and across each of the two
  for (const [x, z, r] of [[a.hx, a.hz, a.l + b.l * k + b.w * q], [a.hz, -a.hx, a.w + b.l * q + b.w * k], [b.hx, b.hz, b.l + a.l * k + a.w * q], [b.hz, -b.hx, b.w + a.l * q + a.w * k]]) {
    const off = dx * x + dz * z, d = r - Math.abs(off);
    if (d <= 0) return null;
    if (!best || d < best.d) { const s = off < 0 ? -1 : 1; best = { x: x * s, z: z * s, d }; }
  }
  return best;
}

/** the deepest it is into any of these */
export function depth(a: Box, others: Iterable<Box>): number {
  let d = 0;
  for (const b of others) if (b !== a && Math.abs((a.y ?? 0) - (b.y ?? 0)) < 2.5) d = Math.max(d, wayOut(a, b)?.d ?? 0);
  return d;
}

/**
 * Moves `a` out of the others, a few goes at it. `free` puts a place right for walls and trees.
 * False when there was no way out without ending up deeper in something else: then it belongs where it came from.
 */
export function partFrom(a: Box, others: Box[], was: number, free?: (p: { x: number; z: number }) => void): boolean {
  for (let go = 0; go < 4; go++) {
    let out: Out | null = null;
    for (const b of others) {
      if (b === a || Math.abs((a.y ?? 0) - (b.y ?? 0)) >= 2.5) continue;
      const o = wayOut(a, b);
      if (o && o.d > 0.01 && (!out || o.d > out.d)) out = o;
    }
    if (!out) return true;
    // (out of something deep it comes a bit at a time, and doesn't jump)
    const by = Math.min(0.35, out.d + 0.005), p = { x: a.x + out.x * by, z: a.z + out.z * by };
    free?.(p);
    a.x = p.x; a.z = p.z;
  }
  return depth(a, others) <= Math.max(0.03, was);
}
