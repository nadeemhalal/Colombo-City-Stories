import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { PHONE } from '../ui/device';
import { addLampLight } from './lamplight';

// The Buddha statues of the temples and the airport shrine, and the lions at their steps, sculpted in scripts/blender/buddha.py. They are fetched
// when he first comes near one. Up close each is drawn finely; a little way off by a light mesh with the same textures.

export type Pose = 'dhyana' | 'earth' | 'standing' | 'reclining' | 'lion';
interface Statue { pose: Pose; x: number; y: number; z: number; yaw: number; size: number; color: THREE.Color; metal: number; glow: number }

const all: Statue[] = [], NEAR = PHONE ? 8 : 15, FINE = PHONE ? 4 : 10, SEEN = PHONE ? 170 : 320, night = { value: 0 };
const POSES: Pose[] = ['dhyana', 'earth', 'standing', 'reclining', 'lion'];

/** a statue with its foot at (x, y, z), looking along `yaw`; metal 0 is stone, glow lights it by itself indoors */
export function placeStatue(pose: Pose, x: number, y: number, z: number, yaw: number, size: number, color: THREE.Color, metal = 0, glow = 0) {
  if (!all.some((s) => Math.hypot(s.x - x, s.y - y, s.z - z) < 0.05)) all.push({ pose, x, y, z, yaw, size, color, metal, glow });
}

interface Shape { near: THREE.BufferGeometry; far: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial }

/** half the size on a phone, where memory is short */
function fit(t: THREE.Texture) {
  const i = t.image as ImageBitmap;
  if (!PHONE || i.width <= 512) return t;
  const c = document.createElement('canvas'), x = c.getContext('2d')!;
  c.width = c.height = 512; x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, 512, 512);
  const q = new THREE.CanvasTexture(c);
  q.flipY = false; q.wrapS = t.wrapS; q.wrapT = t.wrapT;
  i.close?.(); t.dispose();
  return q;
}

/** the textures hold directions in the statue's own space, and how open each spot is to the sky */
function material(dirs: THREE.Texture, open: THREE.Texture) {
  dirs.colorSpace = open.colorSpace = THREE.NoColorSpace;
  dirs.anisotropy = 4;
  const m = new THREE.MeshStandardMaterial({ map: open, roughness: 0.5 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uDirs = { value: dirs }; sh.uniforms.uNight = night;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aTurn; varying vec4 vTurn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTurn = aTurn;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vTurn; uniform sampler2D uDirs; uniform float uNight;')
      .replace('#include <map_fragment>', 'float open = texture2D(map, vMapUv).r; vec3 hue = vec3(1.0);')
      .replace('#include <color_fragment>', '#include <color_fragment>\nhue = diffuseColor.rgb; diffuseColor.rgb *= mix(0.3, 1.0, open);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.72, 0.4, vTurn.z);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vTurn.z * 0.55;')
      .replace('#include <normal_fragment_maps>', `vec3 dir = texture2D(uDirs, vMapUv).xyz * 2.0 - 1.0;
        normal = normalize((viewMatrix * vec4(dir.x * vTurn.y + dir.z * vTurn.x, dir.y, dir.z * vTurn.y - dir.x * vTurn.x, 0.0)).xyz);`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += hue * open * (vec3(1.0, 0.8, 0.55) * 0.13 * uNight + vTurn.w);');
  };
  m.customProgramCacheKey = () => 'statues';
  addLampLight(m);
  return m;
}

/** is there a statue here? Nobody climbs on those */
export const statueAt = (x: number, z: number, r: number) => all.some((s) => Math.hypot(s.x - x, s.z - z) < r + 0.45 * s.size);

export class Statues {
  group = new THREE.Group();
  private shapes: Partial<Record<Pose, Shape | 'coming'>> = {};
  private sets = new Map<Pose, [THREE.InstancedMesh, THREE.InstancedMesh]>();
  private made = 0; private wait = 0; private lastX = 1e9; private lastZ = 1e9;
  private loader = new GLTFLoader();

  constructor() { this.group.name = 'statues'; }

  private async fetch(pose: Pose) {
    this.shapes[pose] = 'coming';
    try {
      const g = await this.loader.loadAsync(`${import.meta.env.BASE_URL}models/${pose === 'lion' ? 'lion' : `buddha-${pose}`}.glb`), found: Record<string, THREE.Mesh> = {};
      g.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) found[o.name.slice(0, 4).replace(/[^a-z]/g, '')] = o as THREE.Mesh; });
      const from = found.near.material as THREE.MeshStandardMaterial;
      this.shapes[pose] = { near: found.near.geometry, far: found.far.geometry, mat: material(fit(from.normalMap!), from.map!) };
      this.lastX = 1e9;
    } catch { setTimeout(() => { delete this.shapes[pose]; }, 15000); /* no connection just now */ }
  }

  update(dt: number, x: number, z: number, dark: number) {
    night.value = dark;
    if ((this.wait -= dt) > 0) return;
    this.wait = 0.25;
    if (Math.hypot(x - this.lastX, z - this.lastZ) < 0.8 && this.made === all.length) return;
    this.lastX = x; this.lastZ = z;
    // the closest few are drawn finely
    const far = (s: Statue) => Math.hypot(s.x - x, s.z - z) / Math.max(1, s.size), fine = new Set(all.filter((s) => far(s) < NEAR).sort((a, b) => far(a) - far(b)).slice(0, FINE));
    for (const pose of POSES) {
      const here = all.filter((s) => s.pose === pose && Math.hypot(s.x - x, s.z - z) < SEEN), s = this.shapes[pose];
      const old = this.sets.get(pose);
      if (!here.length) { if (old) old[0].visible = old[1].visible = false; continue; }
      if (!s) { void this.fetch(pose); continue; }
      if (s === 'coming') continue;
      const total = all.filter((q) => q.pose === pose).length;
      if (!old || old[0].instanceMatrix.count < total) {
        old?.forEach((m) => { this.group.remove(m); m.dispose(); });
        this.sets.set(pose, [s.near, s.far].map((g) => {
          const geo = g.clone(), m = new THREE.InstancedMesh(geo, s.mat, total);
          geo.setAttribute('aTurn', new THREE.InstancedBufferAttribute(new Float32Array(total * 4), 4));
          m.setColorAt(0, new THREE.Color());
          m.castShadow = m.receiveShadow = true;
          this.group.add(m);
          return m;
        }) as unknown as [THREE.InstancedMesh, THREE.InstancedMesh]);
      }
      const set = this.sets.get(pose)!, n = [0, 0], m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
      for (const t of here) {
        const k = fine.has(t) ? 0 : 1, i = n[k]++;
        set[k].setMatrixAt(i, m4.compose(new THREE.Vector3(t.x, t.y, t.z), q.setFromAxisAngle(up, t.yaw), new THREE.Vector3(t.size, t.size, t.size)));
        set[k].setColorAt(i, t.color);
        (set[k].geometry.getAttribute('aTurn') as THREE.InstancedBufferAttribute).setXYZW(i, Math.sin(t.yaw), Math.cos(t.yaw), t.metal, t.glow);
      }
      set.forEach((m, k) => {
        m.count = n[k]; m.visible = n[k] > 0;
        m.instanceMatrix.needsUpdate = m.instanceColor!.needsUpdate = m.geometry.getAttribute('aTurn').needsUpdate = true;
        if (n[k]) m.computeBoundingSphere();
      });
    }
    this.made = all.length;
  }
}
