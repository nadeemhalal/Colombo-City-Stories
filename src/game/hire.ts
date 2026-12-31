import type { Aircraft, AircraftKind } from '../player/aircraft';
import type { Trouble } from './trouble';
import { rs, type Menu, type Wallet } from './wallet';

/** what a flight costs, in rupees; nobody hires out a fighter jet or an airliner */
export const HIRE: Partial<Record<AircraftKind, number>> = { plane: 1500, heli: 2500 };
/** how many crimes it counts as to take one: the police are not alone in looking for a jet */
const THEFT: Partial<Record<AircraftKind, number>> = { jet: 4, wide: 4, narrow: 4, prop: 3 };

/** Midan pays for an aircraft, or takes it. Either way it stays with him until it is back where it belongs. */
export class Hangar {
  private with = new Map<Aircraft, 'hired' | 'stolen'>();

  constructor(private wallet: Wallet, private menu: Menu, private trouble: Trouble, private fly: (a: Aircraft) => void, /** an episode is on, and the police have other things to do */ private busy: () => boolean) {}

  /** Enter, beside one */
  board(a: Aircraft, x: number, z: number) {
    if (this.with.has(a)) { this.fly(a); return; }
    const fee = HIRE[a.kind], at = { x, z };
    this.menu.show(a.label[0].toUpperCase() + a.label.slice(1), fee ? `You have ${rs(this.wallet.money)}.` : 'Nobody will hire this one out.', [
      ...(fee ? [this.wallet.money >= fee ? { label: 'Hire it', note: `${rs(fee)}, until it is back in its place`, go: () => { if (this.wallet.spend(fee)) { this.with.set(a, 'hired'); this.fly(a); } } } : { label: 'Hire it', note: `${rs(fee)}: too little money` }] : []),
      { label: 'Steal it', note: 'they will be waiting when you land', go: () => {
        this.with.set(a, 'stolen');
        if (!this.busy()) for (let i = THEFT[a.kind] ?? 2; i > 0; i--) this.trouble.report('theft', x, z, true, 'aircraft');
        this.fly(a);
      } },
    ], at);
  }
  /** it is back where it belongs, or a wreck */
  returned(a: Aircraft) { this.with.delete(a); }
  /** the police have him: the ones he stole go back. True if there were any */
  giveBack() {
    let any = false;
    for (const [a, how] of this.with) if (how === 'stolen') { a.reset(); this.with.delete(a); any = true; }
    return any;
  }
}
