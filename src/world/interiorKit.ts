import * as THREE from 'three';
import { MeshBuilder } from './geom';
import { PHONE } from '../ui/device';
import { wearNoise } from './lamplight';
import { type Frame, px, pz } from './towerKit';

// Building blocks for the walk-in interiors: rooms, floors with openings, shops, escalators and lifts.
// Everything is laid out in the building's own axes (u along the front, d into the building, y up), so
// walls are plain boxes there and collisions stay cheap. Lighting is worked out once and stored in the
// vertex colours. A doorway is an invisible sheet in front of the real wall that is drawn right after the
// interior: whatever the city draws later behind it is hidden, so the wall seems to have a hole in it.

export type RGB = THREE.Color;
export const hex = (h: number) => new THREE.Color(h);

/** What a thing indoors is made of. A colour can carry it along, and keeps it when it is copied or made lighter. */
export const STUFF = { wall: 1, wood: 2, cloth: 3, gloss: 4, metal: 5, cement: 6, weave: 7, plastic: 8 } as const;
export class Made extends THREE.Color {
  stuff = 0;
  override clone(): this { const c = new Made(this.r, this.g, this.b); c.stuff = this.stuff; return c as this; }
}
export const made = (of: keyof typeof STUFF, c: number | RGB): RGB => { const m = new Made(c); m.stuff = STUFF[of]; return m; };
/** the number a surface's corners hold: above nothing the size of its floor tiles, below it what it is made of and which way its grain runs (0 along u, 1 up, 2 along d) */
export const surface = (col: RGB, tile = 0, along = 0, glow = 0) => (glow ? -99 : tile > 0 ? tile : col instanceof Made && col.stuff ? -(col.stuff * 4 + along) : 0);

/** a solid box in building axes; with a slope its heights are measured from a line rising along u or d */
export interface Col {
  u0: number; u1: number; d0: number; d1: number; y0: number; y1: number;
  slope?: { alongD: boolean; a: number; b: number };
  /** moving surface (escalator): metres per second along u and d */
  belt?: [number, number];
  off?: boolean;
}
export interface Room { u0: number; u1: number; d0: number; d1: number; y0: number; y1: number }

const STEP_UP = 0.42, HEAD = 1.7;

