import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { CityData, Road } from '../types';
import type { Collision } from './collision';
import { type DeckLine, type Decks, deckHeight } from './decks';
import { MeshBuilder } from './geom';
import { addLampLight } from './lamplight';
import { isLand, type LandMask } from './landmask';
import { RoadIndex } from './roads';

// Port City's waterfront: the white footbridge over the mouth of the canal, whose curved deck hangs by cables from
// one great leaning arch, and the walks on both sides with their steel railings, lit from below the handrail.
// Built from a photograph taken at night; the plan is the map's.

type V3 = [number, number, number];
/** the arch: height of the crown, how far it leans away from the deck, and how far along the cables slant */
const CROWN = 35, LEAN = 7, SLANT = 0.13, CABLES = 24;
const STEEL = new THREE.Color(0xb9bdc0), RAIL = new THREE.Color(0xd2d5d6), PAVING = new THREE.Color(0x8f887c), EDGE = new THREE.Color(0xe9e8e3), UNDER = new THREE.Color(0x9a9a96);

export interface PortCity { group: THREE.Group; lights: { x: number; z: number; y?: number }[]; update(night: number): void }

function quad(mb: MeshBuilder, a: V3, b: V3, c: V3, d: V3, nx: number, ny: number, nz: number, col?: THREE.Color) {
  const v = [a, b, c, d].map((p) => mb.vert(p[0], p[1], p[2], nx, ny, nz, col));
  mb.triFacing(v[0], v[1], v[2], nx, ny, nz);
  mb.triFacing(v[0], v[2], v[3], nx, ny, nz);
}

