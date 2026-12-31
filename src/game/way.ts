type Spot = { x: number; z: number };

/** The line to follow on the maps: worked out once for a place, and again when he has left it. */
export class Way {
  /** x, z pairs */
  path: number[] | null = null;
  private at: Spot | null = null;
  private t = 0;

  constructor(private find: (x: number, z: number, tx: number, tz: number) => number[] | null) {}

  update(dt: number, x: number, z: number, to: Spot | null) {
    if (!to) { this.at = this.path = null; return; }
    if (this.at?.x === to.x && this.at.z === to.z) {
      if ((this.t += dt) < 4) return;
      this.t = 0;
      if (this.off(x, z) < 70) return;
    }
    this.at = { x: to.x, z: to.z }; this.t = 0;
    this.path = this.find(x, z, to.x, to.z);
  }

  /** metres from the line */
  private off(x: number, z: number) {
    const p = this.path;
    let best = Infinity;
    if (p) for (let i = 0; i + 3 < p.length; i += 2) {
      const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], k = Math.max(0, Math.min(1, ((x - p[i]) * dx + (z - p[i + 1]) * dz) / (dx * dx + dz * dz || 1)));
      best = Math.min(best, Math.hypot(p[i] + dx * k - x, p[i + 1] + dz * k - z));
    }
    return best;
  }
}
