import { read, rs, store, type Wallet } from './wallet';

/** wreck: a police car he has run into once too often */
export type Offence = 'theft' | 'hurt' | 'wreck';
export interface Law {
  /** black, with a few words, while `then` changes the scene */
  fade(words: string, then: () => void): void;
  /** leaves whatever he is in; true if it was somebody else's, and has been taken back */
  giveBack(): boolean;
  /** some hours go by */
  wait(hours: number): void;
  onCaught(times: number): void;
}

/** by stars: what it costs to be caught, and how long he has to stay out of their sight (s) */
export const FINES = [0, 2000, 4000, 10000, 20000, 40000];
export const HIDES = [0, 14, 22, 30, 38, 48];
/** seconds until a car is sent; on the run at four stars for this long, they send the helicopter */
const CALL = 9, LONG_RUN = 180;
const KEY = 'seeColombo.wanted';

/** the stars a crime is worth by itself. 1: small, and small ones never make more than two */
export function gravity(what: Offence, whose = ''): number {
  if (what === 'wreck' || whose === 'aircraft') return 4;
  return whose.startsWith('police') || whose === 'ambulance' || whose === 'showroom' ? 3 : 1;
}

/**
 * What happens when Midan takes somebody's vehicle or hurts people. Someone rings the police, and a car is sent
 * (see emergency.ts). They go where he was last seen. Caught, he pays a fine and loses the vehicle; out of their
 * sight for long enough, they give up.
 */
export class Trouble {
  /** his stars, 0 to 5: how badly they want him. 0 when nobody is looking */
  count = 0;
  /** arrests so far this session */
  times = 0;
  /** where they think he is */
  x = 0; z = 0;
  /** seconds until a car sets off */
  callT = 0;
  /** metres to the nearest police, whether they can see him, and whether it is from the air (set by emergency.ts) */
  near = Infinity; seen = false; air = false;
  /** officers he has put his hands (or his bumper) on, each counted once; and how many of them in all */
  private officers = new WeakSet<object>();
  private struck = 0;
  /** seconds at four stars, and since anybody saw him */
  private runT = 0; private unseenT = 0;
  private hideT = 0;
  /** seconds since somebody was last hurt: once may be an accident, twice is not */
  private lastHurt = 99;
  private tipT = 0;

  constructor(private wallet: Wallet, private law: Law) {
    // closing the page is no way out
    try {
      const o = JSON.parse(read(KEY) ?? 'null') as { n: number; x: number; z: number; o: number } | null;
      if (o && [o.n, o.x, o.z].every(Number.isFinite) && o.n >= 1) { this.count = Math.min(5, Math.floor(o.n)); this.x = o.x; this.z = o.z; this.struck = Number(o.o) || 0; this.callT = CALL; }
    } catch { /* nobody is looking for him, then */ }
  }
  /** so that it is still so after a reload */
  keep() { store(KEY, this.count ? JSON.stringify({ n: this.count, x: Math.round(this.x), z: Math.round(this.z), o: this.struck }) : 'null'); }

