import { SMALL_TALK } from './people';
import { read, rs, store, type Wallet } from '../game/wallet';
import type { Line, Reply } from '../talk/talk';
import type { Phone } from '../ui/phone';

// Midan's own life, before and between the episodes: he was deported, beaten and robbed, and starts again
// with Rs 500. Two things need money: his mother's operation, and the way back to his wife.

const KEY = 'seeColombo.life';
/** what a new game shows on black before the first morning */
export const OPENING = [
  'They put Midan Dias on a plane\nwith the clothes he was wearing.\n\nNobody let him say goodbye to his wife.',
  'Then they beat him,\nand took everything he had left.',
  'They missed one note, folded in his shoe.\n\nRs 500.',
  'An old friend found him and took him home,\nto his mother’s house in Maradana.',
  'His mother is ill. His wife is on the other side of the world.\n\nHe starts again from here.',
];
export type NeedId = 'amma' | 'way';
const NEEDS: { id: NeedId; title: string; about: string; cost: number; done: string }[] = [
  { id: 'amma', title: 'Save Amma', about: 'Her heart operation. The hospital takes it in parts.', cost: 40000, done: 'Paid in full. She has a date for the operation.' },
  { id: 'way', title: 'Back to Grace', about: 'A lawyer, the papers, and a ticket to the US.', cost: 150000, done: 'Paid in full. The papers are in. Now he waits for an answer.' },
];
/** the gang only calls a man who has started to stand up again */
const RING_AFTER = 600, RING_EARNED = 3000;

export class Life {
  private s = { played: 0, earned: 0, amma: 0, way: 0, told: [] as string[] };
  private saveT = 0;
  /** seconds out of the house since the operation was paid for */
  private outT = 0;
  /** nothing saved at all: the opening plays */
  readonly fresh: boolean;
  /** saved money from before this story began */
  readonly older: boolean;

  constructor(private wallet: Wallet, private phone: Phone) {
    const old = read(KEY);
    this.older = !old && read('seeColombo.rupees') !== null;
    this.fresh = !old && !this.older;
    try { if (old) Object.assign(this.s, JSON.parse(old)); } catch { /* start again */ }
    this.mended();
    wallet.onEarn = (n) => { this.s.earned += n; this.save(); };
  }
  private save() { store(KEY, JSON.stringify(this.s)); }

  /** the opening has been seen */
  begin() { this.save(); }
  get ready() { return this.s.played > RING_AFTER && this.s.earned >= RING_EARNED; }

  get earned() { return this.s.earned; }
  get paid() { return this.s.amma; }
  /** the operation, and the way back to Grace, are paid for */
  get ammaPaid() { return this.s.amma >= NEEDS[0].cost; }
  get wayPaid() { return this.s.way >= NEEDS[1].cost; }
  /** what became of the way back, once it is over */
  graceDone: () => string = () => '';

  /** she has had her operation and is on her feet again */
  get well() { return this.s.told.includes('well'); }
  /** a night has gone by */
  night() { if (this.s.amma >= NEEDS[0].cost && !this.well) { this.s.told.push('well'); this.save(); this.mended(); } }
  /** what she answers on the phone changes too */
  private mended() { const t = SMALL_TALK.amma?.find((q) => q[0] === 'What did the doctor say?'); if (t && this.well) t[1] = 'He says walk every day. So I walk, and I tell everybody on the lane about my son.'; }

  needs() {
    return NEEDS.map((n) => ({
      ...n, done: n.id === 'amma' && this.well ? 'Paid in full. She has had the operation, and she is on her feet again.' : n.id === 'way' && this.graceDone() ? this.graceDone() : n.done, paid: this.s[n.id],
      pay: (sum: number) => {
        const k = Math.min(sum, n.cost - this.s[n.id], this.wallet.money);
        if (k <= 0 || !this.wallet.spend(k)) return;
        this.s[n.id] += k; this.save();
        if (this.s[n.id] >= n.cost) this.paidOff(n.id);
        else this.wallet.toast(`${rs(k)} paid. ${rs(n.cost - this.s[n.id])} to go.`);
      },
    }));
  }
  private paidOff(id: NeedId) {
    if (id === 'amma') {
      this.wallet.toast('Amma’s operation is paid for.', 7);
      this.phone.after(5, () => this.phone.message('amma', 'The hospital rang. They said it is all paid. Putha, where did you get so much money? Tell me it is clean.'));
      this.phone.after(16, () => this.phone.message('grace', 'Nilu told me about your mum. I cried in the car park at work. You did that with your own hands.'));
    } else {
      this.wallet.toast('The lawyer has the papers. Now it is a matter of waiting.', 7);
      this.phone.after(5, () => this.phone.message('grace', 'The lawyer called me. It’s really filed. I’ve put your coffee cup back on the shelf.'));
    }
  }

