import { describe, it, expect, beforeEach } from 'vitest';
import * as THREE from 'three';
import { giantAt, OCEAN_WEST } from '../src/world/bigWaves';
import { seaDepth } from '../src/world/underwater';
import { Boat } from '../src/player/boat';
import { PlayerController } from '../src/player/controller';
import { FollowCamera } from '../src/player/camera';
import { Moves, type Pose } from '../src/player/moves';
import { Fishing } from '../src/game/fishing';
import { shoreDepth } from '../src/world/shore';
import type { Input } from '../src/player/input';
import type { Collision } from '../src/world/collision';
import type { LandMask } from '../src/world/landmask';

// open sea everywhere, its floor wherever `deep` says
const mask = { res: 100, minX: -20000, minZ: -20000, w: 400, h: 400, data: new Uint8Array(160000) } as unknown as LandMask;
const collision = { resolve: () => ({ blockedBy: Infinity }), groundAt: () => 0, spaceAt: () => null, pointBlocked: () => false } as unknown as Collision;
const keys = new Set<string>();
const input = { axis: () => ({ f: keys.has('KeyW') ? 1 : 0, r: 0 }), isDown: (k: string) => keys.has(k), wasPressed: () => false, gentle: false, walking: false, lookAxis: () => ({ yaw: 0, pitch: 0 }), mouseDX: 0, mouseDY: 0, wheel: 0 } as unknown as Input;
beforeEach(() => keys.clear());
// (nothing is painted here)
const pen: unknown = new Proxy(() => pen, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : pen), set: () => true, apply: () => pen });
HTMLCanvasElement.prototype.getContext = (() => pen) as never;

describe('the floor of the sea', () => {
  it('goes down steadily: never more than a boat at full speed takes to notice', () => {
    for (let d = 0; d < 12000; d += 20) { const s = (seaDepth(d + 20) - seaDepth(d)) / 20; expect(s).toBeGreaterThanOrEqual(0); expect(s).toBeLessThan(0.13); }
    expect(seaDepth(7200)).toBeGreaterThan(400);
  });
});

describe('the giant waves', () => {
  const along = (t: number) => { let top = 0, at = 0; for (let x = -11500; x < -5000; x += 10) { const h = giantAt(x, 1400, t); if (h > top) { top = h; at = x; } } return { top, at }; };
  it('always stand somewhere a boat can get to, and never near the city', () => {
    for (let t = 0; t < 720; t += 15) { const w = along(t); expect(w.top).toBeGreaterThan(250); expect(w.at).toBeGreaterThan(OCEAN_WEST); expect(giantAt(-4900, 1400, t)).toBe(0); }
  });
  it('have no walls in them: a boat can climb every side', () => {
    let steep = 0;
    for (let t = 0; t < 360; t += 20) for (let x = -12500; x < -5000; x += 5) steep = Math.max(steep, Math.abs(giantAt(x + 2, 1400, t) - giantAt(x - 2, 1400, t)) / 4);
    expect(steep).toBeLessThan(0.9); expect(steep).toBeGreaterThan(0.4);
  });
  it('carry a boat up one side and down the other', () => {
    let t = 100;
    Boat.giant = (x, z) => giantAt(x, z, t); Boat.deep = () => 400;
    const b = new Boat('speed', -5600, 1400, -Math.PI / 2, 0, 0), high: number[] = [], faults: string[] = [];
    keys.add('KeyW');
    for (let i = 0; i < 300 * 30; i++) {
      t += 1 / 30; b.sail(1 / 30, input, mask, [], { minX: -2500, maxX: 5500, minZ: -5500, maxZ: 8200 });
      high.push(b.up);
      if (Math.abs(b.group.position.y - b.up) > 2) faults.push(`off the water by ${b.group.position.y - b.up}`);
      if (!Number.isFinite(b.pos.x + b.group.rotation.x + b.group.rotation.z)) faults.push('nonsense');
    }
    expect(faults).toEqual([]);
    expect(b.pos.x).toBeLessThan(-9000);
    expect(Math.max(...high)).toBeGreaterThan(250);
    Boat.giant = () => 0; Boat.deep = () => 9;
  });
});

