import { describe, expect, it, vi } from 'vitest';
import { Estate, SCRAP } from '../src/game/estate';
import { Menu, Wallet, worthOf } from '../src/game/wallet';
import { Life, startOver } from '../src/story/life';
import { Vehicle } from '../src/player/vehicle';
import { typeIndex } from '../src/traffic/models';
import { baysOf, doorOf, outward, PLANS, SITES } from '../src/world/property';
import { px, pz } from '../src/world/towerKit';
import type { Phone } from '../src/ui/phone';
import { choose, saved } from './helpers';

// "closing the game" is a new Wallet, Estate or Life on what the last one left in the browser

function game(vehicles: Vehicle[] = []) {
  const wallet = new Wallet(), menu = new Menu(), state = { wanted: false, police: false };
  type Hooks = ConstructorParameters<typeof Estate>[0];
  const estate = new Estate({
    world: { show: () => {}, update: () => {} } as unknown as Hooks['world'], interiors: { add: () => {}, remove: () => {} } as unknown as Hooks['interiors'],
    wallet, menu, vehicles: () => vehicles, worthShown: () => true, label: (t) => t, lead: () => {}, fade: (_, then) => then(), deliver: () => true, scrap: () => {}, wait: () => {}, sleep: () => {},
    wanted: () => state.wanted, police: () => state.police, sound: () => {},
  }, [{ id: 'g1', name: 'Gym', x: 0, z: 0 }]);
  const open = (id: string) => estate.open(SITES.find((s) => s.id === id)!, { x: 0, z: 0 });
  /** so many hours of the game's time (50 real seconds each), with him somewhere far away */
  const hours = (n: number) => { for (let i = 0; i < n; i++) estate.update(50, 60, 60, -9999, -9999, 0, null, true); };
  return { wallet, menu, estate, open, hours, state };
}
/** buys a plot, has it cleared and builds this on it */
function build(g: ReturnType<typeof game>, plan: keyof typeof PLANS) {
  g.open('l1'); expect(choose(g.menu, 'Buy it')).toBe(true);
  g.open('l1'); expect(choose(g.menu, 'Pay a crew to clear it')).toBe(true);
  g.open('l1'); expect(choose(g.menu, PLANS[plan].name)).toBe(true);
}
function carInGarage() {
  const s = SITES.find((q) => q.id === 'l1')!, f = outward(s), b = baysOf('garage', false)!, u = (b.u0 + b.u1) / 2, d = (b.d0 + b.d1) / 2;
  const v = new Vehicle(typeIndex('car'), 0xffffff);
  v.pos.set(px(f, u, d), 0, pz(f, u, d)); v.taken = true;
  return v;
}

describe('money', () => {
  it('is still there after closing the game', () => { new Wallet().earn(1234); expect(new Wallet().money).toBe(1734); });
  it('survives a damaged save', () => { localStorage.setItem('seeColombo.rupees', 'rubbish'); expect(new Wallet().money).toBe(0); });
  it('still plays when the browser keeps nothing', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    const w = new Wallet(); w.earn(100); expect(w.money).toBe(600);
  });
});