/** The part of the world where indoor collision rules: anything not in one of its rooms is outdoors. */
/** Indoor light stays the same whatever the hour, while the camera's exposure follows the sun. */
export const indoor = {
  gain: { value: 1 }, player: { value: 0 }, always: { value: 1 }, mats: [] as THREE.MeshBasicMaterial[],
  expose(exposure: number) {
    const g = 0.72 / exposure;
    this.gain.value = g;
    for (const m of this.mats) m.color.setScalar(g);
  },
};
/** light a person by the lamps of the room instead of the sun, as far as `on` says */
export function addIndoorLight<T extends THREE.MeshStandardMaterial>(mat: T, on: { value: number }): T {
  const before = mat.onBeforeCompile, key = mat.customProgramCacheKey.call(mat);
  mat.onBeforeCompile = (sh, r) => {
    before.call(mat, sh, r);
    sh.uniforms.uIndoor = on; sh.uniforms.uIndoorGain = indoor.gain;
    sh.fragmentShader = 'uniform float uIndoor; uniform float uIndoorGain;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', `
      if (uIndoor > 0.01) {
        float upw = dot(normalize(normal), normalize((viewMatrix * vec4(0.15, 1.0, 0.1, 0.0)).xyz)), side = dot(normalize(normal), vec3(0.35, 0.2, 0.9));
        outgoingLight = mix(outgoingLight, diffuseColor.rgb * (0.5 + 0.3 * upw + 0.28 * max(side, 0.0)) * uIndoorGain, uIndoor);
      }
      #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => key + '|indoor';
  return mat;
}

/** draws nothing but its depth; with uFirst on it counts as nearer than anything else on the screen */
const sheet = () => new THREE.ShaderMaterial({
  colorWrite: false, uniforms: { uFirst: { value: 0 } },
  vertexShader: `
    uniform float uFirst;
    #include <common>
    #include <logdepthbuf_pars_vertex>
    void main() {
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      #include <logdepthbuf_vertex>
      if (uFirst > 0.5) {
        #ifdef USE_REVERSED_DEPTH_BUFFER
          gl_Position.z = gl_Position.w * 0.9999;
        #else
          gl_Position.z = -gl_Position.w * 0.9999;
        #endif
        #ifdef USE_LOGARITHMIC_DEPTH_BUFFER
          vFragDepth = 1.0;
        #endif
      }
    }`,
  fragmentShader: `
    #include <common>
    #include <logdepthbuf_pars_fragment>
    void main() {
      #include <logdepthbuf_fragment>
      gl_FragColor = vec4(0.0);
    }`,
});

export class Space {
  rooms: Room[] = [];
  cols: Col[] = [];
  /** round rooms: stay within r of (u, d) between two heights */
  round: { u: number; d: number; r: number; y0: number; y1: number }[] = [];
  private cx = 0; private cz = 0; private cr = 0;
  constructor(readonly name: string, readonly f: Frame) {}

  finish() {
    let u0 = Infinity, u1 = -Infinity, d0 = Infinity, d1 = -Infinity;
    for (const r of this.rooms) { u0 = Math.min(u0, r.u0); u1 = Math.max(u1, r.u1); d0 = Math.min(d0, r.d0); d1 = Math.max(d1, r.d1); }
    this.cx = px(this.f, (u0 + u1) / 2, (d0 + d1) / 2); this.cz = pz(this.f, (u0 + u1) / 2, (d0 + d1) / 2);
    this.cr = Math.hypot(u1 - u0, d1 - d0) / 2;
  }
  get centre() { return { x: this.cx, z: this.cz, r: this.cr }; }
  u(x: number, z: number) { return (x - this.f.ox) * this.f.ux + (z - this.f.oz) * this.f.uz; }
  d(x: number, z: number) { return (x - this.f.ox) * this.f.dx + (z - this.f.oz) * this.f.dz; }
  x(u: number, d: number) { return px(this.f, u, d); }
  z(u: number, d: number) { return pz(this.f, u, d); }

  contains(x: number, y: number, z: number) {
    if (Math.abs(x - this.cx) > this.cr || Math.abs(z - this.cz) > this.cr) return false;
    const u = this.u(x, z), d = this.d(x, z);
    return this.rooms.some((r) => y >= r.y0 && y <= r.y1 && u >= r.u0 && u <= r.u1 && d >= r.d0 && d <= r.d1);
  }
  private base(c: Col, u: number, d: number) {
    if (!c.slope) return 0;
    const t = c.slope.alongD ? (d - c.d0) / (c.d1 - c.d0) : (u - c.u0) / (c.u1 - c.u0);
    return c.slope.a + (c.slope.b - c.slope.a) * Math.max(0, Math.min(1, t));
  }
  ground(x: number, z: number, feet: number, snap: number) {
    const u = this.u(x, z), d = this.d(x, z);
    let g = -Infinity;
    for (const c of this.cols) {
      if (c.off || u < c.u0 || u > c.u1 || d < c.d0 || d > c.d1) continue;
      const top = c.y1 + this.base(c, u, d);
      if (top > g && top <= feet + Math.max(snap, STEP_UP)) g = top;
    }
    return g;
  }
  belt(x: number, z: number, feet: number): [number, number] | null {
    const u = this.u(x, z), d = this.d(x, z);
    for (const c of this.cols) {
      if (!c.belt || u < c.u0 || u > c.u1 || d < c.d0 || d > c.d1 || Math.abs(c.y1 + this.base(c, u, d) - feet) > 0.3) continue;
      return [this.f.ux * c.belt[0] + this.f.dx * c.belt[1], this.f.uz * c.belt[0] + this.f.dz * c.belt[1]];
    }
    return null;
  }
  blocked(x: number, y: number, z: number) {
    const u = this.u(x, z), d = this.d(x, z);
    for (const c of this.cols) {
      if (c.off || u < c.u0 || u > c.u1 || d < c.d0 || d > c.d1) continue;
      const b = this.base(c, u, d);
      if (y > c.y0 + b && y < c.y1 + b) return true;
    }
    for (const r of this.round) if (y >= r.y0 && y <= r.y1 && Math.hypot(u - r.u, d - r.d) > r.r) return true;
    return false;
  }
  resolve(pos: { x: number; z: number }, r: number, feet: number) {
    let u = this.u(pos.x, pos.z), d = this.d(pos.x, pos.z), blockedBy = Infinity;
    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      for (const c of this.cols) {
        if (c.off) continue;
        const nu = Math.max(c.u0, Math.min(c.u1, u)), nd = Math.max(c.d0, Math.min(c.d1, d));
        const eu = u - nu, ed = d - nd, q = eu * eu + ed * ed;
        if (q >= r * r) continue;
        const b = this.base(c, nu, nd);
        if (c.y1 + b <= feet + STEP_UP || c.y0 + b >= feet + HEAD) continue;
        if (q > 1e-9) { const l = Math.sqrt(q); u = nu + (eu / l) * r; d = nd + (ed / l) * r; }
        else {
          // inside: out through the nearest side
          const o = [u - c.u0, c.u1 - u, d - c.d0, c.d1 - d], k = o.indexOf(Math.min(...o));
          if (k === 0) u = c.u0 - r; else if (k === 1) u = c.u1 + r; else if (k === 2) d = c.d0 - r; else d = c.d1 + r;
        }
        blockedBy = Math.min(blockedBy, c.y1 + b);
        moved = true;
      }
      for (const o of this.round) {
        if (feet < o.y0 || feet > o.y1) continue;
        const l = Math.hypot(u - o.u, d - o.d);
        if (l > o.r - r) { u = o.u + ((u - o.u) / l) * (o.r - r); d = o.d + ((d - o.d) / l) * (o.r - r); moved = true; }
      }
      if (!moved) break;
    }
    pos.x = this.x(u, d); pos.z = this.z(u, d);
    return { blockedBy };
  }
}

/** how much room there is round a point in a room: dark in corners and under furniture. Boxes as [u0, u1, y0, y1, d0, d1] */
export type Solid = [number, number, number, number, number, number];
export function openness(solids: Solid[], u: number, y: number, d: number, nu: number, ny: number, nd: number): number {
  let k = 1;
  for (const [h, w] of [[0.07, 0.3], [0.22, 0.34], [0.55, 0.3]]) {
    const a = u + nu * h, b = y + ny * h, c = d + nd * h;
    let q = h * h;
    for (const s of solids) {
      const x = Math.max(s[0] - a, a - s[1], 0), v = Math.max(s[2] - b, b - s[3], 0), z = Math.max(s[4] - c, c - s[5], 0);
      q = Math.min(q, x * x + v * v + z * z);
    }
    k *= 1 - w * (1 - Math.sqrt(q) / h);
  }
  return k;
}

interface Light { u: number; y: number; d: number; i: number; y0: number; y1: number }
interface BoxOpts { solid?: boolean; glow?: number; tile?: number; sub?: number; bottom?: boolean }
export interface Stop { y: number; name: string }
export interface Person { u: number; y: number; d: number; turn: number; to?: [number, number]; sit?: boolean; /** in bed: how high the back rests; (u, d) is the chest, and turn the way to the head */ lie?: number; /** not in the house just now */ away?: boolean; who?: 'mayor' | 'amma' | 'grace' | 'police' | 'doctor' | 'nurse' | 'faithful' }

const WHITE = hex(0xffffff), METAL = hex(0x9aa0a4), DARK = hex(0x22262a), BLACK = hex(0x0d0e10);
export const PALETTE = { WHITE, METAL, DARK, BLACK };

/** one building's interior while it is being put together */
/** takes nothing in: for the run through a plan that only gathers its lights */
class NoMesh extends MeshBuilder {
  vert() { return 0; }
  tri() {}
  triFacing() {}
}

const LAMP_CELL = 8;
// Nothing in a house is one plain colour: paint goes on in strokes and gets dirty where hands and chairs touch it, wood
// has its grain, cloth its threads, and a cement floor wears pale where people walk. Laid on in the building's own axes.
// FINE is the smallest grain: a phone's screen can't show it, so there it isn't worked out.
const SURFACES = /* glsl */ `
  float code = floor(0.5 - vTile), stuff = floor(code / 4.0), along = code - stuff * 4.0;
  vec3 b = vec3(dot(vP.xz, uAxis), vP.y, dot(vP.xz, vec2(-uAxis.y, uAxis.x))), m = abs(vec3(dot(vN.xz, uAxis), vN.y, dot(vN.xz, vec2(-uAxis.y, uAxis.x))));
  vec2 f = m.y > 0.6 ? b.xz : m.x > m.z ? b.zy : b.xy;
  vec3 c = diffuseColor.rgb, eye = normalize(cameraPosition - vP), n = vN / max(length(vN), 0.05);  // (round an edge it passes through nothing at all)
  float rim = clamp(1.0 - abs(dot(eye, n)), 0.0, 1.0);  // (a hair below nothing, and pow is undefined: black on some chips)
  #define NOISE(p) (texture2D(uWearN, p).r - 0.5)
  #define FINE(p) ${PHONE ? '0.0' : 'NOISE(p)'}
  if (stuff < 0.5) {
    c *= 1.0 + (vN.y < -0.5 ? 0.3 : 1.0) * (0.09 * NOISE(f / 3.3) + 0.06 * FINE(f / 0.8 + 0.3));
  } else if (stuff < 1.5) {
    // distempered wall: uneven coats, yellowed patches, marks, and the roughness of the plaster
    float broad = NOISE(f / vec2(3.9, 3.1)), mid = NOISE(f / 0.9 + 0.4), rough = FINE(f / 0.11);
    c *= 1.0 + 0.12 * broad + 0.05 * mid + 0.05 * rough;
    c = mix(c, c * vec3(0.94, 0.89, 0.79), smoothstep(-0.12, 0.3, broad + 0.3 * mid));
    c *= 1.0 - 0.06 * smoothstep(0.06, 0.3, FINE(f / vec2(0.7, 2.9) + 0.7));
  } else if (stuff < 2.5) {
    vec2 g = along < 0.5 ? vec2(b.x, m.y > 0.6 ? b.z : b.y) : along < 1.5 ? vec2(b.y, m.x > m.z ? b.z : b.x) : vec2(b.z, m.y > 0.6 ? b.x : b.y);
    float wave = NOISE(vec2(g.x / 2.6, g.y / 0.5)), grain = NOISE(vec2(g.x / 1.7, g.y / 0.07)), pore = FINE(vec2(g.x / 0.5, g.y / 0.018));
    c *= (1.0 + 0.5 * wave + 0.75 * grain + 0.35 * pore) * 1.08;
    c += vec3(1.0, 0.9, 0.75) * (0.03 + 0.14 * pow(rim, 3.0)) * (0.6 + 1.2 * (0.5 + NOISE(f / 0.6)));
  } else if (stuff < 3.5) {
    float fold = NOISE(f / 0.85), fuzz = NOISE(f / 0.06), lint = FINE(f.yx / 0.19);
    c *= 1.0 + 0.3 * fold + 0.28 * fuzz + 0.14 * lint;
    c += c * 0.45 * pow(rim, 2.5) + 0.02 * pow(rim, 3.0);
  } else if (stuff < 4.5) {
    // gloss paint: brush strokes, scuffs low down, a shine at a low angle
    float brush = NOISE(vec2(f.x / 2.1, f.y / 0.09)), broad = NOISE(f / 2.7), scuff = FINE(f / vec2(0.5, 0.16));
    c *= 1.0 + 0.2 * broad + 0.1 * brush;
    c = mix(c, c * 0.75 + 0.02, 0.35 * smoothstep(0.08, 0.3, scuff) * smoothstep(-0.05, 0.15, broad));
    c += vec3(1.0, 0.95, 0.86) * (0.012 + 0.16 * pow(rim, 4.0)) * (1.0 + brush);
  } else if (stuff < 5.5) {
    vec3 r = reflect(-eye, n);
    float room = smoothstep(-0.35, 0.9, r.y) + 0.35 * (1.0 - smoothstep(0.0, 0.1, abs(r.y - 0.25)));
    c *= (0.45 + 0.85 * room) * (1.0 + 0.16 * NOISE(vec2(f.x / 0.8, f.y / 0.02)) + 0.2 * NOISE(f / 0.3));
  } else if (stuff < 6.5) {
    // red cement, polished for forty years: cloudy, pale where people walk, fine cracks, lines scored every metre
    float broad = NOISE(f / 4.3), mid = NOISE(f / 0.95 + 0.2), fine = FINE(f / 0.13), crack = ${PHONE ? '1.0' : 'abs(NOISE(f / 2.2 + 0.63))'}, px = fwidth(f.x) + fwidth(f.y);
    c *= 1.0 + 0.3 * broad + 0.16 * mid + 0.1 * fine;
    c = mix(c, vec3(dot(c, vec3(0.45))) * vec3(1.3, 0.9, 0.76) + 0.008, 0.3 * smoothstep(-0.1, 0.3, broad + 0.25 * mid));
    c *= 1.0 - 0.45 * (1.0 - smoothstep(0.0, 0.004 + px * 0.4, crack)) * smoothstep(0.02, 0.12, FINE(f / 5.1 + 0.11)) / (1.0 + 60.0 * px);
    vec2 s = abs(fract(f / 1.1) - 0.5) * 1.1, w = vec2(px);
    c *= 1.0 - 0.4 * max(smoothstep(0.55 - 0.005 - w.x, 0.55 - 0.001, s.x), smoothstep(0.55 - 0.005 - w.y, 0.55 - 0.001, s.y)) / (1.0 + 25.0 * px);
    c += vec3(1.0, 0.94, 0.84) * (0.2 + 0.25 * mid) * pow(rim, 3.5);
  } else if (stuff < 7.5) {
    // plaited reed or coir
    vec2 q = f / 0.028, cell = floor(q);
    float px = fwidth(q.x) + fwidth(q.y), over = mod(cell.x + cell.y, 2.0), t = over > 0.5 ? abs(fract(q.x) - 0.5) : abs(fract(q.y) - 0.5);
    c *= mix(1.25 - 0.9 * t, 1.02, smoothstep(0.3, 1.2, px)) * (1.0 + 0.3 * NOISE(f / 1.1) + 0.4 * NOISE(cell / 37.0));
  } else {
    c *= 1.0 + 0.14 * NOISE(f / 0.7) + 0.08 * FINE(f / 0.08);
    c += vec3(1.0, 0.97, 0.9) * (0.02 + 0.16 * pow(rim, 3.0));
  }
  diffuseColor.rgb = clamp(c, 0.0, 8.0);`;

export class Interior {
  readonly space: Space;
  readonly group = new THREE.Group();
  readonly lifts: Lift[] = [];
  readonly people: Person[] = [];
  readonly doors: { l: THREE.Mesh; r: THREE.Mesh; u: number; d: number; y: number; w: number; open: number; kit: Kit }[] = [];
  /** whatever else moves: called with the time in seconds while somebody is near */
  readonly movers: ((t: number) => void)[] = [];
  readonly belts: { mesh: THREE.Object3D; dir: THREE.Vector3; t: number }[] = [];
  lights: Light[] = [];
  /** baked indoor surfaces, clear glass, and parts that stand outdoors in the daylight */
  mb = new MeshBuilder(true, { aTile: 1 });
  glass = new MeshBuilder(false);
  /** cloth that is there only while somebody lies under it */
  private cloth = new MeshBuilder(true, { aTile: 1 });
  blanket: THREE.Mesh | null = null;
  ext = new MeshBuilder(true);
  masks: THREE.Mesh[] = [];
  private texts: { text: string; h: number; col: string; c: [number, number, number][]; back?: string }[] = [];
  ambient = 0.3;
  /** a small room that is looked at closely: split finer, and shaded in its corners and under what stands in it */
  fine = false;
  /** everything in such a room, gathered in the first run like the lights */
  solids: Solid[] = [];
  private close = new Map<number, Solid[]>();
  solid(...s: Solid) { if (this.fine && !this.known) this.solids.push(s); }
  private solidsAt(u: number, d: number) {
    const i = Math.floor(u), j = Math.floor(d), k = (i + 500) * 1000 + j + 500, m = 0.6;
    let l = this.close.get(k);
    if (!l) this.close.set(k, (l = this.solids.filter((s) => s[0] < i + 1 + m && s[1] > i - m && s[4] < j + 1 + m && s[5] > j - m)));
    return l;
  }

  /** dry: only its lights are wanted */
  constructor(name: string, readonly f: Frame, private dry = false) {
    this.space = new Space(name, f);
    if (dry) this.mb = this.glass = this.ext = new NoMesh();
    this.group.name = `inside-${name}`;
    this.group.position.set(f.ox, 0, f.oz);
  }
  kit(u = 0, d = 0, rot = 0) { return new Kit(this, u, d, rot); }
  /** building axes to the group's own space */
  P(u: number, y: number, d: number): [number, number, number] { return [this.f.ux * u + this.f.dx * d, y, this.f.uz * u + this.f.dz * d]; }
  N(u: number, y: number, d: number): [number, number, number] { return [this.f.ux * u + this.f.dx * d, y, this.f.uz * u + this.f.dz * d]; }

  /** the lights that can reach each square of the plan, in their own order */
  private lit = new Map<number, Light[]>();
  private lightsAt(u: number, d: number) {
    const i = Math.floor(u / LAMP_CELL), j = Math.floor(d / LAMP_CELL), k = (i + 500) * 1000 + j + 500;
    let l = this.lit.get(k);
    if (!l) this.lit.set(k, (l = this.lights.filter((q) => {
      const du = Math.max(i * LAMP_CELL - q.u, q.u - (i + 1) * LAMP_CELL, 0), dd = Math.max(j * LAMP_CELL - q.d, q.d - (j + 1) * LAMP_CELL, 0);
      return du * du + dd * dd <= 260.01;
    })));
    return l;
  }

  shade(u: number, y: number, d: number, nu: number, ny: number, nd: number) {
    if (this.dry) return 1;
    let s = this.ambient + (ny < -0.5 ? 0.1 : 0.03 * ny) + 0.07 * Math.abs(nu);
    for (const l of this.lightsAt(u, d)) {
      if (y < l.y0 || y > l.y1) continue;
      const du = l.u - u, dy = l.y - y, dd = l.d - d, q = du * du + dy * dy + dd * dd;
      if (q > 260) continue;
      const k = Math.max(0, (du * nu + dy * ny + dd * nd) / Math.sqrt(q + 0.01));
      s += (0.62 * l.i * (0.1 + 0.9 * k)) / (1 + q / 9);
    }
    return this.fine ? s * openness(this.solidsAt(u, d), u, y, d, nu, ny, nd) : s;
  }
  /** flat rectangle given by its corner and two edges, split up so the light can fall off across it */
  /** cloth lying over something: one smooth surface, y = f(u, d) */
  drape(u0: number, u1: number, d0: number, d1: number, nu: number, nd: number, f: (u: number, d: number) => number, col: RGB) {
    if (this.dry) return;
    const base = this.cloth.count, c = new THREE.Color(), e = 0.01;
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nd; j++) {
      const u = u0 + ((u1 - u0) * i) / nu, d = d0 + ((d1 - d0) * j) / nd, y = f(u, d), gu = (f(u + e, d) - f(u - e, d)) / (2 * e), gd = (f(u, d + e) - f(u, d - e)) / (2 * e), l = Math.hypot(gu, 1, gd);
      const p = this.P(u, y, d), n = [-gu / l, 1 / l, -gd / l] as const, w = this.N(...n);
      this.cloth.vert(p[0], p[1], p[2], w[0], w[1], w[2], c.copy(col).multiplyScalar(this.shade(u, y, d, ...n)), { aTile: [surface(col)] });
    }
    const up = this.N(0, 1, 0);
    for (let i = 0; i < nu; i++) for (let j = 0; j < nd; j++) { const q = base + i * (nd + 1) + j; this.cloth.triFacing(q, q + 1, q + nd + 1, ...up); this.cloth.triFacing(q + 1, q + nd + 2, q + nd + 1, ...up); }
  }
  panel(o: [number, number, number], a: [number, number, number], b: [number, number, number], n: [number, number, number], col: RGB, glow = 0, tile = 0, sub = 2.4, along = -1) {
    if (this.dry) return;
    // (in a fine room close together along the edges, where the corner shadows are, and all over the floor)
    const near = this.fine && !glow, even = n[1] > 0.5 && a[0] * b[2] > 4;
    const cut = (L: number) => { const o: number[] = []; if (near && !even && L > 1) { const m = Math.ceil((L - 0.7) / 0.5); o.push(0, 0.12 / L); for (let i = 0; i <= m; i++) o.push((0.35 + ((L - 0.7) * i) / m) / L); o.push(1 - 0.12 / L, 1); } else { const m = Math.max(1, Math.ceil(L / (near ? 0.28 : sub))); for (let i = 0; i <= m; i++) o.push(i / m); } return o; };
    const la = Math.hypot(...a), lb = Math.hypot(...b), mark = surface(col, tile, along < 0 ? [a, b][+(Math.hypot(...b) > Math.hypot(...a))].findIndex((v) => v !== 0) : along, glow), ca = cut(la), cb = cut(lb), na = ca.length - 1, nb = cb.length - 1;
    const base = this.mb.count, w = this.N(...n), c = new THREE.Color();
    for (let i = 0; i <= na; i++) for (let j = 0; j <= nb; j++) {
      const s = ca[i], t = cb[j], u = o[0] + a[0] * s + b[0] * t, y = o[1] + a[1] * s + b[1] * t, d = o[2] + a[2] * s + b[2] * t;
      const p = this.P(u, y, d);
      this.mb.vert(p[0], p[1], p[2], w[0], w[1], w[2], c.copy(col).multiplyScalar(glow || this.shade(u, y, d, ...n)), { aTile: [mark] });
    }
    for (let i = 0; i < na; i++) for (let j = 0; j < nb; j++) {
      const q = base + i * (nb + 1) + j;
      this.mb.triFacing(q, q + 1, q + nb + 1, ...w); this.mb.triFacing(q + 1, q + nb + 2, q + nb + 1, ...w);
    }
  }
  /** lights are gathered in a first run through the plan, so that in the second every surface knows them all */
  known = false;
  light(u: number, y: number, d: number, i: number, y0: number, y1: number) { if (!this.known) this.lights.push({ u, y, d, i, y0, y1 }); }
  sign(text: string, h: number, col: string, c: [number, number, number][], back?: string) { this.texts.push({ text, h, col, c, back }); }

  build() {
    const g = this.group;
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true });
    mat.name = 'interior';
    indoor.mats.push(mat);
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aTile; varying float vTile; varying vec3 vP; varying vec3 vN;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTile = aTile; vP = (modelMatrix * vec4(position, 1.0)).xyz; vN = normal;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTile; varying vec3 vP; varying vec3 vN; uniform vec2 uAxis; uniform sampler2D uWearN;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          if (vTile > 0.01) {
            // stone slabs with thin joints, a little cloudiness, and a polish that shows at a low angle
            vec2 q = vec2(dot(vP.xz, uAxis), dot(vP.xz, vec2(-uAxis.y, uAxis.x))) / vTile, w = fwidth(q) + 1e-4, f = abs(fract(q) - 0.5);
            float joint = max(smoothstep(0.5 - 0.008 - w.x, 0.5, f.x), smoothstep(0.5 - 0.008 - w.y, 0.5, f.y)) * (1.0 - smoothstep(0.1, 0.4, max(w.x, w.y)));
            float tone = fract(sin(dot(floor(q), vec2(12.99, 78.2))) * 43758.5);
            float veins = sin(q.x * 5.1 + 2.3 * sin(q.y * 3.7 + 1.9 * sin(q.x * 2.3)));
            diffuseColor.rgb *= (0.955 + 0.06 * tone + 0.022 * veins) * (1.0 - 0.22 * joint);
            float grazing = clamp(1.0 - abs(dot(normalize(cameraPosition - vP), vN)), 0.0, 1.0);
            float cloud = texture2D(uWearN, q * vTile / 4.1).r - 0.5, foot = ${PHONE ? '0.0' : 'texture2D(uWearN, q * vTile / 0.9).r - 0.5'};
            diffuseColor.rgb *= 1.0 + 0.11 * cloud + 0.08 * foot;
            diffuseColor.rgb += vec3(1.0, 0.95, 0.86) * (0.22 + 0.2 * cloud) * pow(grazing, 4.0);
          } else if (vTile > -50.0) {
            ${SURFACES}
          }`);
      sh.uniforms.uWearN = wearNoise;
      sh.uniforms.uAxis = { value: new THREE.Vector2(this.f.ux, this.f.uz) };
    };
    mat.customProgramCacheKey = () => 'interior';
    const add = (mb: MeshBuilder, m: THREE.Material, order: number) => {
      if (!mb.count) return null;
      const mesh = new THREE.Mesh(mb.build(), m);
      mesh.renderOrder = order;
      g.add(mesh);
      return mesh;
    };
    add(this.mb, mat, -20);
    this.blanket = add(this.cloth, mat, -20);
    if (this.texts.length) this.buildTexts();
    for (const m of this.masks) g.add(m);
    add(this.glass, new THREE.MeshStandardMaterial({ color: 0xbfd8dc, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }), 5);
    const e = add(this.ext, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), 0);
    if (e) e.castShadow = e.receiveShadow = true;
    this.space.finish();
    this.mb = this.glass = this.ext = this.cloth = null!;
    this.lights = [];
  }

  /** all the lettering of a building shares one picture */
  private buildTexts() {
    const W = 1024, LH = 56, c = document.createElement('canvas'), key = (t: { text: string; col: string; back?: string }) => `${t.text}|${t.col}|${t.back ?? ''}`;
    const uniq = new Map<string, { x: number; y: number; w: number }>();
    const g = c.getContext('2d')!, font = '600 38px "Segoe UI", Arial, sans-serif';
    g.font = font;
    let x = 0, y = 0;
    for (const t of this.texts) {
      if (uniq.has(key(t))) continue;
      const w = Math.min(W, Math.ceil(g.measureText(t.text).width) + 24);
      if (x + w > W) { x = 0; y += LH; }
      uniq.set(key(t), { x, y, w });
      x += w;
    }
    c.width = W; c.height = THREE.MathUtils.ceilPowerOfTwo(y + LH);
    g.font = font; g.textBaseline = 'middle'; g.textAlign = 'center';
    const done = new Set<string>(), pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (const t of this.texts) {
      const q = uniq.get(key(t))!;
      if (!done.has(key(t))) {
        if (t.back) { g.fillStyle = t.back; g.fillRect(q.x, q.y, q.w, LH); }
        g.fillStyle = t.col; g.fillText(t.text, q.x + q.w / 2, q.y + LH / 2 + 2, q.w - 12);
        done.add(key(t));
      }
      // fit the words to the plate without stretching them
      const [a, b, , e] = t.c, wid = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), hei = Math.hypot(e[0] - a[0], e[1] - a[1], e[2] - a[2]);
      const k = Math.min(1, wid / ((hei * q.w) / LH)), fu = Math.min(1, ((hei * k * q.w) / LH) / wid), i0 = pos.length / 3;
      const at = (s: number, v: number) => a.map((_, i) => a[i] + (b[i] - a[i]) * (0.5 + (s - 0.5) * fu) + (e[i] - a[i]) * (0.5 + (v - 0.5) * k));
      for (const [s, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { pos.push(...at(s, v)); uv.push((q.x + 1 + s * (q.w - 2)) / W, 1 - (q.y + 1 + (1 - v) * (LH - 2)) / c.height); }
      idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: t, alphaTest: 0.35, side: THREE.DoubleSide }));
    m.renderOrder = -19;
    this.group.add(m);
  }
}

