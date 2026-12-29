import type { Ped } from '../people/pedestrians';
import { GET } from '../people/blows';
import type { Wallet } from './wallet';

const $ = (id: string) => document.getElementById(id)!;
/** seconds he kneels beside them */
const CARE = 4.5;

export interface AidScene {
  /** nobody has rung the police about it yet, and now somebody does */
  ran(): void;
  /** he stayed and helped: they think better of him */
  stayed(p: Ped): void;
  /** they are on their feet again */
  lift(p: Ped): void;
}

/** After Midan has put somebody on the ground: go to them, or get away. */
export class Aid {
  who: Ped | null = null;
  state: 'ask' | 'go' | 'care' = 'ask';
  /** seconds of help given so far */
  care = 0;
  private t = 0;
  /** it could have been an accident: the police only hear of it if he leaves them there */
  private accident = false;
  private shown = '';

  constructor(private wallet: Wallet, private scene: AidScene) {}

  offer(p: Ped, accident: boolean) {
    if (this.who && this.state !== 'ask') return;
    this.accident = accident || (this.accident && !!this.who);
    this.who = p; this.state = 'ask'; this.t = 0;
  }
  drop() { this.who = null; this.accident = false; this.draw(''); }

  /** driving: his speed (null on foot); still: he isn't walking off; hold: not now */
  update(dt: number, pressed: (code: string) => boolean, x: number, z: number, driving: number | null, still: boolean, busy: boolean, hold: boolean) {
    const p = this.who;
    if (!p) return;
    if (hold || p.edge < 0) { this.drop(); return; }
    const d = Math.hypot(p.x - x, p.z - z);
    this.t += dt;
    // they got up by themselves
    if (this.state === 'ask' && p.downT <= 0) { this.drop(); return; }
    if (this.state === 'ask') {
      if (d > 32 || this.t > 25 || (!busy && pressed('Digit2'))) { const ran = this.accident; this.drop(); if (ran) this.scene.ran(); return; }
      if (!busy && pressed('Digit1')) { this.state = 'go'; this.t = 0; } else { this.draw(busy ? '' : 'ask'); return; }
    }
    this.draw('');
    // they wait for him
    if (!p.hurt) p.downT = Math.max(p.downT, GET + 0.3);
    if (d > 70 || (this.state === 'go' && this.t > 60)) { const ran = this.accident; this.drop(); if (ran) this.scene.ran(); return; }
    if (this.state === 'go') {
      this.wallet.panel('Help them', driving !== null ? 'Stop, get out and go to them.' : `Go to them. ${Math.round(d)} m`);
      if (driving === null && d < 2.1) { this.state = 'care'; this.care = 0; }
      return;
    }
    if (d > 3 || driving !== null) { this.state = 'go'; this.t = 0; return; }
    if (still) this.care += dt;
    this.wallet.panel('Helping them', p.hurt ? 'Pressing on the wound until the ambulance comes' : 'Sitting them up, looking for anything broken', this.care / CARE);
    if (this.care < CARE) return;
    this.scene.stayed(p);
    if (!p.hurt) this.scene.lift(p);
    this.drop();
  }
  /** he is on his knees beside them */
  get kneeling() { return this.state === 'care' && !!this.who; }

  private draw(what: string) {
    if (what === this.shown) return;
    this.shown = what;
    const el = $('choice');
    el.classList.toggle('show', !!what);
    if (what) el.innerHTML = '<h3>They’re hurt</h3><div><span data-pick="1"><b>1</b>Help them</span><span data-pick="2"><b>2</b>Get away</span></div>';
  }
}