/** from far off thin things stay about a pixel wide, so that they don't break up into dots */
function neverThin(m: THREE.MeshStandardMaterial, r: number) {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed += normalize(normal) * max(0.0, length((modelViewMatrix * vec4(position, 1.0)).xyz) * 0.0008 - ${r.toFixed(3)});`);
  };
  m.customProgramCacheKey = () => `thin-${r}`;
  return m;
}

export function buildPortCity(city: CityData, bridge: Road | null, decks: Decks, collision: Collision, mask: LandMask): PortCity {
  const group = new THREE.Group(), lights: PortCity['lights'] = [];
  group.name = 'port-city';
  const steel = new MeshBuilder(true), glow = new MeshBuilder();

  /** posts that lean out over the water, four bars and a handrail with a strip of light under it */
  const railing = (pts: V3[], out: { x: number; z: number }[]) => {
    const H = 1.12, lean = 0.2, at = (i: number, k: number, u = 0): V3 => [pts[i][0] + out[i].x * (lean * k * k + u), pts[i][1] + H * k, pts[i][2] + out[i].z * (lean * k * k + u)];
    for (let i = 0; i < pts.length; i++) {
      const o = out[i], ax = -o.z * 0.035, az = o.x * 0.035;
      for (const [k0, k1] of [[0, 0.5], [0.5, 1]]) for (const s of [1, -1]) {
        const a = at(i, k0, -0.05), b = at(i, k1, -0.05), c = at(i, k1, 0.06), d = at(i, k0, 0.09);
        const f = (p: V3): V3 => [p[0] + ax * s, p[1], p[2] + az * s];
        quad(steel, f(a), f(b), f(c), f(d), (ax * s) / 0.035, 0, (az * s) / 0.035, STEEL);
        if (s > 0) { const g = (p: V3): V3 => [p[0] - ax, p[1], p[2] - az]; quad(steel, f(a), f(b), g(b), g(a), -o.x, 0, -o.z, STEEL); }
      }
      if (i + 1 === pts.length) break;
      const j = i + 1;
      for (const k of [0.2, 0.42, 0.64, 0.84]) {
        const a = at(i, k), b = at(j, k), up = (p: V3): V3 => [p[0], p[1] + 0.035, p[2]];
        for (const s of [1, -1]) quad(steel, a, b, up(b), up(a), o.x * s, 0, o.z * s, RAIL);
      }
      const a = at(i, 1, -0.06), b = at(j, 1, -0.06), c = at(j, 1, 0.06), d = at(i, 1, 0.06), low = (p: V3): V3 => [p[0], p[1] - 0.05, p[2]];
      quad(steel, a, b, c, d, 0, 1, 0, RAIL);
      quad(steel, d, c, low(c), low(d), o.x, 0, o.z, RAIL);
      quad(glow, a, b, low(b), low(a), -o.x, 0, -o.z);
      quad(glow, low(a), low(b), low(c), low(d), 0, -1, 0);
    }
  };

  // ---------------------------------------------------------------- the walks along the water
  const paths = city.roads.filter((r) => r.t === 7 && r.w === 5 && !r.up);
  const wet = (x: number, z: number) => !isLand(mask, x, z);
  for (const r of paths) {
    // (only those that come near it: this is asked for every path)
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < r.p.length; i += 2) { x0 = Math.min(x0, r.p[i]); x1 = Math.max(x1, r.p[i]); z0 = Math.min(z0, r.p[i + 1]); z1 = Math.max(z1, r.p[i + 1]); }
    const others = new RoadIndex(city.roads.filter((q) => {
      if (q === r || (q.n === r.n && q.w === r.w)) return false;
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (let i = 0; i < q.p.length; i += 2) { a0 = Math.min(a0, q.p[i]); a1 = Math.max(a1, q.p[i]); b0 = Math.min(b0, q.p[i + 1]); b1 = Math.max(b1, q.p[i + 1]); }
      return a0 < x1 + 30 && a1 > x0 - 30 && b0 < z1 + 30 && b1 > z0 - 30;
    }), () => true);
    for (const side of [1, -1]) {
      let pts: V3[] = [], out: { x: number; z: number }[] = [], lamp = 6;
      const end = () => {
        if (pts.length > 2) {
          railing(pts, out);
          for (let i = 0; i + 1 < pts.length; i += 4) {
            const j = Math.min(pts.length - 1, i + 4), a = pts[i], b = pts[j], o = out[i];
            collision.addPolygon([a[0], a[2], b[0], b[2], b[0] + o.x * 0.12, b[2] + o.z * 0.12, a[0] + o.x * 0.12, a[2] + o.z * 0.12], undefined, 1.1);
          }
        }
        pts = []; out = [];
      };
      for (let i = 0; i + 3 < r.p.length; i += 2) {
        const ax = r.p[i], az = r.p[i + 1], dx = r.p[i + 2] - ax, dz = r.p[i + 3] - az, len = Math.hypot(dx, dz), n = Math.max(1, Math.round(len / 2.4));
        if (len < 0.5) continue;
        const o = { x: (dz / len) * side, z: (-dx / len) * side };
        for (let k = 0; k < n; k++) {
          const x = ax + (dx * k) / n, z = az + (dz * k) / n, px = x + o.x * 2.7, pz = z + o.z * 2.7;
          // only where the sea or the canal is a few steps away, and never across another path
          const by = [5, 8, 11].some((d) => wet(x + o.x * d, z + o.z * d)) && !wet(px, pz) && !others.on(px, pz, 0.4);
          if (!by) { end(); continue; }
          // a sharp corner starts a new piece
          const q = out[out.length - 1];
          if (q && q.x * o.x + q.z * o.z < 0.7) end();
          pts.push([px, 0.04, pz]); out.push(o);
          if ((lamp += len / n) >= 13) { lamp = 0; lights.push({ x: x + o.x * 1.2, z: z + o.z * 1.2 }); }
        }
      }
      end();
    }
  }

  // ---------------------------------------------------------------- the footbridge
  const arch: THREE.BufferGeometry[] = [], cables: THREE.BufferGeometry[] = [], beads: THREE.BufferGeometry[] = [];
  const deck = new MeshBuilder(true);
  if (bridge?.up) {
    const p = bridge.p, n = p.length / 2, H = bridge.w / 2 + 0.3;
    const l: DeckLine = { road: bridge, half: H, x: p.filter((_, i) => !(i % 2)), z: p.filter((_, i) => i % 2), y: bridge.up.y, s: bridge.up.s };
    decks.add(l);
    const total = l.s[n - 1], side = l.x.map((_, i) => {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = l.x[b] - l.x[a], dz = l.z[b] - l.z[a], d = Math.hypot(dx, dz);
      return { x: dz / d, z: -dx / d };
    });
    // the chord runs from foot to foot; the deck bows out to one side of it and the arch stands on the other
    const cx = l.x[n - 1] - l.x[0], cz = l.z[n - 1] - l.z[0], span = Math.hypot(cx, cz), ux = cx / span, uz = cz / span, mid = n >> 1;
    const bow = Math.sign((l.x[mid] - l.x[0]) * uz - (l.z[mid] - l.z[0]) * ux), nx = -uz * bow, nz = ux * bow;
    const inner = Math.sign(side[mid].x * nx + side[mid].z * nz);
    const P = (i: number, u: number, y: number): V3 => [l.x[i] + side[i].x * u, l.y[i] + y, l.z[i] + side[i].z * u];
    for (let i = 0; i + 1 < n; i++) {
      const j = i + 1;
      quad(deck, P(i, -H, 0.03), P(i, H, 0.03), P(j, H, 0.03), P(j, -H, 0.03), 0, 1, 0, PAVING);
      quad(deck, P(i, -H * 0.5, -0.75), P(i, H * 0.5, -0.75), P(j, H * 0.5, -0.75), P(j, -H * 0.5, -0.75), 0, -1, 0, UNDER);
      for (const k of [1, -1]) {
        quad(deck, P(i, H * k, 0.1), P(j, H * k, 0.1), P(j, H * k, -0.3), P(i, H * k, -0.3), side[i].x * k, 0, side[i].z * k, EDGE);
        quad(deck, P(i, H * k, -0.3), P(j, H * k, -0.3), P(j, H * k * 0.5, -0.75), P(i, H * k * 0.5, -0.75), side[i].x * k * 0.4, -0.9, side[i].z * k * 0.4, UNDER);
        // light along the edge, seen from the water
        quad(glow, P(i, (H + 0.02) * k, -0.02), P(j, (H + 0.02) * k, -0.02), P(j, (H + 0.02) * k, -0.1), P(i, (H + 0.02) * k, -0.1), side[i].x * k, 0, side[i].z * k);
      }
      if (i % 9 === 4) lights.push({ x: l.x[i], z: l.z[i], y: l.y[i] });
    }
    for (const k of [1, -1]) railing(l.x.map((_, i) => P(i, (H - 0.28) * k, 0.03)), side.map((s) => ({ x: s.x * k, z: s.z * k })));

    /** the middle line of the arch, u from -1 at one foot to 1 at the other */
    const mx = (l.x[0] + l.x[n - 1]) / 2, mz = (l.z[0] + l.z[n - 1]) / 2, reach = span / 2 + 1.5;
    const spine = (u: number) => {
      const h = 1 - Math.abs(u) ** 2.15;
      return new THREE.Vector3(mx + ux * reach * u + nx * (5 + LEAN * h), -1.6 + (CROWN + 1.6) * h, mz + uz * reach * u + nz * (5 + LEAN * h));
    };
    // broad at the feet, slender at the crown: an oval tube
    const N = 72, M = 14, pos: number[] = [], idx: number[] = [], out = new THREE.Vector3(nx, -0.2, nz).normalize();
    for (let i = 0; i <= N; i++) {
      const u = -1 + (2 * i) / N, c = spine(u), t = spine(Math.min(1, u + 0.01)).sub(spine(Math.max(-1, u - 0.01))).normalize();
      const a = out.clone().addScaledVector(t, -out.dot(t)).normalize(), b = t.clone().cross(a), w = 0.8 + 1.3 * u ** 4, d = 0.95 + 1.1 * u ** 4;
      for (let k = 0; k < M; k++) {
        const f = (k / M) * Math.PI * 2, v = c.clone().addScaledVector(a, Math.cos(f) * w).addScaledVector(b, Math.sin(f) * d);
        pos.push(v.x, v.y, v.z);
        if (i < N) { const q = i * M + k, r = i * M + ((k + 1) % M); idx.push(q, r, q + M, r, r + M, q + M); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    arch.push(g);
    for (const u of [-1, 1]) {
      const c = spine(u);
      const foot = new THREE.CylinderGeometry(3, 3.4, 3, 20).translate(c.x, -0.9, c.z);
      foot.deleteAttribute('uv');
      addPlain(deck, foot, UNDER);
      collision.addCircle(c.x, c.z, 3, 40);
    }
    // cables slant along the bridge, from the arch to the near edge of the deck, with a string of small lights on each
    const Y = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();
    for (let i = 0; i < CABLES; i++) {
      const f = i / (CABLES - 1), u = -0.74 + 1.36 * f, a = spine(u), s = total * Math.min(0.965, (u + 1) / 2 + SLANT * (1 - 0.6 * f));
      let k = 0;
      while (k + 2 < n && l.s[k + 1] < s) k++;
      const v = (s - l.s[k]) / (l.s[k + 1] - l.s[k]), e = (H - 0.05) * inner;
      const b = new THREE.Vector3(l.x[k] + (l.x[k + 1] - l.x[k]) * v + side[k].x * e, deckHeight(l, s), l.z[k] + (l.z[k + 1] - l.z[k]) * v + side[k].z * e);
      const d = b.clone().sub(a), len = d.length();
      q.setFromUnitVectors(Y, d.clone().normalize());
      cables.push(new THREE.CylinderGeometry(0.05, 0.05, len, 6, 1, true).applyQuaternion(q).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2));
      for (let m = 3; m < len - 1; m += 2.6) { const c = a.clone().addScaledVector(d, m / len); beads.push(new THREE.OctahedronGeometry(0.11, 0).translate(c.x, c.y, c.z)); }
    }
    city.landmarks.push({ id: 'portbridge', n: 'Friendship Bridge', info: 'Port City’s footbridge over the mouth of the canal. Its curved deck hangs from one white arch, lit up at night.', x: l.x[mid], z: l.z[mid], osm: true });
  }

  // ---------------------------------------------------------------- materials
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, name: string, cast: boolean) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.castShadow = cast; mesh.receiveShadow = true; mesh.name = name;
    group.add(mesh);
  };
  const metal = addLampLight(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.25, side: THREE.DoubleSide }));
  const strip = new THREE.MeshStandardMaterial({ color: 0xcfc8b8, roughness: 0.6, emissive: 0xffb45e, emissiveIntensity: 0 });
  if (steel.count) for (const g of steel.tiles(250)) add(g, metal, 'port-railing', false);
  if (glow.count) for (const g of glow.tiles(400)) add(g, strip, 'port-railing-light', false);
  const uNight = { value: 0 };
  const wire = neverThin(new THREE.MeshStandardMaterial({ color: 0xe6e8e8, roughness: 0.5, emissive: 0xfff0d4, emissiveIntensity: 0 }), 0.05);
  const lit = neverThin(new THREE.MeshStandardMaterial({ color: 0xf2f2f2, emissive: 0xfff2d8, emissiveIntensity: 0 }), 0.11);
  if (arch.length) {
    add(deck.build(), addLampLight(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), 0.45), 'port-bridge-deck', true);
    const white = new THREE.MeshStandardMaterial({ color: 0xf3f3ef, roughness: 0.55 });
    // floodlit from the deck and the feet
    white.onBeforeCompile = (sh) => {
      sh.uniforms.uNight = uNight;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vUp;').replace('#include <begin_vertex>', `#include <begin_vertex>
        vUp = position.y;
        // seen across the water from Galle Face it is still there
        transformed += normalize(normal) * max(0.0, length((modelViewMatrix * vec4(position, 1.0)).xyz) * 0.0019 - 0.8);`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vUp; uniform float uNight;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          {
            vec3 wn = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
            totalEmissiveRadiance += vec3(1.0, 0.95, 0.86) * uNight * (0.3 + 0.2 * exp(-max(vUp, 0.0) * 0.08)) * (0.72 - 0.28 * wn.y);
          }`);
    };
    add(mergeGeometries(arch)!, white, 'port-bridge-arch', true);
    add(mergeGeometries(cables)!, wire, 'port-bridge-cables', false);
    add(mergeGeometries(beads)!, lit, 'port-bridge-lights', false);
  }
  return {
    group, lights,
    update(night) {
      const on = THREE.MathUtils.smoothstep(night, 0.35, 0.75);
      uNight.value = on; strip.emissiveIntensity = on * 1.5; lit.emissiveIntensity = on * 2.2; wire.emissiveIntensity = on * 0.28;
    },
  };
}

function addPlain(mb: MeshBuilder, g: THREE.BufferGeometry, col: THREE.Color) {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), base = mb.count, ix = g.index!;
  for (let i = 0; i < p.count; i++) mb.vert(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), col);
  for (let i = 0; i < ix.count; i += 3) mb.tri(base + ix.getX(i), base + ix.getX(i + 1), base + ix.getX(i + 2));
}
