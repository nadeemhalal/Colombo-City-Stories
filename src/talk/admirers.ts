import { read, store } from '../game/wallet';
import type { Ped } from '../people/pedestrians';
import type { Line, Reply } from './talk';

// When Midan looks after himself, women notice: first a kind word, later one of them asks him out. Grown women walking
// alone only (never the young crowd, the old, or anyone at work). He is married, so what he answers matters.

const KEY = 'seeColombo.love', KINDS = new Set(['office', 'saree', 'dress', 'tourist']);
const reply = (text: string, to: () => Line | null = () => null): Reply => ({ text, to });

export interface Outing { name: string; label: string; cost: number; hours: number; story: string }
const OUTINGS: Outing[] = [
  { name: 'a walk at Galle Face', label: 'A walk at Galle Face, and isso wade', cost: 400, hours: 2, story: 'You share isso wade out of a paper bag and walk to the end of the Green. She laughs at your jokes. The sun goes into the sea without asking anybody.' },
  { name: 'tea', label: 'Tea and a cake', cost: 900, hours: 1, story: 'One pot of tea becomes three. She tells you about her work, her sister, a dog called Major. For an hour nobody asks where you have been.' },
  { name: 'dinner', label: 'A proper dinner', cost: 4500, hours: 3, story: 'You iron the shirt twice. She orders for both of you. You talk until the waiters put the chairs up on the tables.' },
];

export class Admirers {
  /** the one who is looking at him now: which person, her name, and for how much longer */
  now: { id: number; name: string; asks: boolean; t: number } | null = null;
  outings = 0;
  refused = 0;
  private wait = 40;
  private seen = new Set<number>();
  constructor(private w: {
    peds: Ped[]; name: (id: number) => string; stop: (id: number, on: boolean) => void; say: (t: string) => void;
    money: () => number; out: (o: Outing, her: string) => void; first: () => void;
  }) { try { const q = JSON.parse(read(KEY) ?? 'null'); if (q) { this.outings = Number(q[0]) || 0; this.refused = Number(q[1]) || 0; } } catch { /* starts afresh */ } }
  private save() { store(KEY, JSON.stringify([this.outings, this.refused])); }

  /** free: on foot in the street with nothing else going on; fit: 0 to 1 */
  update(dt: number, free: boolean, fit: number, x: number, z: number) {
    const n = this.now;
    if (n) {
      const p = this.w.peds[n.id];
      if ((n.t -= dt) <= 0 || !free || p.edge < 0 || p.downT > 0 || p.fleeT > 0 || Math.hypot(p.x - x, p.z - z) > 14) this.leave();
      return;
    }
    if (!free || fit < 0.12 || (this.wait -= dt) > 0) return;
    const id = this.w.peds.findIndex((p, i) => p.edge >= 0 && this.may(p) && !this.seen.has(i) && Math.hypot(p.x - x, p.z - z) < 6);
    if (id < 0) return;
    this.seen.add(id); if (this.seen.size > 20) this.seen.clear();
    // the better he looks, the oftener
    this.wait = 150 - 100 * fit;
    const asks = fit > 0.32 && Math.random() < 0.35 + 0.5 * fit;
    this.now = { id, name: this.w.name(id), asks, t: 11 };
    this.w.stop(id, true);
    this.w.say(`${this.now.name} is smiling at you. ${asks ? 'She wants to say something.' : ''}`);
  }
  may(p: Ped) { return p.mesh === 0 && p.fem && KINDS.has(p.kind) && p.gid < 0 && !p.actor && !p.post && !p.spot && !p.fare && !p.crossing && p.downT <= 0 && p.fleeT <= 0 && p.hits < 1; }
  leave() { if (this.now) this.w.stop(this.now.id, false); this.now = null; }

  /** what she says when he talks to her */
  line(): Line {
    const { name, asks } = this.now!, n = this.outings + this.refused;
    if (!asks) return { say: ['Excuse me, do you train somewhere? It shows.', 'Sorry, I was staring. My brother should ask you for your gym.', 'You carry yourself well. Not many do, on this road.'][name.length % 3], replies: [
      reply('Thank you. I started again from nothing', () => ({ say: 'Then don’t stop now. Have a good day!', replies: [reply('You too')] })), reply('It is mostly rice and curry', () => ({ say: 'Ha! Then tell me which shop.', replies: [reply('Goodbye')] })) ] };
    const no = (say: string): Line => { this.refused++; this.save(); return { say, replies: [reply('Goodbye')] }; };
    return { say: ['I never do this. But would you like to go out some time? With me, I mean.', 'My friends dared me to ask. I would have asked anyway. Are you free this evening?', 'I see you go past and I always say nothing. Not today. Can I take you out?'][(name.length + n) % 3], replies: [
      reply('I would like that', () => ({ say: 'Really? Good! Where do we go?', replies: [
        ...OUTINGS.filter((o) => this.w.money() >= o.cost).map((o) => reply(`${o.label} (Rs ${o.cost.toLocaleString()})`, () => { this.outings++; this.save(); const one = this.outings === 1; this.w.out(o, name); if (one) this.w.first(); return null; })),
        reply('Another day, I have no money on me', () => no('Money is not what I asked for. Another day, then.')) ] })),
      reply('I am married. She is far away', () => no('Then she is a lucky woman. Go home to her soon.')),
      reply('You are kind, but no', () => no('It was worth asking. Look after yourself.')) ] };
  }
}
