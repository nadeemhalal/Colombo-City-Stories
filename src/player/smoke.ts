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
    for (const b of this.bits) {
      if (b.age >= b.life) { b.s.visible = false; continue; }
      b.age += dt;
      const t = Math.min(1, b.age / b.life);
      b.s.visible = true;
      b.s.position.x += b.dx * dt; b.s.position.y += (1.5 - t * 0.6) * dt; b.s.position.z += b.dz * dt;
      b.s.scale.setScalar(0.35 + t * 1.25);
      b.s.material.color.setScalar(b.dark);
      b.s.material.opacity = 0.85 * Math.min(1, t * 8) * (1 - t * t);
    }
  }
}
