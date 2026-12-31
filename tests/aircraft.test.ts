import { describe, expect, it, vi } from 'vitest';
import { Hangar, HIRE } from '../src/game/hire';
import { Trouble } from '../src/game/trouble';
import { Menu, Wallet } from '../src/game/wallet';
import type { Aircraft, AircraftKind } from '../src/player/aircraft';
import { choose } from './helpers';

function setup(kind: AircraftKind, money = 10000) {
  const wallet = new Wallet(), menu = new Menu(), fly = vi.fn(), state = { story: false }; wallet.gift(money - 500);
  let hangar!: Hangar;
  const trouble = new Trouble(wallet, { fade: (_, then) => then(), giveBack: () => hangar.giveBack(), wait: () => {}, onCaught: () => {} });
  hangar = new Hangar(wallet, menu, trouble, fly, () => state.story);
  const a = { kind, label: kind, reset: vi.fn(() => hangar.returned(a)) } as unknown as Aircraft;
  return { wallet, menu, trouble, hangar, fly, a, state, board: () => hangar.board(a, 0, 0) };
}

describe('hiring an aircraft', () => {
  it('costs money once, until it is back in its place', () => {
    const g = setup('heli'), fee = HIRE.heli!; g.board(); expect(g.fly).not.toHaveBeenCalled();
    choose(g.menu, 'Hire it'); expect(g.fly).toHaveBeenCalledOnce(); expect(g.wallet.money).toBe(10000 - fee); expect(g.trouble.count).toBe(0);
    g.board(); expect(g.fly).toHaveBeenCalledTimes(2); expect(g.wallet.money).toBe(10000 - fee);
    g.hangar.returned(g.a); g.board(); expect(g.fly).toHaveBeenCalledTimes(2);
  });
  it('is not possible without the money', () => { const g = setup('heli', 100); g.board(); expect(choose(g.menu, 'Hire it')).toBe(false); expect(g.fly).not.toHaveBeenCalled(); });
  it.each(['jet', 'wide', 'narrow', 'prop', 'commuter'] as AircraftKind[])('is not possible for %s', (k) => { const g = setup(k); g.board(); expect(choose(g.menu, 'Hire it')).toBe(false); });
});

describe('stealing an aircraft', () => {
  it('brings the police, and more of them for a jet', () => {
    const steal = (kind: AircraftKind) => { localStorage.clear(); const g = setup(kind); g.board(); choose(g.menu, 'Steal it'); expect(g.fly).toHaveBeenCalledOnce(); expect(g.wallet.money).toBe(10000); return g.trouble.count; };
    const heli = steal('heli'); expect(heli).toBeGreaterThan(0); expect(steal('jet')).toBeGreaterThan(heli);
  });
  it('is known wherever he lands, and ends with a fine and the aircraft taken back', () => {
    const g = setup('jet'); g.board(); choose(g.menu, 'Steal it');
    g.trouble.follow(5000, 5000); g.trouble.update(60, 5000, 5000, true); expect(g.trouble.count).toBe(4); expect(g.trouble.x).toBe(5000);
    for (let i = 0; i < 300; i++) g.trouble.update(0.1, 5010, 5000, false);
    expect(g.trouble.count).toBe(4);
    g.trouble.caught(); expect(g.a.reset).toHaveBeenCalledOnce(); expect(g.wallet.money).toBe(2000);
  });
  it('leaves an episode alone', () => { const g = setup('jet'); g.state.story = true; g.board(); choose(g.menu, 'Steal it'); expect(g.trouble.count).toBe(0); expect(g.fly).toHaveBeenCalledOnce(); });
});
