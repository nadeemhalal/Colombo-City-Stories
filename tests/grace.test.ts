import { describe, expect, it, vi } from 'vitest';
import { Homecoming, type GraceStage } from '../src/story/grace';
import { Life } from '../src/story/life';
import { CONTACTS } from '../src/story/people';
import { Wallet } from '../src/game/wallet';
import type { Actor } from '../src/people/pedestrians';
import type { Phone } from '../src/ui/phone';
import type { Line } from '../src/talk/talk';
import { saved, talk } from './helpers';

const DOOR = { x: 0, z: 0 };
/** answer: which answer he always gives; -1: he walks off */
function setup() {
  const pos = { x: 500, z: 0 }, g = { idle: true, free: true, wanted: false, goal: false, outings: 0, paid: true, well: true, answer: 0, pickUp: true }, said: string[] = [], cards: string[] = [];
  const message = vi.fn(), lead = vi.fn(), evening = vi.fn(() => { pos.x = 1; });
  const speak = (_: unknown, line: Line, done: () => void) => { if (g.answer < 0) said.push(line.say); else said.push(...talk(line, g.answer)); done(); };
  const wallet = new Wallet(), s = {
    phone: { calling: null, message, ring: (_: string, begin: () => Line | null, missed: () => void) => { if (g.pickUp) said.push(...talk(begin(), g.answer)); else missed(); return true; } },
    wallet, actor: { on: false, ped: { x: 0, z: 0, heading: 0, downT: 0, fall: 0 } } as unknown as Actor, spot: { x: 2, z: 0, h: 0 }, door: DOOR, at: () => pos,
    free: () => g.free, idle: () => g.idle, wanted: () => g.wanted, hasGoal: () => g.goal, lead, unlead: () => {},
    say: (_: Actor, name: string, line: Line, done: () => void) => speak(name, line, done), tell: speak,
    fade: (words: string, then: () => void) => { cards.push(words); then(); }, evening, ding: () => {}, amma: () => ({ paid: g.paid, well: g.well }), outings: () => g.outings,
  } as unknown as GraceStage;
  const make = () => new Homecoming(s), run = (h: Homecoming, secs: number, episode = false) => { for (let i = 0; i < secs * 2; i++) { wallet.update(0.5); h.update(0.5, true, episode); } };
  const until = (step: string, h = make()) => { run(h, 602); if (step !== 'quiet') run(h, 182); if (step === 'table' || step === 'home') { pos.x = 1; h.prompt()!.go(); } if (step === 'home') run(h, 4); return h; };
  return { g, s, wallet, pos, said, cards, message, lead, evening, make, run, until };
}

