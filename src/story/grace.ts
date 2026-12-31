import { read, store, type Wallet } from '../game/wallet';
import type { Actor } from '../people/pedestrians';
import type { Line, Reply } from '../talk/talk';
import type { Phone } from '../ui/phone';
import { CONTACTS, SMALL_TALK } from './people';

// The end of "Back to Grace". The lawyer, the papers and one ticket are paid for. The ticket does not say which
// way, so she is the one who uses it. From then on she lives at the house in Maradana.

const KEY = 'seeColombo.grace';
/** wait: paid, nothing has happened yet; quiet: she is on her way; come: Amma has rung, and she is at the door; table: that evening, inside; home: she lives here */
export type GraceStep = 'off' | 'wait' | 'quiet' | 'come' | 'table' | 'home';
const STEPS: GraceStep[] = ['off', 'wait', 'quiet', 'come', 'table', 'home'];
/** seconds of play before she goes quiet (or a night), and from then until the telephone rings */
const WAIT = 600, QUIET = 180;
const DOOR_CARD = 'Nobody let him say goodbye to her.\n\nNobody could stop her saying hello.';
const LAST_CARD = 'They sent him back with nothing.\n\nIt took him Rs 150,000 to find out what he still had.';

export interface GraceStage {
  phone: Pick<Phone, 'ring' | 'message' | 'calling'>; wallet: Pick<Wallet, 'panel' | 'busy' | 'toast'>;
  /** she stands by the front door */
  actor: Actor; spot: { x: number; z: number; h: number };
  door: { x: number; z: number };
  at(): { x: number; z: number };
  /** on foot, with nothing else going on */
  free(): boolean;
  /** a good moment for the telephone: no job, no episode, no police, no menu */
  idle(): boolean;
  wanted(): boolean;
  /** he is being led somewhere, or is at work */
  hasGoal(): boolean;
  lead(x: number, z: number, label: string): void;
  unlead(): void;
  say(who: Actor, name: string, line: Line, done: () => void): void;
  /** the same, to somebody in the house */
  tell(name: string, line: Line, done: () => void): void;
  fade(words: string, then: () => void): void;
  /** inside the house, that evening, in front of her */
  evening(): void;
  ding(): void;
  /** the operation is paid for; she has had it; he has been out with other women */
  amma(): { paid: boolean; well: boolean };
  outings(): number;
}

const R = (text: string, to?: () => Line | null): Reply => ({ text, to });

export class Homecoming {
  step: GraceStep = 'off';
  private t = 0;
  private saveT = 0;
  private busy = false;
  private leadT = 0;
  /** seconds until they start to talk at the table */
  private sitT = -1;

  constructor(private s: GraceStage) {
    try { const q = JSON.parse(read(KEY) ?? 'null'); if (q && STEPS.includes(q.step)) { this.step = q.step; this.t = Number(q.t) || 0; } } catch { /* starts afresh */ }
    this.settle();
  }
  private save() { store(KEY, JSON.stringify({ step: this.step, t: Math.round(this.t) })); }
  private to(step: GraceStep) { this.step = step; this.t = 0; this.save(); this.settle(); }

  /** she is in the house */
  get here() { return this.step === 'table' || this.step === 'home'; }
  /** the reunion is being played: nobody else rings */
  get on() { return this.step === 'come' || this.step === 'table'; }
  /** his cup is on the table */
  cup = false;
  /** she can be seen by the door */
  get standing() { return this.s.actor.on; }
  /** what to do next, for the pause screen and the phone */
  get next() { return this.step === 'come' ? 'Go home. Amma is asking for you.' : this.step === 'table' ? 'Grace is at home. Sit down with her and Amma.' : ''; }
  get done() { return this.step === 'home' ? 'Grace is home. The papers will take a few months. There’s no hurry now.' : ''; }

  /** her number and her messages, now that she is only a room away */
  private settle() {
    // (nobody writes back from a plane)
    if (this.step === 'quiet' || this.step === 'come') SMALL_TALK.grace = [];
    if (!this.here) return;
    if (this.step === 'home') this.cup = true;
    const c = CONTACTS.find((q) => q.id === 'grace');
    if (c) c.role = 'Your wife, at home in Maradana';
    SMALL_TALK.grace = [['Do we need anything from the shop?', 'Milk powder. And your mother says not the expensive one.'], ['I’ll be late tonight.', 'Then I’ll be up late. I’m used to your hours.'], ['Are you really there?', 'I’m in the kitchen, Midan. Come and check.']];
  }

