// What he can get up onto: low walls and vehicles, and never the front of a house
import { describe, expect, it } from 'vitest';
import { PlayerController } from '../src/player/controller';
import { Moves } from '../src/player/moves';
import { Tumble } from '../src/player/tumble';
import { Collision } from '../src/world/collision';
import type { Input } from '../src/player/input';
import type { LandMask } from '../src/world/landmask';
import type { Box, Circle } from '../src/traffic/traffic';

const land: LandMask = { res: 1000, w: 1, h: 1, minX: 0, minZ: 0, data: new Uint8Array([255]) };
/** forward is +z (camera behind him), Space held or not */
const keys = (f: number, space: boolean) => ({ axis: () => ({ f, r: 0 }), isDown: (k: string) => space && k === 'Space', wasPressed: (k: string) => space && k === 'Space', walking: false, gentle: false }) as unknown as Input;
const block = (c: Collision, z0: number, z1: number, h: number, y0 = 0) => c.addPolygon([-20, z0, 20, z0, 20, z1, -20, z1], undefined, h, y0);
const walk = (p: PlayerController, secs: number, space = true, around: Circle[] = [], each = () => {}) => { let high = p.pos.y; for (let i = 0; i < secs * 60; i++) { p.update(1 / 60, keys(1, space), Math.PI, around); high = Math.max(high, p.pos.y); each(); } return high; };
const man = (c = new Collision()) => { const p = new PlayerController(c, land); p.teleport(0, 0); return p; };

describe('walls', () => {
  it('gets up on a low wall and over a garden wall', () => {
    for (const h of [0.6, 1.1, 1.7]) { const c = new Collision(); block(c, 2, 12, h); const p = man(c); let up = false; for (let i = 0; i < 160; i++) { p.update(1 / 60, keys(1, !up), Math.PI); if (p.onGround && p.pos.z > 2) up = true; } expect(p.pos.y, `${h}`).toBeCloseTo(h, 1); expect(p.pos.z).toBeGreaterThan(2); }
  });
  it('does not go up a building, from the ground or from a ledge on it', () => {
    for (const h of [2.9, 4, 9, 40]) { const c = new Collision(); block(c, 2, 12, h); const p = man(c); expect(walk(p, 6), `${h}`).toBeLessThan(1.2); expect(p.pos.z).toBeLessThan(2); expect(p.climb).toBeNull(); }
    // a shallow ledge with the house going on above it
    const c = new Collision(); block(c, 1.7, 12, 1.5); block(c, 2, 12, 12); const p = man(c); expect(walk(p, 6)).toBeLessThan(1.2);
  });
  it('can still get out of the water', () => { const c = new Collision(); block(c, 2, 12, 2.6); const p = man(c); p.pos.z = 1.67; p.swimming = true; const up = (p as unknown as { step(x: number, z: number, l: number, car: boolean): unknown }).step(0, 1, 2.6, false); expect(up).not.toBeNull(); });
});

describe('vehicles', () => {
  const beside = (h: number, l: number, w: number, v = 0) => { const b: Box = { x: 0, z: 3, hx: 1, hz: 0, l, w, h, y: 0, v }; const cs: Circle[] = []; for (let x = -l + w; x <= l - w + 0.01; x += 0.6) cs.push({ x, z: 3, r: w } as Circle); return { b, cs }; };
  it.each([['a car', 1.45, 2.2, 0.9], ['a van', 2.0, 2.5, 0.95], ['an ambulance', 2.5, 2.8, 1], ['a bus', 3.2, 5.5, 1.25]])('stands on the roof of %s', (_n, h, l, w) => {
    const { b, cs } = beside(h as number, l as number, w as number), p = man(); p.roofs = [b];
    let jump = 0, was = 0, took = 0;
    for (let i = 0; i < 240 && !(p.onGround && p.pos.y > h - 0.1); i++) { p.update(1 / 60, keys(1, true), Math.PI, cs); jump = Math.max(jump, Math.abs(p.pos.y - was)); was = p.pos.y; if (p.climb) took += 1 / 60; }
    expect(p.pos.y).toBeCloseTo(h as number, 1); expect(Math.abs(p.pos.z - 3)).toBeLessThan(w as number);
    // one movement, and no popping up
    expect(took).toBeGreaterThan(0.6); expect(took).toBeLessThan(1.6); expect(jump).toBeLessThan(0.16);
    walk(p, 0.2, false); expect(p.onGround).toBe(true);
  });
  it('goes along with one that drives off', () => {
    const { b, cs } = beside(3.2, 5.5, 1.25), p = man(); p.roofs = [b];
    for (let i = 0; i < 200 && !(p.onGround && p.pos.y > 3); i++) { if (p.climb) { b.x += 3 / 60; } p.update(1 / 60, keys(1, true), Math.PI, cs); }
    expect(p.pos.y).toBeCloseTo(3.2, 1); expect(Math.abs(p.pos.x - b.x)).toBeLessThan(5.5);
  });
  it('has his hands on the edge while he pushes, and never anything that is not a number', () => {
    for (const rise of [0.5, 1.45, 2.5, 3.2]) for (let k = 0; k <= 1; k += 0.02) {
      const P = Moves.poses.vault(k, rise * (1 - k), 0.5 - k, rise);
      for (const v of [...P.hip, ...P.turn, ...P.back, ...P.head, ...P.handL.at, ...P.handR.at, ...P.footL.at, ...P.footR.at]) expect(Number.isFinite(v)).toBe(true);
    }
  });
});

it('jumps whenever he is asked to', () => { for (let w = 0; w < 130; w++) { const p = man(); for (let i = 0; i < w; i++) p.update(1 / 60, keys(0, false), 0); p.update(1 / 60, keys(0, true), 0); expect(p.velY, `${w}`).toBeGreaterThan(3); } });

describe('passing out', () => {
  it('leaves him standing on the ground where he wakes up, not in the air', () => { const p = man(); p.onGround = false; p.velY = 5; p.teleport(50, 50); expect(p.onGround).toBe(true); expect(p.velY).toBe(0); });
  it('keeps him down until he is carried off', () => {
    const p = man(), t = new Tumble(p, new Collision(), land); t.out = true; t.start(0, 0, 0.4, 14); for (let i = 0; i < 600; i++) t.update(1 / 60); expect(t.active).toBe(true); expect(t.pose.air).toBe(false); expect(t.pose.up).toBe(0);
    t.out = false; for (let i = 0; i < 120; i++) t.update(1 / 60); expect(t.active).toBe(false);
  });
});