  /** hard: nobody would call it an accident */
  report(what: Offence, x: number, z: number, hard = false, whose = '', who?: object): 'let off' | 'called' {
    const cop = what === 'hurt' && whose === 'police';
    // hitting the same officer again is still the one officer
    if (cop && who && this.count) { if (this.officers.has(who)) { this.x = x; this.z = z; this.hideT = 0; return 'called'; } }
    if (what === 'hurt' && !hard && !this.count && this.lastHurt > 45) {
      this.lastHurt = 0;
      this.wallet.toast('People are looking. Do it again and they will call the police.', 5);
      return 'let off';
    }
    if (what === 'hurt') this.lastHurt = 0;
    const was = this.count;
    if (!was) { this.forget(); this.callT = CALL; this.near = Infinity; }
    if (cop) { this.struck++; if (who) this.officers.add(who); }
    const worth = cop && this.struck > 1 ? 4 : gravity(what, whose);
    this.count = worth < 3 ? Math.max(was, Math.min(2, was + 1)) : was >= 4 ? 5 : Math.max(was, worth);
    this.x = x; this.z = z; this.hideT = this.unseenT = 0;
    // nobody has to ring about one of their own
    if (worth >= 3 && whose !== 'showroom' && whose !== 'aircraft') this.callT = Math.min(this.callT, 2);
    this.keep();
    if (this.count === 5) { if (was < 5) this.sayFive(); return 'called'; }
    if (cop || what === 'wreck') {
      this.wallet.toast(what === 'wreck' ? 'You wrecked a police car. Every unit is looking for you, and they are closing roads.'
        : this.struck > 1 ? 'That is the second officer you have hit. They are closing roads.' : 'You hit a police officer. Every car near here is coming.', 5);
      return 'called';
    }
    this.wallet.toast(what !== 'theft' ? 'Somebody is calling the police.'
      : whose.startsWith('police') ? 'You took a police vehicle. They have put it out on the radio.'
      : whose === 'showroom' ? 'The showroom’s alarm is ringing. The police have been called.'
      : whose === 'aircraft' ? 'You took an aircraft. They are watching where you go, and closing roads for when you land.'
      : whose === 'race' ? 'That car belongs to the circuit. They are calling the police.'
      : whose === 'ambulance' ? 'You took an ambulance. The crew are calling the police.' : 'The owner is calling the police.', 5);
    return 'called';
  }
  /** he did the right thing afterwards */
  forgive() {
    if (!this.count) return;
    // (one good turn doesn't make up for an officer or a police car)
    if (this.count > 2) { this.wallet.toast('It was right to stay. But they still want you for the rest.', 5); return; }
    this.count--; this.keep();
    if (this.count) this.wallet.toast('They told the police that you stayed and helped.', 5); else { this.seen = false; this.wallet.toast('They told the police that it was an accident. Nobody is looking for you.', 5); }
  }
  private sayFive() { this.wallet.toast('Five stars. They have sent the helicopter: get under a roof or a bridge.', 6); }
  private forget() { this.struck = 0; this.officers = new WeakSet(); this.runT = this.unseenT = this.hideT = 0; }
  /** he is in the air: everybody can see where he goes, and they wait for him to come down */
  follow(x: number, z: number) { if (this.count) { this.x = x; this.z = z; this.hideT = 0; } }
  /** no way out by the map or the way home while they are after him; says so */
  stays() {
    if (!this.count) return false;
    this.wallet.toast('Not while the police are after you. Lose them first, or stop and give up.', 5);
    return true;
  }
  drop() { if (this.count) { this.count = 0; this.keep(); } this.seen = this.air = false; this.forget(); }

  /** hold: out of their reach for now (at sea, in the air), or in a scene */
  update(dt: number, px: number, pz: number, hold: boolean, crowd: () => boolean = () => false) {
    this.lastHurt += dt;
    if (!this.count || hold) return;
    this.callT -= dt; this.unseenT = this.seen ? 0 : this.unseenT + dt;
    if (this.count === 4 && (this.runT += dt) > LONG_RUN) { this.count = 5; this.keep(); this.sayFive(); }
    if (this.seen) { this.x = px; this.z = pz; this.hideT = 0; }
    // people who see him go by ring in, so they are never far behind
    if (!this.seen && (this.tipT -= dt) <= 0) {
      this.tipT = 6;
      if (Math.hypot(px - this.x, pz - this.z) > 45 && crowd()) { this.x = px; this.z = pz; this.hideT = Math.max(0, this.hideT - 4); }
    }
    // nobody has seen him yet: he has to be well away from where it happened
    const off = Math.hypot(px - this.x, pz - this.z);
    if (!this.seen && (this.near < 130 || off > 160)) this.hideT += dt * (off > 90 ? 1.6 : 1);
    const hide = HIDES[this.count];
    if (this.hideT > hide || (!this.seen && this.near > 130 && this.unseenT > 86 + hide)) { this.drop(); this.wallet.toast('The police lost you. This time.', 5); return; }
    this.wallet.panel(this.air ? 'The helicopter can see you' : this.seen ? 'The police can see you' : this.near < 130 ? 'The police are looking for you' : this.near < Infinity ? 'The police are on their way' : 'The police have been called',
      this.air ? 'Get under a roof or a bridge and stay there' : this.seen ? `${Math.round(this.near)} m away. Get out of their sight, or stop and give up` : this.near < Infinity ? 'Stay out of sight.' : 'Get out of sight, or stay and give up.', this.seen ? 1 : 1 - this.hideT / hide);
  }

  /** gave himself up: they are easier on him */
  caught(willing = false) {
    const due = FINES[this.count] / (willing ? 2 : 1), pay = Math.min(due, this.wallet.money), short = pay < due;
    this.drop(); this.times++;
    this.law.fade(short ? `${willing ? 'You gave yourself up.' : 'The police caught you.'}\n\nYou couldn’t pay the whole fine, so you spent the night in a cell.` : willing ? 'You gave yourself up. They were easier on you.' : 'The police caught you.', () => {
      const lost = this.law.giveBack();
      if (pay) this.wallet.spend(pay);
      if (short) this.law.wait(9);
      this.wallet.toast(`${pay ? `Fined ${rs(pay)}.` : 'No money for the fine.'}${lost ? ' The vehicle was taken back.' : ''}`, 6);
      this.law.onCaught(this.times);
    });
  }
}