/** Places parts at a spot in the building, turned by quarter turns. */
export class Kit {
  constructor(readonly b: Interior, readonly cu: number, readonly cd: number, readonly rot: number) {}
  sub(u: number, d: number, rot = 0) { const [a, b] = this.map(u, d); return new Kit(this.b, a, b, (this.rot + rot) % 4); }
  dir(u: number, d: number): [number, number] { return this.rot === 0 ? [u, d] : this.rot === 1 ? [-d, u] : this.rot === 2 ? [-u, -d] : [d, -u]; }
  map(u: number, d: number): [number, number] { const [a, b] = this.dir(u, d); return [this.cu + a, this.cd + b]; }
  private span(u0: number, u1: number, d0: number, d1: number) {
    const [a, b] = this.map(u0, d0), [c, d] = this.map(u1, d1);
    return { u0: Math.min(a, c), u1: Math.max(a, c), d0: Math.min(b, d), d1: Math.max(b, d) };
  }
  P(u: number, y: number, d: number) { const [a, b] = this.map(u, d); return this.b.P(a, y, b); }

  room(u0: number, u1: number, y0: number, y1: number, d0: number, d1: number) { this.b.space.rooms.push({ ...this.span(u0, u1, d0, d1), y0, y1 }); }
  col(u0: number, u1: number, y0: number, y1: number, d0: number, d1: number): Col {
    const c: Col = { ...this.span(u0, u1, d0, d1), y0, y1 };
    this.b.space.cols.push(c);
    return c;
  }
  box(u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, col: RGB, o: BoxOpts = {}) {
    const s = this.span(u0, u1, d0, d1), b = this.b, U = s.u1 - s.u0, D = s.d1 - s.d0, Y = y1 - y0, g = o.glow ?? 0, sub = o.sub ?? 2.4, w = U >= D && U >= Y ? 0 : Y >= D ? 1 : 2;
    if (!g) b.solid(s.u0, s.u1, y0, y1, s.d0, s.d1);
    b.panel([s.u0, y1, s.d0], [U, 0, 0], [0, 0, D], [0, 1, 0], col, g, o.tile ?? 0, sub, w);
    if (o.bottom !== false && y0 > 0.1) b.panel([s.u0, y0, s.d0], [U, 0, 0], [0, 0, D], [0, -1, 0], col, g, 0, sub, w);
    b.panel([s.u0, y0, s.d0], [U, 0, 0], [0, Y, 0], [0, 0, -1], col, g, 0, sub, w);
    b.panel([s.u0, y0, s.d1], [U, 0, 0], [0, Y, 0], [0, 0, 1], col, g, 0, sub, w);
    b.panel([s.u0, y0, s.d0], [0, 0, D], [0, Y, 0], [-1, 0, 0], col, g, 0, sub, w);
    b.panel([s.u1, y0, s.d0], [0, 0, D], [0, Y, 0], [1, 0, 0], col, g, 0, sub, w);
    if (o.solid !== false) this.b.space.cols.push({ ...s, y0, y1 });
  }
  /** decoration only */
  deco(u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, col: RGB, glow = 0) { this.box(u0, u1, y0, y1, d0, d1, col, { solid: false, glow, sub: 6 }); }
  /** a part that stands outside, lit by the sun */
  out(u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, col: RGB) {
    const s = this.span(u0, u1, d0, d1), m = this.b.ext, b = this.b;
    const f = (c: [number, number, number][], n: [number, number, number]) => {
      const w = b.N(...n), i = m.count;
      for (const q of c) { const p = b.P(...q); m.vert(p[0], p[1], p[2], w[0], w[1], w[2], col); }
      m.triFacing(i, i + 1, i + 2, ...w); m.triFacing(i, i + 2, i + 3, ...w);
    };
    const { u0: a, u1: c, d0: e, d1: g } = s;
    f([[a, y1, e], [c, y1, e], [c, y1, g], [a, y1, g]], [0, 1, 0]); f([[a, y0, e], [c, y0, e], [c, y0, g], [a, y0, g]], [0, -1, 0]);
    f([[a, y0, e], [c, y0, e], [c, y1, e], [a, y1, e]], [0, 0, -1]); f([[a, y0, g], [c, y0, g], [c, y1, g], [a, y1, g]], [0, 0, 1]);
    f([[a, y0, e], [a, y0, g], [a, y1, g], [a, y1, e]], [-1, 0, 0]); f([[c, y0, e], [c, y0, g], [c, y1, g], [c, y1, e]], [1, 0, 0]);
  }
  pane(u0: number, u1: number, y0: number, y1: number, d0: number, d1: number) {
    const m = this.b.glass, i = m.count, across = Math.abs(u1 - u0) > Math.abs(d1 - d0);
    const [nu, nd] = this.dir(across ? 0 : 1, across ? 1 : 0), n = this.b.N(nu, 0, nd);
    for (const [u, y, d] of [[u0, y0, d0], [u1, y0, d1], [u1, y1, d1], [u0, y1, d0]]) { const p = this.P(u, y, d); m.vert(p[0], p[1], p[2], n[0], n[1], n[2]); }
    m.tri(i, i + 1, i + 2); m.tri(i, i + 2, i + 3);
  }
  /**
   * Opening in the city's own wall, seen from the -d side: an invisible sheet that keeps the wall from being drawn
   * over the room. While the camera is inside the opening (`deep` metres thick) the sheet stays just ahead of it.
   */
  mask(u0: number, u1: number, y0: number, y1: number, d: number, deep: number) {
    const m = new MeshBuilder(false), i = 0, [nu, nd] = this.dir(0, -1), n = this.b.N(nu, 0, nd);
    for (const [u, y] of [[u0, y0], [u1, y0], [u1, y1], [u0, y1]]) { const p = this.P(u, y, d); m.vert(p[0], p[1], p[2], ...n); }
    m.triFacing(i, i + 1, i + 2, ...n); m.triFacing(i, i + 2, i + 3, ...n);
    const mesh = new THREE.Mesh(m.build(), sheet()), out = new THREE.Vector3(...n), mid = new THREE.Vector3(...this.P((u0 + u1) / 2, (y0 + y1) / 2, d));
    const eye = new THREE.Vector3(), wide = Math.abs(u1 - u0) / 2 + 0.1, tall = (y1 - y0) / 2 + 0.1;
    mesh.renderOrder = -10; mesh.frustumCulled = false;
    mesh.onBeforeRender = (_r, _s, cam) => {
      // just before it is drawn, so that it never lags a frame behind the camera
      const w = mesh.matrixWorld, at = mesh.parent!.matrixWorld;
      eye.setFromMatrixPosition(cam.matrixWorld).sub(this.eye0.setFromMatrixPosition(at)).sub(mid);
      const s = eye.dot(out), y = eye.y, u = Math.sqrt(Math.max(0, eye.lengthSq() - s * s - y * y));
      const by = u < wide && Math.abs(y) < tall ? THREE.MathUtils.clamp(0.2 - s, 0, deep) : 0;
      mesh.material.uniforms.uFirst.value = by > 0 ? 1 : 0;
      mesh.material.uniformsNeedUpdate = true;
      w.copy(at).multiply(this.move.makeTranslation(-out.x * by, 0, -out.z * by));
    };
    this.b.masks.push(mesh);
  }
  private eye0 = new THREE.Vector3();
  private move = new THREE.Matrix4();
  /** lettering on a surface facing -d */
  text(s: string, u0: number, u1: number, y0: number, y1: number, d: number, col = '#fff', back?: string) {
    this.b.sign(s, y1 - y0, col, [this.P(u1, y0, d), this.P(u0, y0, d), this.P(u0, y1, d), this.P(u1, y1, d)].map((p) => p) as [number, number, number][], back);
  }
  textFlip(s: string, u0: number, u1: number, y0: number, y1: number, d: number, col = '#fff', back?: string) {
    this.b.sign(s, y1 - y0, col, [this.P(u0, y0, d), this.P(u1, y0, d), this.P(u1, y1, d), this.P(u0, y1, d)], back);
  }

