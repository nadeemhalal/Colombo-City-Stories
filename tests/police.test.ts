import { describe, expect, it, vi } from 'vitest';
import { Trouble } from '../src/game/trouble';
import { Wallet } from '../src/game/wallet';
import { text } from './helpers';

function setup(money = 10000) {
  const w = new Wallet(); w.gift(money - 500);
  const law = { fade: vi.fn((_: string, then: () => void) => then()), giveBack: vi.fn(() => true), wait: vi.fn(), onCaught: vi.fn() };
  const t = new Trouble(w, law);
  const run = (secs: number, x: number, hold = false) => { for (let i = 0; i < secs * 10; i++) t.update(0.1, x, 0, hold); };
  return { w, law, t, run };
}

describe('getting wanted', () => {
  it('is wanted at once for theft', () => { const { t } = setup(); expect(t.report('theft', 0, 0)).toBe('called'); expect(t.count).toBe(1); });

  it('lets one accident go, but not a second', () => {
    const { t } = setup();
    expect(t.report('hurt', 0, 0)).toBe('let off'); expect(t.count).toBe(0);
    expect(t.report('hurt', 0, 0)).toBe('called'); expect(t.count).toBe(1);
  });

  it('never lets an attack go', () => { const { t } = setup(); expect(t.report('hurt', 0, 0, true)).toBe('called'); });
  it('stops at five', () => { const { t } = setup(); for (let i = 0; i < 9; i++) t.report('theft', 0, 0); expect(t.count).toBe(5); });
  it('forgives one thing when he stays to help', () => { const { t } = setup(); t.report('theft', 0, 0); t.report('theft', 0, 0); t.forgive(); expect(t.count).toBe(1); });
});

describe('the chase', () => {
  it('never ends while they can see him', () => {
    const { t, run } = setup(); t.report('theft', 0, 0); t.near = 30; t.seen = true;
    run(300, 500); expect(t.count).toBe(1); expect(t.x).toBe(500);
  });
  it('does not end by standing where it happened', () => { const { t, run } = setup(); t.report('theft', 0, 0); run(60, 0); expect(t.count).toBe(1); });
  it('ends when he hides long enough', () => { const { t, run } = setup(); t.report('theft', 0, 0); t.near = 60; run(10, 0); expect(t.count).toBe(1); run(15, 0); expect(t.count).toBe(0); });
  it('takes longer to shake off for more crimes', () => {
    const { t, run } = setup(); for (let i = 0; i < 4; i++) t.report('theft', 0, 0);
    t.near = 60; run(20, 0); expect(t.count).toBe(4); run(20, 0); expect(t.count).toBe(0);
  });
  it('waits while he is at sea, in the air or in a scene', () => { const { t, run } = setup(); t.report('theft', 0, 0); t.near = 60; run(300, 0, true); expect(t.count).toBe(1); });
});

describe('map travel and the way home', () => {
  it('are closed while they want him, and say why', () => {
    const { t } = setup(); expect(t.stays()).toBe(false);
    t.report('theft', 0, 0); expect(t.stays()).toBe(true); expect(text('job-toast')).toContain('Not while the police are after you');
    t.caught(); expect(t.stays()).toBe(false);
  });
});

describe('getting caught', () => {
  it('costs Rs 2,000 for each crime, and the vehicle', () => {
    const { t, w, law } = setup(); t.report('theft', 0, 0); t.report('theft', 0, 0); t.caught();
    expect(w.money).toBe(6000); expect(t.count).toBe(0); expect(t.times).toBe(1);
    expect(law.giveBack).toHaveBeenCalledOnce(); expect(law.wait).not.toHaveBeenCalled();
  });
  it('costs half when he gives himself up', () => { const { t, w } = setup(); t.report('theft', 0, 0); t.caught(true); expect(w.money).toBe(9000); });
  it('takes what he has and a night in a cell when he cannot pay', () => {
    const { t, w, law } = setup(700); t.report('theft', 0, 0); t.caught();
    expect(w.money).toBe(0); expect(law.wait).toHaveBeenCalledExactlyOnceWith(9);
  });
});
