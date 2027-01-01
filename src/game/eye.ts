import * as THREE from 'three';
import { helicopter, type Airframe } from '../player/aircraftModels';
import type { Collision } from '../world/collision';

/** how high it flies over the streets, how fast, and how wide its circle is */
const HIGH = 46, FAST = 46, ROUND = 30;
/** how far to the side it can still make him out */
export const REACH = 130;

/** under a roof, a bridge or indoors: nobody up there can see him. Looks up from just over his head */
export function covered(c: Pick<Collision, 'pointBlocked'>, x: number, y: number, z: number): boolean {
  for (let h = 2.2; h < 16; h += 0.6) if (c.pointBlocked(x, y + h, z)) return true;
  return false;
}

/** The police helicopter: comes at five stars, circles over him with its light on him, and loses him only under cover. */
export class Eye {
  group = new THREE.Group();
  pos = new THREE.Vector3(); heading = 0;
  /** there, or on its way there or back */
  on = false;
  /** it has him in its light */
  sees = false;
  private frame: Airframe | null = null;
  private vel = new THREE.Vector3();
  private light = new THREE.Vector3();
  private pool: THREE.Mesh | null = null; private beam: THREE.Mesh | null = null;
  private T = 0; private lookT = 0; private leaving = false;
  private up = new THREE.Vector3(0, 1, 0); private to = new THREE.Vector3();

  constructor(private collision: Pick<Collision, 'pointBlocked' | 'groundAt'>) { this.group.name = 'police-helicopter'; this.group.visible = false; }

