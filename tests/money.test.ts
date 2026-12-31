import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { Menu, Wallet, worthOf } from '../src/game/wallet';
import { wardBill } from '../src/game/health';
import { fareFor, Taxi } from '../src/game/taxi';
import { CLASSES, Race, type RaceHost } from '../src/game/race';
import { Life } from '../src/story/life';
import { GAP, TRACK, type Circuit } from '../src/world/circuit';
import { typeIndex } from '../src/traffic/models';
import { Vehicle } from '../src/player/vehicle';
import type { CityData } from '../src/types';
import type { Pedestrians } from '../src/people/pedestrians';
import type { RoadGraph } from '../src/traffic/roadGraph';
import type { Phone } from '../src/ui/phone';
import { choose, text } from './helpers';

describe('wallet', () => {
  it('starts a new game with Rs 500', () => expect(new Wallet().money).toBe(500));

  it('adds what he earns and takes what he spends', () => {
    const w = new Wallet();
    w.earn(1000); expect(w.money).toBe(1500);
    expect(w.spend(1500)).toBe(true); expect(w.money).toBe(0);
  });

  it('never goes below zero, and takes nothing when there is too little', () => {
    const w = new Wallet();
    expect(w.spend(501)).toBe(false);
    expect(w.money).toBe(500);
  });

  it('counts wages as earned, and gifts not', () => {
    const w = new Wallet(), earned = vi.fn();
    w.onEarn = earned;
    w.gift(300); expect(earned).not.toHaveBeenCalled();
    w.earn(200); expect(earned).toHaveBeenCalledExactlyOnceWith(200);
    expect(w.money).toBe(1000);
  });

  it('shows the money on the screen', () => {
    const w = new Wallet(); w.earn(1000);
    expect(document.getElementById('money')!.getAttribute('aria-label')).toBe(`Rs ${(1500).toLocaleString()}`);
  });
});

describe('taxi', () => {
  it('charges Rs 400 for the first km and Rs 450 for each one after', () => {
    expect(fareFor(200)).toBe(400);
    expect(fareFor(1000)).toBe(400);
    expect(fareFor(3000)).toBe(1300);
  });

  /** one whole fare to a place 2 km away, driven in so many seconds */
  function ride(seconds: number, bumps: number[] = [], leaves = false) {
    const w = new Wallet(), taxi = new Taxi(
      { landmarks: [{ n: 'Town Hall', x: 2000, z: 0 }] } as unknown as CityData,
      { hail: () => 7, fareAt: () => ({ x: 0, z: 0, waiting: true }), boardFare: () => {}, seatFare: () => {}, dropFare: () => {}, releaseFare: () => {} } as unknown as Pedestrians,
      { edgesNear: () => [], edges: [], nodes: [] } as unknown as RoadGraph, w);
    const at = (x: number, dt: number) => taxi.update(dt, { tuk: { x, z: 0, heading: 0, speed: 0 }, px: x, pz: 0 });
    at(0, 3); expect(taxi.stage).toBe('pickup');
    at(0, 0.1); expect(taxi.stage).toBe('ride');
    at(1000, seconds);
    for (const b of bumps) taxi.bump(b);
    if (leaves) taxi.leftVehicle();
    at(2000, 0.1);
    return w.money - 500;
  }
  const fare = fareFor(2700);

  it('pays the fare and a 30% tip for a quick, smooth ride', () => expect(ride(60)).toBe(fare + Math.round((fare * 0.3) / 10) * 10));
  it('pays the fare alone when he is slow', () => expect(ride(900)).toBe(fare));
  it('pays no tip after a bad crash', () => expect(ride(60, [9])).toBe(fare));
  it('pays a smaller tip for each bump', () => { const n = ride(60, [3]); expect(n).toBeGreaterThan(fare); expect(n).toBeLessThan(ride(60)); });
  it('pays nothing when he leaves the passenger', () => expect(ride(60, [], true)).toBe(0));
});

