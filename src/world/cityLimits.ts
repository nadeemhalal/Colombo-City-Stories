import * as THREE from 'three';
import { dropAfterUpload } from './geom';
import { deckHeight } from './decks';
import { partKit, vehicleMaterial } from '../traffic/models';
import { beyond, type RoadGraph } from '../traffic/roadGraph';
import type { CityData } from '../types';
import { isLand, type LandMask } from './landmask';
import type { Collision } from './collision';
import { NORTH, approach, inNorth, onAirport } from './airportSite';
import { EDGE, inOutline } from './outline';
import { PHONE } from '../ui/device';
import { RoadIndex } from './roads';

// Where the roads leave the map: a barrier right across, and a board that says so.

const { box, limb, merge } = partKit;

/** trees past the limits, so that the city doesn't end in an empty plain: a belt right at the border, then thickets out to the edge drawn in outline.ts and beyond it. Call before the trees are planted */
export function plantLimits(city: CityData, mask: LandMask) {
  const B = city.bounds, roads = new RoadIndex(city.roads, (r) => !r.up);
  let n = 7;
  const r = () => (n = (n * 16807) % 2147483647) / 2147483647;
  // no trees between the rails
  const tracks = new Set<string>(), cell = (x: number, z: number) => `${Math.round(x / 8)},${Math.round(z / 8)}`;
  for (const p of city.rails) for (let i = 0; i + 3 < p.length; i += 2) {
    const L = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]);
    for (let s = 0; s <= L; s += 5) { const x = p[i] + ((p[i + 2] - p[i]) * s) / (L || 1), z = p[i + 1] + ((p[i + 3] - p[i + 1]) * s) / (L || 1); for (const o of [-5, 5]) { tracks.add(cell(x + o, z)); tracks.add(cell(x, z + o)); } }
  }
  const plant = (x: number, z: number) => {
    // open towards the airports, and under the ways in to their runways
    if (inNorth(x, z) || onAirport(x, z, 20) || approach(x, z) || Math.hypot(x - 3470, z + 5960) < 22) return;
    if (isLand(mask, x, z) && !roads.on(x, z, 2) && !tracks.has(cell(x, z))) city.trees.push(x, z, r() < 0.2 ? 0 : 1, 0.85 + 0.55 * r());
  };
  // where the thickets are
  const thick = (x: number, z: number) => Math.sin(x / 47 + Math.sin(z / 71) * 1.6) + Math.sin(z / 39 + Math.sin(x / 58) * 1.4) > 0.25;
  const belt = (x0: number, z0: number, x1: number, z1: number, ox: number, oz: number, wave = 0) => {
    const L = Math.hypot(x1 - x0, z1 - z0);
    for (const [out, gap] of [[7, 9], [20, 8], [38, 9]]) for (let s = 0; s < L; s += gap * (0.6 + 0.8 * r())) {
      const o = out * (1 + wave * (1 + Math.sin(s / 61) + 0.7 * Math.sin(s / 23 + 1))) + r() * 9;
      plant(x0 + ((x1 - x0) * s) / L + ox * o, z0 + ((z1 - z0) * s) / L + oz * o);
    }
  };
  belt(NORTH.minX, B.minZ, NORTH.minX, -5960, -1, 0); belt(3560, -5960, 3560, NORTH.minZ + 300, -1, 0); belt(NORTH.maxX, NORTH.minZ + 300, NORTH.maxX, B.minZ, 1, 0, 0.6);
  belt(B.maxX, B.minZ, B.maxX, B.maxZ, 1, 0, 0.8); belt(B.minX, B.minZ, NORTH.minX, B.minZ, 0, -1); belt(B.minX, B.maxZ, B.maxX, B.maxZ, 0, 1, 0.8);
  // between the border and the edge
  const inner = (x: number, z: number) => x < B.maxX + 45 && z < B.maxZ + 45 && (z > B.minZ || x > NORTH.minX) && x < NORTH.maxX + 45;
  const gap = PHONE ? 26 : 19;
  for (let z = NORTH.minZ; z < B.maxZ + 300; z += gap) for (let x = z > B.maxZ ? 1900 : B.maxX + 45; x < 6200; x += gap) {
    const px = x + r() * gap, pz = z + r() * gap;
    if (thick(px, pz) && !inner(px, pz) && inOutline(px, pz)) plant(px, pz);
  }
  // along the edge itself, and the woods beyond
  for (let i = 0; i + 3 < EDGE.length; i += 2) {
    const dx = EDGE[i + 2] - EDGE[i], dz = EDGE[i + 3] - EDGE[i + 1], L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L;
    for (let s = 0; s < L; s += gap) {
      const put = (o: number) => { const u = s + r() * gap; plant(EDGE[i] + ux * u + uz * o, EDGE[i + 1] + uz * u - ux * o); };
      put(r() * 8); put(10 + r() * 14);
      for (let o = 30; o < 280; o += gap * 1.2) if (thick(EDGE[i] + ux * s + uz * o, EDGE[i + 1] + uz * s - ux * o)) put(o + r() * gap);
    }
  }
}

