import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { CLOUD_GLSL, bakeClouds, cloudySky, skyUniforms } from './clouds';
import { envTown } from './envTown';

const LAT = 6.93, LON = 79.85, TZ_MERIDIAN = 82.5; // Sri Lanka is UTC+5:30

/** Sun direction for Colombo at a given local clock time (minutes since midnight) and day of year. */
export function sunDirection(minutes: number, dayOfYear: number, out = new THREE.Vector3()) {
  const rad = Math.PI / 180;
  const decl = 23.44 * Math.sin((2 * Math.PI * (284 + dayOfYear)) / 365) * rad;
  const B = (2 * Math.PI * (dayOfYear - 81)) / 364;
  const eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);
  const solar = minutes + 4 * (LON - TZ_MERIDIAN) + eot;
  const H = (solar / 60 - 12) * 15 * rad;
  const phi = LAT * rad;
  const sinEl = Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(H);
  const el = Math.asin(sinEl);
  // azimuth measured from south, positive toward west
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(decl) * Math.cos(phi));
  // world: +x east, +z south
  return out.set(-Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).normalize();
}

/** Night sky: deep blue overhead, a warm humid city glow at the horizon, and stars. Fades in at dusk. */
function nightSkyDome() {
  bakeClouds();
  const mat = new THREE.ShaderMaterial({
    uniforms: { uNight: { value: 0 }, ...skyUniforms },
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform float uNight;
      varying vec3 vDir;
      ${CLOUD_GLSL}
      float h(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
      void main() {
        #include <logdepthbuf_fragment>
        float y = clamp(vDir.y, -0.2, 1.0);
        vec3 zenith = vec3(0.025, 0.04, 0.11);
        vec3 mid = vec3(0.07, 0.08, 0.2);
        vec3 glow = vec3(0.42, 0.24, 0.2); // sodium-lit haze over the city
        vec3 col = mix(mid, zenith, smoothstep(0.05, 0.6, y));
        col = mix(glow, col, smoothstep(-0.02, 0.22, y));
        // stars, fewer near the hazy horizon
        vec3 cell = floor(vDir * 420.0);
        float st = step(0.9975, h(cell)) * smoothstep(0.12, 0.45, y);
        col += st * (0.6 + 0.4 * h(cell + 1.0)) * vec3(0.9, 0.93, 1.0);
        // clouds: lit from below by the city, edged by the moon
        vec4 cl = clouds(normalize(vDir), vec3(0.45, 0.75, -0.48));
        col = mix(col, mix(vec3(0.21, 0.15, 0.125), vec3(0.055, 0.065, 0.1), smoothstep(0.05, 0.5, y)) + vec3(0.1, 0.12, 0.16) * cl.x, cl.w * 0.75);
        col = mix(col, mix(vec3(0.17, 0.13, 0.11), vec3(0.06, 0.06, 0.075), smoothstep(0.0, 0.5, y)), uOver * 0.9);
        gl_FragColor = vec4(col, uNight);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(7000, 32, 16), mat);
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;
  mesh.name = 'night-sky';
  return mesh;
}

/** sine of the lowest the light comes from by day */
const LOWEST = 0.2;
/** how far the sun goes before the light follows, straight overhead. Less the lower it is, as the same turn then
 *  moves the shadows much further: near sunset it follows all the time, or the shade of a tower would jump by metres */
const STEP = (0.3 * Math.PI) / 180;

export class Environment {
  nightSky = nightSkyDome();
  sky = new Sky();
  sun = new THREE.DirectionalLight(0xffffff, 3);
  private tmpL = new THREE.Vector3();
  private tmpR = new THREE.Vector3();
  private tmpU = new THREE.Vector3();
  private tmpP = new THREE.Vector3();
  private tmpC = new THREE.Color();
  hemi = new THREE.HemisphereLight(0xbfd6ee, 0x6b5f4a, 0.8);
  fog = new THREE.FogExp2(0xcdd6dc, 0.00028);
  sunDir = new THREE.Vector3(0, 1, 0);
  /** 0 day .. 1 night */
  night = 0;
  sunColor = new THREE.Color();
  horizon = new THREE.Color();
  /** how far rain clouds have closed over */
  cloud = 0;
  private town = envTown();
  private lastCloud = 0;
  /** the sun's light in the haze */
  glow = new THREE.Color();

  private pmrem: THREE.PMREMGenerator;
  private skyScene = new THREE.Scene();
  private skyForEnv = new Sky();
  private envRT: THREE.WebGLRenderTarget | null = null;
  private lastEnvMinute = -1e9;
  /** where the light comes from. By day it moves in small steps, not every frame, or all the shadow edges would shimmer */
  private lightDir = new THREE.Vector3();
  /** a corner of the shadow map's dots near the player: when the light steps, the grid turns about it instead of jumping */
  private anchor = new THREE.Vector3();

  constructor(private scene: THREE.Scene, private renderer: THREE.WebGLRenderer) {
    this.sky.scale.setScalar(450000);
    for (const s of [this.sky, this.skyForEnv]) {
      const u = s.material.uniforms;
      u.turbidity.value = 7; // humid tropical haze
      u.rayleigh.value = 2.2;
      u.mieCoefficient.value = 0.006;
      u.mieDirectionalG.value = 0.8;
    }
    // The raw scattering sky is so bright that tone mapping bleaches it to white; scale it down
    // and push the saturation so the visible sky reads as a clear tropical blue.
    const sm = this.sky.material;
    cloudySky(sm);
    sm.uniforms.uSkyGain = { value: 0.55 };
    sm.uniforms.uSkySat = { value: 1.5 };
    sm.uniforms.uSkyTint = { value: new THREE.Color(1, 1, 1) };
    sm.fragmentShader = sm.fragmentShader
      .replace('void main()', `uniform float uSkyGain, uSkySat; uniform vec3 uSkyTint;
        void main()`)
      .replace('gl_FragColor = vec4( texColor, 1.0 );', `texColor *= uSkyGain * uSkyTint;
        float skyL = dot(texColor, vec3(0.2126, 0.7152, 0.0722));
        texColor = max(mix(vec3(skyL), texColor, uSkySat), 0.0);
        // rain clouds: one grey ceiling, a little brighter low down
        texColor = mix(texColor, vec3(0.88, 0.95, 1.0) * min(skyL, 1.6) * mix(0.62, 0.4, smoothstep(0.0, 0.5, direction.y)) * (0.8 + 0.4 * texture2D(uCloud, direction.xz / (max(direction.y, 0.0) + 0.12) * 0.12 + uDrift).g), uOver);
        gl_FragColor = vec4( texColor, 1.0 );`);
    // the sky pins itself to the far plane, which is 0 rather than w with reversed depth; drawn after
    // everything solid, so only the pixels where it shows are computed
    if (renderer.capabilities.reversedDepthBuffer) sm.vertexShader = sm.vertexShader.replace('gl_Position.z = gl_Position.w;', 'gl_Position.z = 0.0;');
    this.sky.renderOrder = 1;
    this.skyForEnv.scale.setScalar(1000);
    this.skyScene.add(this.skyForEnv, this.town.group);
    scene.add(this.sky, this.nightSky);
    scene.fog = this.fog;

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const c = this.sun.shadow.camera;
    c.left = -140; c.right = 140; c.top = 140; c.bottom = -140; c.near = 1; c.far = 1500;
    c.updateProjectionMatrix();
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    scene.add(this.sun, this.sun.target, this.hemi);
    this.pmrem = new THREE.PMREMGenerator(renderer);
  }

  /** minutes: local time of day. focus: point to centre the shadow camera on. */
  update(minutes: number, dayOfYear: number, focus: THREE.Vector3, camPos?: THREE.Vector3) {
    sunDirection(minutes, dayOfYear, this.sunDir);
    const el = this.sunDir.y;
    const day = THREE.MathUtils.smoothstep(el, -0.14, 0.1);
    this.night = 1 - day;
    const low = 1 - THREE.MathUtils.smoothstep(el, 0.0, 0.45);

    for (const s of [this.sky, this.skyForEnv]) s.material.uniforms.sunPosition.value.copy(this.sunDir);
    // keep sunsets rich: less dimming when the sun is low
    this.sky.material.uniforms.uSkyGain.value = 0.4 + 0.9 * low;
    // (a low sun turns the clear part of the sky teal when its colour is pushed)
    this.sky.material.uniforms.uSkySat.value = 1.34 - 0.42 * low;
    this.sky.material.uniforms.uSkyTint.value.setRGB(1 + 0.3 * low, 1 - 0.03 * low, 1 + 0.12 * low);

    // the directional light is the sun by day and a faint moon by night
    // each has faded to nothing when they change places, so the light never jumps
    const sunUp = el > -0.03;
    // (the moon stays where it is all night)
    const lightDir = this.lightDir;
    if (!sunUp) lightDir.set(0.45, 0.75, -0.48).normalize();
    else {
      // shadows get no longer than this: with a sun right on the horizon they would be endless and race over the ground
      const to = this.tmpL.copy(this.sunDir), flat = Math.hypot(to.x, to.z);
      if (to.y < LOWEST && flat > 1e-6) { const k = Math.sqrt(1 - LOWEST * LOWEST) / flat; to.set(to.x * k, LOWEST, to.z * k); }
      if (lightDir.angleTo(to) > STEP * to.y * to.y) { lightDir.copy(to); this.anchor.copy(this.sun.target.position); }
    }
    this.sunColor.setRGB(1, 0.93 - low * 0.33, 0.84 - low * 0.52);
    if (!sunUp) this.sunColor.setRGB(0.58, 0.68, 1.0);
    this.sun.color.copy(this.sunColor);
    const shine = sunUp ? THREE.MathUtils.smoothstep(el, -0.03, 0.12) : 0;
    skyUniforms.uSunCol.value.copy(this.sunColor).multiplyScalar(1.5 * Math.max(shine, 0.05));
    this.glow.copy(this.sunColor).multiplyScalar(shine * (0.5 + 0.9 * low));
    const c = this.cloud, sunlight = 1 - 0.88 * c;
    this.glow.multiplyScalar(1 - c);
    // moonlight is bright enough to read the street by
    this.sun.intensity = sunlight * (sunUp ? 4.9 * THREE.MathUtils.smoothstep(el, -0.03, 0.17) : 0.6 * THREE.MathUtils.smoothstep(-el, 0.03, 0.14));

    // centre the shadow box a little ahead of the camera, so more of what you see is covered
    const sc = this.sun.shadow.camera;
    let ax = focus.x, az = focus.z;
    if (camPos) {
      const vx = focus.x - camPos.x, vz = focus.z - camPos.z, vl = Math.hypot(vx, vz);
      if (vl > 0.5) { ax += (vx / vl) * 45; az += (vz / vl) * 45; }
    }
    // snap the box to whole shadow-map texels in the light's own frame (not world x/z), otherwise
    // shadow edges crawl and flicker as you move
    const texel = (sc.right - sc.left) / this.sun.shadow.mapSize.x;
    const L = this.tmpL.copy(lightDir).normalize();
    const right = this.tmpR.set(0, 1, 0).cross(L);
    if (right.lengthSq() < 1e-6) right.set(1, 0, 0); else right.normalize();
    const upv = this.tmpU.copy(L).cross(right);
    const o = this.anchor, oa = o.dot(right), ob = o.dot(upv);
    const a = oa + Math.round((ax * right.x + az * right.z - oa) / texel) * texel;
    const b = ob + Math.round((ax * upv.x + az * upv.z - ob) / texel) * texel;
    const d = ax * L.x + az * L.z;
    const p = this.tmpP.copy(right).multiplyScalar(a).addScaledVector(upv, b).addScaledVector(L, d);
    this.sun.target.position.copy(p);
    this.sun.position.copy(p).addScaledVector(L, 600);
    this.sun.target.updateMatrixWorld();
    // push shadow lookups out along the surface normal by about a texel (more when the sun is low),
    // which stops stripes ("shadow acne") on the ground with the coarser Low-quality shadow map
    this.sun.shadow.normalBias = texel * (0.9 + 0.8 * low);

    // at night: blue-violet sky light from above, warm street-lamp bounce from below
    // twilight: the sun is down but the lamps and night sky light are not yet up, so lift the fill
    // (mostly while there is still daylight: by dark the lamps have taken over, and the city must not brighten again)
    const twilight = 4 * day * day * this.night;
    // a low sun leaves whole streets in shade, lit only by the sky: lift the fill then too
    const golden = low * day;
    this.hemi.intensity = 0.34 + 0.02 * day + 0.22 * this.night + 1.3 * twilight + 1.05 * golden + 0.75 * c * day;
    this.hemi.color.setRGB(0.78, 0.86, 0.95).lerp(new THREE.Color(0.42, 0.5, 0.72), this.night);
    this.hemi.groundColor.setRGB(0.42, 0.37, 0.29).lerp(new THREE.Color(0.4, 0.27, 0.18), this.night);

    this.horizon.setRGB(0.74, 0.81, 0.86).lerp(new THREE.Color(0.98, 0.66, 0.46), low * day * 0.85).lerp(new THREE.Color(0.15, 0.13, 0.15), this.night);
    if (c) { const g = this.horizon.r * 0.3 + this.horizon.g * 0.5 + this.horizon.b * 0.2; this.horizon.lerp(this.tmpC.setRGB(g * 0.6, g * 0.64, g * 0.68), c * 0.9); }
    this.fog.color.copy(this.horizon);
    this.fog.density = 0.00028 + 0.00012 * this.night + 0.0011 * c;
    this.renderer.toneMappingExposure = 0.57 + 0.33 * this.night + 0.26 * twilight + 0.36 * golden;
    (this.nightSky.material as THREE.ShaderMaterial).uniforms.uNight.value = THREE.MathUtils.smoothstep(this.night, 0.15, 0.85);
    if (camPos) this.nightSky.position.copy(camPos);

    if (Math.abs(minutes - this.lastEnvMinute) > (low > 0 && el > -0.2 ? 6 : 20) || Math.abs(c - this.lastCloud) > 0.2) {
      this.lastCloud = c;
      this.town.light(day * (0.25 + 0.75 * THREE.MathUtils.smoothstep(el, 0, 0.4)) * (1 - 0.6 * c), this.night, this.sunColor, c);
      this.lastEnvMinute = minutes;
      this.envRT?.dispose();
      this.envRT = this.pmrem.fromScene(this.skyScene);
      this.scene.environment = this.envRT.texture;
    }
    // sky light and reflections; the sky itself dims as the sun sinks, so its share goes up
    this.scene.environmentIntensity = 0.11 + 0.3 * golden + 0.12 * this.night;
  }
}
