// The same game on a fast and on a slow computer
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { Input } from '../src/player/input';
import { PlayerController } from '../src/player/controller';
import { inSteps, LONGEST, STEP, stepsFor } from '../src/player/steps';
import { Vehicle } from '../src/player/vehicle';
import { Collision } from '../src/world/collision';
import type { LandMask } from '../src/world/landmask';
import { Spare } from '../src/world/quality';
import * as THREE from 'three';
import { still, stillWhenHidden } from '../src/world/geom';

const mask = { res: 50, w: 40, h: 40, minX: -1000, minZ: -1000, data: new Uint8Array(1600).fill(255) } as LandMask;
/** seconds of holding these keys, at this many pictures a second */
function world(wall: boolean) {
  const c = new Collision(), input = new Input(document.createElement('div')), keys = new Set<string>();
  if (wall) c.addPolygon([-50, -20, 50, -20, 50, -19.8, -50, -19.8], undefined, 6);
  input.isDown = (k: string) => keys.has(k);
  input.axis = () => ({ f: keys.has('KeyW') ? 1 : 0, r: 0 });
  return { c, input, keys };
}
function run(fps: number, secs: number, wall = false) {
  const { c, input, keys } = world(wall), p = new PlayerController(c, mask);
  p.pos.set(0, 0, 0); p.onGround = true; keys.add('KeyW');
  for (let t = 0; t < secs * fps; t++) inSteps(1 / fps, input, (h) => p.update(h, input, 0));
  return p.pos.z;
}
function drive(fps: number, secs: number, wall = false) {
  const { c, input, keys } = world(wall), v = new Vehicle(0, 0xffffff);
  v.pos.set(0, 0, 0); v.heading = Math.PI; keys.add('KeyW');
  let bang = 0;
  for (let t = 0; t < secs * fps; t++) {
    const n = Math.max(stepsFor(1 / fps), Math.ceil(Math.abs(v.speed) / fps / 0.7));
    for (let i = 0; i < n; i++) bang = Math.max(bang, v.drive(1 / fps / n, input, c, mask, []));
  }
  return { z: v.pos.z, bang };
}

describe('a slow computer', () => {
  it('moves him as far as a fast one', () => {
    const fast = run(60, 3); expect(fast).toBeLessThan(-10);
    for (const fps of [30, 20, 12, 8]) expect(Math.abs(run(fps, 3) / fast - 1)).toBeLessThan(0.05);
  });
  it('drives him as far as a fast one', () => {
    const fast = drive(60, 4).z; expect(fast).toBeLessThan(-15);
    for (const fps of [30, 12, 8]) expect(Math.abs(drive(fps, 4).z / fast - 1)).toBeLessThan(0.06);
  });
  it('never lets him through a thin wall', () => { for (const fps of [60, 12, 8]) expect(run(fps, 6, true)).toBeGreaterThan(-20); });
  it('never lets a vehicle through one, and it still feels it', () => { for (const fps of [60, 12, 8]) { const d = drive(fps, 6, true); expect(d.z).toBeGreaterThan(-20); expect(d.bang).toBeGreaterThan(3); } });
});

describe('a long picture', () => {
  it('is gone through in short steps, and an ordinary one in one', () => {
    expect(stepsFor(0)).toBe(1); expect(stepsFor(1 / 60)).toBe(1); expect(stepsFor(STEP)).toBe(1); expect(stepsFor(LONGEST)).toBe(3);
  });
  it('counts a key press once', () => {
    const { input } = world(false); let n = 0, steps = 0;
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
    inSteps(LONGEST, input, () => { steps++; if (input.wasPressed('Space')) n++; });
    expect(steps).toBe(3); expect(n).toBe(1); expect(input.wasPressed('Space')).toBe(true);
  });
  it('stops after a crash', () => { const { input } = world(false); let n = 0; inSteps(LONGEST, input, () => { n++; return true; }); expect(n).toBe(1); expect(input.again).toBe(false); });
  it('is what the game goes by', () => { expect(readFileSync('src/main.ts', 'utf8')).toContain('Math.min(real, LONGEST)'); });
});

describe('far-off detail', () => {
  const feel = (s: Spare, fps: number, secs: number) => { let n = 0; for (let i = 0; i < secs * 2; i++) if (s.feel(fps, 0.5)) n++; return n; };
  it('stays when the game runs well', () => { const s = new Spare(); expect(feel(s, 60, 300)).toBe(0); expect(s.level).toBe(0); });
  it('goes in two steps when it struggles', () => { const s = new Spare(); expect(feel(s, 20, 60)).toBe(2); expect(s.level).toBe(2); });
  it('does not go when the window is covered', () => { const s = new Spare(); feel(s, 1, 120); expect(s.level).toBe(0); });
  it('does not go for one short hitch', () => { const s = new Spare(); feel(s, 60, 20); feel(s, 15, 2); feel(s, 60, 5); expect(s.level).toBe(0); });
  it('comes back when it runs well again, but does not go back and forth for ever', () => {
    const s = new Spare(); let changes = 0;
    for (let i = 0; i < 20; i++) changes += feel(s, 20, 30) + feel(s, 60, 80);
    expect(changes).toBeLessThanOrEqual(6); expect(s.level).toBe(2);
  });
});

describe('things that never move', () => {
  const g = () => { const a = new THREE.Group(), b = new THREE.Group(); a.add(b); b.position.x = 5; return { a, b }; };
  it('are in their place from the start and then left alone', () => {
    const { a, b } = g(); still(a); expect(b.matrixWorld.elements[12]).toBe(5);
    b.position.x = 9; new THREE.Scene().add(a).updateMatrixWorld(); expect(b.matrixWorld.elements[12]).toBe(5);
  });
  it('or, when hidden, catch up as soon as they are seen', () => {
    const { a, b } = g(), s = new THREE.Scene(); stillWhenHidden(a); s.add(a); a.visible = false; s.updateMatrixWorld();
    b.position.x = 7; s.updateMatrixWorld(); expect(b.matrixWorld.elements[12]).toBe(0);
    a.visible = true; s.updateMatrixWorld(); expect(b.matrixWorld.elements[12]).toBe(7);
  });
});
