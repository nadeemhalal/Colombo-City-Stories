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
  it('stops at two for small crimes, however many', () => { const { t } = setup(); for (let i = 0; i < 9; i++) t.report(i % 2 ? 'theft' : 'hurt', 0, 0, true, 'tuktuk'); expect(t.count).toBe(2); });
  it('goes straight to three for a police car, an ambulance or a showroom car', () => { for (const w of ['policecar', 'policejeep', 'ambulance', 'showroom']) { const { t } = setup(); t.report('theft', 0, 0, true, w); expect(t.count, w).toBe(3); t.report('theft', 0, 0, true, w); expect(t.count, w).toBe(3); localStorage.clear(); } });
  it('counts officers, not blows: three for one, four for a second', () => {
    const { t } = setup(), a = {}, b = {};
    for (let i = 0; i < 4; i++) t.report('hurt', 0, 0, true, 'police', a); expect(t.count).toBe(3);
    t.report('hurt', 0, 0, true, 'police', b); expect(t.count).toBe(4);
    t.report('hurt', 0, 0, true, 'police', a); expect(t.count).toBe(4);
  });
  it('goes to four for an aircraft or a wrecked police car, and from there any serious crime makes five', () => {
    const { t } = setup(); t.report('theft', 0, 0, true, 'aircraft'); expect(t.count).toBe(4);
    t.report('theft', 0, 0, true, 'car'); expect(t.count).toBe(4);
    t.report('wreck', 0, 0, true, 'police'); expect(t.count).toBe(5); expect(text('job-toast')).toContain('helicopter');
    const u = setup().t; u.drop(); u.report('wreck', 0, 0, true); expect(u.count).toBe(4);
  });
  it('sends the helicopter after three minutes on the run at four stars, and not before', () => {
    const { t } = setup(); t.report('theft', 0, 0, true, 'aircraft'); t.near = 30; t.seen = true;
    const on = (s: number) => { for (let i = 0; i < s * 10; i++) t.update(0.1, 0, 0, false); };
    on(175); expect(t.count).toBe(4); on(10); expect(t.count).toBe(5);
  });
  it('is not over when the page is closed', () => {
    const { t } = setup(); t.report('theft', 40, 7, true, 'policecar');
    const again = setup().t; expect(again.count).toBe(3); expect(again.x).toBe(40);
    again.caught(); expect(setup().t.count).toBe(0);
    localStorage.setItem('seeColombo.wanted', '{"n":"x"}'); expect(setup().t.count).toBe(0);
  });
  it('forgives one thing when he stays to help', () => { const { t } = setup(); t.report('theft', 0, 0); t.report('theft', 0, 0); t.forgive(); expect(t.count).toBe(1); });
  it('does not forgive a serious one', () => { const { t } = setup(); t.report('theft', 0, 0, true, 'policecar'); t.forgive(); expect(t.count).toBe(3); });
});

describe('the chase', () => {
  it('never ends while they can see him', () => {
    const { t, run } = setup(); t.report('theft', 0, 0); t.near = 30; t.seen = true;
    run(300, 500); expect(t.count).toBe(1); expect(t.x).toBe(500);
  });
  it('does not end by standing where it happened', () => { const { t, run } = setup(); t.report('theft', 0, 0); run(60, 0); expect(t.count).toBe(1); });
  it('ends when he hides long enough', () => { const { t, run } = setup(); t.report('theft', 0, 0); t.near = 60; run(10, 0); expect(t.count).toBe(1); run(15, 0); expect(t.count).toBe(0); });
  it('takes longer to shake off for more crimes', () => {
    const { t, run } = setup(); t.report('theft', 0, 0, true, 'aircraft');
    t.near = 60; run(35, 0); expect(t.count).toBe(4); run(10, 0); expect(t.count).toBe(0);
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
  it('costs more the more stars he has', () => {
    for (const [w, n, cost] of [['car', 1, 2000], ['car', 2, 4000], ['policecar', 1, 10000], ['aircraft', 1, 20000], ['aircraft', 2, 40000]] as const) { const { t, w: bag } = setup(50000); for (let i = 0; i < n; i++) t.report('theft', 0, 0, true, w); t.caught(); expect(bag.money, `${w} ${n}`).toBe(50000 - cost); localStorage.clear(); }
  });
  it('costs Rs 4,000 at two stars, and the vehicle', () => {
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
