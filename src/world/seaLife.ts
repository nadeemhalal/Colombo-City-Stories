import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// What lives in the sea off Colombo: sharks with a fin above the water, blue whales that come up to blow, leap and show
// their tails, and octopuses on the floor for whoever dives. All of them are kept near the camera and nowhere else.

type Paint = (x: number, y: number, z: number) => [number, number, number];
const vertex = (g: THREE.BufferGeometry, paint: Paint) => {
  const n = g.index ? g.toNonIndexed() : g, p = n.getAttribute('position'), c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) c.set(paint(p.getX(i), p.getY(i), p.getZ(i)), i * 3);
  n.setAttribute('color', new THREE.BufferAttribute(c, 3));
  n.deleteAttribute('uv');
  return n;
};
/** a body from rings along z: [z, half width, half height, height of the middle], tail first */
function hull(rings: [number, number, number, number][], sides: number, paint: Paint) {
  const pos: number[] = [], idx: number[] = [];
  for (const [z, w, h, y] of rings) for (let k = 0; k < sides; k++) { const a = (k / sides) * Math.PI * 2; pos.push(Math.cos(a) * w, y + Math.sin(a) * h, z); }
  for (let r = 0; r + 1 < rings.length; r++) for (let k = 0; k < sides; k++) { const a = r * sides + k, b = r * sides + ((k + 1) % sides), c = a + sides, d = b + sides; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  g.computeVertexNormals();
  return vertex(g, paint);
}
/** a fin: an outline with a little thickness in the middle and sharp edges. across: which way it is thin */
function fin(outline: [number, number, number][], across: [number, number, number], thick: number, paint: Paint) {
  const n = outline.length, mid = [0, 1, 2].map((k) => outline.reduce((a, p) => a + p[k], 0) / n), pos: number[] = [];
  for (const s of [1, -1]) for (let i = 0; i < n; i++) {
    const a = outline[i], b = outline[(i + 1) % n], m = mid.map((v, k) => v + across[k] * thick * s);
    pos.push(...(s > 0 ? [...a, ...b, ...m] : [...b, ...a, ...m]));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return vertex(g, paint);
}
const both = (o: [number, number, number][]) => [o, o.map(([x, y, z]) => [-x, y, z] as [number, number, number])];

/** 3.9 m, nose at +z */
function sharkShape() {
  const back: Paint = (_x, y, z) => { const k = THREE.MathUtils.smoothstep(y + 0.05 * Math.sin(z * 5), -0.1, 0.02); return [0.55 - 0.485 * k, 0.57 - 0.49 * k, 0.58 - 0.48 * k]; }, grey: Paint = () => [0.06, 0.075, 0.092], dark: Paint = () => [0.01, 0.01, 0.012];
  const parts = [
    hull([[-1.75, 0.02, 0.05, 0.04], [-1.5, 0.05, 0.08, 0.03], [-1.1, 0.12, 0.16, 0.02], [-0.6, 0.23, 0.28, 0], [0, 0.34, 0.39, 0], [0.5, 0.37, 0.4, 0], [1, 0.33, 0.34, 0.01], [1.4, 0.26, 0.25, 0.03], [1.7, 0.17, 0.15, 0.06], [1.92, 0.07, 0.06, 0.08], [1.98, 0.005, 0.005, 0.08]], 14, back),
    fin([[0, 0.33, 0.45], [0, 0.66, 0.1], [0, 0.98, -0.16], [0, 0.72, -0.14], [0, 0.34, -0.2]], [1, 0, 0], 0.035, grey),
    fin([[0, 0.14, -0.95], [0, 0.27, -1.15], [0, 0.13, -1.2]], [1, 0, 0], 0.015, grey),
    fin([[0, 0.05, -1.5], [0, 0.45, -1.95], [0, 0.78, -2.25], [0, 0.35, -2.02], [0, 0.03, -1.86]], [1, 0, 0], 0.025, grey),
    fin([[0, 0.03, -1.5], [0, -0.28, -1.85], [0, -0.46, -2.02], [0, -0.2, -1.9], [0, 0.04, -1.8]], [1, 0, 0], 0.02, grey),
    ...both([[0.28, -0.14, 0.75], [0.7, -0.27, 0.3], [1.05, -0.38, -0.05], [0.7, -0.28, 0.08], [0.28, -0.16, 0.2]]).map((o) => fin(o, [0, 1, 0], 0.03, grey)),
    // the mouth, a dark bow under the nose, with teeth in it; eyes; five gills
    fin([[-0.19, -0.13, 1.36], [0, -0.1, 1.66], [0.19, -0.13, 1.36], [0, -0.15, 1.5]], [0, 1, 0], 0.03, dark),
    ...[-1, 1].map((s) => vertex(new THREE.SphereGeometry(0.03, 6, 5).translate(s * 0.2, 0.1, 1.5), dark)),
  ];
  for (let i = 0; i < 9; i++) { const a = -0.14 + i * 0.035, z = 1.6 - Math.abs(a) * 1.3; parts.push(vertex(new THREE.ConeGeometry(0.013, 0.05, 4).rotateX(Math.PI).translate(a, -0.13, z), () => [0.85, 0.85, 0.8])); }
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) parts.push(vertex(new THREE.BoxGeometry(0.012, 0.22, 0.014).translate(s * (0.335 + i * 0.006), 0, 1.02 - i * 0.07), dark));
  return mergeGeometries(parts);
}
/** a blue whale of 23 m, nose at +z */
function whaleShape() {
  const spot = (x: number, y: number, z: number) => Math.sin(x * 2.1 + z * 1.3) * Math.sin(z * 2.7 - y * 1.9) * 0.5 + Math.sin(z * 5.1 + y * 4 + x * 3) * 0.3;
  const skin: Paint = (x, y, z) => { const b = THREE.MathUtils.smoothstep(-y, 0.5, 1.3), k = 1 + 0.28 * spot(x, y, z), g = b * (z > 1 ? 0.75 + 0.25 * Math.sign(Math.sin(x * 9)) : 0.8); return [(0.09 + 0.17 * g) * k, (0.135 + 0.17 * g) * k, (0.18 + 0.16 * g) * k]; }, fins: Paint = () => [0.085, 0.13, 0.17];
  return mergeGeometries([
    hull([[-10.6, 0.1, 0.16, 0.2], [-9.6, 0.24, 0.42, 0.18], [-8, 0.5, 0.78, 0.12], [-6, 0.92, 1.1, 0.05], [-3.5, 1.35, 1.42, 0], [-0.5, 1.62, 1.62, 0], [2.5, 1.72, 1.66, -0.04], [5, 1.66, 1.5, -0.08], [7.2, 1.5, 1.2, -0.1], [9.2, 1.18, 0.86, -0.12], [10.6, 0.72, 0.5, -0.12], [11.3, 0.24, 0.18, -0.1], [11.4, 0.02, 0.02, -0.1]], 20, skin),
    // the ridge to the blowhole, the small fin far back, flippers, and the flukes
    hull([[5.9, 0.03, 0.03, 1.28], [6.3, 0.2, 0.17, 1.26], [6.9, 0.22, 0.2, 1.1], [7.8, 0.12, 0.1, 0.98], [9.6, 0.03, 0.04, 0.68]], 8, fins),
    fin([[0, 0.95, -5.6], [0, 1.45, -6.5], [0, 1.42, -6.75], [0, 0.82, -7.1]], [1, 0, 0], 0.06, fins),
    ...both([[1.35, -0.75, 5.4], [2.4, -1.25, 4.4], [3.5, -1.7, 2.9], [3.2, -1.65, 2.7], [2.2, -1.25, 3.5], [1.4, -0.85, 4.2]]).map((o) => fin(o, [0, 1, 0], 0.1, fins)),
    ...both([[0, 0.2, -10], [1.1, 0.2, -10.5], [2.4, 0.22, -11.5], [2.9, 0.22, -12.1], [1.5, 0.2, -11.9], [0.35, 0.2, -11.6], [0, 0.2, -11.3]]).map((o) => fin(o, [0, 1, 0], 0.1, fins)),
    ...[-1, 1].map((s) => vertex(new THREE.SphereGeometry(0.09, 7, 6).translate(s * 1.36, -0.35, 7.2), () => [0.01, 0.01, 0.012])),
  ]);
}
const ARMS = 8, JOINTS = 11;
/** an octopus: the bag of its body behind the eyes, and eight arms. aArm: how far along an arm, and which way it points */
function octopusShape() {
  const red: Paint = (x, y, z) => { const k = 0.8 + 0.3 * Math.sin(x * 21 + z * 17) * Math.sin(y * 19 + z * 9); return [0.48 * k, 0.17 * k, 0.1 * k]; }, parts: THREE.BufferGeometry[] = [];
  const mark = (g: THREE.BufferGeometry, f: (i: number) => [number, number]) => { const n = g.getAttribute('position').count, a = new Float32Array(n * 2); for (let i = 0; i < n; i++) a.set(f(i), i * 2); g.setAttribute('aArm', new THREE.BufferAttribute(a, 2)); return g; };
  const rest = (g: THREE.BufferGeometry) => mark(g, () => [0, 0]);
  parts.push(rest(vertex(new THREE.SphereGeometry(0.24, 14, 10).scale(1, 0.95, 1.45).rotateX(0.55).translate(0, 0.42, -0.26), red)), rest(vertex(new THREE.SphereGeometry(0.17, 12, 8).scale(1.1, 0.9, 1).translate(0, 0.24, 0.04), red)));
  for (const s of [-1, 1]) parts.push(rest(vertex(new THREE.SphereGeometry(0.06, 8, 6).translate(s * 0.14, 0.36, 0.1), red)), rest(vertex(new THREE.SphereGeometry(0.035, 8, 6).scale(1, 0.6, 1).translate(s * 0.175, 0.37, 0.115), () => [0.9, 0.75, 0.3])), rest(vertex(new THREE.BoxGeometry(0.01, 0.012, 0.045).translate(s * 0.209, 0.37, 0.118), () => [0.01, 0.01, 0.01])));
  for (let k = 0; k < ARMS; k++) {
    const turn = ((k + 0.5) / ARMS) * Math.PI * 2, pos: number[] = [], idx: number[] = [], S = 7;
    for (let j = 0; j <= JOINTS; j++) {
      const t = j / JOINTS, r = 0.075 * (1 - t) ** 0.8 + 0.006, out = 0.1 + t * 1.25, y = 0.2 * (1 - t) ** 2 + 0.05 + 0.09 * t * Math.sin(k * 2.4) + 0.12 * t ** 4, curl = 0.5 * t * t * (k % 2 ? 1 : -1);
      const a = turn + curl;
      for (let i = 0; i < S; i++) { const q = (i / S) * Math.PI * 2; pos.push(Math.sin(a) * out + Math.cos(a) * Math.cos(q) * r, y + Math.sin(q) * r, Math.cos(a) * out - Math.sin(a) * Math.cos(q) * r); }
    }
    for (let j = 0; j < JOINTS; j++) for (let i = 0; i < S; i++) { const a = j * S + i, b = j * S + ((i + 1) % S); idx.push(a, a + S, b, b, a + S, b + S); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const order = idx.map((i) => Math.floor(i / S) / JOINTS);
    parts.push(mark(vertex(g, (x, y, z) => (y < 0.05 + 0.02 * Math.sin(x * 60 + z * 50) ? [0.72, 0.55, 0.42] : red(x, y, z))), (i) => [order[i], turn]));
  }
  return mergeGeometries(parts);
}

/** a skin that swims by itself. Each animal has its own clock (x), strength (y) and how far it draws its arms in (z) */
function skin(move: string, shine: number, head = '') {
  const own = { value: new THREE.Vector3(0, 1, 0) }, m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: shine, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uOwn = own;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nuniform vec3 uOwn; ${head}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${move}`);
  };
  m.customProgramCacheKey = () => `sea-life-${move.length}`;
  return { m, own: own.value };
}
const SIDE = 'float k1 = 1.0 - clamp((position.z + 2.0) / 3.2, 0.0, 1.0); transformed.x += sin(uOwn.x + position.z * 1.5) * 0.34 * k1 * k1 * uOwn.y + 0.03 * sin(uOwn.x + 2.0);';
const UPDOWN = 'float k1 = 1.0 - clamp((position.z + 12.0) / 15.0, 0.0, 1.0); transformed.y += sin(uOwn.x + position.z * 0.22) * 1.9 * k1 * k1 * uOwn.y;';
const CRAWL = `float t1 = aArm.x; vec2 away = vec2(sin(aArm.y), cos(aArm.y));
  transformed.xz += vec2(-away.y, away.x) * sin(uOwn.x + aArm.y * 3.0 - t1 * 5.0) * 0.2 * t1 * uOwn.y;
  transformed.y += max(sin(uOwn.x * 0.8 + aArm.y * 2.0 - t1 * 3.0), 0.0) * 0.16 * t1 * uOwn.y;
  transformed.xz = mix(transformed.xz, vec2(transformed.x * 0.22, 0.25 + t1 * 1.35), t1 * uOwn.z); transformed.y = mix(transformed.y, 0.25, t1 * uOwn.z);`;

interface Beast { mesh: THREE.Mesh; own: THREE.Vector3; here: boolean; x: number; y: number; z: number; h: number; pitch: number; v: number; t: number; state: string }
export interface SeaScene {
  cam: THREE.Vector3;
  /** how deep the sea is (0 or less on land and on the beach), and only the sea */
  deep(x: number, z: number): number;
  /** how high the water stands */
  level(x: number, z: number): number;
  /** the swimmer, and how far he is under */
  me: { x: number; y: number; z: number; depth: number } | null;
  warm: boolean;
}

const DROPS = 420;
export class SeaLife {
  readonly group = new THREE.Group();
  readonly sharks: Beast[] = [];
  readonly whales: Beast[] = [];
  readonly octopuses: Beast[] = [];
  /** a shark has begun to go round him */
  onShark: () => void = () => {};
  /** it bites */
  onBite: () => void = () => {};
  /** a whale blows or falls back into the water this far from the camera, this hard (0 to 1) */
  onSplash: (far: number, hard: number) => void = () => {};
  private clock = 0;
  private lookT = 0;
  /** seconds until the sharks take an interest again */
  private calm = 12;
  private drops: { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; life: number; size: number; slow: number }[] = [];
  private next = 0;
  private spray: THREE.InstancedMesh;
  private o = new THREE.Object3D();

  constructor(private rand: () => number = Math.random) {
    this.group.name = 'sea-life';
    const put = (list: Beast[], n: number, geo: THREE.BufferGeometry, move: string, shine: number, head = '') => {
      for (let i = 0; i < n; i++) {
        const { m, own } = skin(move, shine, head), mesh = new THREE.Mesh(geo, m);
        mesh.rotation.order = 'YXZ'; mesh.frustumCulled = false; mesh.visible = false;
        list.push({ mesh, own, here: false, x: 0, y: 0, z: 0, h: 0, pitch: 0, v: 0, t: 0, state: '' });
        this.group.add(mesh);
      }
    };
    put(this.sharks, 3, sharkShape(), SIDE, 0.45); put(this.whales, 2, whaleShape(), UPDOWN, 0.35); put(this.octopuses, 2, octopusShape(), CRAWL, 0.55, 'attribute vec2 aArm;');
    for (let i = 0; i < DROPS; i++) this.drops.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, life: 1, size: 0, slow: 0 });
    // spray: soft white puffs turned to the camera
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const g = c.getContext('2d');
    if (g) { const q = g.createRadialGradient(16, 16, 0, 16, 16, 16); q.addColorStop(0, '#fff'); q.addColorStop(0.5, '#888'); q.addColorStop(1, '#000'); g.fillStyle = q; g.fillRect(0, 0, 32, 32); }
    this.spray = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, alphaMap: new THREE.CanvasTexture(c), transparent: true, opacity: 0.5, depthWrite: false }), DROPS);
    this.spray.frustumCulled = false; this.spray.visible = false; this.spray.renderOrder = 2;
    this.group.add(this.spray);
  }

  /** how bright the spray is */
  light(night: number) { (this.spray.material as THREE.MeshBasicMaterial).color.setScalar(1 - night * 0.85); }

  private puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, slow: number) {
    Object.assign(this.drops[this.next], { x, y, z, vx, vy, vz, t: life, life, size, slow });
    this.next = (this.next + 1) % DROPS;
  }
  /** a place to come from, this far from the camera and this deep; false when there is none just there */
  private place(b: Beast, s: SeaScene, near: number, far: number, least: number, most = Infinity) {
    for (let i = 0; i < 6; i++) {
      const a = this.rand() * Math.PI * 2, r = near + (far - near) * this.rand(), x = s.cam.x + Math.sin(a) * r, z = s.cam.z + Math.cos(a) * r, d = s.deep(x, z);
      if (d < least || d > most) continue;
      b.here = true; b.x = x; b.z = z; b.h = this.rand() * Math.PI * 2; b.pitch = 0; b.own.z = 0;
      return true;
    }
    return false;
  }
  /** ahead, but never into water shallower than this: it turns away */
  private ahead(b: Beast, s: SeaScene, dt: number, least: number) {
    const look = b.v * 2 + 3;
    if (s.deep(b.x + Math.sin(b.h) * look, b.z + Math.cos(b.h) * look) < least) {
      const left = s.deep(b.x + Math.sin(b.h + 0.9) * look, b.z + Math.cos(b.h + 0.9) * look), right = s.deep(b.x + Math.sin(b.h - 0.9) * look, b.z + Math.cos(b.h - 0.9) * look);
      b.h += (left > right ? 1 : -1) * dt * 1.2;
    }
    const nx = b.x + Math.sin(b.h) * b.v * dt, nz = b.z + Math.cos(b.h) * b.v * dt;
    if (s.deep(nx, nz) > least * 0.7) { b.x = nx; b.z = nz; } else b.h += dt * 2;
  }
  private static turn(b: Beast, to: number, most: number) { const d = Math.atan2(Math.sin(to - b.h), Math.cos(to - b.h)); b.h += THREE.MathUtils.clamp(d, -most, most); return Math.abs(d); }

  private shark(b: Beast, i: number, s: SeaScene, dt: number) {
    const gone = Math.hypot(b.x - s.cam.x, b.z - s.cam.z), { me } = s;
    if (!b.here || gone > 260) { b.here = false; if (this.lookT > 0 || !this.place(b, s, me ? 35 : 50, me ? 70 : 170, 5)) return; b.state = 'cruise'; b.t = 4 + this.rand() * 14; b.v = 1.6; b.y = s.level(b.x, b.z) - 2.5; }
    const top = s.level(b.x, b.z), floor = -0.4 - s.deep(b.x, b.z);
    let want = b.y, speed = 1.7;
    b.t -= dt;
    const prey = me && s.deep(me.x, me.z) > 5 ? me : null, d = prey ? Math.hypot(prey.x - b.x, prey.z - b.z) : Infinity;
    if (!prey && (b.state === 'circle' || b.state === 'strike')) { b.state = 'leave'; b.t = 8; }
    if (b.state === 'cruise') {
      b.h += Math.sin(this.clock * 0.25 + i * 2.2) * 0.22 * dt;
      // never far off: it comes round again, past one side of him
      if (gone > (me ? 42 : 85) + i * 12) { SeaLife.turn(b, Math.atan2(s.cam.x - b.x, s.cam.z - b.z) + 0.35 * (i % 2 ? 1 : -1), dt * 0.7); speed = 2.6; }
      // now and then along the top, with the fin out of the water
      want = Math.sin(this.clock * 0.09 + i * 2.1) > -0.15 ? top - 0.58 : top - Math.min(6, Math.max(1.5, (top - floor) * 0.5));
      if (b.t < 0 && i === 0 && prey && d < 90 && this.calm <= 0) { b.state = 'circle'; b.t = 13; this.onShark(); }
    } else if (b.state === 'circle' && prey) {
      // round and round, closer each time
      const r = 5 + b.t * 0.9, a = Math.atan2(b.x - prey.x, b.z - prey.z) + 0.75;
      SeaLife.turn(b, Math.atan2(prey.x + Math.sin(a) * r - b.x, prey.z + Math.cos(a) * r - b.z), dt * 1.9);
      speed = d > r + 15 ? 6 : 3.6; want = prey.depth > 1 ? prey.y : top - 0.55;
      if (b.t < 0) { b.state = 'strike'; b.t = 6; }
    } else if (b.state === 'strike' && prey) {
      SeaLife.turn(b, Math.atan2(prey.x - b.x, prey.z - b.z), dt * 3.2);
      speed = 8; want = prey.y - 0.15;
      if (d < 2 && Math.abs(prey.y - b.y) < 1.6) { this.onBite(); this.foam(prey.x, top, prey.z, 46, 2.8); b.state = 'leave'; b.t = 9; this.calm = 26; }
      else if (b.t < 0) { b.state = 'leave'; b.t = 8; this.calm = 18; }
    } else {
      speed = 4.5; want = top - 4;
      if (b.t < 0) { b.state = 'cruise'; b.t = 6; }
    }
    b.v += (speed - b.v) * Math.min(1, dt * 1.5);
    this.ahead(b, s, dt, 3.5);
    const was = b.y;
    b.y += THREE.MathUtils.clamp(Math.max(floor + 0.8, want) - b.y, -dt * 2.4, dt * 2.4);
    b.pitch += ((dt > 0 ? -Math.atan2((b.y - was) / dt, Math.max(1, b.v)) * 0.7 : 0) - b.pitch) * Math.min(1, dt * 3);
    b.own.x += dt * (2.2 + b.v * 1.1); b.own.y = 0.7 + Math.min(0.6, b.v * 0.07);
  }

  private foam(x: number, y: number, z: number, n: number, force: number) {
    for (let i = 0; i < n; i++) { const a = this.rand() * 6.283, r = this.rand(); this.puff(x + Math.sin(a) * r * force * 0.5, y, z + Math.cos(a) * r * force * 0.5, Math.sin(a) * force * (0.3 + 0.7 * r), force * (0.8 + 1.3 * this.rand()), Math.cos(a) * force * (0.3 + 0.7 * r), 0.6 + force * 0.14 + this.rand() * 0.7, (0.1 + force * 0.11) * (0.4 + this.rand()), 0.5); }
    this.onSplash(Math.hypot(x - this.eye.x, z - this.eye.z), Math.min(1, force / 9));
  }
  private eye = new THREE.Vector3();

  private whale(b: Beast, i: number, s: SeaScene, dt: number) {
    const gone = Math.hypot(b.x - s.cam.x, b.z - s.cam.z), diver = !!s.me && s.me.depth > 1;
    if (!b.here || gone > 1700 || (diver && gone > 220 && b.state === 'deep')) {
      b.here = false;
      if (this.lookT > 0 || !(this.place(b, s, diver ? 45 : 110, diver ? 85 : i ? 1300 : 420, 24) || this.place(b, s, 400, 1500, 24))) return;
      b.state = 'deep'; b.t = 3 + this.rand() * 9; b.v = 3; b.y = -0.4 - Math.min(14, s.deep(b.x, b.z) - 6);
    }
    const top = s.level(b.x, b.z), nose = () => [b.x + Math.sin(b.h) * 6.2, b.z + Math.cos(b.h) * 6.2] as const;
    b.t -= dt;
    let want = b.y, speed = 3, tilt = 0;
    if (b.state === 'deep') {
      want = -0.4 - Math.min(13, s.deep(b.x, b.z) - 5); b.h += Math.sin(this.clock * 0.11 + i * 3) * 0.05 * dt;
      if (gone > 260 + i * 220) SeaLife.turn(b, Math.atan2(s.cam.x - b.x, s.cam.z - b.z) + (i ? 0.3 : -0.3), dt * 0.2);
      if (b.t < 0) { b.state = this.rand() < 0.3 ? 'run' : 'up'; b.t = b.state === 'run' ? 2.4 : 60; }
    } else if (b.state === 'up') {
      want = top - 0.95;
      if (b.y > top - 1.6) { b.state = 'blow'; b.t = 15; b.own.z = 0; }
    } else if (b.state === 'blow') {
      // along the top with its back out, breathing: three tall blows
      want = top - 0.95 + 0.35 * Math.sin(this.clock * 0.9); speed = 2.6;
      const k = Math.floor((15 - b.t) / 4.6);
      if (k >= b.own.z && k < 3) { b.own.z = k + 1; const [x, z] = nose(); for (let n = 0; n < 60; n++) { const up = 5 + this.rand() * 6.5; this.puff(x, top + 0.9, z, (this.rand() - 0.5) * 1.4, up, (this.rand() - 0.5) * 1.4, 1.6 + this.rand() * 1.5, (0.35 + up * 0.08) * (0.5 + this.rand()), 1.3); } this.onSplash(gone, 0.35); }
      if (b.t < 0) { b.state = 'fluke'; b.t = 7; b.own.z = 0; }
    } else if (b.state === 'fluke') {
      // the back bends over, and the tail comes up out of the water last of all
      const k = 1 - b.t / 7; tilt = 0.95 * Math.sin(Math.PI * Math.min(1, k * 0.95)); want = top - 1.2 - 15 * k * k * k - 2.4 * Math.sin(Math.PI * Math.min(1, k)); speed = 2.2;
      b.y = want;
      if (b.t < 0) { b.state = 'deep'; b.t = 22 + this.rand() * 30; }
    } else if (b.state === 'run') {
      // down, and then straight up
      want = top - 13; speed = 6; tilt = -0.5 * (1 - b.t / 2.4);
      if (b.t < 0) { b.state = 'leap'; b.t = 4.6; b.own.z = 0; }
    } else if (b.state === 'leap') {
      const t = 4.6 - b.t; speed = 5; tilt = THREE.MathUtils.lerp(-1.05, 0.55, THREE.MathUtils.smoothstep(t, 0.9, 3.7));
      b.y = top - 13 + 19.2 * t - 4.9 * t * t;
      if (!b.own.z && b.y > top - 6) { b.own.z = 1; const [x, z] = nose(); this.foam(x, top, z, 90, 7); }
      if (b.own.z === 1 && t > 2.6 && b.y < top + 1.5) { b.own.z = 2; const [x, z] = nose(); this.foam(b.x, top, b.z, 160, 11); this.foam(x, top, z, 120, 10); }
      want = b.y;
      if (b.t < 0) { b.state = 'deep'; b.t = 25 + this.rand() * 25; b.own.z = 0; }
    }
    b.v += (speed - b.v) * Math.min(1, dt * 0.8);
    this.ahead(b, s, dt, 20);
    b.y += THREE.MathUtils.clamp(want - b.y, -dt * 2.2, dt * 2.2);
    b.pitch += ((tilt || THREE.MathUtils.clamp((b.y - want) * 0.06, -0.3, 0.3)) - b.pitch) * Math.min(1, dt * (b.state === 'leap' ? 5 : 1.5));
    b.own.x += dt * (b.state === 'leap' ? 4 : 1.1); b.own.y = b.state === 'blow' ? 0.35 : 0.8;
  }

  private octopus(b: Beast, i: number, s: SeaScene, dt: number) {
    const { me } = s, gone = Math.hypot(b.x - s.cam.x, b.z - s.cam.z);
    if (!me || me.depth < 0.35 || gone > 42) b.here = false;
    if (!b.here) { if (!me || me.depth < 0.35 || this.lookT > 0 || !this.place(b, s, 9, 26, 2.5)) return; b.state = 'crawl'; b.v = 0.25; b.t = 2; b.y = -0.4 - s.deep(b.x, b.z); }
    const floor = -0.4 - s.deep(b.x, b.z), d = me ? Math.hypot(me.x - b.x, me.y - b.y, me.z - b.z) : 99;
    b.t -= dt;
    if (b.state === 'crawl') {
      b.h += Math.sin(this.clock * 0.35 + i * 4) * 0.5 * dt; b.v = 0.12 + 0.2 * Math.max(0, Math.sin(this.clock * 0.7 + i));
      if (me && d < 3.2) { b.state = 'flee'; b.t = 2.6; b.h = Math.atan2(b.x - me.x, b.z - me.z); b.v = 5; for (let k = 0; k < 10; k++) this.ink(b); }
    } else { b.v *= Math.exp(-dt * 0.9); if (b.t < 0) { b.state = 'crawl'; } }
    this.ahead(b, s, dt, 2);
    const up = b.state === 'flee' ? Math.min(1.6, Math.max(0, -0.4 - 1.2 - floor)) : 0;
    b.y += (floor + 0.02 + up - b.y) * Math.min(1, dt * 1.8);
    // it swims backwards, its arms trailing behind it
    b.own.z += ((b.state === 'flee' ? 1 : 0) - b.own.z) * Math.min(1, dt * 4);
    b.own.x += dt * 1.6; b.own.y = b.state === 'flee' ? 0.3 : 1; b.pitch = 0;
  }
  private ink(b: Beast) { this.puff(b.x, b.y + 0.3, b.z, (this.rand() - 0.5) * 1.4, this.rand() * 0.9, (this.rand() - 0.5) * 1.4, 2.5 + this.rand(), 0.6, -1); }

  update(dt: number, s: SeaScene) {
    this.clock += dt; this.calm -= s.me ? dt : 0; this.eye.copy(s.cam);
    // (new ones are looked for in one step only, every so often)
    if (this.lookT <= 0) this.lookT = 0.7; else this.lookT -= dt;
    this.sharks.forEach((b, i) => this.shark(b, i, s, dt));
    this.whales.forEach((b, i) => this.whale(b, i, s, dt));
    this.octopuses.forEach((b, i) => this.octopus(b, i, s, dt));
    for (const list of [this.sharks, this.whales, this.octopuses]) for (const b of list) {
      b.mesh.visible = b.here || s.warm;
      b.mesh.position.set(b.x, b.y, b.z);
      b.mesh.rotation.set(b.pitch, list === this.octopuses && b.state === 'flee' ? b.h + Math.PI : b.h, 0);
    }
    let n = 0;
    for (const q of this.drops) {
      if (q.t <= 0) continue;
      q.t -= dt;
      const ink = q.slow < 0, k = Math.exp(-dt * Math.abs(q.slow));
      q.vx *= k; q.vz *= k; q.vy = ink ? q.vy * k : q.vy * k - (q.slow > 1 ? 2.2 : 9.8) * dt;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      const a = q.t / q.life, size = q.size * (1.6 - a) * Math.min(1, a * 3);
      if (q.t <= 0 || size < 0.01) continue;
      this.o.position.set(q.x, q.y, q.z); this.o.scale.setScalar(size); this.o.lookAt(s.cam); this.o.updateMatrix();
      this.spray.setMatrixAt(n, this.o.matrix);
      this.spray.setColorAt(n++, this.tone.setScalar(ink ? 0.02 : 1));
    }
    this.spray.count = n; this.spray.visible = n > 0 || s.warm;
    if (n) { this.spray.instanceMatrix.needsUpdate = true; this.spray.instanceColor!.needsUpdate = true; }
  }
  private tone = new THREE.Color();
}
