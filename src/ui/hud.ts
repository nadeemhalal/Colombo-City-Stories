import { blockText } from './digits';
import type { CityData, Landmark } from '../types';

const $ = (id: string) => document.getElementById(id)!;

/** Location readout, landmark cards, clock. */
export class Hud {
  /** seconds the landmark's note stays up; it is shown on the first visit only */
  private cardT = 0;
  private shown = '';
  private stars = '';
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
    $('found').textContent = `${this.visited.size}/${this.city.landmarks.length}`;
  }

  private hideCard() { $('card').classList.remove('show'); this.cardT = 0; }
  private showCard(l: Landmark) {
    const el = $('card');
    this.cardT = 7;
    // how well he knows the city: the bar grows from where it was
    const all = this.city.landmarks.length, now = this.city.landmarks.filter((q) => this.visited.has(q.id)).length, bar = $('fam').querySelector('u')!;
    bar.style.transition = 'none'; bar.style.transform = `scaleX(${(now - 1) / all})`; void bar.offsetWidth;
    bar.style.transition = ''; bar.style.transform = `scaleX(${now / all})`;
    $('fam-n').textContent = `${now} of ${all}`;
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

  /** what he is worth and how badly they want him */
  standing(worth: string, cars: number, wanted: number, seen: boolean) {
    const t = `${worth}|${cars}`, s = `${wanted}${seen}`;
    if (t !== this.shown) { this.shown = t; $('worth').textContent = worth; $('cars').textContent = String(cars); }
    if (s !== this.stars) {
      this.stars = s;
      $('stars').innerHTML = wanted ? Array.from({ length: 5 }, (_, i) => `<i class="${i < wanted ? 'on' : ''}">★</i>`).join('') : '';
      $('stars').classList.toggle('seen', seen);
      $('stars').setAttribute('aria-label', wanted ? `Wanted, ${wanted} of 5 stars` : '');
    }
  }

  /** name of the water when afloat, else empty */
  water = '';
  update(dt: number, x: number, z: number, minutes: number) {
    const now = performance.now();
    if (now - this.lastLookup > 250) {
      this.lastLookup = now;
      const place = this.water || this.nearestPlace(x, z);
      if ($('loc-area').textContent !== place) $('loc-area').textContent = place;

      let near: Landmark | null = null;
      let bestD = Infinity;
      for (const l of this.city.landmarks) {
        const radius = ['lotus', 'beiralake', 'gallefacegreen', 'viharamahadevi'].includes(l.id) ? 120 : 60;
        const d = Math.hypot(l.x - x, l.z - z);
        if (d < radius && d < bestD) { bestD = d; near = l; }
      }
      if (near && !this.visited.has(near.id)) {
        this.visited.add(near.id);
        this.showCard(near);
        this.updateCount();
        this.onVisit();
      }
    }
    if (this.cardT > 0 && (this.cardT -= dt) <= 0) this.hideCard();
    const hh = Math.floor(minutes / 60) % 24, mm = Math.floor(minutes % 60);
    blockText($('clock'), `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`);
  }
}
