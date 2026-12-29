import * as THREE from 'three';

// What cars and windows mirror besides the sky: a street, a row of buildings all round, and at night their lit
// windows and the lamps. Only ever drawn into the small reflection picture, never on the screen.

export function envTown() {
  const W = 512, H = 64, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  let s = 7919;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  // red: how pale the wall is; green: a lit window or lamp; alpha: there is a building
  for (let x = 0; x < W;) {
    const w = 14 + r() * 34, h = 14 + r() * r() * 48, v = Math.round(70 + r() * 150);
    g.fillStyle = `rgb(${v},0,0)`; g.fillRect(x, H - h, w - (r() < 0.25 ? 5 : 0), h);
    for (let y = H - h + 3; y < H - 7; y += 6) for (let i = x + 2; i < x + w - 5; i += 6) { g.fillStyle = r() < 0.36 ? `rgb(30,${Math.round(90 + r() * 120)},0)` : 'rgb(24,0,0)'; g.fillRect(i, y, 3, 3); }
    if (r() < 0.6) { g.fillStyle = 'rgb(120,255,0)'; g.fillRect(x + 1, H - 6, w - 3, 3); }
    x += w;
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.NoColorSpace; map.wrapS = THREE.RepeatWrapping;
  const u = { map: { value: map }, uDay: { value: 1 }, uNight: { value: 0 }, uSun: { value: new THREE.Color() } };
  const wall = new THREE.ShaderMaterial({
    uniforms: u, side: THREE.BackSide, transparent: true,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D map; uniform float uDay, uNight; uniform vec3 uSun; varying vec2 vUv;
      void main() { vec4 t = texture2D(map, vUv * vec2(2.0, 1.0));
        gl_FragColor = vec4(vec3(0.95, 0.9, 0.82) * uSun * t.r * uDay * 5.0 + vec3(0.5, 0.36, 0.26) * t.r * uNight + vec3(1.0, 0.72, 0.42) * t.g * uNight * 7.0, step(0.5, t.a)); }`,
  });
  const floor = new THREE.ShaderMaterial({
    uniforms: u, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float uDay, uNight; uniform vec3 uSun; varying vec2 vP; void main() { gl_FragColor = vec4(vec3(1.7, 1.6, 1.5) * uSun * uDay + vec3(0.55, 0.36, 0.2) * uNight * (0.5 + 0.5 * smoothstep(30.0, 5.0, length(vP))), 1.0); }',
  });
  const group = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(40, 40, 22, 48, 1, true).translate(0, 9.4, 0), wall);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(41, 32).rotateX(-Math.PI / 2).translate(0, -1.6, 0), floor);
  // the grey ceiling of a rainy day
  const lid = new THREE.Mesh(new THREE.SphereGeometry(60, 16, 8), new THREE.MeshBasicMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false, toneMapped: false }));
  ring.renderOrder = 2; lid.renderOrder = 1;
  group.add(ground, ring, lid);
  const plain = new THREE.Color(0xffffff);
  return { group, light(day: number, night: number, sun: THREE.Color, cloud: number) { lid.visible = cloud > 0; lid.material.opacity = cloud * 0.92; lid.material.color.setRGB(2.1, 2.25, 2.4).multiplyScalar(day * 1.4 + night * 0.06); u.uDay.value = day; u.uNight.value = night; u.uSun.value.copy(sun).lerp(plain, 0.4); } };
}
