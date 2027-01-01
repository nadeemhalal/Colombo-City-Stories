import * as THREE from 'three';
import type { CityData, Flat } from '../types';
import { MeshBuilder } from './geom';
import { RoadIndex } from './roads';
import { wearNoise } from './lamplight';

// The railway: a bed of stones, sleepers, and rails with a head, a web and a foot. Sri Lanka runs on the broad gauge,
// 1,676 mm. The stones and the sleepers are painted by the shader, which costs nothing however many kilometres there are.

/** middle of each rail from the middle of the track, and the top of it above the ground (m) */
export const RAIL_X = 0.873, RAIL_TOP = 0.2;
/** where a street crosses, the rails lie in its surface */
const SUNK = 0.083, CROWN = 0.05, RAMP = 3, HALF = 2.15;

/** a place along a track: across it (nx, nz, longer on the outside of a bend), metres along, and 0 (free) to 1 (in a street) */
export interface Along { x: number; z: number; nx: number; nz: number; s: number; sunk: number }

/** the track with a point where it bends, at both edges of every street it crosses, and at least every 50 m */
export function layTrack(p: Flat, street: (x: number, z: number) => boolean): Along[] {
  const n = p.length / 2, cum = [0], out: Along[] = [];
  for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]));
  const at = (i: number, s: number): [number, number] => { const L = cum[i + 1] - cum[i] || 1, t = (s - cum[i]) / L; return [p[i * 2] + (p[i * 2 + 2] - p[i * 2]) * t, p[i * 2 + 1] + (p[i * 2 + 3] - p[i * 2 + 1]) * t]; };
  const where = (s: number) => { let i = 0; while (i < n - 2 && cum[i + 1] < s) i++; return at(i, s); };
  const total = cum[n - 1];
  if (n < 2 || total < 0.5) return out;
  // the streets on the way
  const cuts: [number, number][] = [];
  let from = -1;
  for (let i = 0, s = 0; s <= total; s += 1) {
    while (i < n - 2 && cum[i + 1] < s) i++;
    const [x, z] = at(i, s), dx = p[i * 2 + 2] - p[i * 2], dz = p[i * 2 + 3] - p[i * 2 + 1], L = Math.hypot(dx, dz) || 1, a = (-dz / L) * RAIL_X, b = (dx / L) * RAIL_X;
    const on = street(x, z) || street(x + a, z + b) || street(x - a, z - b);
    if (on && from < 0) from = s - 1;
    if (!on && from >= 0) { cuts.push([from, s]); from = -1; }
  }
  if (from >= 0) cuts.push([from, total]);
  const marks = new Set<number>();
  for (const c of cum) marks.add(c);
  for (const [a, b] of cuts) for (const s of [a - RAMP, a, b, b + RAMP]) if (s > 0 && s < total) marks.add(s);
  const list = [...marks].sort((a, b) => a - b), all: number[] = [];
  list.forEach((s, i) => { if (i) { const a = list[i - 1], k = Math.ceil((s - a) / 50); for (let j = 1; j < k; j++) all.push(a + ((s - a) * j) / k); } if (!i || s - all[all.length - 1] > 0.02) all.push(s); });
  for (const s of all) {
    let sunk = 0;
    for (const [a, b] of cuts) sunk = Math.max(sunk, 1 - Math.max(0, Math.max(a - s, s - b)) / RAMP);
    const [x, z] = where(s), b = where(Math.max(0, s - 0.3)), f = where(Math.min(total, s + 0.3));
    let ax = x - b[0], az = z - b[1], cx = f[0] - x, cz = f[1] - z;
    const la = Math.hypot(ax, az), lc = Math.hypot(cx, cz);
    if (la > 1e-6) { ax /= la; az /= la; } else { ax = cx / lc; az = cz / lc; }
    if (lc > 1e-6) { cx /= lc; cz /= lc; } else { cx = ax; cz = az; }
    let mx = ax + cx, mz = az + cz;
    const m = Math.hypot(mx, mz);
    if (m < 0.2) { mx = cx; mz = cz; } else { mx /= m; mz /= m; }
    const k = 1 / Math.max(0.5, mx * cx + mz * cz);
    out.push({ x, z, nx: -mz * k, nz: mx * k, s, sunk: Math.max(0, sunk) });
  }
  return out;
}

