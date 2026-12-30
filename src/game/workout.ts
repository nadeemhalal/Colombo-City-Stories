import * as THREE from 'three';
import { addIndoorLight, indoor } from '../world/interiorKit';
import type { Limb, Pose, V3 } from '../player/moves';
import type { Wallet } from './wallet';

// A set at the gym, or a meal at a counter: for a few seconds he does that and nothing else.

export type Task = 'press' | 'bench' | 'cardio' | 'triceps' | 'eat';
export const TASKS: Record<Task, string> = { press: 'Dumbbell press', bench: 'Bench press', cardio: 'Treadmill', triceps: 'Triceps pushdown', eat: 'Eating' };
const REPS = 10, FLOOR = 0.16;
const { sin, cos, PI } = Math;
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const foot = (x: number, z: number): Limb => ({ at: [x, 0.085, z], pole: [x > 0 ? 0.25 : -0.25, 0, 1], out: x > 0 ? 0.2 : -0.2 });
/** k: 0 at the bottom of the movement, 1 at the top */
function pose(t: Task, k: number, time: number): Pose | null {
  const two = (f: (s: 1 | -1) => Limb) => ({ handL: f(1), handR: f(-1) }), base = { back: [0, 0, 0] as V3, head: [0, 0, 0] as V3, fists: true, rate: 8, key: t };
  if (t === 'press') return { ...base, hip: [0, 0.92 - 0.01 * (1 - k), 0], turn: [-0.03, 0, 0, 0], back: [-0.05, 0, 0], footL: foot(0.17, 0.02), footR: foot(-0.17, 0.02), ...two((s) => ({ at: [s * mix(0.34, 0.17, k), mix(1.46, 1.94, k), 0.06], pole: [s, -0.8, 0.15], point: [0, 1, 0.12] })) };
  if (t === 'bench') return { ...base, hip: [0, 0.55, 0], turn: [-1.53, 0, 0, 0], head: [-1.45, 0, 0], footL: foot(0.27, 0.4), footR: foot(-0.27, 0.4), ...two((s) => ({ at: [s * 0.33, mix(0.8, 1.13, k), mix(-0.36, -0.44, k)], pole: [s, -0.9, 0.3], point: [0, 1, -0.05] })) };
  if (t === 'triceps') return { ...base, hip: [0, 0.91, -0.05], turn: [0.14, 0, 0, 0], back: [0.06, 0, 0], head: [0.12, 0, 0], footL: foot(0.12, 0.08), footR: foot(-0.12, -0.1), ...two((s) => ({ at: [s * 0.12, mix(1.2, 0.86, k), mix(0.36, 0.27, k)], pole: [s * 0.35, -0.3, -1], point: [0, mix(0.35, -0.8, k), 1] })) };
  if (t === 'eat') { const b = Math.max(0, sin(time * 3)) ** 0.6; return { ...base, hip: [0, 0.93, 0], turn: [0, 0, 0, 0], head: [0.1 + 0.1 * b, 0, 0], footL: foot(0.11, 0.02), footR: foot(-0.11, -0.03), handL: { at: [0.17, mix(1.1, 1.38, b), mix(0.3, 0.17, b)], pole: [0.8, -1, -0.2], point: [-0.75, 0.55, 0.5] }, handR: { at: [-0.17, mix(1.1, 1.38, b), mix(0.3, 0.17, b)], pole: [-0.8, -1, -0.2], point: [0.75, 0.55, 0.5] }, fists: false }; }
  return null;
}

export class Workout {
  task: Task | null = null;
  pose: Pose | null = null;
  group = new THREE.Group();
  private at = { x: 0, z: 0, h: 0 };
  private back = { x: 0, z: 0 };
  private phase = 0;
  private time = 0;
  private push = 0;
  private pushes = 0;
  private done: (effort: number) => void = () => {};
  private bells: THREE.Object3D[];
  private bar: THREE.Object3D;
  private grip: THREE.Object3D;
  private cable: THREE.Mesh;
  private food: THREE.Mesh;

