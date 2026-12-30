import * as THREE from 'three';

// Fits things to the figure in player.glb: makes him thinner, heavier or more muscular by moving the points of his
// body and clothes away from the bones, and cuts the clothes that the model does not come with.

type V = THREE.Vector3;
/** metres out from the bone at the most: heavy, thin (inwards) and muscular; and how much of it goes forward */
const FLESH: [RegExp, number, number, number, number, number][] = [
  [/^pelvis/, 0.07, 0.016, 0, 0.03, 0], [/^spine_01/, 0.095, 0.02, 0.002, 0.11, 0], [/^spine_02/, 0.078, 0.025, 0.022, 0.075, 0.006], [/^spine_03/, 0.045, 0.026, 0.042, 0.02, 0.028],
  [/^clavicle/, 0.016, 0.012, 0.03, 0, 0], [/^upperarm/, 0.03, 0.015, 0.032, 0, 0], [/^lowerarm/, 0.014, 0.01, 0.015, 0, 0],
  [/^thigh/, 0.042, 0.02, 0.022, 0, 0], [/^calf/, 0.017, 0.01, 0.014, 0, 0], [/^neck/, 0.018, 0.008, 0.016, 0, 0],
];

export class Tailor {
  private parts: { at: THREE.BufferAttribute; rest: Float32Array; fat: Float32Array; thin: Float32Array; arms: Float32Array }[] = [];
  private joint = new Map<string, V>();
  private names: string[];
  constructor(private body: THREE.SkinnedMesh) {
    this.names = body.skeleton.bones.map((b) => b.name.toLowerCase());
    // where each bone is in the space that the points are given in
    this.names.forEach((n, i) => this.joint.set(n, new THREE.Vector3().setFromMatrixPosition(body.skeleton.boneInverses[i].clone().invert())));
  }
  bone(n: string) { return this.names.indexOf(n); }
  at(n: string) { return this.joint.get(n) ?? new THREE.Vector3(); }

  /** the middle of the limb nearest to p */
  private core(n: string, p: V): V {
    const side = n.endsWith('_l') || n.includes('_l_') ? 'l' : 'r', J = (q: string) => this.at(q);
    if (/^(pelvis|spine|neck)/.test(n)) { const a = J('pelvis'), b = J('neck_01'), k = THREE.MathUtils.clamp((p.y - a.y) / (b.y - a.y), 0, 1); return new THREE.Vector3(0, p.y, a.z + (b.z - a.z) * k); }
    const [a, b] = /^clavicle/.test(n) ? [J(`clavicle_${side}`), J(`upperarm_${side}`)] : /^upperarm/.test(n) ? [J(`upperarm_${side}`), J(`lowerarm_${side}`)] : /^lowerarm/.test(n) ? [J(`lowerarm_${side}`), J(`hand_${side}`)]
      : /^thigh/.test(n) ? [J(`thigh_${side}`), J(`calf_${side}`)] : [J(`calf_${side}`), J(`foot_${side}`)];
    return new THREE.Line3(a, b).closestPointToPoint(p, true, new THREE.Vector3());
  }

  /** this mesh changes with him */
  take(m: THREE.SkinnedMesh) {
    const g = m.geometry, pos = g.attributes.position as THREE.BufferAttribute, I = g.attributes.skinIndex, W = g.attributes.skinWeight, n = pos.count, p = new THREE.Vector3(), d = new THREE.Vector3();
    const names = m.skeleton.bones.map((b) => b.name.toLowerCase()), kind = names.map((q) => FLESH.find(([re]) => re.test(q)));
    const part = { at: pos, rest: new Float32Array(n * 3), fat: new Float32Array(n * 3), thin: new Float32Array(n * 3), arms: new Float32Array(n * 3) };
    for (let i = 0; i < n; i++) {
      p.fromBufferAttribute(pos, i).toArray(part.rest, i * 3);
      for (let k = 0; k < 4; k++) {
        const w = W.getComponent(i, k), b = I.getComponent(i, k), F = kind[b];
        if (!w || !F) continue;
        d.copy(p).sub(this.core(names[b], p));
        if (d.lengthSq() < 1e-8) continue;
        d.normalize();
        const front = Math.max(0, d.z) ** 1.5;
        for (let c = 0; c < 3; c++) {
          const q = d.getComponent(c) * w, z = c === 2 ? front * w : 0;
          part.fat[i * 3 + c] += q * F[1] + z * F[4]; part.thin[i * 3 + c] -= q * F[2]; part.arms[i * 3 + c] += q * F[3] + z * F[5];
        }
      }
    }
    this.parts.push(part);
  }

