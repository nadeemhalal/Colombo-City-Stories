import * as THREE from 'three';
import { personDepthMaterial, personMaterial } from '../people/models';
import { vehicleMaterial } from '../traffic/models';
import { addLampLight } from './lamplight';
import { surfaceMaterial } from './ground';

/**
 * One small triangle of each of the commonest materials. The graphics driver takes seconds over their shaders, and
 * the shader of a material is found again for every other one of its kind: worked out while the map is still being
 * downloaded, they are ready by the time the city is built. A kind that is missing here is only later, never wrong.
 */
export function earlySamples(): THREE.Object3D[] {
  const out: THREE.Object3D[] = [], white = new THREE.Color(1, 1, 1);
  const shape = (more: Record<string, number>) => {
    const g = new THREE.BufferGeometry();
    for (const [n, size] of Object.entries({ position: 3, normal: 3, ...more })) g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(size * 3), size));
    return g;
  };
  const bare = shape({}), mapped = shape({ uv: 2 }), coloured = shape({ color: 3 }), person = shape({ color: 4 });
  const add = (g: THREE.BufferGeometry, m: THREE.Material, crowd: '' | 'many' | 'coloured' = '', depth?: THREE.Material) => {
    const o = crowd ? new THREE.InstancedMesh(g, m, 1) : new THREE.Mesh(g, m);
    if (crowd === 'coloured') (o as THREE.InstancedMesh).setColorAt(0, white);
    o.receiveShadow = true;
    // (the ground casts none)
    o.castShadow = !m.customProgramCacheKey().startsWith('surface');
    if (depth) o.customDepthMaterial = depth;
    out.push(o);
  };
  const std = (o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial(o);
  const dot = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  dot.needsUpdate = true;

  add(mapped, addLampLight(surfaceMaterial('dirt', { alphaMap: dot, alphaTest: 0.5 }), 0.8));
  add(coloured, addLampLight(surfaceMaterial('grass', { vertexColors: true })));
  for (const k of ['pavement', 'footway', 'asphalt', 'paint'] as const) add(bare, addLampLight(surfaceMaterial(k, {})));
  add(bare, std());
  add(bare, std(), 'many');
  add(bare, std(), 'coloured');
  add(coloured, std({ vertexColors: true }));
  add(mapped, std({ map: dot }));
  add(bare, addLampLight(std()));
  add(coloured, addLampLight(std({ vertexColors: true })));
  add(coloured, addLampLight(std({ vertexColors: true, side: THREE.DoubleSide })));
  add(coloured, vehicleMaterial());
  add(coloured, vehicleMaterial(), 'coloured');
  add(person, personMaterial(dot), 'many', personDepthMaterial());
  return out;
}