  /** once a night has been slept */
  night() { if (this.step === 'wait') this.t = Math.max(this.t, WAIT - 20); }

  /** paid: the way back is paid for in full. episode: one is being played */
  update(dt: number, paid: boolean, episode: boolean) {
    const s = this.s, a = s.actor, was = a.on;
    if (this.step === 'off') { if (paid) this.to('wait'); return; }
    if (this.step === 'home') return;
    if ((this.saveT += dt) > 10) { this.saveT = 0; this.save(); }
    if (this.step === 'come' && !episode) {
      if (!was) { a.ped.x = a.tx = s.spot.x; a.ped.z = a.tz = s.spot.z; a.ped.heading = a.heading = s.spot.h; a.ped.downT = a.ped.fall = 0; }
      a.on = a.safe = a.watch = true; a.held = false;
    }
    if (episode || this.busy) return;
    if (this.step === 'wait' || this.step === 'quiet') {
      this.t += dt;
      if (this.t < (this.step === 'wait' ? WAIT : QUIET) || !s.idle()) return;
      if (this.step === 'wait') { this.to('quiet'); s.phone.message('grace', 'If I go quiet for a day, don’t worry. Long shift.'); }
      // she wants him to come home, so he has to be out
      else if (this.far(s.door) > 60 && !s.phone.calling) this.ring();
      return;
    }
    if (this.step === 'come') {
      const d = this.far(s.door);
      if (d > 30 && (this.leadT -= dt) <= 0) { this.leadT = 3; if (!s.hasGoal()) s.lead(s.door.x, s.door.z, 'Go home to Amma'); }
      if (d <= 30 && s.free() && !s.wallet.busy) s.wallet.panel('Home', 'Somebody is standing at the blue door');
      return;
    }
    // at the table
    if (!s.free()) return;
    if (this.sitT > 0) { if ((this.sitT -= dt) <= 0) this.table(); }
    else if (!s.wallet.busy) s.wallet.panel('Grace is home', 'Sit down with her and Amma');
  }
  private far(p: { x: number; z: number }) { const q = this.s.at(); return Math.hypot(p.x - q.x, p.z - q.z); }

  // ---------------------------------------------------------------- the call
  private ring() {
    const come = [R('I’m coming.')], answered = () => { this.to('come'); this.leadT = 0; };
    this.s.phone.ring('amma', () => {
      answered();
      return { say: 'Putha. Where are you? Come home.', replies: [
        R('Is it your heart?', () => ({ say: 'My heart is fine. Come home. And wash your face first.', replies: come })),
        R('What happened?', () => ({ say: 'Nothing happened. Why must something happen? Come home.', replies: come })) ] };
    }, () => { answered(); this.s.phone.message('amma', 'Putha. Where are you? Come home. And wash your face first.'); });
  }

  // ---------------------------------------------------------------- the blue door
  prompt(): { text: string; go: () => void } | null {
    if (this.step !== 'come' || this.busy || !this.s.actor.on || !this.s.free() || this.far(this.s.actor.ped) > 3.2) return null;
    return { text: 'Go to her', go: () => { if (this.s.wanted()) this.s.wallet.toast('Not with the police behind you. Lose them first.', 5); else this.meet(); } };
  }
  private meet() {
    let held = false;
    const hold = [R('(Put your arms around her)', () => { held = true; return null; })];
    const papers = (): Line => ({ say: 'They said yes, Midan. It’ll take months, but it’s a yes. I wasn’t going to spend them looking at your side of the bed.', replies: [
      R('You should have told me.', () => ({ say: 'You’d have told me to save the money.', replies: hold })),
      R('I was coming to you.', () => ({ say: 'I know. You did all the hard part. I only sat on a plane.', replies: hold })) ] });
    const ticket = (): Line => ({ say: 'You paid for a lawyer, the papers and one ticket. The ticket didn’t say which way.', replies: [R('And the papers?', papers)] });
    const speech = (): Line => ({ say: 'I had a speech. I practised it over two oceans. It’s gone.', replies: [R('How are you here?', ticket)] });
    this.s.say(this.s.actor, 'Grace', { say: 'You’re thinner.', replies: [R('Grace?', speech), R('(Say nothing)', speech)] }, () => {
      if (!held) return;
      this.busy = true;
      this.s.fade(DOOR_CARD, () => { this.s.unlead(); this.s.actor.on = false; this.busy = false; this.to('table'); this.sitT = 2.6; this.s.evening(); });
    });
  }

