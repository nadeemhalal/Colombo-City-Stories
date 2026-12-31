const $ = (id: string) => document.getElementById(id)!;

/** what a night on the ward costs: Rs 500 for medicine, but never more than half of what he carries */
export const wardBill = (money: number) => Math.min(500, Math.floor(money / 20) * 10);

/** Midan's own health: knocks take some away, it comes back slowly, and at nothing he passes out. */
export class Health {
  hp = 1;
  private calmT = 0;
  private shown = -1;
  private flashT = 0;
  /** he can't stand any more */
  onOut: () => void = () => {};
  /** the first time it gets low */
  onLow: () => void = () => {};
  /** never quite to nothing (in the middle of an episode) */
  spare = false;

  /** the most he can have: a man who starves is never well */
  cap = 1;

  /** share: 0 to 1 */
  hurt(share: number) {
    if (share <= 0 || this.hp <= 0) return;
    const was = this.hp;
    this.hp = Math.max(this.spare ? 0.08 : 0, this.hp - share);
    this.calmT = 0; this.flashT = 0.5;
    if (this.hp <= 0) this.onOut(); else if (was >= 0.35 && this.hp < 0.35) this.onLow();
  }
  /** a knock of so many m/s that starts to hurt at `from` and would be the end at `to` */
  knock(speed: number, from: number, to: number) { this.hurt((speed - from) / (to - from)); }
  heal(to = 1) { this.hp = Math.max(this.hp, to); }

  update(dt: number) {
    this.calmT += dt; this.flashT = Math.max(0, this.flashT - dt);
    // rest helps, up to a point; the rest takes a doctor
    if (this.calmT > 8 && this.hp > 0 && this.hp < this.cap) this.hp = Math.min(this.cap, this.hp + dt * (this.hp < 0.6 ? 0.012 : 0.005));
    else if (this.hp > this.cap) this.hp = Math.max(this.cap, this.hp - dt * 0.004);
    const k = Math.round(this.hp * 200);
    if (k !== this.shown) {
      this.shown = k;
      const u = $('life').querySelector('u')!;
      u.style.transform = `scaleX(${this.hp.toFixed(3)})`;
      $('life').classList.toggle('low', this.hp < 0.25);
      $('life').setAttribute('aria-valuenow', String(Math.round(this.hp * 100)));
    }
    $('life').classList.toggle('hit', this.flashT > 0);
  }
}

/** small bars over the heads of people who have been hit or lie hurt */
export class HealthBars {
  private els: HTMLElement[] = [];
  constructor(private root: HTMLElement) {
    for (let i = 0; i < 6; i++) { const e = document.createElement('span'); e.className = 'hp'; e.append(document.createElement('u')); root.append(e); this.els.push(e); }
  }
  /** list: where on screen (0..1), 0 to 1 health */
  draw(list: { x: number; y: number; hp: number }[]) {
    const w = this.root.clientWidth, h = this.root.clientHeight;
    this.els.forEach((e, i) => {
      const q = list[i];
      e.style.display = q ? 'block' : 'none';
      if (!q) return;
      e.style.transform = `translate(${(q.x * w).toFixed(1)}px, ${(q.y * h).toFixed(1)}px) translate(-50%, -50%)`;
      const u = e.firstElementChild as HTMLElement;
      u.style.transform = `scaleX(${q.hp.toFixed(2)})`; u.style.background = q.hp < 0.25 ? '#e5533d' : q.hp < 0.5 ? '#f2b33d' : '#4fc76a';
    });
  }
}