  private build() {
    if (this.frame) return;
    // white over dark blue, with a lamp under the nose
    this.frame = helicopter(0xf2f4f6, 0x14305e);
    this.frame.group.rotation.order = 'YXZ';
    const g = new THREE.RingGeometry(0.001, 1, 40, 8).rotateX(-Math.PI / 2), fade = (o: THREE.BufferGeometry, at: (i: number) => number, c: THREE.Color) => {
      const n = o.getAttribute('position').count, a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { const k = at(i); a.set([c.r * k, c.g * k, c.b * k], i * 3); }
      o.setAttribute('color', new THREE.BufferAttribute(a, 3));
    };
    // both are light only: added to what is there, and nothing at their edges
    const m = () => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide });
    fade(g, (i) => { const q = g.getAttribute('position'), r = Math.min(1, Math.hypot(q.getX(i), q.getZ(i))); return (1 - r * r) * (r > 0.7 ? 0.75 : 1); }, new THREE.Color(0xfff6e0));
    this.pool = new THREE.Mesh(g, m());
    const k = new THREE.CylinderGeometry(0.05, 1, 1, 28, 1, true).translate(0, -0.5, 0);
    fade(k, (i) => (k.getAttribute('position').getY(i) > -0.5 ? 1 : 0.12), new THREE.Color(0xdfe9ff));
    this.beam = new THREE.Mesh(k, m());
    this.pool.renderOrder = this.beam.renderOrder = 6;
    this.pool.frustumCulled = this.beam.frustumCulled = false;
    this.group.add(this.frame.group, this.pool, this.beam);
  }

  /** from beyond the houses */
  come(x: number, z: number) {
    if (this.on && !this.leaving) return;
    this.build();
    if (!this.on) {
      const a = Math.random() * Math.PI * 2;
      this.pos.set(x + Math.sin(a) * 420, HIGH + 30, z + Math.cos(a) * 420);
      this.vel.set(0, 0, 0); this.light.set(x, 0, z); this.heading = a + Math.PI;
    }
    this.on = true; this.leaving = false; this.sees = false; this.lookT = 0;
    this.group.visible = true;
  }
  leave() { if (this.on) { this.leaving = true; this.sees = false; } }
  /** gone at once (somewhere else, another scene) */
  off() { this.on = this.leaving = this.sees = false; this.group.visible = false; }

  /** x, z: where they think he is; him: where he really is, and whether he is out of its sight altogether; night 0 to 1 */
  update(dt: number, x: number, z: number, him: { x: number; y: number; z: number; hidden: boolean }, night: number) {
    if (!this.on || dt <= 0) return;
    this.T += dt;
    const p = this.pos, away = Math.hypot(p.x - x, p.z - z);
    // round him, or off and away
    const a = this.T * 0.32, tx = this.leaving ? p.x + (p.x - x) + Math.sin(a) : x + Math.sin(a) * ROUND, tz = this.leaving ? p.z + (p.z - z) + Math.cos(a) : z + Math.cos(a) * ROUND;
    if (this.leaving && away > 480) { this.off(); return; }
    const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz) || 1, v = Math.hypot(this.vel.x, this.vel.z);
    // anything tall on the way it goes, or wants to go: up first, and no nearer until it is over it
    const look = (y: number, far: number) => {
      let near = this.collision.pointBlocked(p.x, y, p.z) ? 0 : Infinity;
      for (const [ux, uz] of v > 1 ? [[this.vel.x / v, this.vel.z / v], [dx / d, dz / d]] : [[dx / d, dz / d]]) for (let s = 5; s <= far && s < near; s += 5) if (this.collision.pointBlocked(p.x + ux * s, y, p.z + uz * s)) near = s;
      return near;
    };
    const wall = look(p.y - 9, 110), sp = Math.min(FAST, d * 0.85, Math.max(0, wall - 16) * 0.55), ease = 1 - Math.exp(-(wall < 60 ? 4 : 1.5) * dt);
    this.vel.x += ((dx / d) * sp - this.vel.x) * ease; this.vel.z += ((dz / d) * sp - this.vel.z) * ease;
    const over = wall === Infinity && look(p.y - 15, 60) < Infinity;
    this.vel.y += ((wall < Infinity ? 26 : over ? 0 : Math.max(-7, Math.min(9, (HIGH + (this.leaving ? 50 : 0) - p.y) * 0.5))) - this.vel.y) * (1 - Math.exp(-3 * dt));
    p.addScaledVector(this.vel, dt);
    const want = Math.hypot(this.vel.x, this.vel.z) > 9 ? Math.atan2(this.vel.x, this.vel.z) : Math.atan2(x - p.x, z - p.z), turn = Math.atan2(Math.sin(want - this.heading), Math.cos(want - this.heading));
    this.heading += Math.max(-1.3 * dt, Math.min(1.3 * dt, turn));

    if ((this.lookT -= dt) <= 0) { this.lookT = 0.25; this.sees = !this.leaving && !him.hidden && Math.hypot(him.x - p.x, him.z - p.z) < REACH && !covered(this.collision, him.x, him.y, him.z) && this.clear(him); }
    // the light: on him, or sweeping about where he was last seen
    const s = this.T * 0.8, gx = this.sees ? him.x : x + Math.sin(s) * 13, gz = this.sees ? him.z : z + Math.sin(s * 1.37 + 1) * 13, lx = gx - this.light.x, lz = gz - this.light.z, l = Math.hypot(lx, lz), by = l > 1e-4 ? Math.min(1, ((this.sees ? 9 + l * 4 : 12) * dt) / l) : 0;
    this.light.x += lx * by; this.light.z += lz * by; this.light.y = this.collision.groundAt(this.light.x, this.light.z, this.sees ? him.y : 0, 0.5);
    this.draw(dt, night);
  }
  private clear(him: { x: number; y: number; z: number }) {
    const p = this.pos, dx = p.x - him.x, dy = p.y - him.y - 1.6, dz = p.z - him.z, n = Math.max(2, Math.ceil(Math.hypot(dx, dy, dz) / 3));
    for (let i = 1; i < n; i++) if (this.collision.pointBlocked(him.x + (dx * i) / n, him.y + 1.6 + (dy * i) / n, him.z + (dz * i) / n)) return false;
    return true;
  }
  private draw(dt: number, night: number) {
    const f = this.frame!, g = f.group, v = this.vel, sx = Math.sin(this.heading), sz = Math.cos(this.heading);
    g.position.copy(this.pos);
    g.rotation.set(Math.max(-0.1, Math.min(0.28, (v.x * sx + v.z * sz) * 0.007)), this.heading, Math.max(-0.3, Math.min(0.3, -(v.x * sz - v.z * sx) * 0.012)));
    for (const s of f.spinners) s.o.rotation[s.axis] += s.k * 24 * dt;
    for (const d of f.discs) d.visible = true;
    if (f.strobes) { const t = this.T % 1.2; f.strobes.forEach((s, i) => { s.visible = i < 2 ? t < 0.07 || (t > 0.16 && t < 0.22) : t > 0.6 && t < 0.72; }); }
    const pool = this.pool!, beam = this.beam!, shine = !this.leaving && Math.hypot(this.light.x - this.pos.x, this.light.z - this.pos.z) < REACH + 30;
    pool.visible = beam.visible = shine;
    if (!shine) return;
    // by day a lamp hardly shows; at night it is the brightest thing in the street
    (pool.material as THREE.MeshBasicMaterial).opacity = 0.3 - night * 0.06;
    (beam.material as THREE.MeshBasicMaterial).opacity = 0.06 + night * 0.07;
    pool.position.set(this.light.x, this.light.y + 0.16, this.light.z); pool.scale.set(5.5, 1, 5.5);
    beam.position.set(this.pos.x + sx * 1.6, this.pos.y + 0.5, this.pos.z + sz * 1.6);
    this.to.subVectors(beam.position, this.light); const L = Math.max(1, this.to.length());
    beam.quaternion.setFromUnitVectors(this.up, this.to.multiplyScalar(1 / L)); beam.scale.set(4.6, L, 4.6);
  }
  /** how loud it is from here, 0 to 1 */
  level(x: number, y: number, z: number) { return this.on ? Math.pow(Math.max(0, 1 - Math.hypot(this.pos.x - x, this.pos.y - y, this.pos.z - z) / 330), 1.6) * 0.8 : 0; }
}