describe('property', () => {
  it('cannot be bought without the money', () => { const g = game(); g.open('l1'); choose(g.menu, 'Buy it'); expect(g.estate.owns('l1')).toBe(false); expect(g.wallet.money).toBe(500); });

  it('keeps a plot and a half-built garage, and goes on building', () => {
    const a = game(); a.wallet.gift(99500); build(a, 'garage');
    const cost = 15000 + 2500 + PLANS.garage.cost;
    expect(a.wallet.money).toBe(100000 - cost);
    a.hours(4);
    const b = game();
    expect(b.wallet.money).toBe(100000 - cost); expect(b.estate.owns('l1')).toBe(true);
    b.open('l1'); expect(document.getElementById('menu')!.textContent).toMatch(/Garage for four vehicles\. (3|4|5)\d% built/);
    b.menu.close(); b.hours(8);
    b.open('l1'); expect(document.getElementById('menu')!.textContent).toContain('Vehicles you leave in here are yours');
  });

  it('pays rent for a let flat, and still does after closing the game', () => {
    const a = game(); a.wallet.gift(99500);
    a.open('f1'); choose(a.menu, 'Buy it'); expect(a.wallet.money).toBe(60000);
    a.open('f1'); choose(a.menu, 'Let it to tenants');
    // Rs 1,600 a day, paid out twice a day: up to half a day may still be on its way
    const due = (g: typeof a, days: number) => { const missing = 60000 + 1600 * days - g.wallet.money; expect(missing).toBeGreaterThanOrEqual(0); expect(missing).toBeLessThan(870); };
    a.hours(24 * 5); due(a, 5);
    const b = game(); b.hours(24 * 5); due(b, 10);
  });

  it('pays the takings of a business, and keeps it', () => {
    const a = game(); a.wallet.gift(99500);
    a.estate.cue(0, 0, null, false)!.go(); choose(a.menu, 'Buy the business'); expect(a.wallet.money).toBe(40000);
    const b = game(); expect(b.estate.runs('g1')).toBe(true);
    b.hours(24); expect(b.wallet.money).toBe(44200);
  });

  it('sells at 90% and is gone for good', () => {
    const a = game(); a.wallet.gift(99500);
    a.open('f1'); choose(a.menu, 'Buy it');
    a.open('f1'); choose(a.menu, 'Sell it'); choose(a.menu, /^Yes, sell/);
    expect(a.wallet.money).toBe(96000); expect(game().estate.owns('f1')).toBe(false);
  });

  it('survives a damaged save', () => { localStorage.setItem('seeColombo.estate', '{"own":'); const g = game(); expect(g.estate.worth.all).toBe(500); });
  it('has a front door for every place', () => { for (const s of SITES) expect(Number.isFinite(doorOf(s).x + doorOf(s).z), s.id).toBe(true); });
});

describe('vehicles in his garage', () => {
  function garage() { const v = carInGarage(), g = game([v]); g.wallet.gift(99500); build(g, 'garage'); g.hours(9); return { v, g }; }

  it('are his once he has left them there', () => {
    const { v, g } = garage(); expect(v.mine).toBe(true);
    expect(g.estate.worth.vehicles).toBe(worthOf('car') * SCRAP); // not a fortune for a theft
  });
  it('count in full when he bought them', () => { const { v, g } = garage(); v.papers = true; expect(g.estate.worth.vehicles).toBe(worthOf('car')); });
  it('are not his while the police want him, or when they are police vehicles', () => {
    const v = carInGarage(), g = game([v]); g.wallet.gift(99500); g.state.wanted = true; build(g, 'garage'); g.hours(9);
    expect(v.mine).toBe(false);
    g.state.wanted = false; g.state.police = true; g.hours(1); expect(v.mine).toBe(false);
  });
});

describe('his story', () => {
  const life = (w = new Wallet()) => new Life(w, { message: () => {}, after: () => {} } as unknown as Phone);

  it('knows a new player', () => { const l = life(); expect(l.fresh).toBe(true); l.begin(); expect(life().fresh).toBe(false); });
  it('keeps what he earned and paid', () => {
    const w = new Wallet(), l = life(w); w.earn(4000); l.needs()[0].pay(1000);
    const again = life(); expect(again.earned).toBe(4000); expect(again.paid).toBe(1000);
  });
  it('starts over completely, but keeps the settings', () => {
    vi.spyOn(location, 'reload').mockImplementation(() => {});
    new Wallet().earn(5000); life().begin();
    localStorage.setItem('seeColombo.settings', '{"volume":0.5}'); localStorage.setItem('somebody.else', 'x');
    startOver();
    expect(new Wallet().money).toBe(500); expect(life().fresh).toBe(true);
    expect(saved('settings')).toEqual({ volume: 0.5 }); expect(localStorage.getItem('somebody.else')).toBe('x');
  });
});

it('keeps every save under the name that players’ browsers already hold', () => {
  const g = game(); g.wallet.gift(99500); g.open('l1'); choose(g.menu, 'Buy it');
  new Life(g.wallet, {} as Phone).begin();
  expect(Object.keys(localStorage).sort()).toEqual(['seeColombo.estate', 'seeColombo.life', 'seeColombo.rupees']);
  expect(saved('estate')).toEqual({ own: { l1: {} }, shops: [], due: 0 });
});
