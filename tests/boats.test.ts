import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Boat, type BoatKind } from '../src/player/boat';
import { packed } from '../src/world/geom';
import * as now from '../src/player/boatModels';

const pen: unknown = new Proxy(() => pen, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : pen), set: () => true, apply: () => pen });
HTMLCanvasElement.prototype.getContext = (() => pen) as never;
type Models = Pick<typeof now, 'speedBoat' | 'fishingBoat' | 'sailBoat' | 'motorYacht' | 'cargoShip'>;
const all = (m: Models) => ({ speed: m.speedBoat(0xb3261e, 0xf2b33d), fishing: m.fishingBoat(0x2a7fc0, 0xf0d040), sail: m.sailBoat(0xf4f4f1, 0x1d5fa8), yacht: m.motorYacht(0xf6f6f4, 0x1b2f4a), ship: m.cargoShip(0x1f4f7a, 3) });
const parts = (o: THREE.Object3D) => { const l: THREE.Mesh[] = []; o.traverse((q) => { if ((q as THREE.Mesh).isMesh) l.push(q as THREE.Mesh); }); return l; };
const weigh = (o: THREE.Object3D) => { let bytes = 0, tris = 0; for (const { geometry: g } of parts(o)) { for (const a of [...Object.values(g.attributes), g.index]) if (a) bytes += (a as THREE.BufferAttribute).array.byteLength; tris += (g.index ? g.index.count : g.getAttribute('position').count) / 3; } return { bytes, tris }; };

const boat = (k: string) => new Boat(k as BoatKind, 0, 0, 0, 0xf4f4f1, 3);

describe('the boats', () => {
  const made = all(now);
  for (const [kind, f] of Object.entries(made)) it(`${kind}: every corner is a number, it floats where it should, and it is light enough for a phone`, () => {
    for (const { geometry: g } of parts(f.group)) for (const k of ['position', 'normal']) { const a = g.getAttribute(k); for (let i = 0; i < a.count; i++) if (!Number.isFinite(a.getX(i) + a.getY(i) + a.getZ(i))) throw new Error(`${kind}: ${k} ${i}`); }
    const box = new THREE.Box3().setFromObject(f.group), b = boat(kind), w = weigh(f.group);
    expect(box.min.y).toBeLessThan(-0.1);
    expect(box.max.z).toBeGreaterThan(b.spec.half * 0.9); expect(box.max.z).toBeLessThan(b.spec.half * 1.25); expect(box.min.z).toBeLessThan(-b.spec.half * 0.9);
    expect(box.max.x).toBeGreaterThan(b.spec.beam * 0.8); expect(box.max.x).toBeLessThan(b.spec.beam * 1.25);
    expect(w.tris).toBeLessThan(27000); expect(w.bytes).toBeLessThan(1.1e6);
  });
  for (const [kind, f] of Object.entries(made)) it(`${kind}: nothing stands where he stands at the helm`, () => {
    const b = boat(kind), [x, y, z] = b.spec.helm, g = new THREE.Group(); g.add(f.group); f.group.position.set(0, 0, 0); f.group.rotation.set(0, 0, 0); g.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    for (const m of parts(f.group)) { const a = m.geometry.getAttribute('position'); for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a as THREE.BufferAttribute, i).applyMatrix4(m.matrixWorld); if (Math.hypot(v.x - x, v.z - z) < 0.16 && v.y > y + 0.35 && v.y < y + 1.75) throw new Error(`${kind}: ${v.toArray().map((q) => q.toFixed(2))}`); } }
  });
  it('packing a shape keeps every triangle', () => {
    const g = new THREE.TorusGeometry(1, 0.3, 8, 20).toNonIndexed(), n = g.getAttribute('position').count; g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(0.5), 3));
    const q = packed(g), a = g.getAttribute('position'), b = q.getAttribute('position');
    expect(q.index!.count).toBe(n); expect(b.count).toBeLessThan(n / 2);
    for (let i = 0; i < n; i++) { const j = q.index!.getX(i); expect(b.getX(j)).toBeCloseTo(a.getX(i), 3); expect(b.getY(j)).toBeCloseTo(a.getY(i), 3); expect(b.getZ(j)).toBeCloseTo(a.getZ(i), 3); }
  });
});