describe('races', () => {
  function race() {
    const w = new Wallet(), menu = new Menu(), v = new Vehicle(typeIndex('moto'), 0xffffff), won = vi.fn();
    const host: RaceHost = { player: () => ({ x: 0, z: 0 }), vehicle: () => v, lend: () => v, takeBack: () => {}, stolen: () => {}, scene: new THREE.Group(), shout: () => {}, beep: () => {}, won, phone: false };
    const r = new Race(host, { signal: () => {} } as unknown as Circuit, w, menu);
    return { w, menu, r, v, won };
  }
  /** round the whole track until the race is over; false when it never ends */
  function drive({ r, v }: ReturnType<typeof race>, metresPerSecond: number) {
    for (let i = 0; i < 60; i++) r.update(0.1);
    let s = Math.round(TRACK.n - 12);
    for (let n = 0; n < 40000 && r.on; n++) {
      s += (metresPerSecond * 0.1) / GAP;
      const i = Math.floor(s) % TRACK.n;
      v.pos.set(TRACK.x[i], 0, TRACK.z[i]); v.heading = Math.atan2(TRACK.dx[i], TRACK.dz[i]); v.speed = metresPerSecond;
      r.update(0.1);
    }
    return !r.on;
  }

  it('cannot be entered without the money', () => {
    const q = race(); q.w.spend(400); q.r.open();
    expect(choose(q.menu, 'Motorbike race')).toBe(false);
    expect(q.w.money).toBe(100);
  });

  it('takes the entry once, and pays the winner once', async () => {
    const q = race(); q.r.open();
    expect(choose(q.menu, 'Motorbike race')).toBe(true);
    expect(q.w.money).toBe(200);
    await vi.waitFor(() => expect(q.r.rivals.length).toBe(5));
    expect(drive(q, 60)).toBe(true);
    expect(q.won).toHaveBeenCalledExactlyOnceWith(1);
    expect(q.w.money).toBe(1400);
    for (let i = 0; i < 100; i++) q.r.update(0.1);
    expect(q.w.money).toBe(1400);
  });

  it('pays nothing for coming last', async () => {
    const q = race(); q.r.open(); choose(q.menu, 'Motorbike race');
    await vi.waitFor(() => expect(q.r.rivals.length).toBe(5));
    expect(drive(q, 8)).toBe(true);
    expect(q.won).toHaveBeenCalledExactlyOnceWith(6);
    expect(q.w.money).toBe(200);
  });

  it('are worth more than a fare to the winner, but not a fortune', () => {
    for (const c of Object.values(CLASSES)) {
      const [first, second, third] = c.prizes;
      expect(first > second && second > third && third > c.entry, c.name).toBe(true);
      expect(first - c.entry, c.name).toBeGreaterThan(fareFor(1500)); expect(first - c.entry, c.name).toBeLessThanOrEqual(2000);
    }
  });

  it('lets him practise for nothing, and pays nothing', async () => {
    const q = race(); q.r.open(); choose(q.menu, 'Time trial');
    await new Promise((r) => setTimeout(r));
    expect(drive(q, 60)).toBe(true);
    expect(q.won).toHaveBeenCalledExactlyOnceWith(0);
    expect(q.w.money).toBe(500);
  });
});

describe('Amma and Grace', () => {
  const life = (w: Wallet) => new Life(w, { message: () => {}, after: () => {} } as unknown as Phone);

  it('takes what he gives and no more than is owed', () => {
    const w = new Wallet(), l = life(w); w.earn(99500);
    const amma = () => l.needs().find((n) => n.id === 'amma')!;
    amma().pay(500); expect(w.money).toBe(99500); expect(amma().paid).toBe(500);
    amma().pay(99999); expect(amma().paid).toBe(amma().cost);
    expect(w.money).toBe(100000 - amma().cost);
    amma().pay(500); expect(w.money).toBe(100000 - amma().cost);
  });

  it('never takes more than he has', () => {
    const w = new Wallet(), l = life(w);
    l.needs()[1].pay(5000);
    expect(w.money).toBe(0); expect(l.needs()[1].paid).toBe(500);
  });
});

it('gives every vehicle that he can order or win a price', () => {
  for (const n of ['bicycle', 'escooter', 'moto', 'tuktuk', 'hatch', 'car', 'van', 'suv', 'ferrari', 'lamborghini', 'porsche', 'mclaren', 'gtr', 'audi', 'mercedes', 'rolls', 'bugatti', 'f1']) expect(worthOf(n), n).toBeGreaterThan(0);
});

it('says so when there is too little money', () => { const w = new Wallet(); w.toast('Not enough money for that.'); expect(text('job-toast')).toContain('Not enough'); });

it('charges a small hospital bill, never more than half of what he has', () => {
  expect(wardBill(100000)).toBe(500); expect(wardBill(1000)).toBe(500); expect(wardBill(500)).toBe(250); expect(wardBill(10)).toBe(0); expect(wardBill(0)).toBe(0);
});
