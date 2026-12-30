import type { CityData, Landmark } from '../types';

const $ = (id: string) => document.getElementById(id)!;

/** Location readout, landmark cards, clock. */
export class Hud {
  /** seconds the landmark's note stays up; it is shown on the first visit only */
  private cardT = 0;
  private cardFor = '';
  private lastLookup = 0;

  constructor(private city: CityData, private visited: Set<string>, private onVisit: () => void) {
    this.updateCount();
  }

  private nearestPlace(x: number, z: number) {
    let best = 1800, name = 'Colombo';
    for (const p of this.city.places) {
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < best) { best = d; name = p.n; }
    }
    return name;
  }

  private updateCount() {
    $('found').textContent = `Landmarks found: ${this.visited.size} / ${this.city.landmarks.length}`;
  }

  private hideCard() { $('card').classList.remove('show'); this.cardFor = ''; this.cardT = 0; }
  private showCard(l: Landmark) {
    const el = $('card');
    this.cardFor = l.id;
    this.cardT = 10;
    $('card-title').textContent = l.n;
    $('card-info').textContent = l.info;
    el.classList.add('show');
  }

  /** how high or deep, in feet: metres above the ground or water, or, down at the water, how deep it is. In an aircraft always the height */
  height(up: number, over: 'ground' | 'water', depth: number, under = 0, flying = false) {
    const ft = (m: number) => Math.round(m * 3.28084).toLocaleString(), high = flying || up > 0.9;
    const text = [high && `${ft(up)} ft above ${over === 'water' ? 'the water' : 'the ground'}`, depth > 0 && !high && `Water about ${ft(depth)} ft deep`].filter(Boolean).join(' · ');
    const show = under > 0.35 ? `${ft(under)} ft under the surface · sea floor at ${ft(depth)} ft` : text;
    if ($('loc-height').textContent !== show) $('loc-height').textContent = show;
  }

  /** name of the water when afloat, else empty */
  water = '';
  update(dt: number, x: number, z: number, minutes: number) {
    const now = performance.now();
    if (now - this.lastLookup > 250) {
      this.lastLookup = now;
      const place = this.water || this.nearestPlace(x, z);
      $('loc-area').textContent = place;

      let near: Landmark | null = null;
      let bestD = Infinity;
      for (const l of this.city.landmarks) {
        const radius = ['lotus', 'beiralake', 'gallefacegreen', 'viharamahadevi'].includes(l.id) ? 120 : 60;
        const d = Math.hypot(l.x - x, l.z - z);
        if (d < radius && d < bestD) { bestD = d; near = l; }
      }
      if (this.cardFor && near?.id !== this.cardFor) this.hideCard();
      if (near && !this.visited.has(near.id)) {
        this.showCard(near);
        this.visited.add(near.id);
        this.updateCount();
        this.onVisit();
      }
    }
    if (this.cardT > 0 && (this.cardT -= dt) <= 0) this.hideCard();
    const hh = Math.floor(minutes / 60) % 24, mm = Math.floor(minutes % 60);
    $('clock').textContent = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }
}