  /** heavy: -1 (starved) to 1; strong: -0.3 to 1 */
  fit(heavy: number, strong: number) {
    const f = Math.max(0, heavy), t = Math.max(0, -heavy);
    for (const q of this.parts) {
      const a = q.at.array as Float32Array;
      for (let i = 0; i < a.length; i++) a[i] = q.rest[i] + q.fat[i] * f + q.thin[i] * t + q.arms[i] * strong;
      q.at.needsUpdate = true;
    }
  }

  private sew(P: number[], uv: number[], I: number[], W: number[], F: number[], mat: THREE.Material, name: string) {
    const g = new THREE.BufferGeometry(), n = P.length / 3;
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(I, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(W, 4));
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    g.setIndex(F); g.computeVertexNormals();
    const m = new THREE.SkinnedMesh(g, mat);
    m.name = name; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.renderOrder = -15;
    this.body.parent!.add(m); m.position.copy(this.body.position); m.quaternion.copy(this.body.quaternion); m.scale.copy(this.body.scale);
    m.updateMatrixWorld(true); m.bind(this.body.skeleton, this.body.bindMatrix.clone());
    this.take(m);
    return m;
  }

  /** long sleeves: the skin of his arms once more, a little further out */
  sleeves(mat: THREE.Material) {
    const g = this.body.geometry, p = g.attributes.position, nn = g.attributes.normal, I = g.attributes.skinIndex, W = g.attributes.skinWeight, x = g.index!;
    const arm = this.names.map((q) => /^(upperarm|lowerarm)/.test(q)), id = new Map<number, number>(), P: number[] = [], uv: number[] = [], si: number[] = [], sw: number[] = [], F: number[] = [], v = new THREE.Vector3(), q = new THREE.Vector3();
    const on = (i: number) => { let s = 0; for (let k = 0; k < 4; k++) if (arm[I.getComponent(i, k)]) s += W.getComponent(i, k); return s > 0.55; };
    const add = (i: number) => {
      let j = id.get(i);
      if (j !== undefined) return j;
      id.set(i, (j = P.length / 3));
      v.fromBufferAttribute(p, i);
      const s = v.x > 0 ? 'l' : 'r', a = this.at(`upperarm_${s}`), b = this.at(`hand_${s}`), along = v.clone().sub(a).dot(b.clone().sub(a).normalize());
      const c = this.core(along > a.distanceTo(this.at(`lowerarm_${s}`)) ? `lowerarm_${s}` : `upperarm_${s}`, v), out = v.clone().sub(c);
      q.fromBufferAttribute(nn, i).multiplyScalar(0.011).add(v);
      P.push(q.x, q.y, q.z); uv.push(Math.atan2(out.z, out.y) * 0.05, along);
      for (let k = 0; k < 4; k++) { si.push(I.getComponent(i, k)); sw.push(W.getComponent(i, k)); }
      return j;
    };
    for (let i = 0; i < x.count; i += 3) { const t = [x.getX(i), x.getX(i + 1), x.getX(i + 2)]; if (t.every(on)) F.push(...t.map(add)); }
    return F.length ? this.sew(P, uv, si, sw, F, mat, 'Sleeves') : null;
  }

