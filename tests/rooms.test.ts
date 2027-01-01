import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { HOME, homeRooms } from '../src/world/home';
import { Interior, made, openness, type Solid, surface } from '../src/world/interiorKit';

describe('rooms', () => {
  it('a colour remembers what it is made of when it is copied or made lighter', () => {
    const wood = made('wood', 0x805030);
    expect(surface(wood.clone().offsetHSL(0, 0, 0.1))).toBe(surface(wood));
    expect(surface(wood)).toBeLessThan(0);
    expect(surface(new THREE.Color(0x805030))).toBe(0);
    expect(surface(wood, 0.6)).toBe(0.6); // tiles come first
  });

  it('corners are darker than the middle of a wall, and nothing is ever black', () => {
    const room: Solid[] = [[-5, 5, -1, 0, -5, 5], [-5, 5, 0, 3, 5, 6]];
    const middle = openness(room, 0, 1.5, 5, 0, 0, -1), corner = openness(room, 0, 0, 5, 0, 0, -1);
    expect(middle).toBeCloseTo(1);
    expect(corner).toBeLessThan(0.5);
    expect(corner).toBeGreaterThan(0.2);
  });

  it('home is built whole: every number is a number, and he can walk in, past the furniture, to both beds', () => {
    const first = new Interior('Home', HOME, true);
    first.fine = true;
    homeRooms(first.kit());
    const b = new Interior('Home', HOME);
    b.fine = true; b.lights = first.lights; b.solids = first.solids; b.known = true;
    homeRooms(b.kit());
    expect(first.space.cols.length).toBe(b.space.cols.length);
    expect(b.mb.pos.every(Number.isFinite) && b.mb.nor.every(Number.isFinite) && b.mb.col!.every(Number.isFinite)).toBe(true);
    expect(b.mb.extra.aTile.data.length).toBe(b.mb.count);
    expect(b.mb.count).toBeLessThan(65000);
    b.space.finish();
    for (const [u, d] of [[0, 0.5], [0, 2], [0, 4], [0.2, 5.8], [-1.6, 6.3], [-3.1, 6.9], [2.6, 7.5]]) {
      const p = { x: b.space.x(u, d), z: b.space.z(u, d) }, q = { ...p };
      b.space.resolve(q, 0.3, 0.16);
      expect(Math.hypot(p.x - q.x, p.z - q.z), `stuck at ${u}, ${d}`).toBeLessThan(0.01);
    }
  });
});

describe('broken pixels', () => {
  it('the filter looks at the bits of a number: isnan is left out by some phones', async () => {
    const post = (await import('node:fs')).readFileSync('src/world/post.ts', 'utf8');
    expect(post).not.toMatch(/isnan\(|isinf\(/);
    // the same test, on real numbers
    const bits = (x: number) => (new Uint32Array(new Float32Array([x]).buffer)[0] & 0x7f800000) === 0x7f800000;
    expect([NaN, Infinity, -Infinity].every(bits)).toBe(true);
    expect([0, -0, 1e-40, 1, -5, 65504, 3e38].some(bits)).toBe(false);
  });
  it('surfaces never divide by the length of nothing', async () => {
    const kit = (await import('node:fs')).readFileSync('src/world/interiorKit.ts', 'utf8');
    expect(kit).not.toMatch(/normalize\(vN\)/);
  });
});
