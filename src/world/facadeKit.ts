import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { addLampLight, wearNoise } from './lamplight';
import { wet } from './weather';
import { PHONE } from '../ui/device';
import type { CityData } from '../types';
import { pettahTrade } from './pettah';
import { FORT, inFort } from './fortStreets';

// Street fronts put together from modelled parts (scripts/blender/facades.py): window bays, balconies,
// cornices, roof clutter and shops with real rooms. Drawn only near the player; further off the wall
// behind them, which is always there, takes over with its painted windows.

/** the streets that have them so far */
const STREETS = new Set(['Galle Road']);
/** how far from the street's edge a building may stand (m) */
const REACH = 16;

const NAMES = ['bay_modern', 'bay_grille', 'bay_fins', 'bay_jali', 'balcony_rail', 'balcony_solid', 'bay_colonial', 'bay_glass', 'bay_side', 'pier',
  'top_modern', 'top_rail', 'top_colonial', 'dish', 'rebar', 'solar', 'tower', 'billboard', 'ac', 'blade', 'washing',
  'shop_grocery', 'shop_clothes', 'shop_pharmacy', 'shop_cafe', 'shop_phones', 'shop_hardware', 'shop_shutter',
  'shop_sarees', 'shop_electric', 'shop_toys', 'shop_gold', 'shop_paper', 'shop_sacks', 'goods_hawker', 'goods_fruit', 'goods_cart', 'goods_stack', 'bay_shophouse', 'top_shophouse',
  'shop_arcade', 'shop_arcbank', 'shop_arcafe', 'base_stone', 'door_grand', 'bay_brick', 'bay_order', 'bay_loggia', 'top_gable', 'turret'] as const;
export type PartName = (typeof NAMES)[number];
const INDEX = new Map(NAMES.map((n, i) => [n as string, i]));
/** the parts from here on are Pettah's and Fort's, in a file of their own that comes after the game has started; what stands there until then */
const LATE = INDEX.get('shop_sarees')!;
const MEANWHILE: Record<string, PartName | null> = { shop_sarees: 'shop_clothes', shop_electric: 'shop_phones', shop_toys: 'shop_clothes', shop_gold: 'shop_pharmacy', shop_paper: 'shop_hardware', shop_sacks: 'shop_grocery', bay_shophouse: 'bay_grille', top_shophouse: 'top_modern',
  shop_arcade: 'shop_clothes', shop_arcbank: 'shop_shutter', shop_arcafe: 'shop_cafe', base_stone: 'bay_colonial', bay_brick: 'bay_colonial', bay_order: 'bay_colonial', bay_loggia: 'bay_colonial' };
/** shops have rooms and are drawn less far; goods stand out on the pavement, as far as those; so are the backs and sides of houses */
const SHOP = NAMES.map((n) => n.startsWith('shop')), CLOSE = NAMES.map((n) => /^(shop|goods|bay_side)/.test(n));

/** which signs on the sheet (scripts/build-signs.ts) suit which shop */
export const TRADES: [PartName, number[]][] = [
  ['shop_grocery', [0, 15, 17, 31, 13]], ['shop_clothes', [6, 11, 18]], ['shop_pharmacy', [1, 14]], ['shop_cafe', [4, 5, 9, 20, 24]],
  ['shop_phones', [7, 21, 12]], ['shop_hardware', [8, 16, 23]], ['shop_shutter', [2, 3, 10, 19, 22, 25, 26, 27, 28, 29, 30]],
];

/** how close parts are drawn (m): walls and roofs, and shops with their rooms */
const FAR = { high: [115, 52], low: PHONE ? [62, 30] : [80, 42] };
/** how much of that is left when the game can't keep up (see Spare in quality.ts) */
const SPARED = [1, 0.76, 0.75];
/** the parts that throw a shadow worth drawing on Low */
const DEEP = /^(balcony|bay_fins|bay_shophouse|bay_loggia|door|turret|top|tower|billboard)/;

/** numbers per placed part: x, y, z, along x, along z, width scale, height scale, part, wall colour, trim colour, lamps */
const N = 11;