  constructor(private wallet: Wallet) {
    const mat = (c: number, metal = 0.1) => { const m = addIndoorLight(new THREE.MeshStandardMaterial({ color: c, roughness: 0.45, metalness: metal }), indoor.player); return m; };
    const steel = mat(0xb8bdc2, 0.6), iron = mat(0x1c1e22), red = mat(0xb3262b);
    const rod = (len: number, r: number, m: THREE.Material, x = 0) => { const q = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 16).rotateZ(PI / 2), m); q.position.x = x; return q; };
    const G = (...o: THREE.Object3D[]) => { const g = new THREE.Group(); g.add(...o); this.group.add(g); return g; };
    this.bells = [0, 1].map(() => G(rod(0.16, 0.014, steel), rod(0.1, 0.075, iron, 0.11), rod(0.1, 0.075, iron, -0.11)));
    this.bar = G(rod(1.9, 0.014, steel), ...[-1, 1].flatMap((s) => [rod(0.05, 0.21, iron, s * 0.72), rod(0.04, 0.17, red, s * 0.77), rod(0.03, 0.03, steel, s * 0.81)]));
    this.grip = G(rod(0.42, 0.016, steel));
    this.cable = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1, 6).translate(0, 0.5, 0), iron);
    this.food = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 10).scale(1, 0.72, 1), mat(0xc98a3c));
    this.group.add(this.cable, this.food);
    this.group.traverse((o) => { o.renderOrder = -15; (o as THREE.Mesh).castShadow = true; });
    this.hide();
  }
  private hide() { for (const o of this.group.children) o.visible = false; }

  /** at: where he does it and which way he faces; from: where he stands afterwards */
  start(task: Task, at: { x: number; z: number; h: number }, from: { x: number; z: number }, done: (effort: number) => void, color = 0) {
    this.task = task; this.at = at; this.back = { x: from.x, z: from.z }; this.done = done; this.phase = this.time = this.push = this.pushes = 0;
    this.hide();
    for (const o of { press: this.bells, bench: [this.bar], triceps: [this.grip, this.cable], cardio: [], eat: [this.food] }[task]) o.visible = true;
    (this.food.material as THREE.MeshStandardMaterial).color.setHex(color);
    this.group.position.set(at.x, FLOOR, at.z); this.group.rotation.y = at.h;
  }
  /** gives up in the middle of it */
  quit(p: { pos: THREE.Vector3; vel: THREE.Vector2 }) { p.pos.set(this.back.x, FLOOR, this.back.z); p.vel.set(0, 0); this.stop(); }
  stop() { this.task = null; this.pose = null; this.hide(); }

  /** tap: Space was pressed in this frame, for a bit more */
  update(dt: number, tap: boolean, player: { pos: THREE.Vector3; vel: THREE.Vector2; facing: number; velY: number; onGround: boolean }) {
    const t = this.task;
    if (!t) return;
    this.time += dt;
    if (tap && t !== 'eat') { this.push = Math.min(1, this.push + 0.4); this.pushes++; }
    this.push = Math.max(0, this.push - dt * 0.55);
    const length = t === 'eat' ? 3.6 : t === 'cardio' ? 12 : REPS;
    const before = Math.floor(this.phase);
    this.phase += dt * (t === 'eat' ? 1 : t === 'cardio' ? 1 + this.push * 0.6 : 0.72 + 0.6 * this.push);
    const effort = 0.75 + Math.min(0.75, this.pushes / 24);
    if (this.phase >= length) { player.pos.set(this.back.x, FLOOR, this.back.z); player.vel.set(0, 0); this.stop(); this.done(effort); return; }
    // slow down, quick up
    const p = this.phase % 1, k = t === 'triceps' || p < 0.45 ? sin((Math.min(p, 0.45) / 0.45) * (PI / 2)) ** 2 * (p < 0.45 ? 1 : cos(((p - 0.45) / 0.55) * (PI / 2)) ** 2) : cos(((p - 0.45) / 0.55) * (PI / 2)) ** 2;
    this.pose = pose(t, k, this.time);
    player.pos.set(this.at.x, FLOOR + (t === 'cardio' ? 0.17 : 0), this.at.z); player.facing = this.at.h; player.velY = 0; player.onGround = true;
    const run = t === 'cardio' ? Math.min(1, this.time / 1.5) * (3.2 + 2 * this.push) : 0;
    player.vel.set(sin(this.at.h) * run, cos(this.at.h) * run);
    const P = this.pose, hold = (o: THREE.Object3D, L: Limb, on = 0.09) => { const q = L.point ?? [0, 1, 0], l = Math.hypot(...q) || 1; o.position.set(L.at[0] + (q[0] / l) * on, L.at[1] + (q[1] / l) * on, L.at[2] + (q[2] / l) * on); };
    if (P) {
      hold(this.bells[0], P.handL); hold(this.bells[1], P.handR);
      hold(this.bar, P.handL); this.bar.position.x = 0; hold(this.grip, P.handL); this.grip.position.x = 0;
      this.food.position.set(0, P.handL.at[1] + 0.09, P.handL.at[2] + 0.09); this.food.scale.setScalar(Math.max(0.35, 1 - this.phase / length));
      const a = this.grip.position, d = new THREE.Vector3(0, 2.12, 0.5).sub(a);
      this.cable.position.copy(a); this.cable.scale.set(1, d.length(), 1); this.cable.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    }
    if (t !== 'eat') this.wallet.panel(TASKS[t], `${t === 'cardio' ? `${Math.ceil(length - this.phase)} seconds to go` : `${before + 1} of ${REPS}`}. Tap Jump or Space to push harder.`, this.phase / length);
  }
}