/** the parts of a line that are not simply the trains' own line drawn a second time: for 60 m and more closer beside it than
 *  two tracks can be. (Where one branches off the other they are close for less than that.) */
export function apart(p: Flat, routes: Flat[], close = 2.4): Flat[] {
  const own = new RoadIndex(routes.map((q) => ({ p: q, w: 1, t: 5 }) as never)), pts: [number, number, boolean, number][] = [];
  let s = 0;
  for (let i = 0; i + 1 < p.length; i += 2) {
    const L = i ? Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]) : 0, n = Math.max(1, Math.ceil(L / 6));
    for (let k = i ? 1 : n; k <= n; k++) { const t = k / n, x = i ? p[i - 2] + (p[i] - p[i - 2]) * t : p[0], z = i ? p[i - 1] + (p[i + 1] - p[i - 1]) * t : p[1]; if (i) s += L / n; pts.push([x, z, !!own.nearest(x, z, close, () => true), s]); }
  }
  for (let i = 0; i < pts.length;) { let j = i; while (j < pts.length && pts[j][2] === pts[i][2]) j++; if (pts[i][2] && pts[j - 1][3] - pts[i][3] < 60) for (let k = i; k < j; k++) pts[k][2] = false; i = j; }
  if (!pts.some((q) => q[2])) return [p];
  const out: Flat[] = [];
  let run: number[] = [];
  for (const q of pts) { if (q[2]) { if (run.length > 2) out.push(run); run = []; } else run.push(q[0], q[1]); }
  if (run.length > 2) out.push(run);
  return out;
}

