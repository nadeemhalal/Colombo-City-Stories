import * as THREE from 'three';
import type { CityData, Flat } from '../types';
import type { Collision } from './collision';
import { addLampLight } from './lamplight';
import { flatPolygon } from './geom';
import { box, face, frame, solidBuilder } from './towerKit';

/**
 * Roofs with nothing but posts under them: train sheds, station halls over the tracks, market and car park
 * covers. The map gives their outline; the height over tracks is a guess that clears a train.
 */
export function buildOpenRoofs(city: CityData, collision: Collision): THREE.Group {
  const group = new THREE.Group();
  group.name = 'open-roofs';
  const ways: [number, number, number, number, number][] = [];
  const add = (p: Flat, r: number) => { for (let i = 0; i + 3 < p.length; i += 2) ways.push([p[i], p[i + 1], p[i + 2], p[i + 3], r]); };
  const roofs = city.buildings.filter((b) => b.open && b.p.length && !b.model);
  if (!roofs.length) return group;
  for (const r of city.roads) add(r.p, r.w / 2 + 0.5);
  for (const t of [...city.rails, ...(city.trains?.routes ?? [])]) add(t, 2.2);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
  addLampLight(mat);
  const tin = [0x8b8f8c, 0x7c4a3c, 0x6f7f86, 0x94887a], rim = new THREE.Color(), top = new THREE.Color(), post = new THREE.Color(0x4a5055);
  // neighbours share a mesh, so that far ones aren't drawn
  const cells = new Map<string, typeof roofs>();
  for (const b of roofs) { const k = `${Math.floor(b.p[0] / 500)},${Math.floor(b.p[1] / 500)}`, l = cells.get(k); if (l) l.push(b); else cells.set(k, [b]); }
  for (const list of cells.values()) {
    const ox = list[0].p[0], oz = list[0].p[1], mb = solidBuilder(), L = frame(0, 0, 1, 0, 0, 1), rel = (p: Flat) => p.map((v, i) => v - (i % 2 ? oz : ox));
    for (const b of list) {
      const p = b.p, xs = p.filter((_, i) => !(i % 2)), zs = p.filter((_, i) => i % 2), x0 = Math.min(...xs) - 4, x1 = Math.max(...xs) + 4, z0 = Math.min(...zs) - 4, z1 = Math.max(...zs) + 4;
      const near = ways.filter((w) => Math.max(w[0], w[2]) > x0 && Math.min(w[0], w[2]) < x1 && Math.max(w[1], w[3]) > z0 && Math.min(w[1], w[3]) < z1);
      const clear = (x: number, z: number) => near.every(([ax, az, bx, bz, r]) => { const dx = bx - ax, dz = bz - az, u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(ax + dx * u - x, az + dz * u - z) > r; });
      const under = b.h - 0.5, col = tin[Math.abs(Math.round(p[0] * 7 + p[1] * 3)) % tin.length];
      top.setHex(col); rim.setHex(col).multiplyScalar(0.7);
      flatPolygon(mb, rel(p), b.holes?.map(rel), b.h, top);
      flatPolygon(mb, rel(p), b.holes?.map(rel), under, rim);
      for (const r of [rel(p), ...(b.holes ?? []).map(rel)]) for (let i = 0; i < r.length; i += 2) {
        const j = (i + 2) % r.length, ex = r[j] - r[i], ez = r[j + 1] - r[i + 1], len = Math.hypot(ex, ez);
        if (len > 0.01) face(mb, [[r[i], under, r[i + 1]], [r[j], under, r[j + 1]], [r[j], b.h, r[j + 1]], [r[i], b.h, r[i + 1]]], [ez / len, 0, -ex / len], rim);
      }
      collision.addPolygon(p, b.holes, b.h, under);
      for (let i = 0; i < p.length; i += 2) {
        const j = (i + 2) % p.length, ex = p[j] - p[i], ez = p[j + 1] - p[i + 1], len = Math.hypot(ex, ez);
        if (len < 1.5) continue;
        const n = Math.max(1, Math.round(len / 7)), ux = ex / len, uz = ez / len;
        for (let k = 0; k < n; k++) {
          const s = Math.min(len - 0.4, 0.4 + (len * k) / n), x = p[i] + ux * s - uz * 0.4, z = p[i + 1] + uz * s + ux * 0.4;
          if (!clear(x, z)) continue;
          box(mb, L, x - ox - 0.13, x - ox + 0.13, 0, under, z - oz - 0.13, z - oz + 0.13, post, false);
          collision.addCircle(x, z, 0.18, under);
        }
      }
    }
    const m = new THREE.Mesh(mb.build(), mat);
    m.position.set(ox, 0, oz);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  }
  return group;
}