  /** floor slab with rectangular openings [u0, u1, d0, d1]; its underside is the ceiling below */
  floor(u0: number, u1: number, d0: number, d1: number, y: number, col: RGB, o: { holes?: number[][]; tile?: number; under?: RGB; thick?: number } = {}) {
    const holes = o.holes ?? [], th = o.thick ?? 0.4;
    const cu = [...new Set([u0, u1, ...holes.flatMap((h) => [h[0], h[1]])])].filter((v) => v >= u0 && v <= u1).sort((a, b) => a - b);
    const cd = [...new Set([d0, d1, ...holes.flatMap((h) => [h[2], h[3]])])].filter((v) => v >= d0 && v <= d1).sort((a, b) => a - b);
    for (let i = 0; i + 1 < cu.length; i++) for (let j = 0; j + 1 < cd.length; j++) {
      const mu = (cu[i] + cu[i + 1]) / 2, md = (cd[j] + cd[j + 1]) / 2;
      if (holes.some((h) => mu > h[0] && mu < h[1] && md > h[2] && md < h[3])) continue;
      const s = this.span(cu[i], cu[i + 1], cd[j], cd[j + 1]);
      this.b.panel([s.u0, y, s.d0], [s.u1 - s.u0, 0, 0], [0, 0, s.d1 - s.d0], [0, 1, 0], col, 0, o.tile ?? 1.2);
      if (y > 1) this.b.panel([s.u0, y - th, s.d0], [s.u1 - s.u0, 0, 0], [0, 0, s.d1 - s.d0], [0, -1, 0], o.under ?? WHITE);
      this.b.space.cols.push({ ...s, y0: y - th, y1: y });
      this.b.solid(s.u0, s.u1, y - th, y, s.d0, s.d1);
    }
    for (const [a, b, c, d] of holes) {
      // the slab's edge, seen across the opening
      this.deco(a, b, y - th - 0.05, y + 0.02, c - 0.04, c, WHITE); this.deco(a, b, y - th - 0.05, y + 0.02, d, d + 0.04, WHITE);
      this.deco(a - 0.04, a, y - th - 0.05, y + 0.02, c, d, WHITE); this.deco(b, b + 0.04, y - th - 0.05, y + 0.02, c, d, WHITE);
    }
  }
  /** glass balustrade with a steel handrail, between two points on one axis */
  rail(u0: number, d0: number, u1: number, d1: number, y: number) {
    this.pane(u0, u1, y + 0.05, y + 1.02, d0, d1);
    this.deco(Math.min(u0, u1) - 0.03, Math.max(u0, u1) + 0.03, y + 1.02, y + 1.08, Math.min(d0, d1) - 0.03, Math.max(d0, d1) + 0.03, METAL);
    this.col(Math.min(u0, u1) - 0.04, Math.max(u0, u1) + 0.04, y, y + 1.1, Math.min(d0, d1) - 0.04, Math.max(d0, d1) + 0.04);
  }
  /** round-ish downlights in the ceiling, on a grid, that light the room below */
  ceilingLights(u0: number, u1: number, d0: number, d1: number, y: number, floorY: number, gap: number, i = 0.5, col = hex(0xfff0d6)) {
    const nu = Math.max(1, Math.round((u1 - u0) / gap)), nd = Math.max(1, Math.round((d1 - d0) / gap));
    for (let a = 0; a < nu; a++) for (let b = 0; b < nd; b++) {
      const u = u0 + ((a + 0.5) * (u1 - u0)) / nu, d = d0 + ((b + 0.5) * (d1 - d0)) / nd, [U, D] = this.map(u, d);
      this.b.light(U, y - 0.15, D, i, floorY - 0.5, y + 0.05);
      this.fittings.push([u - 0.32, u + 0.32, y - 0.05, y - 0.01, d - 0.32, d + 0.32, col]);
    }
  }
  private get fittings() { return ((this.b as unknown as { fit?: [number, number, number, number, number, number, RGB][] }).fit ??= []); }

  /** glazed outer wall with slim posts; you see the real city through it */
  window(u0: number, u1: number, y0: number, y1: number, d: number, post = 2.4) {
    const n = Math.max(1, Math.round((u1 - u0) / post));
    this.pane(u0, u1, y0, y1, d, d);
    for (let i = 0; i <= n; i++) { const u = u0 + ((u1 - u0) * i) / n; this.deco(u - 0.05, u + 0.05, y0, y1, d - 0.06, d + 0.06, DARK); }
    this.deco(u0, u1, y0, y0 + 0.12, d - 0.06, d + 0.06, DARK); this.deco(u0, u1, y1 - 0.12, y1, d - 0.06, d + 0.06, DARK);
    this.col(u0, u1, y0 - 0.2, y1 + 0.2, d - 0.08, d + 0.08);
  }