const STONES = /* glsl */ `
  float th(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  vec2 th2(vec2 p) { return vec2(th(p), th(p + 71.7)); }
  float line(float d, float half_, float px) { return 1.0 - smoothstep(half_ - px, half_ + px, abs(d)); }
`;
const PAINT = /* glsl */ `
  vec2 tk = vTrack.xy;
  float tpx = max(length(vec2(dFdx(tk.x), dFdy(tk.x))), length(vec2(dFdx(tk.y), dFdy(tk.y))));
  float broad = texture2D(uWearN, tk / vec2(9.0, 23.0)).r, mid = texture2D(uWearN, tk / 1.9 + 0.4).r;
  float ax = abs(tk.x);
  // the edge of the bed is where the stones have rolled to
  if (ax > 1.72 + 0.43 * mid + 0.1 * th(floor(tk * 19.0))) discard;
  vec2 tbump = vec2(0.0);
  float far = smoothstep(0.02, 0.055, tpx), trough = 0.0;
  // stones: granite, brown with the rust off the brakes near the rails, oily in the middle
  vec3 stone = vec3(0.235, 0.22, 0.2) * (0.72 + 0.5 * broad);
  vec3 tone = stone;
  if (far < 1.0) {
    vec2 g = tk * 15.0, c = floor(g), f = g - c, off = vec2(0.0); float d1 = 9.0, d2 = 9.0; vec2 who = c;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 o = vec2(float(i), float(j)), r = o + 0.15 + 0.7 * th2(c + o) - f; float d = dot(r, r); if (d < d1) { d2 = d1; d1 = d; who = c + o; off = r; } else if (d < d2) d2 = d; }
    float gap = smoothstep(0.02, 0.16, sqrt(d2) - sqrt(d1)), h = th(who + 3.1);
    tone = stone * (0.55 + 1.0 * h) * mix(vec3(1.0), vec3(1.14, 1.0, 0.84), th(who + 9.7)) * mix(0.3, 1.0, gap);
    tbump = (-off * 0.8 + (th2(who) - 0.5) * 0.9) * gap * (1.0 - far);
    trough = (1.0 - gap) * (1.0 - far);
  }
  vec3 bed = mix(tone, stone * 0.92, far);
  bed = mix(bed, bed * vec3(1.15, 0.72, 0.48), 0.75 * (1.0 - smoothstep(0.08, 0.45, abs(ax - 0.873))));
  bed = mix(bed, bed * vec3(0.42, 0.4, 0.38), 0.65 * (1.0 - smoothstep(0.1, 0.55, ax)) * smoothstep(0.25, 0.6, broad));
  // weeds and dust creep in from the sides
  bed = mix(bed, vec3(0.16, 0.17, 0.075), 0.6 * smoothstep(1.45, 2.1, ax) * smoothstep(0.42, 0.62, mid));
  // sleepers: every 65 cm, none quite like the next
  float n = floor(tk.y / 0.65), sh = th(vec2(n, vTrack.z)), d = tk.y - (n + 0.5) * 0.65 - (sh - 0.5) * 0.03 - tk.x * (th(vec2(n, 5.5)) - 0.5) * 0.02;
  float wood = step(0.5, fract(vTrack.z)), halfL = mix(1.36, 1.38 + 0.05 * sh, wood), sp = max(tpx, 0.004);
  float on = line(d, 0.125, sp) * line(tk.x, halfL, sp);
  float grain = texture2D(uWearN, tk * mix(vec2(1.7, 1.7), vec2(0.45, 7.0), wood) + sh * 7.0).r;
  vec3 slab = mix(vec3(0.3, 0.28, 0.245) * (0.75 + 0.45 * sh), vec3(0.15, 0.115, 0.085) * (0.65 + 0.9 * sh), wood) * (0.55 + 0.9 * grain);
  slab = mix(slab, slab * vec3(0.95, 0.66, 0.46), 0.7 * (1.0 - smoothstep(0.1, 0.34, abs(ax - 0.873))));
  slab = mix(slab, slab * 0.5, 0.55 * (1.0 - smoothstep(0.1, 0.6, ax)));
  // stones lie over their ends and edges here and there
  on *= 1.0 - 0.85 * step(0.8, th(floor(tk * 15.0))) * smoothstep(0.07, 0.125, max(abs(d), ax - halfL + 0.125)) * (1.0 - far);
  // in the shade of the sleeper's edge
  bed *= 1.0 - 0.55 * line(d, 0.16, max(sp, 0.02)) * line(tk.x, halfL + 0.03, 0.03);
  // plates and clips that hold the rail
  float clip_ = line(d, 0.075, sp) * line(ax - 0.873, 0.135, sp);
  slab = mix(slab, vec3(0.13, 0.065, 0.035) * (0.8 + 0.6 * grain), clip_);
  // from far off they run together
  float blur = smoothstep(0.16, 0.5, tpx);
  on = mix(on, 0.385 * line(tk.x, 1.37, sp), blur);
  tbump = mix(tbump, vec2(0.0, 1.0) * sign(d) * smoothstep(0.1, 0.125, abs(d)) * 0.9 * (1.0 - blur), on);
  diffuseColor.rgb = mix(bed, slab, on);
`;
const TILT = /* glsl */ `
  {
    vec3 p1 = dFdx(-vViewPosition), p2 = dFdy(-vViewPosition); vec2 u1 = dFdx(vTrack.xy), u2 = dFdy(vTrack.xy);
    float det = u1.x * u2.y - u2.x * u1.y;
    vec3 T = (p1 * u2.y - p2 * u1.y) * sign(det), B = (p2 * u1.x - p1 * u2.x) * sign(det);
    T /= max(length(T), 1e-6); B /= max(length(B), 1e-6);
    vec3 nn = normal + (T * tbump.x + B * tbump.y) * 0.7;
    normal = nn / max(length(nn), 1e-4);
  }
`;
export function bedMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.96 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWearN = wearNoise;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aTrack; varying vec3 vTrack;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTrack = aTrack;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vTrack; uniform sampler2D uWearN;${STONES}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${PAINT}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${TILT}`);
  };
  m.customProgramCacheKey = () => 'track-bed-v2';
  return m;
}

/** every track in the city: the bed, the shiny top of the rails, and their rusty sides */
export function buildTracks(city: CityData): { bed: MeshBuilder; top: MeshBuilder; sides: MeshBuilder } {
  const bed = new MeshBuilder(false, { aTrack: 3 }), top = new MeshBuilder(), sides = new MeshBuilder(), streets = new RoadIndex(city.roads), routes = city.trains?.routes ?? [];
  const lay = (line: Flat, wood: boolean, id: number) => {
    const pts = layTrack(line, (x, z) => streets.on(x, z, 0.4));
    if (pts.length < 2) return;
    const kind = id + (wood ? 0.75 : 0.25), y = CROWN + (id % 7) * 0.0012, rows: number[][] = [], rails: number[][] = [], rust: number[][] = [];
    for (const q of pts) {
      const v = (o: number, h: number) => bed.vert(q.x + q.nx * o, h, q.z + q.nz * o, 0, 1, 0, undefined, { aTrack: [o, q.s, kind] });
      rows.push([v(-HALF, 0.022), v(-1.5, y), v(1.5, y), v(HALF, 0.022)]);
      const h = RAIL_TOP + (SUNK - RAIL_TOP) * q.sunk, L = Math.hypot(q.nx, q.nz) || 1, ux = q.nx / L, uz = q.nz / L, t: number[] = [], r: number[] = [];
      for (const c of [-RAIL_X, RAIL_X]) {
        t.push(top.vert(q.x + q.nx * (c - 0.037), h, q.z + q.nz * (c - 0.037)), top.vert(q.x + q.nx * (c + 0.037), h, q.z + q.nz * (c + 0.037)));
        for (const s of [-1, 1]) {
          // head, under it the web, and the foot spread out on the sleeper
          const p = (o: number, yy: number, n: number, up: number) => sides.vert(q.x + q.nx * (c + s * o), yy, q.z + q.nz * (c + s * o), ux * s * n, up, uz * s * n), low = Math.min(h - 0.002, 0.07);
          r.push(p(0.037, h - 0.001, 1, 0), p(0.037, h - 0.036, 1, 0), p(0.012, h - 0.046, 0.9, 0.2), p(0.012, Math.min(h - 0.05, 0.095), 0.8, 0.5), p(0.07, low, 0.35, 0.93));
        }
      }
      rails.push(t); rust.push(r);
    }
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const A = rows[i - 1], B = rows[i];
      for (let k = 0; k < 3; k++) { bed.triFacing(A[k], A[k + 1], B[k], 0, 1, 0); bed.triFacing(A[k + 1], B[k + 1], B[k], 0, 1, 0); }
      for (const k of [0, 2]) { const p = rails[i - 1], q = rails[i]; top.triFacing(p[k], p[k + 1], q[k], 0, 1, 0); top.triFacing(p[k + 1], q[k + 1], q[k], 0, 1, 0); }
      const p = rust[i - 1], q = rust[i];
      for (let e = 0; e < 4; e++) for (let k = 0; k < 4; k++) {
        const u = e * 5 + k, s = e % 2 ? 1 : -1, wx = a.nx * s, wz = a.nz * s;
        sides.triFacing(p[u], p[u + 1], q[u], wx, 0.3, wz); sides.triFacing(p[u + 1], q[u + 1], q[u], wx, 0.3, wz);
      }
    }
  };
  routes.forEach((p, i) => lay(p, false, i));
  city.rails.flatMap((p) => apart(p, routes)).forEach((p, i) => lay(p, true, i + 2));
  return { bed, top, sides };
}