  /** a sarong: one tube of cloth from the waist to the ankles, that follows both legs */
  sarong(trousers: THREE.SkinnedMesh, mat: THREE.Material) {
    const p = trousers.geometry.attributes.position, hip = this.at('thigh_l').y, knee = this.at('calf_l').y, top = hip + 0.07, bottom = 0.1, R = 20, N = 44, v = new THREE.Vector3();
    let last = [0.17, -0.14, 0.1];
    const ring = (y: number): number[] => { let x = 0, a = 1, b = -1; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); if (Math.abs(v.y - y) < 0.035) { x = Math.max(x, Math.abs(v.x)); a = Math.min(a, v.z); b = Math.max(b, v.z); } } return x < 0.1 ? last : (last = [x + 0.014, a - 0.014, b + 0.014]); };
    ring(hip + 0.02);
    const P: number[] = [], uv: number[] = [], I: number[] = [], W: number[] = [], F: number[] = [], sm = THREE.MathUtils.smoothstep;
    const [X, A, B] = [0.02, -0.06].map((o) => ring(hip + o)).reduce((s, q) => [Math.max(s[0], q[0]), Math.min(s[1], q[1]), Math.max(s[2], q[2])]);
    const pel = this.bone('pelvis'), [tl, tr, cl, cr] = ['thigh_l', 'thigh_r', 'calf_l', 'calf_r'].map((n) => this.bone(n));
    for (let i = 0; i <= R; i++) {
      const y = top + ((bottom - top) * i) / R, q = y > hip - 0.06 ? ring(y) : [X, A, B], k = (hip - y) / hip;
      for (let j = 0; j <= N; j++) {
        const a = (j / N) * Math.PI * 2, fold = 1 + 0.03 * k * Math.sin(a * 9), x = Math.sin(a) * q[0] * (1 - 0.06 * k) * fold, z = (q[1] + q[2]) / 2 - 0.01 * k + Math.cos(a) * ((q[2] - q[1]) / 2) * fold;
        P.push(x, y, z); uv.push(j * 0.025, y);
        const leg = sm(hip + 0.02 - y, 0, 0.3), left = sm(x, -0.13, 0.13), low = sm(knee + 0.1 - y, 0, 0.2), t = leg * (1 - low), c = leg * low;
        // at most four: the hips, or the legs with their two halves
        if (low < 0.01) { I.push(pel, tl, tr, 0); W.push(1 - leg, t * left, t * (1 - left), 0); } else { I.push(tl, tr, cl, cr); W.push((t + 1 - leg) * left, (t + 1 - leg) * (1 - left), c * left, c * (1 - left)); }
        if (i && j) { const n = i * (N + 1) + j; F.push(n - N - 2, n - 1, n - N - 1, n - N - 1, n - 1, n); }
      }
    }
    return this.sew(P, uv, I, W, F, mat, 'Sarong');
  }

  /** the white shirt front and the tie of a suit, laid on the chest */
  front(shirt: THREE.SkinnedMesh, white: THREE.Material, tie: THREE.Material) {
    const g = shirt.geometry, p = g.attributes.position, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight, v = new THREE.Vector3(), neck = this.at('neck_01').y;
    const strip = (rows: [number, number][], off: number, mat: THREE.Material, name: string) => {
      const P: number[] = [], uv: number[] = [], I: number[] = [], W: number[] = [], F: number[] = [];
      rows.forEach(([y, w], r) => {
        for (let c = 0; c <= 4; c++) {
          const x = (c / 2 - 1) * w; let best = 0, bd = 1e9, z = -1;
          for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); if (v.z < 0) continue; const d = Math.hypot(v.x - x, v.y - y); if (d < 0.028) z = Math.max(z, v.z); if (d < bd) { bd = d; best = i; } }
          if (z < 0) z = p.getZ(best);
          P.push(x, y, z + off); uv.push(x, y);
          for (let k = 0; k < 4; k++) { I.push(SI.getComponent(best, k)); W.push(SW.getComponent(best, k)); }
          if (r && c) { const n = r * 5 + c; F.push(n - 6, n - 1, n - 5, n - 5, n - 1, n); }
        }
      });
      return this.sew(P, uv, I, W, F, mat, name);
    };
    const rows = (a: number, b: number, w: (k: number) => number): [number, number][] => Array.from({ length: 12 }, (_, i) => [neck + a + ((b - a) * i) / 11, w(i / 11)]);
    return [strip(rows(-0.045, -0.28, (k) => 0.058 * (1 - k) + 0.001), 0.003, white, 'Front'), strip(rows(-0.05, -0.27, (k) => (k < 0.1 ? 0.02 : 0.013 + 0.014 * k)), 0.007, tie, 'Tie')];
  }

  /** dark glasses, sitting where the eyes are */
  shades(eyes: THREE.SkinnedMesh, mat: THREE.Material) {
    const p = eyes.geometry.attributes.position, b = new THREE.Box3().setFromBufferAttribute(p as THREE.BufferAttribute), y = (b.min.y + b.max.y) / 2, z = b.max.z + 0.016, h = this.bone('head'), e = (b.max.x - b.min.x) / 2 - 0.012;
    const P: number[] = [], uv: number[] = [], I: number[] = [], W: number[] = [], F: number[] = [];
    const put = (x: number, yy: number, zz: number) => { P.push(x, yy, zz); uv.push(0, 0); I.push(h, 0, 0, 0); W.push(1, 0, 0, 0); return P.length / 3 - 1; };
    const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => { const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), q = g.attributes.position, k = P.length / 3; for (let i = 0; i < q.count; i++) put(q.getX(i), q.getY(i), q.getZ(i)); for (let i = 0; i < g.index!.count; i++) F.push(k + g.index!.getX(i)); };
    for (const s of [-1, 1]) {
      const c = put(s * e, y - 0.002, z + 0.004), n = 18, k = P.length / 3;
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, r = Math.abs(Math.cos(a)) ** 0.7 * Math.sign(Math.cos(a)), u = Math.abs(Math.sin(a)) ** 0.7 * Math.sign(Math.sin(a)); put(s * e + r * 0.027, y - 0.002 + u * 0.02, z - 0.004 * Math.abs(r)); }
      for (let i = 0; i < n; i++) F.push(c, k + i, k + ((i + 1) % n));
      box(s > 0 ? e + 0.024 : -e - 0.036, s > 0 ? e + 0.036 : -e - 0.024, y + 0.004, y + 0.01, z - 0.085, z - 0.002);
    }
    box(-0.012, 0.012, y + 0.006, y + 0.011, z - 0.002, z + 0.002);
    return this.sew(P, uv, I, W, F, mat, 'Shades');
  }
}