  /**
   * Way in from the street through the wall at d = 0: a frame standing `dep` out from the wall, sliding
   * glass doors that open by themselves, and a canopy with the building's name.
   */
  entrance(name: string, w: number, h: number, dep: number, y: number, o: { canopy?: boolean; frame?: RGB; floor?: RGB; wall?: RGB; into?: number; back?: number; apron?: number; /** false: an open doorway, no glass doors */ leaves?: boolean } = {}) {
    const fr = o.frame ?? hex(0xcfc8ba), wall = o.wall ?? hex(0xe6dfd2), W = w / 2, b = this.b, IN = o.into ?? 0.35, BK = o.back ?? 0.02, AP = o.apron ?? 1.5;
    this.out(-W - 0.5, -W, y - 0.3, y + h + 0.5, -dep, BK, fr); this.out(W, W + 0.5, y - 0.3, y + h + 0.5, -dep, BK, fr);
    this.out(-W, W, y + h, y + h + 0.5, -dep, BK, fr);
    if (o.canopy !== false) {
      this.out(-W - 1.6, W + 1.6, y + h + 0.5, y + h + 0.8, -dep - 3.6, 0, fr);
      for (const s of [-1, 1]) this.out(s * (W + 1.2) - 0.14, s * (W + 1.2) + 0.14, y, y + h + 0.5, -dep - 3.3, -dep - 3.02, fr);
      this.out(-W - 1.6, W + 1.6, y + h + 0.2, y + h + 1.15, -dep - 3.72, -dep - 3.6, hex(0x2a2521));
      this.text(name, -W - 1.3, W + 1.3, y + h + 0.36, y + h + 1.0, -dep - 3.74, '#f3e3bd');
    }
    // the short passage through the wall, and the opening itself
    const [LU, LD] = this.map(0, -dep / 2);
    b.light(LU, y + h - 0.2, LD, 0.5, y - 0.5, y + h + 0.3);
    this.b.panel(...this.quad(-W, W, y + 0.02, -dep, IN), [0, 1, 0], o.floor ?? hex(0xc9c0b0), 0, o.floor instanceof Made ? 0 : 1.2);
    // the lining stands 2 cm inside the frame: in the same place the two would flicker through each other
    const E = 0.02;
    this.deco(-W - 0.1, -W + E, y, y + h, -dep + E, IN, wall); this.deco(W - E, W + 0.1, y, y + h, -dep + E, IN, wall); this.deco(-W, W, y + h - E, y + h + 0.1, -dep + E, IN, wall);
    this.mask(-W, W, y - 0.05, y + h, -dep - 0.01, dep + IN);
    this.room(-W - 0.5, W + 0.5, y - 0.6, y + h + 0.6, -dep - AP, IN);
    this.col(-W - 1.5, W + 1.5, y - 1, y + 0.03, -dep - AP - 0.1, IN + 0.1);
    this.col(-W - 0.6, -W, y, y + h, -dep, IN); this.col(W, W + 0.6, y, y + h, -dep, IN);
    if (o.leaves === false) return;
    const glass = new THREE.MeshStandardMaterial({ color: 0x9fb8bd, roughness: 0.06, metalness: 0.3, transparent: true, opacity: 0.35, depthWrite: false });
    const leaf = () => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(W - 0.02, h - 0.05, 0.05), glass);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(W - 0.02, 0.1, 0.07), new THREE.MeshStandardMaterial({ color: 0x2a2521, roughness: 0.4, metalness: 0.4 }));
      for (const yy of [-h / 2 + 0.08, 0, h / 2 - 0.08]) { const c = bar.clone(); c.position.y = yy; m.add(c); }
      m.rotation.y = Math.atan2(b.f.dx, b.f.dz) + (this.rot * Math.PI) / 2;
      b.group.add(m);
      return m;
    };
    b.doors.push({ l: leaf(), r: leaf(), u: 0, d: -dep - 0.08, y: y + h / 2, w: W, open: 0, kit: this });
  }
  private quad(u0: number, u1: number, y: number, d0: number, d1: number): [[number, number, number], [number, number, number], [number, number, number]] {
    const s = this.span(u0, u1, d0, d1);
    return [[s.u0, y, s.d0], [s.u1 - s.u0, 0, 0], [0, 0, s.d1 - s.d0]];
  }
  /** wall facing into a room with a doorway left open */
  frontWall(u0: number, u1: number, y0: number, y1: number, d: number, gap: [number, number, number] | null, col: RGB, t = 0.25) {
    if (!gap) { this.box(u0, u1, y0, y1, d - t, d, col); return; }
    const [a, b, h] = gap;
    if (a > u0) this.box(u0, a, y0, y1, d - t, d, col);
    if (b < u1) this.box(b, u1, y0, y1, d - t, d, col);
    this.box(a, b, y0 + h, y1, d - t, d, col);
  }

  // ---------- shapes that are not boxes ----------
  /**
   * A box with rounded edges, r wide: cushions, mattresses, a fridge. Its top swells by `puff` in the middle.
   * More points round the edges in a fine room than in the big ones, where there are hundreds.
   */
  soft(u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, r: number, col: RGB, puff = 0) {
    const b = this.b, H = [(u1 - u0) / 2, (y1 - y0) / 2, (d1 - d0) / 2], C = [(u0 + u1) / 2, (y0 + y1) / 2, (d0 + d1) / 2], R = Math.min(r, ...H), s = this.span(u0 + R * 0.6, u1 - R * 0.6, d0 + R * 0.6, d1 - R * 0.6);
    b.solid(s.u0, s.u1, y0 + R * 0.3, y1 - R * 0.5, s.d0, s.d1);
    if (b.mb instanceof NoMesh) return;
    const line = (h: number) => { const q = b.fine ? [-h, -h + R * 0.25, -h + R * 0.6, -h + R] : [-h, -h + R * 0.45, -h + R], i = h - R, mid = b.fine ? Math.min(8, Math.ceil((2 * i) / 0.22)) : puff ? 2 : 1; const o = [...q]; for (let k = 1; k < mid; k++) o.push(-i + (2 * i * k) / mid); return [...o, ...q.map((v) => -v).reverse()]; };
    const L = H.map(line), mark = surface(col, 0, H[0] >= H[1] && H[0] >= H[2] ? (this.rot % 2 ? 2 : 0) : H[1] >= H[2] ? 1 : this.rot % 2 ? 0 : 2), c = new THREE.Color();
    for (let a = 0; a < 3; a++) for (const g of [-1, 1]) {
      if (a === 1 && g < 0 && y0 < 0.3) continue; // standing on the floor
      const e = (a + 1) % 3, o = (a + 2) % 3, base = b.mb.count, N = L[o].length;
      for (const p of L[e]) for (const q of L[o]) {
        const v = [0, 0, 0]; v[a] = g * H[a]; v[e] = p; v[o] = q;
        const n = v.map((t, i) => t - Math.max(R - H[i], Math.min(H[i] - R, t))), l = Math.hypot(...n) || 1;
        for (let i = 0; i < 3; i++) { n[i] /= l; v[i] = Math.max(R - H[i], Math.min(H[i] - R, v[i])) + n[i] * R; }
        if (puff && v[1] > 0) {
          const x = v[0] / H[0], z = v[2] / H[2], k = (puff * v[1]) / H[1];
          n[0] += n[1] * 2 * k * (x / H[0]) * (1 - z * z); n[2] += n[1] * 2 * k * (z / H[2]) * (1 - x * x); v[1] += k * (1 - x * x) * (1 - z * z);
        }
        const [U, D] = this.map(C[0] + v[0], C[2] + v[2]), Y = C[1] + v[1], [nu, nd] = this.dir(n[0], n[2]), P = b.P(U, Y, D), w = b.N(nu, n[1], nd);
        b.mb.vert(P[0], P[1], P[2], w[0], w[1], w[2], c.copy(col).multiplyScalar(b.shade(U, Y, D, nu, n[1], nd)), { aTile: [mark] });
      }
      const [fu, fd] = this.dir(a === 0 ? g : 0, a === 2 ? g : 0), w = b.N(fu, a === 1 ? g : 0, fd);
      for (let i = 0; i + 1 < L[e].length; i++) for (let j = 0; j + 1 < N; j++) { const q = base + i * N + j; b.mb.triFacing(q, q + 1, q + N, ...w); b.mb.triFacing(q + 1, q + N + 1, q + N, ...w); }
    }
  }
  /** a round thing standing at (u, d), from its outline of [radius, height]; an edge is sharp where a point comes twice */
  lathe(u: number, d: number, line: [number, number][], seg: number, col: RGB, glow = 0) {
    const b = this.b, R = Math.max(...line.map((q) => q[0])) * 0.7, ys = line.map((q) => q[1]), s = this.span(u - R, u + R, d - R, d + R);
    if (!glow) b.solid(s.u0, s.u1, Math.min(...ys), Math.max(...ys), s.d0, s.d1);
    if (b.mb instanceof NoMesh) return;
    const c = new THREE.Color(), mark = surface(col, 0, 1, glow), same = (i: number, j: number) => j < 0 || j >= line.length || (line[i][0] === line[j][0] && line[i][1] === line[j][1]);
    const base = b.mb.count, steep: [number, number][] = [];
    line.forEach(([r, y], i) => {
      const a = same(i, i - 1) ? i : i - 1, e = same(i, i + 1) ? i : i + 1, dr = line[e][0] - line[a][0], dy = line[e][1] - line[a][1], l = Math.hypot(dr, dy) || 1, nr = dy / l, ny = -dr / l;
      steep.push([nr, ny]);
      for (let k = 0; k <= seg; k++) {
        const t = (k / seg) * Math.PI * 2, x = Math.sin(t), z = Math.cos(t), [U, D] = this.map(u + x * r, d + z * r), [nu, nd] = this.dir(x * nr, z * nr), P = b.P(U, y, D), w = b.N(nu, ny, nd);
        b.mb.vert(P[0], P[1], P[2], w[0], w[1], w[2], c.copy(col).multiplyScalar(glow || b.shade(U, y, D, nu, ny, nd)), { aTile: [mark] });
      }
    });
    for (let i = 0; i + 1 < line.length; i++) {
      if (same(i, i + 1)) continue;
      for (let k = 0; k < seg; k++) {
        const t = ((k + 0.5) / seg) * Math.PI * 2, nr = steep[i][0] + steep[i + 1][0], ny = steep[i][1] + steep[i + 1][1], [nu, nd] = this.dir(Math.sin(t) * nr, Math.cos(t) * nr), w = b.N(nu, ny, nd), q = base + i * (seg + 1) + k;
        if (line[i][0] > 0) b.mb.triFacing(q, q + 1, q + seg + 1, ...w);
        if (line[i + 1][0] > 0) b.mb.triFacing(q + 1, q + seg + 2, q + seg + 1, ...w);
      }
    }
  }
  /** cloth hanging in folds, seen from the -d side */
  curtain(u0: number, u1: number, y0: number, y1: number, d: number, col: RGB, folds: number, deep = 0.035) {
    const b = this.b;
    if (b.mb instanceof NoMesh) return;
    const N = folds * 7, base = b.mb.count, c = new THREE.Color(), w0 = (folds * Math.PI * 2) / (u1 - u0), M = 4, mark = surface(col, 0, 1);
    for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) {
      const t = j / M, u = u0 + ((u1 - u0) * i) / N, a = (u - u0) * w0 + 0.5 * Math.sin(i * 0.9), k = deep * (1 - 0.45 * t), z = d - k * (1 + Math.sin(a)), s = -k * w0 * Math.cos(a), l = Math.hypot(s, 1), y = y0 + (y1 - y0) * t;
      const [U, D] = this.map(u, z), [nu, nd] = this.dir(s / l, -1 / l), P = b.P(U, y, D), n = b.N(nu, 0, nd);
      b.mb.vert(P[0], P[1], P[2], n[0], n[1], n[2], c.copy(col).multiplyScalar(b.shade(U, y, D, nu, 0, nd) * (0.78 + 0.22 * Math.sin(a))), { aTile: [mark] });
    }
    const [fu, fd] = this.dir(0, -1), f = b.N(fu, 0, fd);
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const q = base + j * (N + 1) + i; b.mb.triFacing(q, q + 1, q + N + 1, ...f); b.mb.triFacing(q + 1, q + N + 2, q + N + 1, ...f); }
  }

  // ---------- furniture ----------
  sofa(u: number, y: number, d: number, rot: number, col: RGB, w = 2.1) {
    const k = this.sub(u, d, rot), c = made('cloth', col), light = c.clone().offsetHSL(0, 0, 0.035), n = Math.max(1, Math.round((w - 0.44) / 0.8)), s = (w - 0.44) / n;
    k.col(-w / 2, w / 2, y, y + 0.42, -0.42, 0.42);
    k.soft(-w / 2 + 0.03, w / 2 - 0.03, y + 0.07, y + 0.36, -0.39, 0.42, 0.04, c);
    for (const a of [-w / 2 + 0.1, w / 2 - 0.1]) for (const b of [-0.34, 0.36]) k.deco(a - 0.03, a + 0.03, y, y + 0.08, b - 0.03, b + 0.03, DARK);
    k.soft(-w / 2 + 0.1, w / 2 - 0.1, y + 0.3, y + 0.8, 0.24, 0.45, 0.06, c);
    for (const q of [-1, 1]) k.soft(Math.min(q * w / 2, q * (w / 2 - 0.22)), Math.max(q * w / 2, q * (w / 2 - 0.22)), y + 0.08, y + 0.62, -0.42, 0.44, 0.08, c);
    for (let i = 0; i < n; i++) { const a = -w / 2 + 0.22 + i * s; k.soft(a + 0.008, a + s - 0.008, y + 0.34, y + 0.48, -0.42, 0.22, 0.05, light, 0.03); k.soft(a + 0.015, a + s - 0.015, y + 0.46, y + 0.86, 0.1, 0.3, 0.08, light); }
  }
  lowTable(u: number, y: number, d: number, col: RGB, s = 0.5) {
    const w = made('wood', col), g = made('plastic', 0x8f9c86);
    this.col(u - s, u + s, y + 0.36, y + 0.42, d - s, d + s);
    this.soft(u - s, u + s, y + 0.375, y + 0.42, d - s, d + s, 0.015, w);
    this.deco(u - s + 0.06, u + s - 0.06, y + 0.3, y + 0.375, d - s + 0.06, d + s - 0.06, w); this.deco(u - s + 0.08, u + s - 0.08, y + 0.1, y + 0.125, d - s + 0.08, d + s - 0.08, w);
    for (const a of [-1, 1]) for (const c of [-1, 1]) this.deco(u + a * (s - 0.08) - 0.028, u + a * (s - 0.08) + 0.028, y, y + 0.375, d + c * (s - 0.08) - 0.028, d + c * (s - 0.08) + 0.028, w);
    this.lathe(u, d, [[0.05, y + 0.42], [0.075, y + 0.47], [0.07, y + 0.52], [0.035, y + 0.57], [0.045, y + 0.6], [0.034, y + 0.6], [0.028, y + 0.56]], this.b.fine ? 20 : 10, g);
    this.leaves(u, y + 0.57, d, 7, 0.16, 0.22, 0.022);
  }
  /** dining table with four chairs */
  dining(u: number, y: number, d: number, cloth: RGB, chair: RGB) {
    cloth = made('cloth', cloth); chair = made('wood', chair);
    this.box(u - 0.5, u + 0.5, y + 0.72, y + 0.75, d - 0.5, d + 0.5, cloth, { sub: 6 }); this.deco(u - 0.06, u + 0.06, y, y + 0.7, d - 0.06, d + 0.06, DARK);
    for (let r = 0; r < 4; r++) this.sub(u, d, r).curtain(-0.505, 0.505, y + 0.48, y + 0.745, -0.5, cloth, 3, 0.012);
    this.deco(u - 0.05, u + 0.05, y + 0.75, y + 0.92, d - 0.05, d + 0.05, hex(0xffd9a0), 1.3);
    for (let r = 0; r < 4; r++) {
      const k = this.sub(u, d, r);
      k.deco(-0.22, 0.22, y + 0.42, y + 0.47, -1.0, -0.58, chair); k.deco(-0.22, 0.22, y + 0.47, y + 0.95, -1.04, -0.98, chair);
      for (const a of [-0.2, 0.17]) for (const c of [-0.98, -0.62]) k.deco(a, a + 0.03, y, y + 0.42, c, c + 0.03, DARK);
    }
    this.col(u - 0.75, u + 0.75, y, y + 0.9, d - 0.75, d + 0.75);
  }
  plant(u: number, y: number, d: number, h = 1.7) {
    const pot = made('plastic', h > 1.3 ? 0x6b625a : 0x94553a);
    this.col(u - 0.26, u + 0.26, y, y + 0.5, d - 0.26, d + 0.26);
    this.lathe(u, d, [[0.17, y], [0.25, y + 0.4], [0.25, y + 0.4], [0.275, y + 0.41], [0.275, y + 0.47], [0.24, y + 0.47], [0.23, y + 0.42]], this.b.fine ? 24 : 12, pot);
    this.lathe(u, d, [[0.24, y + 0.43], [0, y + 0.45]], 12, hex(0x3a2c20));
    this.leaves(u, y + 0.43, d, h > 1.3 ? 22 : 15, 0.55, h - 0.43, 0.075);
  }
  /** long leaves that arch out from one point, up to `high` tall and `wide` out */
  leaves(u: number, y: number, d: number, n: number, wide: number, high: number, w: number) {
    const b = this.b, [U, D] = this.map(u, d), S = 5;
    if (b.mb instanceof NoMesh) return;
    for (let i = 0; i < n; i++) {
      const r = (q: number) => Math.abs(Math.sin(i * 12.9898 + q * 7.7 + n) * 43758.5) % 1, a = i * 2.4 + r(1), out = wide * (0.45 + 0.55 * r(2)), top = high * (0.6 + 0.4 * r(3)), cu = Math.cos(a), sd = Math.sin(a), old = r(4) > 0.85;
      const q = hex(old ? 0x8a8a3c : r(5) > 0.5 ? 0x3c6a35 : 0x2f5730).multiplyScalar(0.8 + 0.4 * r(6));
      for (const s of [1, -1]) {
        const i0 = b.mb.count;
        for (let k = 0; k <= S; k++) {
          // up, over and down at the tip; widest past the middle, folded along the rib
          const t = k / S, x = out * t, v = top * (1.9 * t - (0.9 + 0.35 * r(7)) * t * t), e = w * Math.sin(Math.PI * Math.min(0.97, 0.12 + 0.85 * t)), g = b.N(-cu * s * 0.6, s, -sd * s * 0.6), L = b.shade(U + cu * x, y + v, D + sd * x, 0, 1, 0) * (s > 0 ? 0.85 + 0.3 * t : 0.7);
          for (const o of [-1, 0, 1]) { const P = b.P(U + cu * x - sd * e * o, y + v + Math.abs(o) * e * 0.3, D + sd * x + cu * e * o); b.mb.vert(P[0], P[1], P[2], g[0], g[1], g[2], q.clone().multiplyScalar(L * (o ? 1 : 0.8)), { aTile: [surface(made('plastic', q))] }); }
        }
        const f = (p: number, z: number, c: number) => (s > 0 ? b.mb.tri(p, z, c) : b.mb.tri(p, c, z));
        for (let k = 0; k < S; k++) for (const o of [0, 1]) { const p = i0 + k * 3 + o; f(p, p + 1, p + 3); f(p + 1, p + 4, p + 3); }
      }
    }
  }
  /** hanging light of glowing drops around a ring */
  chandelier(u: number, y: number, d: number, r: number, drop: number) {
    const [U, D] = this.map(u, d);
    this.b.light(U, y - drop, D, 1.1, y - 7, y + 0.1);
    for (const [k, n] of [[1, 20], [0.62, 13], [0.28, 6]]) for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, x = u + Math.cos(a) * r * k, z = d + Math.sin(a) * r * k, l = drop * (1.15 - 0.4 * k) + 0.18 * Math.sin(i * 2.7);
      this.deco(x - 0.05, x + 0.05, y - l - 0.32, y - l, z - 0.05, z + 0.05, hex(0xffe2ae), 1.7);
      this.deco(x - 0.006, x + 0.006, y - l, y, z - 0.006, z + 0.006, METAL);
    }
  }
  painting(u: number, y: number, d: number, w: number, h: number, seed: number) {
    // facing -d: a landscape in a few washes of colour, hills or sea behind palms, no two alike
    const r = (i: number) => Math.abs(Math.sin(i * 12.9898 + seed * 78.233) * 43758.5) % 1, b = this.b, fr = made('wood', r(1) > 0.5 ? 0x4a3320 : 0x8a6a3c), u0 = u - w / 2, y0 = y - h / 2;
    this.deco(u0 - 0.06, u0, y0 - 0.06, y0 + h + 0.06, d - 0.06, d, fr); this.deco(u0 + w, u0 + w + 0.06, y0 - 0.06, y0 + h + 0.06, d - 0.06, d, fr);
    this.deco(u0, u0 + w, y0 - 0.06, y0, d - 0.06, d, fr); this.deco(u0, u0 + w, y0 + h, y0 + h + 0.06, d - 0.06, d, fr);
    if (b.mb instanceof NoMesh) return;
    const SKY = [[0xd9b98a, 0x8aa4ac], [0xe0a878, 0x6a6f8c], [0xcfd3c6, 0x7f9fb0], [0xe6cf9a, 0xb4785a]][Math.floor(r(2) * 4)], LAND = [[0x8fa08c, 0x5f7a5c, 0x46603c, 0x2f4428], [0x9a8f86, 0x7a6a58, 0x6a5a36, 0x3c3a20], [0x7fa0a4, 0x3f7480, 0x9a8a5c, 0x4a5a34]][Math.floor(r(3) * 3)], N = 10, c = new THREE.Color();
    const [fu, fd] = this.dir(0, -1), nn = b.N(fu, 0, fd), mark = surface(made('wall', 0));
    for (let l = -1; l < 4; l++) {
      const i0 = b.mb.count, lo = l < 0 ? 0.3 : 0, hi = (x: number) => (l < 0 ? 1 : 0.62 - l * 0.14 + (0.1 - l * 0.012) * Math.sin(x * (3 + 4 * r(l + 9)) + 6 * r(l + 20)) + 0.03 * Math.sin(x * 17 + l * 3));
      for (let i = 0; i <= N; i++) for (const t of [0, 1]) {
        const x = i / N, v = t ? Math.min(1, hi(x)) : lo, U = u0 + w * x, Y = y0 + h * v, z = d - 0.03 - (l + 1) * 0.0025, [A, B] = this.map(U, z), P = b.P(A, Y, B);
        c.set(l < 0 ? SKY[t] : LAND[l]).multiplyScalar(b.shade(A, Y, B, fu, 0, fd) * (l < 0 ? 1 : t ? 1.12 : 0.8));
        b.mb.vert(P[0], P[1], P[2], nn[0], nn[1], nn[2], c, { aTile: [mark] });
      }
      for (let i = 0; i < N; i++) { const q = i0 + i * 2; b.mb.triFacing(q, q + 1, q + 2, ...nn); b.mb.triFacing(q + 1, q + 3, q + 2, ...nn); }
    }
  }
  column(u: number, y0: number, y1: number, d: number, col: RGB, s = 0.38) {
    this.box(u - s, u + s, y0, y1, d - s, d + s, col); this.deco(u - s - 0.06, u + s + 0.06, y0, y0 + 0.25, d - s - 0.06, d + s + 0.06, METAL); this.deco(u - s - 0.08, u + s + 0.08, y1 - 0.3, y1, d - s - 0.08, d + s + 0.08, hex(0xc9a45c));
  }

  /** shop open to a walkway at d = 0, going back to `deep`; stock depends on its kind */
  shop(w: number, deep: number, y: number, h: number, name: string, kind: number, accent: RGB, lower = false) {
    const W = w / 2, wall = hex([0xf1ece2, 0xe4e8ea, 0xefe2d0, 0x2f3338, 0xe9eee4][kind % 5]), r = (i: number) => Math.abs(Math.sin(i * 12.9898 + kind * 7.7) * 43758.5) % 1;
    const wood = made('wood', 0xa07c52);
    for (const u of [-W, W - 0.12]) this.box(u, u + 0.12, y, y + h, 0, deep, wall);
    this.box(-W, W, y, y + h, deep, deep + 0.12, wall);
    // sign band over the open front
    this.box(-W, W, y + 3, y + h, -0.12, 0.05, accent.clone().multiplyScalar(0.55), { sub: 3 });
    this.text(name, -W + 0.4, W - 0.4, y + 3.15, y + Math.min(h - 0.1, 3.95), -0.14, '#fff8e8');
    const [LU, LD] = this.map(0, deep * 0.5);
    this.b.light(LU, y + h - 0.3, LD, 0.75, y - 0.3, y + h);
    this.deco(-W * 0.6, W * 0.6, y + h - 0.12, y + h - 0.08, deep * 0.3, deep * 0.36, hex(0xfff6e4), 1.5); this.deco(-W * 0.6, W * 0.6, y + h - 0.12, y + h - 0.08, deep * 0.68, deep * 0.74, hex(0xfff6e4), 1.5);
    const tint = (i: number) => { const c = new THREE.Color(); c.setHSL((r(i) * 0.9 + kind * 0.13) % 1, 0.35 + 0.4 * r(i + 40), 0.35 + 0.35 * r(i + 80)); return c.lerp(new THREE.Color().setScalar((c.r + c.g + c.b) / 3), 0.25); };
    if (kind % 3 === 0) {
      // clothes on rails along both sides
      for (const s of [-1, 1]) for (let k = 0; k < 2; k++) {
        const d0 = 1.2 + k * (deep - 1.6) / 2, d1 = d0 + (deep - 3) / 2, u = s * (W - 0.6);
        this.deco(u - 0.02, u + 0.02, y + 1.62, y + 1.66, d0, d1, METAL);
        for (let d = d0 + 0.1, i = 0; d < d1 - 0.1; d += 0.17, i++) this.deco(u - 0.24, u + 0.24, y + 0.75 + 0.2 * r(i + k * 9), y + 1.6, d, d + 0.07, made('cloth', tint(Math.floor(i / 3) + k * 11 + s)));
        this.col(u - 0.28, u + 0.28, y, y + 1.7, d0, d1);
      }
      this.box(-0.8, 0.8, y, y + 0.85, deep * 0.4, deep * 0.4 + 0.9, wood, { sub: 6 });
      for (let i = 0; i < 6; i++) this.deco(-0.7 + (i % 3) * 0.5, -0.32 + (i % 3) * 0.5, y + 0.85, y + 0.93 + 0.1 * r(i), deep * 0.4 + 0.1 + (i > 2 ? 0.42 : 0), deep * 0.4 + 0.42 + (i > 2 ? 0.42 : 0), made('cloth', tint(i + 30)));
    } else if (kind % 3 === 1) {
      // shelves of boxed goods on three sides
      const shelf = (k: Kit, L: number) => {
        k.col(-L / 2, L / 2, y, y + 2.2, -0.42, 0);
        for (let s = 0; s < 5; s++) {
          k.deco(-L / 2, L / 2, y + 0.12 + s * 0.45, y + 0.16 + s * 0.45, -0.4, 0, wood);
          for (let x = -L / 2 + 0.05, i = 0; x < L / 2 - 0.25; i++) { const q = 0.16 + 0.2 * r(i + s * 13), hh = 0.18 + 0.18 * r(i + s * 7 + 3); k.deco(x, Math.min(x + q, L / 2), y + 0.16 + s * 0.45, y + 0.16 + s * 0.45 + hh, -0.34, -0.05, tint(Math.floor(i / 2) + s * 5)); x += q + 0.03; }
        }
      };
      shelf(this.sub(0, deep), w - 0.6); shelf(this.sub(-W + 0.12, deep / 2, 1), deep - 2.6); shelf(this.sub(W - 0.12, deep / 2, 3), deep - 2.6);
      this.box(-0.9, 0.9, y, y + 1, deep * 0.45, deep * 0.45 + 0.6, wood, { sub: 6 });
    } else {
      // counter with a menu wall, and a few tables: a cafe
      this.box(-W + 0.6, W - 1.6, y, y + 1.05, deep - 2.2, deep - 1.6, accent, { sub: 3 }); this.deco(-W + 0.55, W - 1.55, y + 1.05, y + 1.1, deep - 2.25, deep - 1.55, hex(0xe9e2d4));
      for (let i = 0; i < 3; i++) this.deco(-W + 1 + i * 1.5, -W + 2.2 + i * 1.5, y + 1.9, y + 2.7, deep - 0.06, deep - 0.02, DARK);
      this.deco(-W + 1, -W + 1.7, y + 1.1, y + 1.55, deep - 2.1, deep - 1.75, METAL);
      for (const [u, d] of [[-W * 0.5, 2], [W * 0.5, 2], [0, deep * 0.5]]) if (d < deep - 3.4) this.dining(u, y, d, hex(0xefe6d6), wood);
      if (!lower) this.b.people.push({ u: this.map(0, deep - 1.1)[0], d: this.map(0, deep - 1.1)[1], y, turn: this.facing(0, -1) });
    }
  }
  /** world heading of a direction in this kit's axes */
  facing(u: number, d: number) { const [a, b] = this.dir(u, d), f = this.b.f; return Math.atan2(f.ux * a + f.dx * b, f.uz * a + f.dz * b); }
  person(u: number, y: number, d: number, fu: number, fd: number, to?: [number, number], who?: Person['who'], lie?: number) {
    const [U, D] = this.map(u, d);
    this.b.people.push({ lie, u: U, d: D, y, turn: this.facing(fu, fd), to: to && this.map(...to), who });
  }

  /**
   * Escalator climbing along +d from (0, y0) to (run, y1), 1.1 m wide. up: steps move up, else down.
   */
  escalator(y0: number, y1: number, up: boolean) {
    const rise = y1 - y0, run = rise * 1.732, w = 0.55, b = this.b, V = 0.75, s = this.span(-w, w, 0, run);
    const [, dd] = this.dir(0, 1), [du] = this.dir(0, 1), alongD = Math.abs(dd) > 0.5, fwd = alongD ? dd > 0 : du > 0;
    const slope = { alongD, a: fwd ? y0 : y1, b: fwd ? y1 : y0 }, v = up ? V : -V;
    b.space.cols.push({ ...s, y0: -0.6, y1: 0, slope, belt: [du * v, dd * v] });
    for (const q of [-1, 1]) {
      const e = this.span(q > 0 ? w : -w - 0.22, q > 0 ? w + 0.22 : -w, -0.5, run + 0.5);
      b.space.cols.push({ ...e, y0: -0.7, y1: 1, slope });
      // cladding, glass and a black handrail
      const strip = (u0: number, u1: number, a: number, h: number, col: RGB, glow = 0) => this.ramp(u0, u1, y0, y1, run, a, h, col, glow);
      const [a, c] = q > 0 ? [w, w + 0.2] : [-w - 0.2, -w];
      strip(a, c, -0.65, 0.12, hex(0xb9bec1));
      strip(a + 0.05, c - 0.05, 0.95, 1.03, BLACK);
      const m = b.glass, i = m.count, u = (a + c) / 2, n = b.N(...((): [number, number, number] => { const [x, z] = this.dir(1, 0); return [x, 0, z]; })());
      for (const [d, y] of [[-0.3, y0 + 0.1], [run + 0.3, y1 + 0.1], [run + 0.3, y1 + 0.96], [-0.3, y0 + 0.96]]) { const p = this.P(u, y, d); m.vert(p[0], p[1], p[2], n[0], n[1], n[2]); }
      m.tri(i, i + 1, i + 2); m.tri(i, i + 2, i + 3);
    }
    this.ramp(-w - 0.2, w + 0.2, y0, y1, run, -0.72, -0.62, hex(0xd8dadb), 0);
    // comb plates
    this.deco(-w, w, y0 + 0.005, y0 + 0.03, -0.45, 0.35, METAL); this.deco(-w, w, y1 + 0.005, y1 + 0.03, run - 0.3, run + 0.45, METAL);
    // the steps: one strip that slides by one step and starts again
    const mb = new MeshBuilder(true, { aTile: 1 }), T = 0.4, R = T / 1.732, N = Math.floor(run / T) - 1;
    for (let k = 0; k < N; k++) {
      const d = k * T, y = y0 + k * R, sh = (yy: number) => b.shade(...((): [number, number, number] => { const [a, c] = this.map(0, d); return [a, yy, c]; })(), 0, 1, 0);
      const q = (pts: [number, number, number][], n: [number, number, number], col: RGB) => {
        const i = mb.count, nn = b.N(...n);
        for (const p of pts) { const P = this.P(...p); mb.vert(P[0], P[1], P[2], nn[0], nn[1], nn[2], col, { aTile: [0] }); }
        mb.triFacing(i, i + 1, i + 2, ...nn); mb.triFacing(i, i + 2, i + 3, ...nn);
      };
      const l = sh(y + 0.5), [fu, fd] = this.dir(0, -1);
      q([[-w, y + R, d], [w, y + R, d], [w, y + R, d + T], [-w, y + R, d + T]], [0, 1, 0], hex(0x6d7276).multiplyScalar(l));
      q([[-w, y + R, d], [w, y + R, d], [w, y + R, d + 0.04], [-w, y + R, d + 0.04]].map(([a, e, g]) => [a, e + 0.004, g]) as [number, number, number][], [0, 1, 0], hex(0xd8b23a).multiplyScalar(l));
      q([[-w, y, d], [w, y, d], [w, y + R, d], [-w, y + R, d]], [fu, 0, fd], hex(0x4a4e52).multiplyScalar(l));
    }
    const mesh = new THREE.Mesh(mb.build(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    mesh.renderOrder = -20;
    b.group.add(mesh);
    const p = this.P(0, y0, 0), e = this.P(0, y0 + R, T), dir = new THREE.Vector3(e[0] - p[0], R, e[2] - p[2]);
    b.belts.push({ mesh, dir: up ? dir : dir.clone(), t: up ? V / T : -V / T });
    return run;
  }
  private ramp(u0: number, u1: number, y0: number, y1: number, run: number, a: number, h: number, col: RGB, glow: number) {
    const E = 0.5, pts = (u: number, o: number): [number, number, number][] => [[u, y0 + o, -E], [u, y0 + o, 0], [u, y1 + o, run], [u, y1 + o, run + E]];
    const b = this.b;
    const strip = (A: [number, number, number][], B: [number, number, number][], n: [number, number, number]) => {
      const [nu, nd] = this.dir(n[0], n[2]), nn = b.N(nu, n[1], nd), i = b.mb.count;
      for (let k = 0; k < 4; k++) for (const p of [A[k], B[k]]) { const P = this.P(...p), [mu, md] = this.map(p[0], p[2]); b.mb.vert(P[0], P[1], P[2], nn[0], nn[1], nn[2], col.clone().multiplyScalar(glow || b.shade(mu, p[1], md, nu, n[1], nd)), { aTile: [0] }); }
      for (let k = 0; k < 3; k++) { const q = i + k * 2; b.mb.triFacing(q, q + 1, q + 2, ...nn); b.mb.triFacing(q + 1, q + 3, q + 2, ...nn); }
    };
    strip(pts(u0, h), pts(u1, h), [0, 1, 0]); strip(pts(u0, a), pts(u1, a), [0, -1, 0]);
    strip(pts(u0, a), pts(u0, h), [-1, 0, 0]); strip(pts(u1, a), pts(u1, h), [1, 0, 0]);
  }

  /** lift whose doors face -d, centred here */
  lift(stops: Stop[], o: { glass?: boolean; heights?: number[]; wall?: RGB } = {}) { const l = new Lift(this, stops, o); this.b.lifts.push(l); return l; }

  /** the little house a lift comes up in on a roof, open towards -d */
  roofHut(y: number, col = hex(0xd6d3cc)) {
    this.room(-4, 4, y - 0.6, y + 5, -5, 3.5);
    // the roof itself, open where the lift comes up
    this.col(-4, 4, y - 1, y, -5, -1.35); this.col(-4, 4, y - 1, y, 1.1, 3.5); this.col(-4, -1.2, y - 1, y, -1.35, 1.1); this.col(1.2, 4, y - 1, y, -1.35, 1.1);
    for (const s of [-1, 1]) { this.out(s * 1.75 - 0.2, s * 1.75 + 0.2, y, y + 3.3, -3.4, 1.9, col); this.col(s * 1.75 - 0.2, s * 1.75 + 0.2, y, y + 3.3, -3.4, 1.9); }
    this.out(-1.95, 1.95, y, y + 3.3, 1.6, 1.9, col); this.col(-1.95, 1.95, y, y + 3.3, 1.6, 1.9);
    this.out(-2.2, 2.2, y + 3.3, y + 3.55, -3.8, 2.1, hex(0x8f8c86));
    this.out(-1.55, -1.0, y, y + 3.3, -3.4, -3.2, col); this.out(1.0, 1.55, y, y + 3.3, -3.4, -3.2, col); this.out(-1.0, 1.0, y + 2.5, y + 3.3, -3.4, -3.2, col);
    this.col(-1.55, -1.0, y, y + 3.3, -3.4, -3.2); this.col(1.0, 1.55, y, y + 3.3, -3.4, -3.2);
    const [U, D] = this.map(0, -2.3);
    this.b.light(U, y + 2.9, D, 0.9, y - 0.4, y + 3.2);
    this.b.panel(...this.quad(-1.55, 1.55, y + 0.02, -3.2, -1.4), [0, 1, 0], hex(0xb8b0a2), 0, 0.6);
    this.deco(-1.55, 1.55, y + 3.2, y + 3.3, -3.2, -1.4, WHITE);
    this.deco(-0.4, 0.4, y + 3.15, y + 3.2, -2.6, -2.1, hex(0xfff0d6), 1.6);
    this.text('LIFT', -0.9, 0.9, y + 2.65, y + 3.15, -3.42, '#ffffff', '#1c3f5c');
  }
}

/** put the ceiling fittings in at the end, so that every light is known when surfaces are lit */
export function finishFittings(b: Interior) {
  const list = (b as unknown as { fit?: [number, number, number, number, number, number, RGB][] }).fit ?? [];
  const k = b.kit();
  for (const [a, c, y0, y1, d0, d1, col] of list) k.deco(a, c, y0, y1, d0, d1, col, 1.6);
}

const CAB = { w: 1.2, d: 1.1, h: 2.5 }, WALL = 0.25, DOOR = 0.75;

/** A lift that really travels up its shaft. */
export class Lift {
  y: number;
  at = 0;
  private target = 0;
  private v = 0;
  private open = 1;
  private wait = 0;
  private cab = new THREE.Group();
  private cabDoors: THREE.Mesh[] = [];
  private landing: THREE.Mesh[][] = [];
  private floorCol: Col; private roofCol: Col; private frontCol: Col;
  private doorCols: Col[] = [];
  readonly u: number; readonly d: number;

  constructor(readonly k: Kit, readonly stops: Stop[], o: { glass?: boolean; heights?: number[]; wall?: RGB }) {
    const b = k.b, { w, d } = CAB, wall = o.wall ?? hex(0x8d8676), lo = stops[0].y, hi = stops[stops.length - 1].y;
    [this.u, this.d] = k.map(0, 0);
    this.y = lo;
    k.room(-w - WALL, w + WALL, lo - 0.6, hi + 3.4, -d - 0.5, d + WALL);
    // shaft: sides and back all the way up; the front has a door at every stop
    k.col(-w - WALL, -w, lo - 0.5, hi + 3.3, -d - WALL, d + WALL); k.col(w, w + WALL, lo - 0.5, hi + 3.3, -d - WALL, d + WALL);
    k.col(-w, w, lo - 0.5, hi + 3.3, d, d + WALL);
    k.col(-w, -DOOR, lo - 0.5, hi + 3.3, -d - WALL, -d); k.col(DOOR, w, lo - 0.5, hi + 3.3, -d - WALL, -d);
    const steel = new THREE.MeshBasicMaterial({ color: hex(0xa9adb0).multiplyScalar(0.9) }), clear = new THREE.MeshStandardMaterial({ color: 0xbfd8dc, roughness: 0.06, metalness: 0.2, transparent: true, opacity: 0.25, depthWrite: false });
    const turn = Math.atan2(b.f.dx, b.f.dz) + (k.rot * Math.PI) / 2;
    const leaf = (g: THREE.Object3D) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(DOOR, 2.3, 0.05), o.glass ? clear : steel);
      if (!o.glass) { const e = new THREE.Mesh(new THREE.BoxGeometry(0.02, 2.3, 0.056), new THREE.MeshBasicMaterial({ color: 0x55595c })); e.position.x = DOOR / 2 - 0.01; m.add(e); }
      m.renderOrder = -18; m.rotation.y = turn;
      m.traverse((q) => { q.renderOrder = -18; });
      g.add(m);
      return m;
    };
    stops.forEach((s, i) => {
      const H = o.heights?.[i] ?? 3.2, y = s.y;
      if (!o.glass) {
        k.deco(-w - WALL, -DOOR, y, y + H, -d - WALL, -d, wall); k.deco(DOOR, w + WALL, y, y + H, -d - WALL, -d, wall); k.deco(-DOOR, DOOR, y + 2.3, y + H, -d - WALL, -d, wall);
        k.deco(-w - WALL, -w, y, y + H, -d, d + WALL, wall); k.deco(w, w + WALL, y, y + H, -d, d + WALL, wall); k.deco(-w, w, y, y + H, d, d + WALL, wall);
      } else for (const a of [-w - WALL, w]) for (const c of [-d - WALL, d]) k.deco(a, a + WALL, y, y + H + 0.4, c, c + WALL, METAL);
      // brass surround, call button and the floor's name
      k.deco(-DOOR - 0.08, -DOOR, y, y + 2.38, -d - WALL - 0.04, -d - WALL, hex(0xc9a45c)); k.deco(DOOR, DOOR + 0.08, y, y + 2.38, -d - WALL - 0.04, -d - WALL, hex(0xc9a45c)); k.deco(-DOOR, DOOR, y + 2.3, y + 2.38, -d - WALL - 0.04, -d - WALL, hex(0xc9a45c));
      k.deco(DOOR + 0.2, DOOR + 0.32, y + 1.05, y + 1.25, -d - WALL - 0.03, -d - WALL, hex(0xffc060), 1.5);
      k.text(s.name, -1.4, 1.4, y + 2.45, y + 2.75, -d - WALL - 0.05, '#ffe9b8', '#1b1d20');
      this.landing.push([leaf(b.group), leaf(b.group)]);
      const c = k.col(-DOOR, DOOR, y - 0.1, y + 2.4, -d - WALL, -d);
      this.doorCols.push(c);
    });
    this.floorCol = k.col(-w - 0.02, w + 0.02, lo - 0.3, lo, -d - WALL, d); this.roofCol = k.col(-w, w, lo + CAB.h, lo + CAB.h + 0.2, -d, d);
    this.frontCol = k.col(-DOOR, DOOR, lo, lo + 2.4, -d, -d + 0.06);
    this.frontCol.off = true;
    // the car
    const cb = new MeshBuilder(true, { aTile: 1 });
    const put = (u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, col: RGB) => {
      const e = new Interior('cab', b.f); e.mb = cb; e.ambient = 0.7; e.kit(k.cu, k.cd, k.rot).box(u0, u1, y0, y1, d0, d1, col, { solid: false, sub: 9 });
    };
    put(-w, w, -0.06, 0.01, -d - 0.1, d, hex(0x4a3f35));
    put(-w, w, CAB.h, CAB.h + 0.08, -d, d, hex(0xf0ece2)); put(-w * 0.6, w * 0.6, CAB.h - 0.03, CAB.h, -d * 0.6, d * 0.6, hex(0xfff3d8).multiplyScalar(1.5));
    if (!o.glass) {
      const wood = hex(0x8a6644);
      put(-w, -w + 0.03, 0, CAB.h, -d, d, wood); put(w - 0.03, w, 0, CAB.h, -d, d, wood); put(-w, w, 0, CAB.h, d - 0.03, d, hex(0xa5abad));
      put(-w, -DOOR, 0, CAB.h, -d, -d + 0.03, METAL); put(DOOR, w, 0, CAB.h, -d, -d + 0.03, METAL); put(-DOOR, DOOR, 2.3, CAB.h, -d, -d + 0.03, METAL);
    }
    for (const a of [-w + 0.05, w - 0.1]) put(a, a + 0.05, 0.9, 0.96, -d + 0.2, d - 0.1, hex(0xd9dcdd));
    put(DOOR + 0.08, w - 0.08, 0.9, 1.7, -d + 0.03, -d + 0.05, DARK);
    for (let i = 0; i < Math.min(8, stops.length); i++) put(DOOR + 0.17, DOOR + 0.27, 1.0 + i * 0.13, 1.08 + i * 0.13, -d + 0.05, -d + 0.06, hex(0xffd58a).multiplyScalar(1.4));
    const cm = new THREE.MeshBasicMaterial({ vertexColors: true });
    indoor.mats.push(cm);
    const mesh = new THREE.Mesh(cb.build(), cm);
    mesh.renderOrder = -20;
    this.cab.add(mesh);
    this.cabDoors = [leaf(this.cab), leaf(this.cab)];
    b.group.add(this.cab);
    this.place();
  }

  /** the player's feet are in the car */
  inside(u: number, y: number, d: number) {
    const [a, b] = this.local(u, d);
    return Math.abs(a) < CAB.w + 0.1 && b > -CAB.d - 0.12 && b < CAB.d + 0.1 && Math.abs(y - this.y) < 1.2;
  }
  private local(u: number, d: number): [number, number] {
    const x = u - this.u, z = d - this.d, r = this.k.rot;
    return r === 0 ? [x, z] : r === 1 ? [z, -x] : r === 2 ? [-x, -z] : [-z, x];
  }
  /** the stop whose doors the player is standing at, or -1 */
  landingNear(u: number, y: number, d: number) {
    const [a, b] = this.local(u, d);
    if (Math.abs(a) > 1.8 || b > -CAB.d || b < -CAB.d - 2.4) return -1;
    return this.stops.findIndex((s) => Math.abs(s.y - y) < 1);
  }
  get moving() { return this.target !== this.at || this.v > 0; }
  isOpenAt(i: number) { return !this.moving && this.at === i && this.open > 0.6; }
  go(i: number) {
    if (this.moving || i < 0 || i >= this.stops.length) return;
    this.wait = 0;
    this.target = i;
  }
  /** returns true while the player is being carried */
  update(dt: number, p: { u: number; y: number; d: number }) {
    const inside = this.inside(p.u, p.y, p.d), near = this.landingNear(p.u, p.y, p.d) === this.at;
    let door = this.open;
    if (this.target !== this.at) {
      const [, b] = this.local(p.u, p.d);
      const inDoorway = inside && b < -CAB.d + 0.35;
      door = inDoorway ? 1 : 0;
      if (this.open < 0.02) {
        const goal = this.stops[this.target].y, left = Math.abs(goal - this.y);
        if (!inside && left > 14) { this.y = goal - Math.sign(goal - this.y) * 9; this.v = 5; } // nobody aboard: don't keep people waiting
        else {
          this.v = Math.min(18, this.v + 4 * dt, Math.sqrt(2 * 4 * left) + 0.15);
          const step = Math.min(left, this.v * dt);
          this.y += Math.sign(goal - this.y) * step;
          if (left - step < 0.01) { this.y = goal; this.at = this.target; this.v = 0; this.wait = 0; }
        }
      }
    } else {
      this.wait = inside || near ? 0 : this.wait + dt;
      door = this.wait > 5 ? 0 : near || inside ? 1 : this.open > 0.5 ? 1 : 0;
    }
    this.open = THREE.MathUtils.clamp(this.open + Math.sign(door - this.open) * Math.min(Math.abs(door - this.open), dt * 1.5), 0, 1);
    this.place();
    return inside;
  }
  get speed() { return this.v; }
  private place() {
    this.cab.position.y = this.y;
    this.floorCol.y0 = this.y - 0.3; this.floorCol.y1 = this.y;
    this.roofCol.y0 = this.y + CAB.h; this.roofCol.y1 = this.y + CAB.h + 0.2;
    this.frontCol.y0 = this.y; this.frontCol.y1 = this.y + 2.4;
    const o = this.open, s = o * o * (3 - 2 * o) * (DOOR - 0.03);
    const put = (m: THREE.Mesh, side: number, y: number, d: number) => {
      const p = this.k.P(side * (DOOR / 2 + s), y + 1.15, d);
      m.position.set(p[0], p[1], p[2]);
      if (side > 0) m.scale.x = -1;
    };
    this.cabDoors.forEach((m, i) => put(m, i ? 1 : -1, 0, -CAB.d + 0.0));
    this.landing.forEach((l, i) => l.forEach((m, j) => {
      const here = this.at === i && !this.v;
      const p = this.k.P((j ? 1 : -1) * (DOOR / 2 + (here ? s : 0)), this.stops[i].y + 1.15, -CAB.d - 0.13);
      m.position.set(p[0], p[1], p[2]);
      if (j) m.scale.x = -1;
      m.visible = true;
    }));
    this.doorCols.forEach((c, i) => { c.off = this.at === i && !this.v && o > 0.55; });
    this.frontCol.off = o > 0.55;
  }
}
