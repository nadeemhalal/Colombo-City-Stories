import * as THREE from 'three';
import type { Collision } from './collision';

/** What the player can see, so that nobody appears or disappears in front of them. */
export class Sight {
  private frustum = new THREE.Frustum();
  private m = new THREE.Matrix4();
  private ball = new THREE.Sphere();
  private eye = new THREE.Vector3();
  /** how far behind the camera he can see too (m): the mirrors are on */
  rear = 0;
  constructor(private collision: Collision) {}

  /** once a frame, after the camera has moved */
  update(camera: THREE.PerspectiveCamera) {
    camera.updateMatrixWorld();
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  }

  /** in front of the camera, whatever may stand in between; with room to spare for a turn before the frame is drawn */
  ahead(x: number, z: number, r: number): boolean {
    if (this.rear && Math.hypot(x - this.eye.x, z - this.eye.z) < this.rear) return true;
    this.ball.center.set(x, 1, z);
    this.ball.radius = r + Math.hypot(x - this.eye.x, z - this.eye.z) * 0.12;
    return this.frustum.intersectsSphere(this.ball);
  }

  /** would something r metres across at (x, z) be seen, if things further off than `far` are too small to notice? */
  sees(x: number, z: number, r: number, far: number): boolean {
    const e = this.eye, dx = x - e.x, dz = z - e.z, d = Math.hypot(dx, dz);
    if (d > far) return false;
    this.ball.center.set(x, 1, z);
    // room to spare for the camera turning a little
    this.ball.radius = r + d * 0.12;
    if (d > this.rear && !this.frustum.intersectsSphere(this.ball)) return false;
    // behind a building? Both sides of it have to be
    const nx = (dz / d) * r, nz = (-dx / d) * r;
    for (const k of [-1, 1]) {
      const tx = dx + nx * k, tz = dz + nz * k, n = Math.ceil(d / 3);
      let hidden = false;
      for (let i = 1; i < n && !hidden; i++) { const u = i / n; hidden = this.collision.pointBlocked(e.x + tx * u, e.y + (1.8 - e.y) * u, e.z + tz * u); }
      if (!hidden) return true;
    }
    return false;
  }
}
