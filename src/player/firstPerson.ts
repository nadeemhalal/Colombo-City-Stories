import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { FollowCamera } from './camera';

// Seeing through Midan's own eyes. In the open (on foot, a tuk-tuk, a bike, a boat) his body is drawn without its
// head. Inside a car, a bus or an aircraft, whose glass is dark from outside, a dashboard is drawn round him instead.

type Kind = 'car' | 'bus' | 'heli' | 'plane' | 'jet' | 'train';
/** all from the eye, metres: x to the left, y up, z ahead */
interface Cab { left: number; right: number; dash: number; ahead: number; roof: number; wheel: number; drop: number }
const CABS: Record<Kind, Cab> = {
  car: { left: 1.1, right: -0.42, dash: -0.36, ahead: 0.62, roof: 0.3, wheel: 0.185, drop: 0 },
  bus: { left: 1.9, right: -0.5, dash: -0.52, ahead: 0.75, roof: 0.62, wheel: 0.24, drop: 0 },
  heli: { left: 0.92, right: -0.42, dash: -0.46, ahead: 0.85, roof: 0.5, wheel: 0, drop: 0.32 },
  plane: { left: 0.34, right: -0.82, dash: -0.27, ahead: 0.66, roof: 0.32, wheel: 0.13, drop: 0 },
  jet: { left: 0.36, right: -0.36, dash: -0.3, ahead: 0.62, roof: 0.5, wheel: 0, drop: 0 },
  train: { left: 2.0, right: -0.75, dash: -0.6, ahead: 0.8, roof: 0.6, wheel: 0, drop: 0 },
};

type G = THREE.BufferGeometry;
const paint = (g: G, hex: number) => {
  const out = g.index ? g.toNonIndexed() : g, c = new THREE.Color(hex), n = out.getAttribute('position').count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  out.setAttribute('color', new THREE.BufferAttribute(a, 3));
  out.deleteAttribute('uv');
  return out;
};
const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number, turn = 0) => paint(new THREE.BoxGeometry(w, h, d).rotateX(turn).translate(x, y, z), hex);
/** a post from one point to another */
function post(a: [number, number, number], b: [number, number, number], r: number, hex: number) {
  const p = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(p), g = new THREE.CylinderGeometry(r, r, d.length(), 8);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
  return paint(g.translate(p.x + d.x / 2, p.y + d.y / 2, p.z + d.z / 2), hex);
}
/** a clock face with its hand, turned to the eye */
function dial(x: number, y: number, z: number, r: number, hand: number): G[] {
  const face = (g: G, up: number, hex: number) => paint(g.rotateY(Math.PI).translate(0, 0, -up).rotateX(0.35).translate(x, y, z), hex);
  return [face(new THREE.CircleGeometry(r, 20), 0, 0x9a9c9c), face(new THREE.CircleGeometry(r * 0.9, 20), 0.002, 0x08090a), face(new THREE.PlaneGeometry(r * 0.09, r * 0.8).translate(0, r * 0.35, 0).rotateZ(hand), 0.004, 0xd8d2c0)];
}

export class FirstPerson {
  /** he is being seen through his own eyes now */
  on = false;
  private cabs = new Map<Kind, { root: THREE.Group; wheel: THREE.Object3D | null }>();
  private eye = new THREE.Vector3();
  private turn = new THREE.Quaternion();
  private look = new THREE.Quaternion();
  private e = new THREE.Euler(0, 0, 0, 'YXZ');
  private step = 0;
  private flat = new THREE.Quaternion();
  /** looking back, or well to the side */
  behind = false;

