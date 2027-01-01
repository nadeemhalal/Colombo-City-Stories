import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { addLampLight } from '../src/world/lamplight';

const worn = (m: THREE.Material) => m.customProgramCacheKey().includes('|wear');
const painted = () => new THREE.MeshStandardMaterial({ vertexColors: true });

describe('the marks of the weather', () => {
  it('are on plain painted walls', () => expect(worn(addLampLight(painted()))).toBe(true));
  it('are not on clothes: they would slide over him as he walks', () => expect(worn(addLampLight(painted(), 1, 0))).toBe(false));
  it('are not on what has a look of its own, like the statues', () => {
    const m = painted();
    m.onBeforeCompile = () => {};
    m.customProgramCacheKey = () => 'own';
    expect(addLampLight(m).customProgramCacheKey()).toBe('own|lamp');
  });
  it('need the lines of the shader they are laid on at', () => {
    for (const line of ['#include <normal_fragment_maps>', '#include <lights_fragment_end>', '#include <common>']) expect(THREE.ShaderLib.standard.fragmentShader).toContain(line);
  });
});