  // ---------------------------------------------------------------- at home with Amma
  /** after: the police have been told about the gang; up: she is on her feet */
  amma(hour: number, after: boolean, up: boolean): Line {
    const R = (text: string, to?: () => Line | null): Reply => ({ text, to });
    const need = () => this.needs()[0], left = () => need().cost - need().paid;
    const bye = R('I’m going out, Amma.', () => ({ say: hour > 18 || hour < 5 ? 'At this hour? Then take your phone. I won’t sleep until you’re back.' : 'Go carefully. And come home for dinner.', replies: [R('I will.')] }));
    const more = (say: string): Line => ({ say, replies: [...asks(), bye] });
    const give = (): Line => {
      const sums = [...new Set([500, 5000, this.wallet.money].map((k) => Math.min(k, left(), this.wallet.money)))].filter((k) => k > 0).sort((a, b) => a - b);
      return { say: `The hospital book says ${rs(left())} still to pay. You keep something for yourself also, no?`, replies: [...sums.map((k) => R(`Give ${rs(k)}`, () => { need().pay(k); return more(left() ? 'You worked for this with those hands? Come here. Let me look at them.' : 'All of it? Putha… your father would have sat down on the floor.'); })), R('Not today.', () => more('Not today is also fine. I’m still here, no?'))] };
    };
    const asks = (): Reply[] => [
      ...(left() > 0 ? [R(this.wallet.money > 0 ? 'I brought money for the hospital.' : 'I’ll have money for the hospital soon.', () => (this.wallet.money > 0 ? give() : more('Did I ask you for money? I asked you if you ate.')))] : []),
      R('Is there anything to eat?', () => more(hour < 11 ? 'Kiribath, and lunu miris. Sit. You’re not leaving this house on a cup of tea.' : 'Rice and parippu, and I kept the fish for you. Don’t tell me you’re not hungry.')),
      R('How are you feeling?', () => more(this.well ? 'Like an old bus with a new engine! The doctor says walk, so I walk. Kitchen, front room, kitchen. Your father would laugh.' : left() > 0 ? 'Like an old bus. I get there. The doctor wants to open me up, and I want to see you settled first.' : 'They gave me a date! I told the nurse, my son paid this. My son.')),
      R('Tell me about Ruwan.', () => more(after ? 'The inspector came and sat where you’re standing. She asked about him like he was a person. Nobody did that before.' : 'He lit that lamp himself when your father died. Now I light it for him. He was afraid of something, Midan. He wouldn’t say.')),
    ].slice(0, 4);
    const hello = after && !this.s.told.includes('knows') ? (this.s.told.push('knows'), this.save(), 'A police car, outside my gate, in front of the whole lane! Then she told me what you did. I’m frightened, putha. And I’m proud.')
      : up && !this.s.told.includes('stood') ? (this.s.told.push('stood'), this.save(), 'Look, putha! On my own two feet. This morning I walked to the gate and back. Your hands did this.')
      : hour < 5 || hour > 21.5 ? 'You’re late. Nilu left a plate for you, covered. Shh, the neighbours.' : hour < 10 ? 'Morning, putha. Let me see your face. The swelling has gone down.' : hour > 17 ? 'You’re home. Good. Take your shoes off, and come and sit by me.' : 'Midan! Come in from that sun.';
    return { say: hello, replies: [...asks(), bye] };
  }

  /** a message he only ever gets once */
  once(key: string, who: string, text: string) { if (!this.s.told.includes(key)) { this.s.told.push(key); this.save(); this.phone.message(who, text); } }

  /** things people send him while he is finding his feet */
  update(dt: number, away: boolean) {
    this.s.played += dt;
    if ((this.saveT += dt) > 10) { this.saveT = 0; this.save(); }
    const tell = (key: string, when: boolean, who: string, text: string) => { if (when && !this.s.told.includes(key)) { this.s.told.push(key); this.save(); this.phone.message(who, text); } };
    const { played, earned } = this.s;
    if (away && this.s.amma >= NEEDS[0].cost && !this.well && (this.outT += dt) > 60) { tell('well', true, 'amma', 'It is done, putha! The doctor says my heart is good for twenty years. I am home, and I am on my feet. Come and see.'); this.mended(); }
    if (!this.wayPaid) tell('grace1', played > 100, 'grace', 'It’s the middle of the night here and I can’t sleep. Are you eating? Is anything broken? Tell me the truth.');
    tell('first', earned > 0, 'nilu', 'First money! Don’t spend it on me. Your mother’s hospital takes small payments. Give it to her at home, or pay from Story on your phone.');
    tell('farook', played > 330, 'farook', 'I heard you are back, and I heard how. Come by when you want tea. And work only for people who tell you what is in the box.');
    if (!this.wayPaid) tell('grace2', played > 420 && earned > 1000, 'grace', 'Spoke to a lawyer. It can be done, but it’s slow and it isn’t cheap. I’m not going anywhere, Midan.');
  }
}

/** back to the first morning, as a new player */
export function startOver() {
  // everything but how he likes the game to look and sound, and what this device can manage
  const stays = ['settings', 'quality', 'gentle', 'light', 'alive'].map((k) => `seeColombo.${k}`);
  try { for (const k of Object.keys(localStorage)) if (/^see-?colombo[.:]/i.test(k) && !stays.includes(k)) localStorage.removeItem(k); } catch { /* storage blocked */ }
  location.reload();
}
