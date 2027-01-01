import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { CityData } from '../src/types';
import { carriage, headlight, lettering, shadeShape, sideAt } from '../src/trains/carriage';
import { TRAIN_CAR_LEN, TRAIN_CAR_W, TRAIN_DOORS, vehicleMaterial } from '../src/traffic/models';
import { clearTracks } from '../src/world/streetTrees';
import { apart, buildTracks, layTrack, RAIL_TOP } from '../src/world/tracks';

const finite = (g: THREE.BufferGeometry) => { for (const k of Object.keys(g.attributes)) for (const v of g.attributes[k].array) if (!Number.isFinite(v)) return k; return ''; };
const city = (o: Partial<CityData>) => ({ roads: [], rails: [], buildings: [], areas: [], trees: [], ...o }) as unknown as CityData;

describe('the railway track', () => {
  const street = (x: number) => x > 96 && x < 104;
  it('lies in the street where one crosses it, and only there', () => {
    const at = layTrack([0, 0, 200, 0], street), sunk = at.filter((q) => q.sunk > 0);
    for (const q of at) if (q.x > 97 && q.x < 103) expect(q.sunk).toBe(1);
    expect(sunk.length).toBeGreaterThanOrEqual(2);
    for (const q of sunk) { expect(q.x).toBeGreaterThan(90); expect(q.x).toBeLessThan(110); }
    expect(at[0].sunk).toBe(0);
  });
  it('bends without gaps, and points on top of each other do no harm', () => {
    for (const q of layTrack([0, 0, 50, 0, 50, 0, 80, 30, 80.001, 30, 80, 90], () => false)) {
      for (const v of Object.values(q)) expect(Number.isFinite(v)).toBe(true);
      expect(Math.hypot(q.nx, q.nz)).toBeGreaterThan(0.95);
      expect(Math.hypot(q.nx, q.nz)).toBeLessThan(2.05);
    }
    expect(layTrack([5, 5, 5, 5], () => false)).toEqual([]);
  });
  it('is not drawn twice where the map has the trains’ line again, but a branch is kept whole', () => {
    expect(apart([0, 1, 400, 1], [[0, 0, 400, 0]])).toEqual([]);
    expect(apart([0, 4.5, 400, 4.5], [[0, 0, 400, 0]])).toHaveLength(1);
    expect(apart([0, 0, 200, 40], [[0, 0, 400, 0]])).toEqual([[0, 0, 200, 40]]);
  });
  it('has sound shapes, with the rails at their height', () => {
    const t = buildTracks(city({ rails: [[0, 0, 200, 0, 260, 60]], trains: { routes: [[0, 50, 200, 50]], stations: [] } as never, roads: [{ p: [100, -40, 100, 90], w: 8, t: 3 } as never] }));
    for (const mb of [t.bed, t.top, t.sides]) for (const g of mb.tiles(600).map((q) => ('geo' in (q as object) ? (q as unknown as { geo: THREE.BufferGeometry }).geo : (q as unknown as THREE.BufferGeometry)))) {
      expect(finite(g)).toBe('');
      g.computeBoundingBox();
      expect(g.boundingBox!.max.y).toBeLessThanOrEqual(RAIL_TOP + 1e-4);
    }
  });
  it('has no tree standing in it', () => {
    const c = city({ rails: [[0, 0, 100, 0]], trees: [50, 1, 1, 1, 50, 9, 0, 0.8] as never });
    expect(clearTracks(c)).toBe(1);
    expect([...c.trees]).toEqual([50, 9, 0, 0.8]);
  });
});

describe('the carriages', () => {
  const cars = { front: carriage('front', 1), mid: carriage('mid', 2), rear: carriage('rear', 4) };
  for (const [name, car] of Object.entries(cars)) it(`${name}: sound, of the right size, and not too heavy`, () => {
    let n = 0;
    for (const g of [car.body, car.inside, car.people]) {
      expect(finite(g)).toBe('');
      for (const a of ['position', 'normal', 'color', 'aGlow', 'aSurf']) expect(g.getAttribute(a), a).toBeTruthy();
      n += g.getAttribute('position').count / 3;
    }
    expect(n).toBeLessThan(36000);
    const b = new THREE.Box3().setFromBufferAttribute(car.body.getAttribute('position') as THREE.BufferAttribute);
    expect(b.max.x).toBeLessThan(TRAIN_CAR_W / 2 + 0.12);
    expect(b.min.y).toBeGreaterThan(-0.05);
    expect(b.max.z).toBeLessThan(TRAIN_CAR_LEN / 2 + 0.75);
    expect(car.body.getAttribute('aWheel')).toBeTruthy();
  });
  it('have nothing standing in the doorways', () => {
    for (const car of Object.values(cars)) for (const g of [car.body, car.inside]) {
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
      for (const z of TRAIN_DOORS) for (const s of [1, -1]) for (const y of [1.3, 1.9, 2.6]) expect(new THREE.Raycaster(new THREE.Vector3(s * 3, y, z), new THREE.Vector3(-s, 0, 0), 0, 2.2).intersectObject(m)).toHaveLength(0);
    }
  });
  it('shine white in front and red behind', () => {
    const lit = (g: THREE.BufferGeometry, k: number) => [...g.getAttribute('aGlow').array].filter((v) => v === k).length;
    expect(lit(cars.front.body, 1)).toBeGreaterThan(0); expect(lit(cars.front.body, 2)).toBe(0);
    expect(lit(cars.rear.body, 2)).toBeGreaterThan(0); expect(lit(cars.rear.body, 1)).toBe(0);
  });
  it('throw the shadow of a shape inside them', () => {
    for (const cab of [true, false]) { const g = shadeShape(cab), p = g.getAttribute('position'); expect(finite(g)).toBe(''); for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.95 && p.getY(i) < 3.4) expect(Math.abs(p.getX(i))).toBeLessThan(sideAt(p.getY(i))); }
  });
  it('have wheels that the shader can turn, and lamps and letters', () => {
    expect(vehicleMaterial().userData.roll.value).toHaveProperty('x');
    expect(finite(headlight().geometry)).toBe('');
    expect(lettering).toBeTypeOf('function');
  });
});