describe('the end of the way back to Grace', () => {
  it('does nothing until it is paid for', () => {
    const { make, message } = setup(), h = make();
    for (let i = 0; i < 5000; i++) h.update(1, false, false);
    expect(h.step).toBe('off'); expect(message).not.toHaveBeenCalled(); expect(saved('grace')).toBeNull();
  });

  it('goes from the message to the call, the door, the table and home', () => {
    const { until, run, message, said, cards, pos, s, evening, lead } = setup(), h = until('quiet');
    expect(message).toHaveBeenLastCalledWith('grace', expect.stringContaining('Long shift')); expect(h.step).toBe('quiet');
    run(h, 182); expect(h.step).toBe('come'); expect(said[0]).toContain('Come home'); expect(lead).toHaveBeenCalled(); expect(s.actor.on).toBe(true);
    expect(h.prompt()).toBeNull(); // too far away
    pos.x = 1; h.prompt()!.go();
    expect(said.join(' ')).toContain('The ticket didn’t say which way'); expect(evening).toHaveBeenCalledOnce(); expect(s.actor.on).toBe(false); expect(h.step).toBe('table');
    expect(h.cup).toBe(false);
    run(h, 4);
    expect(h.cup).toBe(true); expect(said.join(' ')).toContain('two plates'); expect(h.step).toBe('home'); expect(cards).toHaveLength(2); expect(h.done).toContain('Grace is home');
    expect(CONTACTS.find((c) => c.id === 'grace')!.role).not.toContain('US');
  });

  it('comes sooner when he sleeps', () => { const { make, run } = setup(), h = make(); run(h, 1); h.night(); run(h, 25); expect(h.step).toBe('quiet'); });

  it('waits for a good moment, and for him to be out of the house', () => {
    const { g, pos, until, run } = setup(); g.idle = false;
    const h = until('quiet'); expect(h.step).toBe('wait');
    g.idle = true; run(h, 1); pos.x = 5; run(h, 400); expect(h.step).toBe('quiet');
    pos.x = 500; run(h, 1); expect(h.step).toBe('come');
  });

  it('stands still during an episode, and goes on after it', () => {
    const { until, run, s } = setup(), h = until('come');
    s.actor.on = false; run(h, 60, true); expect(h.step).toBe('come'); expect(s.actor.on).toBe(false);
    run(h, 1); expect(s.actor.on).toBe(true);
  });

  it('sends a message when he does not pick up', () => { const { g, until, message } = setup(); g.pickUp = false; expect(until('come').step).toBe('come'); expect(message).toHaveBeenLastCalledWith('amma', expect.stringContaining('Come home')); });

  it('lets him walk off and come back to it, at the door and at the table', () => {
    const { g, pos, until, run } = setup(), h = until('come');
    pos.x = 1; g.answer = -1; h.prompt()!.go(); expect(h.step).toBe('come'); expect(h.prompt()).not.toBeNull();
    g.answer = 0; h.prompt()!.go(); expect(h.step).toBe('table');
    g.answer = -1; run(h, 4); expect(h.step).toBe('table');
    g.answer = 1; h.talk(); expect(h.step).toBe('home');
  });

  it('does not begin with the police behind him', () => { const { g, pos, until } = setup(), h = until('come'); pos.x = 1; g.wanted = true; h.prompt()!.go(); expect(h.step).toBe('come'); });

  it('carries on from every step after the game is closed', () => {
    for (const step of ['quiet', 'come', 'table', 'home']) { localStorage.clear(); const g = setup(); g.until(step); expect(g.make().step).toBe(step); }
    localStorage.setItem('seeColombo.grace', '{broken'); expect(setup().make().step).toBe('off');
  });

  it('says what fits how he has lived', () => {
    const story = (o: object) => { localStorage.clear(); const g = setup(); Object.assign(g.g, o); g.until('home'); return g.said.join(' '); };
    expect(story({})).toContain('walked to the gate'); expect(story({})).not.toContain('cousin');
    expect(story({ paid: false, well: false })).toContain('You paid for me before her?');
    expect(story({ outings: 2 })).toContain('Nilu’s cousin talks a lot');
    const plain = story({ paid: true, well: false }); expect(plain).not.toContain('before her'); expect(plain).not.toContain('gate');
  });

  it('is not answered on the plane, and picks up in the kitchen', () => {
    const { make, until } = setup(); expect(make().answer()).toBeUndefined(); const h = until('come'); expect(h.answer()).toBeNull();
    localStorage.clear(); expect(setup().until('home').answer()!.say).toContain('kitchen');
  });

  it('always has something to say afterwards, and pays nothing', () => {
    const { until, wallet, said, g } = setup(), h = until('home'); expect(wallet.money).toBe(500);
    g.answer = 3; h.talk(); expect(said.at(-1)).toContain('Come back');
  });

  it('is told in the list of goals', () => {
    const w = new Wallet(), l = new Life(w, { message: () => {}, after: () => {} } as unknown as Phone), way = () => l.needs().find((n) => n.id === 'way')!;
    w.earn(200000); expect(l.wayPaid).toBe(false); way().pay(150000); expect(l.wayPaid).toBe(true);
    expect(way().done).toContain('waits for an answer'); l.graceDone = () => 'Grace is home.'; expect(way().done).toBe('Grace is home.');
  });
});