describe('Midan in the water', () => {
  const make = (deep: number, wave: () => number) => {
    const p = new PlayerController(collision, mask);
    p.bed = () => deep; p.water = () => -0.4 + wave();
    p.teleport(0, 0, -0.4 - Math.min(deep, 0.5)); return p;
  };
  for (const deep of [0.4, 0.7, 1, 1.5]) it(`no wave goes over his head in ${deep} m of water, and the camera stays dry`, () => {
    let t = 0;
    const wave = () => Math.max(0, 1.3 * Math.sin(t * 0.8)), p = make(deep, wave), cam = new THREE.PerspectiveCamera(), f = new FollowCamera(cam, collision);
    f.surface = p.water; f.pitch = -0.4;
    let worst = 9, dry = 9, jump = 0, close = 9, y = NaN;
    for (let i = 0; i < 1200; i++) {
      t += 1 / 60; p.update(1 / 60, input, 0); f.update(1 / 60, input, p.pos);
      if (i < 120) continue;
      const head = p.pos.y + (p.swimming ? 0.1 : 1.5);
      worst = Math.min(worst, head - p.water(0, 0)); dry = Math.min(dry, cam.position.y - p.water(0, 0));
      close = Math.min(close, Math.hypot(cam.position.x - p.pos.x, cam.position.z - p.pos.z));
      if (!Number.isNaN(y)) jump = Math.max(jump, Math.abs(cam.position.y - y)); y = cam.position.y;
    }
    expect(worst).toBeGreaterThan(0); expect(dry).toBeGreaterThan(0.3);
    expect(close).toBeGreaterThan(1.5); // not in his face
    expect(jump).toBeLessThan(0.08);
  });
  it('the camera does not leap when he goes from standing to swimming', () => {
    const p = make(0.9, () => 0), cam = new THREE.PerspectiveCamera(), f = new FollowCamera(cam, collision);
    f.surface = p.water; let d = 0.9, jump = 0, y = NaN; p.bed = () => d;
    for (let i = 0; i < 600; i++) { if (i > 120) d = Math.min(2, d + 0.002); p.update(1 / 60, input, 0); f.update(1 / 60, input, p.pos); if (i > 60) { if (!Number.isNaN(y)) jump = Math.max(jump, Math.abs(cam.position.y - y)); y = cam.position.y; } }
    expect(p.swimming).toBe(true); expect(jump).toBeLessThan(0.05);
  });
});

describe('where he can fish', () => {
  // a beach on the left of x = 0, the water getting deeper to the west
  const beach = { res: 1, minX: -200, minZ: -50, w: 250, h: 100, data: new Uint8Array(25000).map((_, i) => (i % 250 > 200 ? 255 : 0)) } as unknown as LandMask;
  it('not off a beach, where it is too shallow as far as he can throw', () => { for (let x = -5; x < 10; x++) expect(Fishing.spot(beach, x, 0, -Math.PI / 2, -1, (px) => shoreDepth(-px, 0))).toBeNull(); });
  it('off a quay, and from a boat', () => {
    expect(Fishing.spot(beach, 1.5, 0, -Math.PI / 2, -1, (px) => shoreDepth(-px, 1))?.water).toBe('shore');
    expect(Fishing.spot(mask, -9000, 0, 0, 2, () => 300)?.water).toBe('sea');
  });
});

describe('swimming under water', () => {
  const reach = (p: Pose) => Math.hypot(...p.footL.at.map((v, i) => v - p.hip[i]) as [number, number, number]);
  it('legs stay long and together, whatever he does', () => {
    for (const v of [0, 0.1, 0.2, 0.5, 1]) for (let t = 0; t < 2; t += 0.05) {
      const p = Moves.poses.submerged(t, v);
      expect(reach(p)).toBeGreaterThan(0.6); expect(reach(p)).toBeLessThan(0.9);
      expect(Math.abs(p.footL.at[0] - p.footR.at[0])).toBeLessThan(0.3);
    }
  });
  it('one movement runs into the next', () => {
    let last: Pose | null = null;
    for (let t = 0; t < 2; t += 0.01) { const p = Moves.poses.submerged(t, 1); if (last) p.handL.at.forEach((v, i) => expect(Math.abs(v - last!.handL.at[i])).toBeLessThan(0.09)); last = p; }
  });
});
