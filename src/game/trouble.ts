import { rs, type Wallet } from './wallet';

export type Offence = 'theft' | 'hurt';
export interface Law {
  /** black, with a few words, while `then` changes the scene */
  fade(words: string, then: () => void): void;
  /** leaves whatever he is in; true if it was somebody else's, and has been taken back */
  giveBack(): boolean;
  /** some hours go by */
  wait(hours: number): void;
  siren(volume: number): void;
  onCaught(times: number): void;
}

const ARRIVE = 42, CLEAR = 240, FINE = 2000;

/**
 * What happens when Midan takes somebody's vehicle or hurts people. Someone rings the police: he has a short
 * while to get well away from there. Still around when they come, he pays a fine and loses the vehicle.
 */
export class Trouble {
  /** how many things they want him for; 0 when nobody is looking */
  count = 0;
  /** arrests so far this session */
  times = 0;
  private x = 0;
  private z = 0;
  private t = 0;
  private awayT = 0;
  private sirenT = 0;
  /** seconds since somebody was last hurt: once may be an accident, twice is not */
  private lastHurt = 99;

  constructor(private wallet: Wallet, private law: Law) {}

  private get clear() { return CLEAR + 90 * (this.count - 1); }

  /** hard: nobody would call it an accident */
  report(what: Offence, x: number, z: number, hard = false) {
    if (what === 'hurt' && !hard && !this.count && this.lastHurt > 45) {
      this.lastHurt = 0;
      this.wallet.toast('Somebody is hurt, and people are looking. Do it again and they will call the police.', 5);
      return;
    }
    if (what === 'hurt') this.lastHurt = 0;
    this.t = this.count ? Math.max(this.t, 25) : ARRIVE;
    this.count = Math.min(5, this.count + 1);
    this.x = x; this.z = z; this.awayT = 0;
    this.wallet.toast(what === 'theft' ? 'The owner is calling the police.' : 'Somebody is calling the police.', 5);
  }
  drop() { this.count = 0; }

  /** safe: out of their reach for now (at sea, in the air), or in a scene */
  update(dt: number, px: number, pz: number, hold: boolean) {
    this.lastHurt += dt;
    if (!this.count || hold) return;
    const far = Math.hypot(px - this.x, pz - this.z), left = this.clear - far;
    this.t -= dt;
    if (left <= 0) {
      this.awayT += dt;
      if (this.awayT > 3) { this.count = 0; this.wallet.toast('They lost him. This time.', 5); return; }
    } else this.awayT = 0;
    if (this.t < 24 && (this.sirenT -= dt) <= 0) { this.sirenT = 1.1; this.law.siren(Math.min(0.9, 0.15 + (24 - this.t) / 30)); }
    this.wallet.panel('Police are on the way', left > 0 ? `${Math.max(0, Math.ceil(this.t))} s · get ${Math.ceil(left / 10) * 10} m further away` : 'Out of sight. Keep going.', 1 - Math.max(0, this.t) / ARRIVE);
    if (this.t <= 0 && left > 0) this.caught();
  }

  private caught() {
    const due = FINE * this.count, pay = Math.min(due, this.wallet.money), short = pay < due;
    this.count = 0; this.times++;
    this.law.fade(short ? 'The police stopped him.\n\nHe couldn’t pay the whole fine, so he spent the night in a cell.' : 'The police stopped him.', () => {
      const lost = this.law.giveBack();
      if (pay) this.wallet.spend(pay);
      if (short) this.law.wait(9);
      this.wallet.toast(`${pay ? `Fined ${rs(pay)}.` : 'No money for the fine.'}${lost ? ' The vehicle went back to its owner.' : ''}`, 6);
      this.law.onCaught(this.times);
    });
  }
}
