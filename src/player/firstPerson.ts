import * as THREE from 'three';
import type { FollowCamera } from './camera';

// Seeing through Midan's own eyes. On foot, on a bike and on a boat his body is drawn without its head. At the
// wheel of anything with a windscreen, nothing is drawn but the edge of the glass, just inside the edge of the screen.

const FOV = 68, FOV_TALL = 78;

/** the rounded edge of a windscreen, a little narrower at the top; w and h are half sizes */
function pane(w: number, h: number, r: number, back = false) {
  const t = w * 0.965, p = back ? new THREE.Path() : new THREE.Shape();
  p.moveTo(-w + r, -h); p.lineTo(w - r, -h); p.quadraticCurveTo(w, -h, w - (w - t) * 0.12, -h + r);
  p.lineTo(t, h - r); p.quadraticCurveTo(t, h, t - r, h);
  p.lineTo(-t + r, h); p.quadraticCurveTo(-t, h, -t, h - r);
  p.lineTo(-w + (w - t) * 0.12, -h + r); p.quadraticCurveTo(-w, -h, -w + r, -h);
  return p;
}
function ring(w: number, h: number, inner: number, outer: number, r: number) {
  const s = pane(w + outer, h + outer, r + outer) as THREE.Shape;
  s.holes.push(pane(w - inner, h - inner, Math.max(0.01, r - inner), true));
  return new THREE.ShapeGeometry(s, 10);
}

export class FirstPerson {
  /** he is being seen through his own eyes now */
  on = false;
  /** looking back, or well to the side */
  behind = false;
  private glass = new THREE.Group();
  private edge: THREE.Mesh;
  private lip: THREE.Mesh;
  private shaped = 0;
  private eye = new THREE.Vector3();
  private turn = new THREE.Quaternion();
  private flat = new THREE.Quaternion();
  private look = new THREE.Quaternion();
  private e = new THREE.Euler(0, 0, 0, 'YXZ');
  private step = 0;

  constructor(private camera: THREE.PerspectiveCamera, scene: THREE.Scene) {
    // over everything else: a wall closer than the glass must not cut into its edge
    const part = (hex: number, order: number) => {
      const m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: hex, side: THREE.DoubleSide, depthTest: false, depthWrite: false, transparent: true, fog: false }));
      m.renderOrder = order; m.frustumCulled = false;
      this.glass.add(m);
      return m;
    };
    this.edge = part(0x07080a, 9000); this.lip = part(0x2b2f34, 9001);
    this.glass.visible = false;
    this.shape(1.8);
    scene.add(this.glass);
  }

  /** fit the edge of the glass to the screen */
  private shape(aspect: number) {
    if (Math.abs(aspect - this.shaped) < 0.005) return;
    this.shaped = aspect;
    const h = Math.tan(((aspect < 1 ? FOV_TALL : FOV) * Math.PI) / 360), w = h * aspect, m = Math.min(w, h), r = m * 0.24;
    this.edge.geometry.dispose(); this.lip.geometry.dispose();
    this.edge.geometry = ring(w, h, m * 0.05, m * 0.3, r);
    this.lip.geometry = ring(w, h, m * 0.062, -m * 0.05, r);
  }

  /** nothing of it this frame */
  off() {
    if (!this.on) return;
    this.on = this.behind = this.glass.visible = false;
    this.lens(62);
  }
  private lens(fov: number) { if (this.camera.fov !== fov) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); } }

  /**
   * from: where he is (or what he sits in), and how it is tilted; at: his eyes, in that frame; heading: which way it
   * goes (null on foot); glass: behind a windscreen; paced: metres walked; level: how much of a lean the head makes up for
   */
  see(follow: FollowCamera, from: THREE.Vector3, frame: THREE.Quaternion | null, at: THREE.Vector3, heading: number | null, glass = false, paced = 0, level = 0) {
    this.on = true;
    const c = this.camera, off = follow.yaw - (heading === null ? 0 : heading + Math.PI);
    this.lens(c.aspect < 1 ? FOV_TALL : FOV);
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
    c.updateMatrixWorld();
    this.glass.visible = glass;
    if (!glass) return;
    this.shape(c.aspect);
    // one metre ahead of his eyes, turning with the vehicle and not with his head
    this.glass.quaternion.copy(this.turn);
    this.glass.position.set(0, 0, 1).applyQuaternion(this.turn).add(this.eye);
    this.glass.updateMatrixWorld();
  }
}
