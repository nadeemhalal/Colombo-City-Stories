import * as THREE from 'three';

// Headlights on the road in front of the traffic at night: a soft pool per lamp (one or two to a vehicle), added onto whatever is
// there. All of them are one draw call, and no real lights are involved.

const MAX = 90;

export class Beams {
  mesh: THREE.InstancedMesh;
  private n = 0;
  private m4 = new THREE.Matrix4();
  private power = { value: 0 };

  constructor() {
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5);
    const m = new THREE.ShaderMaterial({
      uniforms: { uPower: this.power }, transparent: true, depthWrite: false,
      // (adds light only: alpha is left alone, as the wet streets keep their shine there)
      blending: THREE.AdditiveBlending, premultipliedAlpha: true,
      vertexShader: /* glsl */ `varying vec2 vP; varying float vD, vOne;
        void main() { vOne = instanceMatrix[1].y; vP = vec2(position.x * 2.0, position.z); vec4 p = viewMatrix * instanceMatrix * vec4(position, 1.0); vD = -p.z; gl_Position = projectionMatrix * p; }`,
      fragmentShader: /* glsl */ `varying vec2 vP; varying float vD, vOne; uniform float uPower;
        void main() {
          float w = mix(0.16, 0.62, vP.y), a = 0.0;
          for (int k = 0; k < 2; k++) { float x = (vP.x - (k == 0 ? -0.2 : 0.2) * (1.0 + vP.y * 0.5)) / w; a += exp(-x * x * 3.0); }
          if (vOne > 0.5) { float x = vP.x / w; a = 1.25 * exp(-x * x * 3.0); }
          a *= smoothstep(0.0, 0.16, vP.y) * pow(1.0 - vP.y, 1.6) * (1.0 - smoothstep(0.7, 1.0, abs(vP.x)));
          gl_FragColor = vec4(vec3(1.0, 0.87, 0.66) * a * uPower * (1.0 - smoothstep(90.0, 150.0, vD)), 0.0);
        }`,
    });
    this.mesh = new THREE.InstancedMesh(g, m, MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'beams';
    this.mesh.count = 0;
  }
  begin(night: number) { this.n = 0; this.power.value = night * 0.2; this.mesh.visible = night > 0.01; }
  /** one: a single lamp in the middle, as on a motorbike or a tuk-tuk */
  add(x: number, z: number, h: number, front: number, y = 0, one = false) {
    if (this.n >= MAX || !this.mesh.visible) return;
    const s = Math.sin(h), c = Math.cos(h), w = 6, l = 13;
    // (the patch is flat, so its height is free to say which it is)
    this.m4.set(c * w, 0, s * l, x + s * front, 0, one ? 1 : 0, 0, 0.115 + y, -s * w, 0, c * l, z + c * front, 0, 0, 0, 1);
    this.mesh.setMatrixAt(this.n++, this.m4);
  }
  /** in front of what he drives himself, tilted with it on a ramp */
  own(car: THREE.Object3D, front: number, one = false) {
    if (this.n >= MAX || !this.mesh.visible) return;
    car.updateMatrix();
    this.m4.makeScale(6, one ? 1 : 0, 14).setPosition(0, 0.06, front).premultiply(car.matrix);
    this.m4.elements[5] = one ? 1 : 0; // (which it is, as in add)
    this.mesh.setMatrixAt(this.n++, this.m4);
  }
  end() { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true; }
}
