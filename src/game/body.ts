import { read, store } from './wallet';

// How Midan's body is doing: what he eats and how he trains makes him thin, heavy or muscular.

export interface Dish { name: string; price: number; /** how much of an empty stomach it fills */ fill: number; /** how fattening it is */ fat: number; /** what his muscles make of it */ protein: number; color: number }
const KEY = 'seeColombo.body', THIN = 0.12, DAY = 1440;
const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));

export class Body {
  /** 0 skin and bone, 0.35 an ordinary man, 1 very heavy */
  fat = 0.35;
  /** 0.25 is where he starts */
  muscle = 0.25;
  full = 0.7;
  /** from training; gone after a night */
  tired = 0;
  /** good food makes the training count for more, for a while */
  private fed = 0;
  /** game minutes lived, and until when his gym pass is good */
  clock = 0; pass = 0;
  private saveT = 0;
  private told = 0;
  onChange: () => void = () => {};
  say: (text: string) => void = () => {};

  constructor() {
    try {
      const q = JSON.parse(read(KEY) ?? 'null');
      if (Array.isArray(q) && q.length >= 7 && q.every(Number.isFinite)) [this.fat, this.muscle, this.full, this.tired, this.fed, this.clock, this.pass] = q;
    } catch { /* starts afresh */ }
  }
  private save() { store(KEY, JSON.stringify([this.fat, this.muscle, this.full, this.tired, this.fed, this.clock, this.pass].map((v) => Math.round(v * 1e4) / 1e4))); }

  /** the most health he can have: too thin, and it goes */
  get cap() { return this.fat >= THIN ? 1 : 0.3 + (0.7 * this.fat) / THIN; }
  get pace() { return 1 - 0.16 * clamp((this.fat - 0.55) / 0.45) + 0.04 * clamp((this.muscle - 0.25) / 0.75) - 0.1 * clamp((THIN - this.fat) / THIN); }
  get might() { return 0.88 + 0.5 * this.muscle - 0.2 * clamp((THIN - this.fat) / THIN); }
  /** 0 to 1: how well he looks */
  get fit() { return clamp((this.muscle - 0.25) / 0.6) * (1 - clamp((this.fat - 0.5) / 0.35)) * clamp(this.fat / THIN); }
  get words() {
    const f = this.fat, m = this.muscle;
    if (f < THIN) return 'too thin';
    if (f > 0.8) return 'very heavy';
    if (f > 0.55) return m > 0.55 ? 'big and strong' : 'heavy';
    if (m > 0.75) return 'very muscular';
    if (m > 0.5) return 'muscular';
    if (m > 0.36) return 'fit';
    return f < 0.24 ? 'thin' : 'ordinary build';
  }
  get hunger() { return this.full < 0.1 ? 'starving' : this.full < 0.35 ? 'hungry' : this.full > 0.95 ? 'full' : 'fine'; }

  eat(d: Dish) {
    const over = Math.max(0, this.full + d.fill - 1);
    this.full = Math.min(1.15, this.full + d.fill);
    this.fat = clamp(this.fat + d.fat * 0.05 + over * 0.09, 0.03);
    this.fed = Math.min(1, this.fed + d.protein * 0.5);
    this.told = 0;
    this.changed();
  }
  /** one set; effort 0.5 to 1.5. Returns what to tell him */
  train(kind: 'press' | 'bench' | 'cardio' | 'triceps', effort: number): string {
    const fresh = clamp(1 - this.tired), was = this.words;
    if (kind === 'cardio') { this.fat = Math.max(0.03, this.fat - 0.028 * effort); this.muscle = clamp(this.muscle + 0.003 * effort * fresh); }
    else {
      const gain = { press: 0.02, bench: 0.024, triceps: 0.017 }[kind];
      this.muscle = clamp(this.muscle + gain * effort * fresh * (0.6 + 0.8 * this.fed) * (this.full < 0.1 ? 0.3 : 1) * (1.25 - this.muscle));
      this.fat = Math.max(0.03, this.fat - 0.004 * effort);
    }
    this.tired = Math.min(1, this.tired + (kind === 'cardio' ? 0.08 : 0.12)); this.fed *= 0.85; this.full = Math.max(0, this.full - 0.07);
    this.changed();
    if (this.words !== was) return `Look at you: ${this.words}.`;
    return this.full < 0.1 ? 'You trained on an empty stomach. Eat something.' : fresh < 0.25 ? 'Your arms are finished for today. Rest, and eat well.' : kind === 'cardio' ? 'That burned some fat.' : this.fed < 0.2 ? 'A good set. Food with meat, fish or dhal makes it count for more.' : 'A good set.';
  }
  rest() { this.tired = 0; this.changed(); }
  private changed() { this.save(); this.onChange(); }

  /** minutes of game time gone by */
  update(m: number) {
    this.clock += m;
    this.full = Math.max(0, this.full - m / (60 * 18));
    if (this.full <= 0) this.fat = Math.max(0.03, this.fat - m / (DAY * 5));
    this.muscle = Math.max(Math.min(this.muscle, 0.12), this.muscle - m / (DAY * 60));
    this.tired = Math.max(0, this.tired - m / (60 * 11)); this.fed = Math.max(0, this.fed - m / DAY);
    if (this.fat < THIN && this.told < 2) { this.told = 2; this.say('You have grown too thin and your health is failing. Eat.'); }
    else if (this.full < 0.1 && this.told < 1) { this.told = 1; this.say('You are hungry. The map shows where to eat.'); }
    if ((this.saveT += m) > 8) { this.saveT = 0; this.changed(); }
  }
}