export class CityLimits {
  group = new THREE.Group();
  /** the middle of each barrier */
  posts: { x: number; z: number }[] = [];
  private told = 0;

  constructor(bounds: CityData['bounds'], graph: RoadGraph, collision: Collision) {
    this.group.name = 'city-limits';
    const parts = new Map<number, THREE.BufferGeometry[]>(), at: THREE.Matrix4[] = [];
    graph.edges.forEach((e, id) => {
      const a = graph.nodes[e.a], b = graph.nodes[e.b], ia = !beyond(bounds, a.x, a.z), ib = !beyond(bounds, b.x, b.z);
      if (!graph.shut[id] || ia === ib) return;
      // where the road crosses the line, by halving
      let lo = 0, hi = e.len;
      for (let k = 0; k < 20; k++) { const m = (lo + hi) / 2; if (!beyond(bounds, a.x + e.dx * m, a.z + e.dz * m) === ia) lo = m; else hi = m; }
      // (dx, dz) leads out of the city
      const s = ia ? 1 : -1, dx = e.dx * s, dz = e.dz * s, x = a.x + e.dx * lo, z = a.z + e.dz * lo;
      if (this.posts.some((q) => Math.hypot(q.x - x, q.z - z) < 5)) return;
      const y = e.up ? deckHeight(e.up, e.s0 + lo) : 0;
      this.posts.push({ x, z });
      // local z looks back into the city
      const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-dx, -dz)), new THREE.Vector3(1, 1, 1));
      const half = e.w / 2 + 1.4, bits: THREE.BufferGeometry[] = [], c = Math.max(3, Math.round((half * 2) / 0.9)), w = (half * 2) / c;
      for (let i = 0; i < c; i++) for (const h of [0.95, 0.5]) bits.push(box(w, 0.26, 0.09, -half + w * (i + 0.5), h, 0, (i + (h > 0.7 ? 0 : 1)) % 2 ? 0xc8102e : 0xf2f2ee));
      const legs = Math.max(2, Math.round((half * 2) / 2.6));
      for (let i = 0; i <= legs; i++) { const u = -half + 0.1 + ((half * 2 - 0.2) * i) / legs; bits.push(box(0.1, 1.1, 0.1, u, 0.55, -0.08, 0x5b5f63), box(0.5, 0.22, 0.9, u, 0.11, 0, 0xb9b3a7)); }
      for (const u of [1.7, -1.7]) bits.push(limb([u, 0, -0.5], [u, 3.7, -0.5], 0.07, 0x5b5f63));
      const key = Math.floor(x / 500) * 1000 + Math.floor(z / 500);
      if (!parts.has(key)) parts.set(key, []);
      for (const g of bits) parts.get(key)!.push(g.applyMatrix4(m));
      at.push(m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 2.7, -0.4)));
      const r = (u: number, v: number) => { const q = new THREE.Vector3(u, 0, v).applyMatrix4(m); return [q.x, q.z]; };
      collision.addPolygon([...r(-half, -0.3), ...r(half, -0.3), ...r(half, 0.3), ...r(-half, 0.3)], undefined, y + 3.6, y);
    });
    if (!at.length) return;
    // by the piece of the map they are in, so that the far ones aren't drawn
    const mat = vehicleMaterial();
    for (const l of parts.values()) {
      const body = new THREE.Mesh(merge(l), mat);
      body.geometry.computeBoundingSphere();
      dropAfterUpload(body.geometry);
      body.castShadow = body.receiveShadow = true;
      this.group.add(body);
    }
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 256;
    const g = cv.getContext('2d')!;
    g.fillStyle = '#9c1420'; g.fillRect(0, 0, 512, 256);
    g.strokeStyle = '#fff'; g.lineWidth = 10; g.strokeRect(12, 12, 488, 232);
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 82px sans-serif'; g.fillText('NO ACCESS', 256, 92);
    g.font = 'bold 50px sans-serif'; g.fillStyle = '#ffd84a'; g.fillText('Coming soon', 256, 178);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    // lit a little by itself, to be read at night
    const face = new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.35, roughness: 0.6 });
    const boards = new THREE.InstancedMesh(new THREE.BoxGeometry(4, 2, 0.08), face, at.length);
    at.forEach((q, i) => boards.setMatrixAt(i, q));
    boards.computeBoundingSphere();
    boards.castShadow = true;
    this.group.add(boards);
  }

  /** words to say when the player comes up to one, now and then */
  update(dt: number, x: number, z: number): string {
    this.told -= dt;
    if (this.told > 0 || !this.posts.some((q) => Math.abs(q.x - x) < 14 && Math.abs(q.z - z) < 14)) return '';
    this.told = 25;
    return 'No access. The rest of Sri Lanka is coming soon.';
  }
}