/** marks the buildings that stand along one of the streets: 1, or 2 and up in Pettah, by the trade of the street, or FORT */
export function alongStreets(city: CityData): Uint8Array {
  const C = 40, cells = new Map<string, number[]>(), out = new Uint8Array(city.buildings.length);
  for (const r of city.roads) {
    if (!r.n) continue;
    const kind = STREETS.has(r.n) ? 1 : inFort(r.n, r.p[0], r.p[1]) ? FORT : 2 + pettahTrade(r.n, r.p[0], r.p[1]);
    if (kind < 2 && !STREETS.has(r.n)) continue;
    const m = r.w / 2 + REACH;
    for (let k = 0; k + 3 < r.p.length; k += 2) {
      const [ax, az, bx, bz] = [r.p[k], r.p[k + 1], r.p[k + 2], r.p[k + 3]];
      for (let gx = Math.floor((Math.min(ax, bx) - m) / C); gx <= Math.floor((Math.max(ax, bx) + m) / C); gx++)
        for (let gz = Math.floor((Math.min(az, bz) - m) / C); gz <= Math.floor((Math.max(az, bz) + m) / C); gz++) {
          const key = `${gx},${gz}`, c = cells.get(key);
          if (c) c.push(ax, az, bx, bz, m, kind); else cells.set(key, [ax, az, bx, bz, m, kind]);
        }
    }
  }
  city.buildings.forEach((b, i) => {
    let best = 1e9; // (the nearest street's trade)
    for (let k = 0; k < b.p.length; k += 2) {
      const x = b.p[k], z = b.p[k + 1], c = cells.get(`${Math.floor(x / C)},${Math.floor(z / C)}`);
      if (c) for (let s = 0; s < c.length; s += 6) {
        const dx = c[s + 2] - c[s], dz = c[s + 3] - c[s + 1];
        const t = Math.max(0, Math.min(1, ((x - c[s]) * dx + (z - c[s + 1]) * dz) / (dx * dx + dz * dz || 1)));
        const d = Math.hypot(x - c[s] - dx * t, z - c[s + 1] - dz * t) - c[s + 4];
        if (d < 0 && d < best) { best = d; out[i] = c[s + 5]; }
      }
    }
  });
  return out;
}

export class FacadeKit {
  readonly group = new THREE.Group();
  /** where the parts were last laid out from, and how far walls and shops reach; 0 until the parts have loaded. The wall shader reads it. */
  readonly uKit = { value: new THREE.Vector4(1e9, 1e9, 0, 0) };
  private meshes: THREE.InstancedMesh[] = [];
  private mat: THREE.Material | null = null;
  private low = PHONE;
  private spare = 0;
  private at = new THREE.Vector2(1e9, 1e9);

  constructor(private uNight: THREE.IUniform<number>) { this.group.name = 'facade-kit'; }

  /** If the parts can't be loaded the street keeps its painted windows. */
  async load(base: string) {
    try {
      this.meshes = await this.parts(`${base}facades.glb`, NAMES.slice(0, LATE));
      this.setLow(this.low);
    } catch (e) {
      console.warn('Could not load the street fronts', e);
    }
  }
  /** Pettah's and Fort's own parts, once the game is running */
  async loadLate(base: string) {
    if (!this.meshes.length) return;
    try {
      this.meshes.push(...(await this.parts(`${base}oldtown.glb`, NAMES.slice(LATE))));
      this.setLow(this.low);
    } catch (e) {
      console.warn('Could not load the old streets', e);
    }
  }
  private async parts(url: string, names: readonly PartName[]) {
      const gltf = await new GLTFLoader().loadAsync(url);
      const mat = (this.mat ??= this.material());
      return names.map((name) => {
        const src = (gltf.scene.getObjectByName(name) as THREE.Mesh).geometry, g = new THREE.BufferGeometry();
        g.setIndex(src.index);
        g.setAttribute('position', src.getAttribute('position'));
        g.setAttribute('normal', src.getAttribute('normal'));
        g.setAttribute('aCol', src.getAttribute('color'));
        g.setAttribute('aSlot', src.getAttribute('uv'));
        const m = new THREE.InstancedMesh(g, mat, 0);
        m.name = name;
        m.visible = false;
        m.frustumCulled = false; // always around the player
        m.receiveShadow = true;
        m.renderOrder = -1; // before the walls behind them, whose costly shader is then skipped where they cover it
        this.room(m, 32);
        this.group.add(m);
        return m;
      });
  }
  /** Low quality: drawn less far, and only the deepest parts cast shadows */
  setLow(low: boolean) {
    this.low = low;
    this.meshes.forEach((m, i) => (m.castShadow = !SHOP[i] && !/^(bay_side|bay_glass|pier|washing)$/.test(m.name) && (!low || DEEP.test(m.name))));
    this.redo();
  }
  /** 0 all of it, to 2: drawn less far because the game can't keep up */
  setSpare(n: number) { if (n !== this.spare) { this.spare = n; this.redo(); } }
  /** lay the parts out again at the next fill */
  redo() { this.at.set(1e9, 1e9); }

