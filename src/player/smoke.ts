import * as THREE from 'three';
import type { Vehicle } from './vehicle';

/** Smoke from the front of badly damaged vehicles. */
export class Smoke {
  group = new THREE.Group();
  private bits: { s: THREE.Sprite; age: number; life: number; dark: number; dx: number; dz: number }[] = [];
  private next = 0;
  private v = new THREE.Vector3();
  private wait = new WeakMap<Vehicle, number>();

  constructor() {
    this.group.name = 'smoke';
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!, r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.5, 'rgba(255,255,255,0.6)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    const map = new THREE.CanvasTexture(c);
    for (let i = 0; i < 60; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, opacity: 0 }));
      s.visible = false;
      this.group.add(s);
      this.bits.push({ s, age: 1, life: 0, dark: 0, dx: 0, dz: 0 });
    }
  }
  update(dt: number, all: Vehicle[], cam: THREE.Vector3) {
    for (const v of all) {
      if (v.health > 0.3 || v.type.name === 'bicycle' || v.pos.distanceToSquared(cam) > 90 * 90) continue;
      const w = (this.wait.get(v) ?? 0) - dt;
      if (w > 0) { this.wait.set(v, w); continue; }
      this.wait.set(v, v.health <= 0 ? 0.09 : 0.15);
      const b = this.bits[this.next = (this.next + 1) % this.bits.length];
      v.group.localToWorld(this.v.set((Math.random() - 0.5) * 0.4, v.type.twoWheel ? 0.6 : 0.95, v.type.twoWheel ? 0 : v.type.len / 2 - 0.55));
      b.s.position.copy(this.v);
      b.age = 0; b.life = 1.5 + Math.random(); b.dark = v.health <= 0 ? 0.04 : 0.22;
      b.dx = 0.1 + Math.random() * 0.3; b.dz = -0.05 - Math.random() * 0.2;
    }
    for (const v of all) {
      if (v.slip < 0.3 || v.pos.y > 1 && v.type.twoWheel || v.pos.distanceToSquared(cam) > 90 * 90) continue;
      const w = (this.wait.get(v) ?? 0) - dt;
      if (w > 0) { this.wait.set(v, w); continue; }
      this.wait.set(v, 0.05);
      const b = this.bits[this.next = (this.next + 1) % this.bits.length];
      v.group.localToWorld(this.v.set((Math.random() < 0.5 ? -1 : 1) * (v.type.twoWheel ? 0 : v.type.width / 2 - 0.2), 0.15, -v.h.wheelbase / 2));
      b.s.position.copy(this.v);
      b.age = 0; b.life = 0.6 + Math.random() * 0.5; b.dark = 0.78;
      b.dx = (Math.random() - 0.5) * 0.8; b.dz = (Math.random() - 0.5) * 0.8;
    }
    for (const b of this.bits) {
      if (b.age >= b.life) { b.s.visible = false; continue; }
      b.age += dt;
      const t = Math.min(1, b.age / b.life);
      b.s.visible = true;
      b.s.position.x += b.dx * dt; b.s.position.y += (1.5 - t * 0.6) * dt; b.s.position.z += b.dz * dt;
      b.s.scale.setScalar(0.35 + t * 1.25);
      b.s.material.color.setScalar(b.dark);
      b.s.material.opacity = (b.dark > 0.5 ? 0.3 : 0.85) * Math.min(1, t * 8) * (1 - t * t);
    }
  }
}

/** The dark lines that sliding tyres leave on the road; the oldest ones give way to new ones. */
export class Skids {
  mesh: THREE.InstancedMesh;
  private k = 0;
  private last: { v: Vehicle; at: THREE.Vector3[] } | null = null;
  private m4 = new THREE.Matrix4(); private q = new THREE.Quaternion(); private s = new THREE.Vector3(); private p = new THREE.Vector3(); private up = new THREE.Vector3(0, 1, 0);
  constructor(private n = 400) {
    const m = new THREE.MeshBasicMaterial({ color: 0x0c0c0d, transparent: true, opacity: 0.34, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), m, n);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.name = 'skids';
  }
  update(v: Vehicle | null) {
    if (!v || v.slip < 0.3) { this.last = null; return; }
    const w = v.type.twoWheel ? [0] : [1, -1], now = w.map((e) => v.group.localToWorld(new THREE.Vector3(e * (v.type.width / 2 - 0.2), 0.02, -v.h.wheelbase / 2)));
    if (this.last?.v !== v) { this.last = { v, at: now }; return; }
    if (now[0].distanceTo(this.last.at[0]) < 0.45) return;
    now.forEach((b, i) => {
      const a = this.last!.at[i], l = a.distanceTo(b);
      if (l > 6) return;
      this.q.setFromAxisAngle(this.up, Math.atan2(b.x - a.x, b.z - a.z));
      this.mesh.setMatrixAt(this.k, this.m4.compose(this.p.addVectors(a, b).multiplyScalar(0.5), this.q, this.s.set(v.h.grip ? 0.26 : v.type.twoWheel ? 0.1 : 0.18, 1, l + 0.05)));
      this.k = (this.k + 1) % this.n; this.mesh.count = Math.max(this.mesh.count, this.k || this.n);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    this.last.at = now;
  }
}
