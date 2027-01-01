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

  /** where the edge of the glass is */
  get pane() { return this.glass.position; }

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
    // one metre ahead of his eyes: the windscreen, or the side window when he looks out of that
    this.glass.quaternion.copy(c.quaternion);
    this.glass.position.set(0, 0, -1).applyQuaternion(c.quaternion).add(this.eye);
    this.glass.updateMatrixWorld();
  }
}

/** the share of the view behind that each mirror shows, from its outer to its inner edge (1: far left, 0: far right) */
export const MIRROR = { left: [1, 0.44], right: [0, 0.56] } as const;

/**
 * Two mirrors in front of his eyes. What is behind is drawn once, small, every other picture, and both show their
 * part of it, turned round as a mirror does. Costs nothing while they are off.
 */
export class Mirrors {
  on = false;
  private group = new THREE.Group();
  private both: THREE.Group[] = [];
  private back = new THREE.PerspectiveCamera(30, 2.6, 0.3, 700);
  private target: THREE.WebGLRenderTarget | null = null;
  private turn = 0;
  private shaped = 0;

  constructor(scene: THREE.Scene, private small: boolean) {
    this.group.visible = false;
    scene.add(this.group);
  }
  private make(reversed: boolean) {
    const w = this.small ? 384 : 560, h = Math.round(w / this.back.aspect);
    this.target = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthTexture: reversed ? new THREE.DepthTexture(w, h, THREE.FloatType) : null });
    const put = (g: THREE.Group, geo: THREE.BufferGeometry, mat: THREE.MeshBasicMaterialParameters, order: number) => {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ depthTest: false, depthWrite: false, transparent: true, fog: false, ...mat }));
      m.renderOrder = order; m.frustumCulled = false; g.add(m);
    };
    for (const side of ['left', 'right'] as const) {
      const g = new THREE.Group(), face = new THREE.ShapeGeometry(pane(0.5, 0.33, 0.1) as THREE.Shape, 8), p = face.attributes.position, uv = face.attributes.uv;
      const [outer, inner] = MIRROR[side];
      for (let i = 0; i < p.count; i++) {
        const k = side === 'left' ? p.getX(i) + 0.5 : 0.5 - p.getX(i);
        uv.setXY(i, outer + (inner - outer) * k, 0.5 + p.getY(i) * 1.5);
      }
      put(g, new THREE.ShapeGeometry(pane(0.545, 0.375, 0.13) as THREE.Shape, 8), { color: 0x0b0c0e }, 9002);
      put(g, face, { map: this.target.texture, color: 0xdfe4e6 }, 9003);
      this.both.push(g); this.group.add(g);
    }
  }
  /** at: the back end of what he drives. Call it just before the picture is drawn. */
  draw(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, at: THREE.Vector3 | null, heading: number, hide: THREE.Object3D) {
    this.group.visible = false;
    if (!this.on || !at) { this.turn = 0; return; }
    if (!this.target) this.make(renderer.capabilities.reversedDepthBuffer);
    if (this.turn++ % 2 === 0) {
      const b = this.back, seen = hide.visible, was = renderer.getRenderTarget(), shade = renderer.shadowMap.autoUpdate;
      b.position.copy(at); b.rotation.set(-0.04, heading, 0, 'YXZ'); b.updateMatrixWorld();
      hide.visible = false; renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(this.target); renderer.render(scene, b); renderer.setRenderTarget(was);
      hide.visible = seen; renderer.shadowMap.autoUpdate = shade;
    }
    if (Math.abs(camera.aspect - this.shaped) > 0.005) {
      this.shaped = camera.aspect;
      const h = Math.tan((camera.fov * Math.PI) / 360), w = h * camera.aspect, tall = camera.aspect < 1;
      const size = tall ? w * 0.72 : Math.min(w * 0.42, h * 0.72), x = w * (tall ? 0.5 : this.small ? 0.4 : 0.66), y = h * (tall ? 0.16 : this.small ? 0.02 : -0.08);
      this.both.forEach((g, i) => { g.scale.setScalar(size); g.position.set(i ? x : -x, y, -1); });
    }
    this.group.position.copy(camera.position); this.group.quaternion.copy(camera.quaternion);
    this.group.visible = true;
  }
}