  constructor(private camera: THREE.PerspectiveCamera, scene: THREE.Scene) {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.05, side: THREE.DoubleSide });
    for (const k of Object.keys(CABS) as Kind[]) {
      const root = new THREE.Group(), body = new THREE.Mesh(this.cab(k, CABS[k]), mat), C = CABS[k];
      root.add(body);
      let wheel: THREE.Object3D | null = null;
      if (C.wheel) {
        const r = C.wheel, plane = k === 'plane', parts = [
          paint(new THREE.TorusGeometry(r, 0.014, 8, 28, plane ? Math.PI * 1.25 : Math.PI * 2).rotateZ(plane ? Math.PI * 0.875 : 0), 0x15171a),
          box(r * 1.9, 0.034, 0.016, 0, 0, 0, 0x1c1f22), box(0.034, r, 0.016, 0, -r / 2, 0, 0x1c1f22), paint(new THREE.CylinderGeometry(r * 0.3, r * 0.3, 0.03, 18).rotateX(Math.PI / 2), 0x202327),
        ];
        const hold = new THREE.Group();
        wheel = new THREE.Mesh(mergeGeometries(parts)!, mat);
        hold.add(wheel);
        hold.position.set(0, C.dash - (plane ? 0.06 : 0.02), C.ahead - (k === 'bus' ? 0.26 : 0.2));
        hold.rotation.x = k === 'bus' ? 0.95 : plane ? 0.05 : 0.42;
        root.add(hold);
      }
      root.visible = false;
      root.traverse((o) => { o.frustumCulled = false; });
      scene.add(root);
      this.cabs.set(k, { root, wheel });
    }
  }

  private cab(k: Kind, c: Cab): G {
    const w = c.left - c.right, mx = (c.left + c.right) / 2, dark = 0x24272b, trim = 0x303439, p: G[] = [];
    // the top of the dashboard, its face, and the hood over the clocks
    p.push(box(w, 0.05, 0.42, mx, c.dash, c.ahead + 0.2, dark, 0.06), box(w, 0.42, 0.05, mx, c.dash - 0.22 - c.drop * 0.3, c.ahead, trim, -0.12));
    if (k === 'car' || k === 'bus' || k === 'train') {
      p.push(box(0.42, 0.09, 0.16, 0, c.dash + 0.045, c.ahead + 0.07, dark, 0.1), ...dial(0.085, c.dash - 0.0, c.ahead - 0.035, 0.05, 0.9), ...dial(-0.085, c.dash - 0.0, c.ahead - 0.035, 0.05, -0.6));
      p.push(box(0.24, 0.13, 0.02, c.left * 0.42 + 0.1, c.dash - 0.13, c.ahead - 0.04, 0x0b0d10, -0.12)); // the radio
    }
    if (k === 'heli' || k === 'plane' || k === 'jet') {
      const n = k === 'jet' ? 2 : 3;
      for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) p.push(...dial((i - (n - 1) / 2) * 0.125, c.dash - 0.085 - j * 0.115, c.ahead - 0.04, 0.048, i * 1.7 - j * 2.1));
      // the stick between the knees
      if (k !== 'plane') p.push(post([0, c.dash - 0.62, c.ahead - 0.3], [0, c.dash - 0.16, c.ahead - 0.27], 0.016, 0x15171a), box(0.05, 0.13, 0.055, 0, c.dash - 0.12, c.ahead - 0.27, 0x15171a, 0.15));
    }
    if (k === 'jet') {
      // the sight, and the bow of the canopy
      p.push(post([0.1, c.dash, c.ahead], [0.1, c.dash + 0.2, c.ahead + 0.05], 0.007, dark), post([-0.1, c.dash, c.ahead], [-0.1, c.dash + 0.2, c.ahead + 0.05], 0.007, dark), post([-0.1, c.dash + 0.2, c.ahead + 0.05], [0.1, c.dash + 0.2, c.ahead + 0.05], 0.007, dark));
      const bow: [number, number, number][] = []; for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI; bow.push([Math.cos(a) * c.left, c.dash + Math.sin(a) * (c.roof - c.dash), c.ahead + 0.42 - Math.sin(a) * 0.12]); }
      for (let i = 0; i < 10; i++) p.push(post(bow[i], bow[i + 1], 0.02, dark));
      return mergeGeometries(p)!;
    }
    // posts either side of the windscreen, the edge of the roof, and the mirror
    const back = k === 'bus' || k === 'train' ? 0.05 : 0.42, top = c.ahead + 0.36 - back;
    for (const x of [c.left, c.right]) p.push(post([x, c.dash, c.ahead + 0.36], [x * 0.94, c.roof, top], 0.032, dark));
    if (k === 'heli') p.push(post([mx, c.dash, c.ahead + 0.4], [mx, c.roof, top], 0.02, dark));
    p.push(box(w, 0.07, 0.1, mx, c.roof + 0.02, top, dark), box(w, 0.03, 1.2, mx, c.roof + 0.06, top - 0.6, 0x55585b));
    if (k === 'car') p.push(box(0.2, 0.06, 0.02, mx, c.roof - 0.075, top - 0.03, 0x15171a), box(0.18, 0.045, 0.005, mx, c.roof - 0.075, top - 0.042, 0x6d7a84));
    // the sill of the window beside him, with the door below it
    for (const x of [c.left, c.right]) p.push(box(0.05, 0.4, 1.5, x, c.dash - 0.24, c.ahead - 0.6, trim), post([x, c.dash - 0.05, c.ahead - 0.95], [x * 0.94, c.roof + 0.04, c.ahead - 1.0], 0.045, dark));
    return mergeGeometries(p)!;
  }

  /** nothing of it this frame */
  off() {
    if (!this.on) return;
    this.on = false;
    for (const c of this.cabs.values()) c.root.visible = false;
    this.lens(62);
  }
  private lens(fov: number) { if (this.camera.fov !== fov) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); } }

  /**
   * from: where he is (or what he sits in), and how it is tilted; at: his eyes, in that frame;
   * heading: which way it goes (null on foot); steer: -1 right to 1 left; level: how much of a lean the head makes up for
   */
  see(follow: FollowCamera, from: THREE.Vector3, frame: THREE.Quaternion | null, at: THREE.Vector3, heading: number | null, cab: Kind | null = null, steer = 0, paced = 0, level = 0) {
    this.on = true;
    this.lens(this.camera.aspect < 1 ? 78 : 68);
    const c = this.camera, off = follow.yaw - (heading === null ? 0 : heading + Math.PI);
    if (frame) this.turn.copy(frame); else this.turn.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, heading === null ? 0 : heading);
    // the frame looks along +z, a camera along -z
    this.look.setFromEuler(this.e.set(-follow.pitch, off + (heading === null ? 0 : Math.PI), 0));
    this.eye.copy(at).applyQuaternion(this.turn).add(from);
    // a little rise and fall with each step
    if (paced) { this.step += paced; this.eye.y += Math.sin(this.step * 4.2) * 0.022; }
    if (level && heading !== null) this.turn.slerp(this.flat.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, heading), level);
    this.behind = heading !== null && Math.cos(off) < 0.35;
    c.position.copy(this.eye);
    c.quaternion.copy(this.turn).multiply(this.look);
    for (const [k, q] of this.cabs) {
      q.root.visible = k === cab;
      if (k !== cab) continue;
      q.root.position.copy(this.eye); q.root.quaternion.copy(this.turn);
      if (q.wheel) q.wheel.rotation.z = -steer * (k === 'plane' ? 0.9 : 1.9);
      q.root.updateMatrixWorld();
    }
    c.updateMatrixWorld();
  }
}
