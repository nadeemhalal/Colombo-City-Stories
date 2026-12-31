import { rs, type Wallet } from './wallet';

export type Offence = 'theft' | 'hurt';
export interface Law {
  /** black, with a few words, while `then` changes the scene */
  fade(words: string, then: () => void): void;
  /** leaves whatever he is in; true if it was somebody else's, and has been taken back */
  giveBack(): boolean;
  /** some hours go by */
  wait(hours: number): void;
  onCaught(times: number): void;
}

const FINE = 2000;
/** seconds until a car is sent, and how long he has to stay out of their sight */
const CALL = 9, HIDE = 14;

/**
 * What happens when Midan takes somebody's vehicle or hurts people. Someone rings the police, and a car is sent
 * (see emergency.ts). They go where he was last seen. Caught, he pays a fine and loses the vehicle; out of their
 * sight for long enough, they give up.
 */
export class Trouble {
  /** how many things they want him for; 0 when nobody is looking */
  count = 0;
  /** arrests so far this session */
  times = 0;
  /** where they think he is */
  x = 0; z = 0;
  /** seconds until a car sets off */
  callT = 0;
  /** metres to the nearest police, and whether they can see him (set by emergency.ts) */
  near = Infinity; seen = false;
  private hideT = 0;
  private T = 0;
  /** seconds since somebody was last hurt: once may be an accident, twice is not */
  private lastHurt = 99;
  private tipT = 0;

  constructor(private wallet: Wallet, private law: Law) {}

  /** hard: nobody would call it an accident */
  report(what: Offence, x: number, z: number, hard = false, whose = ''): 'let off' | 'called' {
    if (what === 'hurt' && !hard && !this.count && this.lastHurt > 45) {
      this.lastHurt = 0;
      this.wallet.toast('People are looking. Do it again and they will call the police.', 5);
      return 'let off';
    }
    if (what === 'hurt') this.lastHurt = 0;
    if (!this.count) { this.callT = CALL; this.near = Infinity; this.T = 0; }
    this.count = Math.min(5, this.count + 1);
    this.x = x; this.z = z; this.hideT = 0;
    this.wallet.toast(what !== 'theft' ? 'Somebody is calling the police.'
      : whose.startsWith('police') ? 'You took a police vehicle. They have put it out on the radio.'
      : whose === 'showroom' ? 'The showroom’s alarm is ringing. The police have been called.'
      : whose === 'aircraft' ? 'You took an aircraft. They are watching where you go.'
      : whose === 'race' ? 'That car belongs to the circuit. They are calling the police.'
      : whose === 'ambulance' ? 'You took an ambulance. The crew are calling the police.' : 'The owner is calling the police.', 5);
    return 'called';
  }
  /** he did the right thing afterwards */
  forgive() {
    if (!this.count) return;
    if (--this.count) this.wallet.toast('They told the police that you stayed and helped.', 5); else { this.seen = false; this.wallet.toast('They told the police that it was an accident. Nobody is looking for you.', 5); }
  }
  /** seconds they have wanted him for */
  get long() { return this.count ? this.T : 0; }
  /** he is in the air: everybody can see where he goes, and they wait for him to come down */
  follow(x: number, z: number) { if (this.count) { this.x = x; this.z = z; this.hideT = 0; } }
  /** no way out by the map or the way home while they are after him; says so */
  stays() {
    if (!this.count) return false;
    this.wallet.toast('Not while the police are after you. Lose them first, or stop and give up.', 5);
    return true;
  }
  drop() { this.count = 0; this.seen = false; }

  /** hold: out of their reach for now (at sea, in the air), or in a scene */
  update(dt: number, px: number, pz: number, hold: boolean, crowd: () => boolean = () => false) {
    this.lastHurt += dt;
    if (!this.count || hold) return;
    this.callT -= dt; this.T += dt;
    if (this.seen) { this.x = px; this.z = pz; this.hideT = 0; }
    // people who see him go by ring in, so they are never far behind
    if (!this.seen && (this.tipT -= dt) <= 0) {
      this.tipT = 6;
      if (Math.hypot(px - this.x, pz - this.z) > 45 && crowd()) { this.x = px; this.z = pz; this.hideT = Math.max(0, this.hideT - 4); }
    }
    // nobody has seen him yet: he has to be well away from where it happened
    const off = Math.hypot(px - this.x, pz - this.z);
    if (!this.seen && (this.near < 130 || off > 160)) this.hideT += dt * (off > 90 ? 1.6 : 1);
    if (this.hideT > HIDE + 4 * this.count || (!this.seen && this.near > 130 && this.T > 100)) { this.count = 0; this.seen = false; this.wallet.toast('The police lost you. This time.', 5); return; }
    this.wallet.panel(this.seen ? 'The police can see you' : this.near < 130 ? 'The police are looking for you' : this.near < Infinity ? 'The police are on their way' : 'The police have been called',
      this.seen ? `${Math.round(this.near)} m away. Get out of their sight, or stop and give up` : this.near < Infinity ? 'Stay out of sight.' : 'Get out of sight, or stay and give up.', this.seen ? 1 : 1 - this.hideT / (HIDE + 4 * this.count));
  }

  /** gave himself up: they are easier on him */
  caught(willing = false) {
    const due = (FINE * this.count) / (willing ? 2 : 1), pay = Math.min(due, this.wallet.money), short = pay < due;
    this.count = 0; this.times++; this.seen = false;
    this.law.fade(short ? `${willing ? 'You gave yourself up.' : 'The police caught you.'}\n\nYou couldn’t pay the whole fine, so you spent the night in a cell.` : willing ? 'You gave yourself up. They were easier on you.' : 'The police caught you.', () => {
      const lost = this.law.giveBack();
      if (pay) this.wallet.spend(pay);
      if (short) this.law.wait(9);
      this.wallet.toast(`${pay ? `Fined ${rs(pay)}.` : 'No money for the fine.'}${lost ? ' The vehicle was taken back.' : ''}`, 6);
      this.law.onCaught(this.times);
    });
  }
}