  // ---------------------------------------------------------------- the table
  /** the evening, or whatever she has to say on any other day */
  talk() { if (this.step === 'table') this.table(); else this.s.tell('Grace', this.day(), () => {}); }
  private table() {
    let sat = false, stayed = false;
    const { paid, well } = this.s.amma();
    const stay = () => { stayed = true; return null; };
    const talks = (): Line => ({ say: 'Nilu’s cousin talks a lot. You’ll tell me yourself. Not tonight.', replies: [R('Not tonight.', stay)] });
    const last = (): Line | null => {
      const on = this.s.outings() > 0 ? talks : stay;
      if (well) return { say: 'Your mother walked to the gate to meet me. She wanted me to see her do it.', replies: [R('She has been practising.', on)] };
      if (!paid) return { say: 'You paid for me before her? We’ll talk about that. Tomorrow we start on hers.', replies: [R('Tomorrow.', on)] };
      return on();
    };
    const asks = (alarm: boolean, sofa: boolean): Reply[] => [
      ...(alarm ? [R('What about the alarm for my shift?', () => ({ say: 'I turned it off. At the airport.', replies: asks(false, sofa) }))] : []),
      ...(sofa ? [R('What about the sofa?', () => ({ say: 'I sold the sofa.', replies: asks(alarm, false) }))] : []),
      ...(alarm && sofa ? [] : [R('(Drink your coffee)', last)]) ];
    this.sitT = 0;
    this.s.tell('Amma', { say: 'She has eaten two plates. I like her.', replies: [R('(Sit down)', () => { sat = true; return null; })] }, () => {
      if (!sat) return;
      this.cup = true;
      this.s.tell('Grace', { say: '(She puts your old coffee cup on the table.) I brought you something. It looked stupid on that shelf without you.', replies: asks(true, true) }, () => {
        if (!stayed) return;
        this.to('home');
        this.s.fade(LAST_CARD, () => this.s.ding());
      });
    });
  }

  // ---------------------------------------------------------------- every day after that
  private day(): Line {
    const { paid, well } = this.s.amma(), back = (say: string): Line => ({ say, replies: [...asks(), bye] }), bye = R('I’m going out.', () => ({ say: 'Come back. That’s all I ask. You’ve got good at it.', replies: [R('I will.')] }));
    const asks = (): Reply[] => [
      R('Any news about the papers?', () => back('Still a yes, still months. I asked them to take their time. I’ve only just learned which tap is hot.')),
      R('How are you and Amma?', () => back(well ? 'She walks, I follow. She’s showing me how to make kiribath. She says my lines are not straight.' : paid ? 'She tells everybody on the lane about her operation. She has told me four times. I like it every time.' : 'She says she’s fine. She isn’t. Let’s get that hospital book finished, Midan.')),
      R('Do you miss home?', () => back('I miss the quiet. Then your mother laughs at something in the kitchen, and I don’t.')),
    ];
    return { say: ['There you are. Sit for a minute.', 'You smell of the road. Good day?', 'I put your cup out. I always put your cup out.'][Math.floor(Math.random() * 3)], replies: [...asks(), bye] };
  }

  /** she is rung up. undefined: as before */
  answer(): Line | null | undefined {
    if (this.step === 'quiet' || this.step === 'come') return null;
    if (!this.here) return undefined;
    return { say: 'Midan, I’m in the kitchen. Why are you calling me?', replies: [R('I just wanted to hear you pick up.', () => ({ say: 'Then come home and hear it for free.', replies: [R('On my way.')] })), R('Wrong number.')] };
  }
}