  private room(m: THREE.InstancedMesh, n: number) {
    m.dispose();
    m.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(n * 16), 16);
    for (const [k, size] of [['iWall', 3], ['iTrim', 3], ['iMore', 2]] as const) {
      m.geometry.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(n * size), size));
    }
  }

  fill(x: number, z: number, lists: Iterable<number[]>) {
    if (!this.meshes.length || (this.at.x - x) ** 2 + (this.at.y - z) ** 2 < 16) return;
    this.at.set(x, z);
    const [WALL_FAR, SHOP_FAR] = FAR[this.low ? 'low' : 'high'].map((d) => d * SPARED[this.spare]);
    this.uKit.value.set(x, z, WALL_FAR, SHOP_FAR);
    const near: number[][] = NAMES.map(() => []), all: number[][] = [];
    for (const l of lists) {
      const li = all.push(l) - 1;
      for (let i = 0; i < l.length; i += N) {
        let k = l[i + 7];
        if (k >= this.meshes.length) { const n = MEANWHILE[NAMES[k]]; if (!n) continue; k = INDEX.get(n)!; }
        const far = CLOSE[k] ? SHOP_FAR : WALL_FAR;
        if ((l[i] - x) ** 2 + (l[i + 2] - z) ** 2 < far * far) near[k].push(li, i);
      }
    }
    const c = new THREE.Color();
    this.meshes.forEach((m, k) => {
      const list = near[k], n = list.length / 2;
      m.visible = n > 0;
      m.count = n;
      if (!n) return;
      if (n > m.instanceMatrix.count) this.room(m, Math.ceil(n * 1.4));
      const e = m.instanceMatrix.array as Float32Array, at = m.geometry.attributes;
      const wall = at.iWall as THREE.InstancedBufferAttribute, trim = at.iTrim as THREE.InstancedBufferAttribute, more = at.iMore as THREE.InstancedBufferAttribute;
      for (let j = 0, o = 0; j < n; j++, o += 16) {
        const l = all[list[j * 2]], i = list[j * 2 + 1], tx = l[i + 3], tz = l[i + 4], w = l[i + 5];
        e[o] = -tx * w; e[o + 2] = -tz * w; e[o + 5] = l[i + 6]; e[o + 8] = tz; e[o + 10] = -tx;
        e[o + 1] = e[o + 3] = e[o + 4] = e[o + 6] = e[o + 7] = e[o + 9] = e[o + 11] = 0;
        e[o + 12] = l[i]; e[o + 13] = l[i + 1]; e[o + 14] = l[i + 2]; e[o + 15] = 1;
        c.setHex(l[i + 8]); wall.setXYZ(j, c.r, c.g, c.b);
        c.setHex(l[i + 9]); trim.setXYZ(j, c.r, c.g, c.b);
        more.setXY(j, l[i + 10], SHOP[k] ? 1 : CLOSE[k] ? 0.4 : 0);
      }
      for (const a of [m.instanceMatrix, wall, trim, more]) a.needsUpdate = true;
    });
  }

  private material() {
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.86 });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uKit: this.uKit, uNight: this.uNight, uWet: wet.uWet, uWearN: wearNoise });
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec4 aCol; attribute vec2 aSlot; attribute vec3 iWall, iTrim; attribute vec2 iMore;
          uniform vec4 uKit; varying vec3 vCol; varying vec3 vAt; varying vec3 vN; varying vec3 vFaceAt; varying float vSlot; varying vec2 vMore;`)
        // parts sink back into the wall towards the edge of the range, so they don't pop in
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          {
            float far = iMore.y > 0.2 ? uKit.w : uKit.z, d = distance(uKit.xy, instanceMatrix[3].xz);
            transformed.z *= 1.0 - 0.96 * smoothstep(far - 14.0, far - 3.0, d);
          }
          vCol = aCol.rgb * aCol.rgb; vSlot = aSlot.x; vMore = iMore; vAt = position; vN = normal;
          // (which corner of its face this is, and the number of the packet)
          { float c = mod(aSlot.y, 4.0); vFaceAt = vec3(mod(c, 2.0), step(1.5, c), floor(aSlot.y / 4.0 + 0.01)); }
          if (vSlot > 0.5 && vSlot < 1.5) vCol *= iWall; else if (vSlot > 1.5 && vSlot < 2.5) vCol *= iTrim;`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform float uNight, uWet; uniform sampler2D uWearN; varying vec3 vCol; varying vec3 vAt; varying vec3 vN; varying vec3 vFaceAt; varying float vSlot; varying vec2 vMore; float kGlass; vec3 kLit;
          float k1(float n) { return fract(sin(n * 91.7) * 4375.85); }
          // what the goods are made of: the grain of wood, the weave of sacks, the print on packets. All of it fades before it is finer than a dot
          vec3 stuff(vec3 c, float slot) {
            vec3 an = abs(vN), w = fwidth(vAt);
            vec2 p = an.y > 0.6 ? vAt.xz : an.x > an.z ? vAt.zy : vAt.xy, f = vFaceAt.xy, fw = fwidth(f) + 1e-4;
            float px = max(w.x, max(w.y, w.z)), id = floor(vFaceAt.z + 0.5), near = 1.0 - smoothstep(0.004, 0.014, px);
            float broad = texture2D(uWearN, p / 1.9 + id * 0.173).r, fine = texture2D(uWearN, p / 0.37 + id * 0.37).r;
            if (slot < 6.5) return c * (0.9 + 0.2 * broad);
            if (slot < 7.5) { // wood: id says which way the grain runs
              vec2 g = id > 0.5 ? p.yx : p;
              float gr = texture2D(uWearN, g * vec2(0.9, 13.0)).r, th = texture2D(uWearN, g * vec2(2.2, 47.0) + 0.3).r;
              return mix(c, vec3(dot(c, vec3(0.333))) * 1.15, 0.3 * broad) * (0.5 + 0.7 * gr + 0.35 * (th - 0.4) * near);
            }
            if (slot < 8.5) { // cardboard: a strip of tape, stamped lines, scuffed corners
              float side = an.y > 0.6 ? 0.0 : 1.0, k = mod(id, 32.0);
              vec2 e = min(f, 1.0 - f);
              c *= 0.84 + 0.26 * broad + 0.12 * fine;
              c = mix(c, c * 1.25 + 0.02, 0.5 * (1.0 - smoothstep(0.0, 0.03, min(e.x, e.y))) * fine);
              float tape = (1.0 - smoothstep(0.045, 0.045 + fw.x, abs(f.x - 0.5))) * mix(1.0, smoothstep(0.8, 0.8 + fw.y, f.y), side);
              c = mix(c, vec3(0.42, 0.3, 0.17) * (0.8 + 0.4 * fine), 0.6 * tape);
              // (stamped only on the sides)
              float line = floor((f.y - 0.1) / 0.065), txt = step(0.3, k1(floor(f.x * 42.0) + line * 7.0 + k)) * step(0.35, fract((f.y - 0.1) / 0.065));
              float ink = txt * step(0.0, line) * step(line, 2.5) * step(0.52, f.x) * step(f.x, 0.62 + 0.28 * k1(line + k));
              vec2 q = (f - vec2(0.8, 0.68)) / vec2(0.1, 0.17); // this way up
              float arrow = step(abs(abs(q.x) - 0.5), 0.12) * step(-0.9, q.y) * step(q.y, 0.5) + step(abs(abs(q.x) - 0.5), 0.42 * (1.0 - q.y)) * step(0.4, q.y) * step(q.y, 1.0);
              return mix(c, vec3(0.06, 0.05, 0.05), 0.75 * side * max(ink * near, min(arrow, 1.0) * (1.0 - smoothstep(0.1, 0.3, fw.x / 0.1))));
            }
            if (slot < 9.5) { // jute
              vec2 t = p / 0.009;
              float weave = 0.5 + 0.5 * sin(t.x * 3.14) * sin(t.y * 3.14), on = 1.0 - smoothstep(0.0015, 0.005, px);
              float thread = texture2D(uWearN, p * vec2(3.0, 31.0)).r + texture2D(uWearN, p * vec2(31.0, 3.0)).r;
              return c * (0.72 + 0.28 * broad + 0.3 * (thread - 0.9)) * mix(1.0, 0.6 + 0.8 * weave, 0.6 * on);
            }
            if (slot < 10.5) { // plastic left out in the sun: paler on top, scratched
              c = mix(c, c * 0.75 + 0.14, 0.45 * max(vN.y, 0.0) * step(0.0, vAt.z));
              return c * (0.9 + 0.16 * broad) * (1.0 - 0.14 * smoothstep(0.55, 0.8, fine) * near);
            }
            if (slot < 11.5) { // cloth, and piles of it folded
              if (id > 0.5) {
                float l = an.y > 0.6 ? 0.5 : abs(fract(vAt.y / 0.021) - 0.5) * 2.0;
                c *= mix(1.0, 0.55 + 0.6 * sqrt(l), 1.0 - smoothstep(0.006, 0.02, px));
                float gold = 1.0 - smoothstep(0.1, 0.1 + fw.x, f.x);
                c = mix(c, vec3(0.5, 0.34, 0.12) * (0.7 + 0.6 * step(0.5, fract(f.x * 30.0))), gold * 0.7 * step(0.35, k1(id)));
              }
              return c * (0.84 + 0.2 * broad + 0.16 * fine);
            }
            if (slot < 12.5) { // a printed packet: a band, a picture, a name in heavy letters, small print
              if (an.y > 0.6) return c * (0.85 + 0.2 * broad);
              float a = k1(id), b = k1(id + 17.0), d = k1(id + 31.0);
              vec3 pale = vec3(0.78, 0.74, 0.64), dark = c * 0.25 + 0.01, other = mix(c.brg, pale, 0.35);
              vec3 bg = mix(c, pale, step(0.62, a)), fg = a > 0.62 ? c : pale;
              float y0 = 0.5 + 0.28 * b, band = smoothstep(y0 - fw.y, y0, f.y) * (1.0 - smoothstep(y0 + 0.24, y0 + 0.24 + fw.y, f.y));
              vec3 r = mix(bg, a > 0.62 ? c : other, band);
              float let1 = floor((f.x - 0.1) / 0.8 * (4.0 + floor(5.0 * d))), in1 = fract((f.x - 0.1) / 0.8 * (4.0 + floor(5.0 * d)));
              float word = step(0.1, f.x) * step(f.x, 0.9) * step(0.16, in1) * step(abs(f.y - y0 - 0.12), 0.065 + 0.02 * k1(let1 + id)) * (1.0 - step(0.35, k1(let1 * 3.0 + id)) * step(abs(f.y - y0 - 0.12), 0.02) * step(0.45, in1) * step(in1, 0.72));
              float seen = 1.0 - smoothstep(0.06, 0.2, max(fw.x, fw.y * 0.6));
              r = mix(r, a > 0.62 ? pale : dark, word * seen * 0.9);
              vec2 o = (f - vec2(0.3 + 0.4 * d, 0.27)) * vec2(1.0, 1.15);
              float blob = 1.0 - smoothstep(0.17, 0.17 + 2.0 * fw.x, length(o) * (0.85 + 0.5 * texture2D(uWearN, f * 0.9 + a).r));
              r = mix(r, mix(other, c.gbr, b) * (0.6 + 0.8 * texture2D(uWearN, f * 1.3 + b).r), blob * step(0.3, b));
              float small = step(0.05, f.y) * step(f.y, 0.17) * step(0.4, fract(f.y * 26.0)) * step(0.3, k1(floor(f.x * 30.0) + floor(f.y * 26.0) * 5.0 + id)) * step(abs(f.x - 0.5), 0.4);
              r = mix(r, fg * 0.5, small * seen * near * 0.8);
              vec2 e = min(f, 1.0 - f);
              return r * (0.82 + 0.18 * smoothstep(0.0, 0.05, min(e.x, e.y))) * (0.9 + 0.16 * broad);
            }
            // plush
            float pile = texture2D(uWearN, p / 0.11).r, tuft = texture2D(uWearN, p / 0.43 + 0.4).r;
            return c * (0.55 + 0.45 * tuft + 0.6 * pile * near + 0.25 * (1.0 - near));
          }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float slot = floor(vSlot + 0.5); kLit = vec3(0.0);
          // (walls, their trim, glass and lights have a look of their own)
          vec3 col = vCol;
          if (slot > 6.5 || (slot < 0.5 && vMore.y > 0.2)) {
            col = stuff(vCol, slot);
            if (slot > 9.5 && slot < 11.5) col = mix(vec3(dot(col, vec3(0.3, 0.59, 0.11))), col, 0.84);
            // the dust of the street on what stands low
            if (vAt.z > 0.05) col = mix(col, vec3(0.2, 0.165, 0.12), 0.42 * (1.0 - smoothstep(0.02, 0.5, vAt.y)) * smoothstep(0.25, 0.7, texture2D(uWearN, vAt.xy + vAt.z).r));
          }
          diffuseColor.rgb = col;
          float room = step(0.5, vMore.y) * step(vAt.z, 0.02);
          kGlass = step(2.5, slot) * step(slot, 3.5);
          float cloth = step(5.5, slot) * step(slot, 6.5);
          // rooms behind the windows are lit here and there in the evening; shops nearly all are
          float on = step(0.6, fract(vMore.x * 7.31));
          vec3 lamp = mix(vec3(1.0, 0.7, 0.42), vec3(0.86, 0.94, 1.0), step(0.6, fract(vMore.x * 3.77)));
          if (vMore.y < 0.5) kLit += (kGlass * 0.55 + cloth * col * 1.3) * lamp * on * uNight;
          // no daylight reaches far into a shop: its own tubes do the work
          kLit += room * col * vec3(1.0, 0.94, 0.84) * (0.24 + 0.48 * uNight) * (1.0 - kGlass);
          diffuseColor.rgb *= mix(1.0, 0.8 * exp(vAt.z * 0.35), room);
          if (slot > 4.5 && slot < 5.5) kLit += vCol * (0.35 + 1.1 * uNight);`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = kGlass > 0.5 ? 0.08 : slot > 3.5 && slot < 4.5 ? 0.42 : cloth > 0.5 ? 0.35 : slot > 9.5 && slot < 10.5 ? 0.42 : slot > 11.5 && slot < 12.5 ? 0.55 : slot > 6.5 ? 0.95 : roughnessFactor;
          diffuseColor.rgb *= 1.0 - 0.18 * uWet * (1.0 - kGlass) * (1.0 - room);`)
        .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
          if (slot > 3.5 && slot < 4.5) metalnessFactor = 0.35;`)
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
          material.specularColor = mix(material.specularColor, vec3(0.09), kGlass);`)
        .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
          #ifdef USE_ENVMAP
          radiance *= 1.0 + 5.0 * kGlass;
          iblIrradiance *= 1.0 - 0.7 * room;
          #endif`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          totalEmissiveRadiance += kLit;`);
    };
    mat.customProgramCacheKey = () => 'facade-kit';
    addLampLight(mat);
    return mat;
  }
}

/** collects the parts of the buildings in one chunk */
export class KitList {
  list: number[] = [];
  /** m: metres along the wall from (ax, az); w and h: size as a share of the part's own */
  put(name: PartName, ax: number, y: number, az: number, tx: number, tz: number, m: number, w: number, h: number, wall: number, trim: number, r: number, out = 0) {
    this.list.push(ax + tx * m + tz * out, y, az + tz * m - tx * out, tx, tz, w, h, INDEX.get(name)!, wall, trim, r);
  }
}
