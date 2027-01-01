// Sitting in a vehicle: the passenger, the fixed view through his own eyes, and the mirrors
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { FollowCamera } from '../src/player/camera';
import { MIRROR, Mirrors } from '../src/player/firstPerson';
import { Collision } from '../src/world/collision';
import { Input } from '../src/player/input';
import { Taxi } from '../src/game/taxi';

const rig = () => { const input = new Input(document.createElement('div')), keys = new Set<string>(); input.isDown = (k: string) => keys.has(k); const cam = new FollowCamera(new THREE.PerspectiveCamera(), new Collision()); return { input, keys, cam, at: new THREE.Vector3(0, 0, 0) }; };
const run = (r: ReturnType<typeof rig>, v?: { heading: number; speed: number }, n = 60) => { for (let i = 0; i < n; i++) r.cam.update(0.05, r.input, r.at, v); };
/** which way he looks, as x and z */
const way = (yaw: number) => [-Math.sin(yaw), -Math.cos(yaw)].map((n) => Math.round(n * 10) / 10 + 0);

describe('through his own eyes, in a seat', () => {
  it('looks ahead whatever the mouse does, and turns with the vehicle', () => {
    const r = rig(); r.cam.first = true; r.input.mouseDX = 400; r.input.mouseDY = 200;
    run(r, { heading: 0, speed: 5 }); expect(way(r.cam.yaw)).toEqual([0, 1]); expect(r.cam.pitch).toBeCloseTo(0.06);
    run(r, { heading: Math.PI / 2, speed: 5 }, 1); expect(way(r.cam.yaw)).toEqual([1, 0]);
  });
  it('looks out of the right side on [ and the left on ], and ahead again when let go', () => {
    const r = rig(); r.cam.first = true;
    // (heading +z: his left is +x, his right -x)
    r.keys.add('BracketLeft'); run(r, { heading: 0, speed: 5 }); expect(way(r.cam.yaw)[0]).toBe(-1);
    r.keys.clear(); r.keys.add('BracketRight'); run(r, { heading: 0, speed: 5 }); expect(way(r.cam.yaw)[0]).toBe(1);
    r.keys.clear(); run(r, { heading: 0, speed: 5 }); expect(r.cam.turned).toBe(0);
  });
  it('still looks around freely on foot, and from behind a vehicle', () => {
    const r = rig(); r.input.mouseDX = 50; r.cam.first = true; run(r, undefined, 1); expect(r.cam.yaw).not.toBe(0);
    const q = rig(); q.input.mouseDX = 50; run(q, { heading: Math.PI, speed: 0 }, 1); expect(q.cam.yaw).not.toBe(0);
  });
});

it('keeps the passenger on the bench wherever the tuk-tuk is now', () => {
  const t = Object.create(Taxi.prototype) as Taxi, seatFare = vi.fn();
  Object.assign(t, { state: { kind: 'ride', ped: 7 }, peds: { seatFare } });
  t.seat({ x: 100, z: 50, heading: 0 });
  const [i, x, , z] = seatFare.mock.calls[0]; expect(i).toBe(7); expect(Math.hypot(x - 100, z - 50)).toBeLessThan(0.8); expect(z).toBeLessThan(50);
  t.seat(null); expect(seatFare).toHaveBeenCalledTimes(1);
});

describe('the mirrors', () => {
  const draw = (m: Mirrors, at: THREE.Vector3 | null, n = 4) => {
    const calls: number[] = [], shadow = { autoUpdate: true }, hide = new THREE.Object3D(), scene = new THREE.Scene();
    const r = { capabilities: {}, shadowMap: shadow, getRenderTarget: () => null, setRenderTarget: () => {}, render: (_: unknown, c: THREE.Camera) => { calls.push(c.getWorldDirection(new THREE.Vector3()).z); expect(hide.visible).toBe(false); expect(shadow.autoUpdate).toBe(false); } } as unknown as THREE.WebGLRenderer;
    for (let i = 0; i < n; i++) m.draw(r, scene, new THREE.PerspectiveCamera(68, 2), at, 0, hide);
    expect(hide.visible).toBe(true); expect(shadow.autoUpdate).toBe(true);
    return calls;
  };
  it('look back, every other picture, and cost nothing while they are off', () => {
    const m = new Mirrors(new THREE.Scene(), false);
    expect(draw(m, new THREE.Vector3())).toEqual([]);
    m.on = true; const c = draw(m, new THREE.Vector3()); expect(c.length).toBe(2); expect(c[0]).toBeLessThan(-0.9);
    expect(draw(m, null)).toEqual([]);
  });
  it('show what is on their own side', () => { expect(MIRROR.left[0]).toBe(1); expect(MIRROR.right[0]).toBe(0); });
});
