import * as THREE from 'three';
import { PHONE } from '../ui/device';
import { wet } from './weather';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

// One broken pixel (a division by zero where two surfaces meet, or a glint too bright to store) would be
// smeared over the whole screen by the bloom and show as a black or white frame, so it is taken out first.
// (The bits of the number are looked at, not isnan: Apple's graphics compiler takes for granted that there are no broken
// numbers, and may leave isnan out.)
const SANE = /* glsl */ `
    bool broken(vec3 c) { uvec3 b = floatBitsToUint(c) & 0x7f800000u; return b.r == 0x7f800000u || b.g == 0x7f800000u || b.b == 0x7f800000u; }
    vec4 sane(vec4 c, float most) {
      if (broken(c.rgb)) return vec4(0.0, 0.0, 0.0, 1.0);
      return vec4(clamp(c.rgb, 0.0, most), 1.0);
    }`;

/** the camera, as the two shaders below need it */
const lens = {
  tDepth: { value: null as THREE.Texture | null },
  uTan: { value: new THREE.Vector2(1, 1) },
  /** distance = y / (x + depth) */
  uZ: { value: new THREE.Vector2() },
  uFlip: { value: 1 },
  /** where the sun is, as the camera sees it, and how strongly it shines */
  uSunV: { value: new THREE.Vector3(0, 0, -1) },
};
const LENS = /* glsl */ `
    uniform sampler2D tDepth; uniform vec2 uTan, uZ; uniform float uFlip; uniform vec3 uSunV;
    float far(vec2 uv) { float d = texture2D(tDepth, uv).r; return uZ.y / (uZ.x + (uFlip > 0.5 ? d : d * 2.0 - 1.0)); }`;
const QUAD = /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

// At half size: how hemmed in each place is by what stands around it (corners, under cars, behind steps get darker),
// how far it is, and how much open sky lies between it and the sun on the screen (for the rays).
const ShadeShader = {
  uniforms: { ...lens, uPx: { value: new THREE.Vector2() }, uRays: { value: 0 }, uSunUv: { value: new THREE.Vector2() } },
  vertexShader: QUAD,
  fragmentShader: /* glsl */ `
    varying vec2 vUv;
    uniform vec2 uPx, uSunUv; uniform float uRays;
    ${LENS}
    vec3 at(vec2 uv) { float z = far(uv); return vec3((uv * 2.0 - 1.0) * uTan * z, -z); }
    void main() {
      vec3 p = at(vUv);
      float z = -p.z, ao = 1.0;
      vec2 cell = mod(floor(gl_FragCoord.xy), 4.0);
      // sixteen different turns, each once in every four by four dots
      float n = (mod((cell.x * 4.0 + cell.y) * 7.0, 16.0) + 0.5) / 16.0;
      if (z < 130.0) {
        // the surface's direction, from whichever neighbours are on the same surface
        vec3 r = at(vUv + vec2(uPx.x, 0.0)) - p, l = p - at(vUv - vec2(uPx.x, 0.0)), u = at(vUv + vec2(0.0, uPx.y)) - p, d = p - at(vUv - vec2(0.0, uPx.y));
        vec3 nor = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d));
        float size = clamp(0.95 / z, 0.0, 0.22), sum = 0.0;
        for (int i = 0; i < 8; i++) {
          float a = (float(i) + n) * 2.399963 + n * 6.2832, k = (float(i) + 0.35 + n * 0.6) / 8.0;
          vec3 v = at(vUv + vec2(cos(a), sin(a)) * k * size / uTan) - p;
          float q = dot(v, v);
          sum += max(dot(v, nor) - 0.012 * z * 0.12 - 0.02, 0.0) / (q + 0.03) * smoothstep(3.2, 0.6, q);
        }
        // close to, an arm against a body would go black: there is never that little light
        ao = mix(clamp(1.0 - sum * 0.3, mix(0.62, 0.1, smoothstep(2.5, 14.0, z)), 1.0), 1.0, smoothstep(70.0, 130.0, z));
      }
      float open = 0.0;
      if (uRays > 0.0) {
        vec2 st = (uSunUv - vUv) / 10.0;
        for (int i = 0; i < 10; i++) { vec2 q = vUv + st * (float(i) + n); open += q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0 ? 0.35 : step(2500.0, far(q)); }
        open /= 10.0;
      }
      gl_FragColor = vec4(ao, z, open, 1.0);
    }`,
};

// The shading uses a pattern that repeats every four dots each way: averaging exactly four by four of them takes it
// out completely. Dots on something nearer or further don't count, so nothing gets a halo.
const SmoothShader = {
  uniforms: { tDiffuse: { value: null as THREE.Texture | null }, uPx: { value: new THREE.Vector2() } },
  vertexShader: QUAD,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform vec2 uPx; varying vec2 vUv;
    void main() {
      float z = texture2D(tDiffuse, vUv).g, w = 0.0; vec2 s = vec2(0.0);
      for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) {
        vec3 q = texture2D(tDiffuse, vUv + vec2(float(i) - 2.0, float(j) - 2.0) * uPx).rgb;
        float k = 1e-3 + step(abs(q.g - z), 0.04 * z + 0.12);
        s += q.rb * k; w += k;
      }
      gl_FragColor = vec4(s.x / w, z, s.y / w, 1.0);
    }`,
};

// Wet streets mirror what stands on them. Each shining dot (the ground writes its shine into alpha) follows the
// reflected ray across the picture until it passes behind something, at half size. Misses keep the sky's reflection.
const MirrorShader = {
  uniforms: { ...lens, tDiffuse: { value: null as THREE.Texture | null }, uUp: { value: new THREE.Vector3(0, 1, 0) }, uCam: { value: new THREE.Matrix4() } },
  vertexShader: QUAD,
  fragmentShader: /* glsl */ `
    varying vec2 vUv; uniform sampler2D tDiffuse; uniform vec3 uUp; uniform mat4 uCam;
    ${SANE}
    ${LENS}
    float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
    void main() {
      gl_FragColor = vec4(0.0);
      float shine = 1.0 - texture2D(tDiffuse, vUv).a;
      if (shine < 0.03) return;
      float z = far(vUv);
      if (z > 140.0) return;
      vec3 p = vec3((vUv * 2.0 - 1.0) * uTan * z, -z), I = normalize(p);
      vec2 cell = mod(floor(gl_FragCoord.xy), 4.0), w = (uCam * vec4(p, 1.0)).xz;
      float n = (mod((cell.x * 4.0 + cell.y) * 7.0, 16.0) + 0.5) / 16.0;
      float rough = 1.0 - smoothstep(0.45, 0.95, shine), fade = 1.0 - smoothstep(12.0, 40.0, z);
      // standing water is smooth; wet tar breaks the picture up into long streaks
      vec2 bump = (vec2(n2(w * 9.0), n2(w * 9.0 + 31.0)) - 0.5) * (0.012 + 0.09 * rough) * fade;
      vec3 X = normalize(cross(uUp, vec3(0.0, 0.0, 1.0)) + 1e-4), N = normalize(uUp + X * bump.x + cross(X, uUp) * (bump.y + (n - 0.5) * 0.1 * rough));
      vec3 R = reflect(I, N);
      if (dot(R, uUp) < 0.0) R -= 2.0 * dot(R, uUp) * uUp;
      float t = 0.12 + 0.01 * z, was = 0.0, hit = 0.0; vec2 q = vUv;
      for (int i = 0; i < 24; i++) {
        vec3 a = p + R * t;
        if (a.z > -0.1) break;
        q = a.xy / (uTan * -a.z) * 0.5 + 0.5;
        if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) break;
        float d = -a.z - far(q);
        if (d > 0.0 && d < 0.4 + (t - was) * 1.6) { hit = 1.0; break; }
        was = t; t *= 1.0 + 0.24 + 0.12 * n; t += 0.04;
      }
      if (hit < 0.5) return;
      for (int i = 0; i < 5; i++) {
        float m = (was + t) * 0.5; vec3 a = p + R * m;
        q = a.xy / (uTan * -a.z) * 0.5 + 0.5;
        if (-a.z > far(q)) t = m; else was = m;
      }
      if (far(q) > 2500.0) return;
      float c = max(dot(-I, uUp), 0.0), f = 0.08 + 0.92 * pow(1.0 - c, 4.0);
      vec2 e = smoothstep(vec2(0.0), vec2(0.07), q) * smoothstep(vec2(0.0), vec2(0.07), 1.0 - q);
      float k = f * shine * e.x * e.y * (1.0 - smoothstep(90.0, 140.0, z));
      vec4 s = texture2D(tDiffuse, q);
      if (broken(s.rgb) || s.r + s.g + s.b > 1000.0) return;
      gl_FragColor = vec4(min(s.rgb, vec3(3.5)) * k, k);
    }`,
};
const MirrorOnShader = {
  uniforms: { tDiffuse: { value: null as THREE.Texture | null }, uPx: { value: new THREE.Vector2() } },
  vertexShader: QUAD,
  // soft reads that cover the four by four dots of the pattern above, twice as tall: wet tar smears light downwards
  fragmentShader: /* glsl */ `
    varying vec2 vUv; uniform sampler2D tDiffuse; uniform vec2 uPx;
    void main() { vec4 s = vec4(0.0); for (int i = 0; i < 8; i++) s += texture2D(tDiffuse, vUv + (vec2(i & 1, i >> 1) * 2.0 - vec2(1.0, 3.0)) * uPx); gl_FragColor = s * 0.125; }`,
};

/** lays the reflections over the picture; switched off when the streets are dry */
class MirrorPass extends Pass {
  half = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  find = new THREE.ShaderMaterial(MirrorShader);
  lay = new THREE.ShaderMaterial({ ...MirrorOnShader, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  private quad = new FullScreenQuad(this.find);
  constructor(private camera: THREE.PerspectiveCamera) { super(); this.needsSwap = false; this.enabled = false; }
  setSize(w: number, h: number) { this.half.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1)); this.lay.uniforms.uPx.value.set(1 / this.half.width, 1 / this.half.height); }
  render(renderer: THREE.WebGLRenderer, _write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget) {
    if (!read.depthTexture) return;
    const u = this.find.uniforms;
    u.tDepth.value = read.depthTexture; u.tDiffuse.value = read.texture;
    u.uUp.value.set(0, 1, 0).transformDirection(this.camera.matrixWorldInverse);
    u.uCam.value = this.camera.matrixWorld;
    const clears = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.half);
    this.quad.material = this.find; this.quad.render(renderer);
    // let go of the picture before drawing on it
    u.tDepth.value = u.tDiffuse.value = null;
    this.lay.uniforms.tDiffuse.value = this.half.texture;
    renderer.setRenderTarget(read);
    this.quad.material = this.lay; this.quad.render(renderer);
    renderer.autoClear = clears;
  }
}

// Colour grade in linear HDR, before tone mapping: the shading above, haze that glows towards the sun, a little
// more contrast and saturation, warm tropical highlights by day, cooler shadows at night, and a soft vignette.
const GradeShader = {
  uniforms: {
    ...lens,
    tDiffuse: { value: null as THREE.Texture | null },
    tShade: { value: null as THREE.Texture | null },
    uPx: { value: new THREE.Vector2() },
    uShade: { value: 1 },
    uGlow: { value: new THREE.Color(0, 0, 0) },
    uRays: { value: 0 },
    uContrast: { value: 1.1 },
    uSat: { value: 1.15 },
    uWarm: { value: new THREE.Vector3(1.04, 1.0, 0.93) },
    uShadowTint: { value: new THREE.Vector3(1, 1, 1) },
    uVignette: { value: 0.32 },
  },
  vertexShader: QUAD,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse, tShade;
    uniform float uSat, uVignette, uContrast, uShade, uRays;
    uniform vec3 uWarm, uShadowTint, uGlow; uniform vec2 uPx;
    varying vec2 vUv;
    ${SANE}
    ${LENS}
    void main() {
      vec4 c = sane(texture2D(tDiffuse, vUv), 1000.0);
      if (uShade > 0.0) {
        float z = far(vUv), w = 0.0; vec2 s = vec2(0.0);
        // from half size to full size, without mixing in what lies behind an edge
        for (int i = 0; i < 4; i++) {
          vec3 q = texture2D(tShade, vUv + (vec2(i & 1, i >> 1) - 0.5) * uPx).rgb;
          float k = 1e-3 + max(0.0, 1.0 - abs(q.g - z) / (0.06 * z + 0.1));
          s += q.rb * k; w += k;
        }
        s /= w;
        if (broken(s.xyy)) s = vec2(1.0, 0.0);
        float lit = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
        // sunlight reaches into corners that the sky's light doesn't
        c.rgb *= mix(1.0, s.x, uShade * (1.0 - 0.5 * smoothstep(0.25, 1.1, lit)));
        vec3 dir = normalize(vec3((vUv * 2.0 - 1.0) * uTan, -1.0));
        float to = max(dot(dir, uSunV), 0.0), t2 = to * to, t8 = t2 * t2 * t2 * t2;
        c.rgb += uGlow * ((1.0 - exp(-min(z, 3000.0) * 0.0011)) * (0.1 * t2 + 0.5 * t8) + uRays * s.y * s.y * t8 * 0.2 * (0.12 + 0.88 * smoothstep(8.0, 160.0, z)));
      }
      // contrast by brightness alone: done to each colour by itself, shaded grass turns neon
      float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
      float more = pow(l / 0.3 + 1e-4, uContrast - 1.0);
      c.rgb *= more; l *= more;
      vec3 col = max(mix(vec3(l), c.rgb, uSat), 0.0);
      // split tone: tint the darks, warm the lights
      float lightAmt = smoothstep(0.05, 0.6, l);
      col *= mix(uShadowTint, uWarm, lightAmt);
      float d = distance(vUv, vec2(0.5));
      col *= mix(1.0, smoothstep(0.85, 0.3, d), uVignette);
      gl_FragColor = vec4(broken(col) ? vec3(0.0) : col, c.a);
    }`,
};

/** the grade, with the half-size shading worked out first from the depth of the picture it is given */
class GradePass extends ShaderPass {
  shading = true;
  half = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  even = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  shade = new ShaderPass(ShadeShader);
  smooth = new ShaderPass(SmoothShader);
  constructor() { super(GradeShader); this.shade.renderToScreen = this.smooth.renderToScreen = false; }
  setSize(w: number, h: number) {
    this.half.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1));
    this.shade.uniforms.uPx.value.set(1 / this.half.width, 1 / this.half.height);
    this.even.setSize(this.half.width, this.half.height);
    for (const p of [this, this.smooth]) p.uniforms.uPx.value.copy(this.shade.uniforms.uPx.value);
  }
  render(renderer: THREE.WebGLRenderer, write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget, dt: number, mask: boolean) {
    const u = this.uniforms, on = this.shading && !!read.depthTexture;
    u.uShade.value = on ? 1 : 0;
    // let go of the depth picture: it may belong to the target about to be drawn on, which is not allowed
    if (!on) u.tDepth.value = u.tShade.value = null;
    if (on) {
      this.shade.uniforms.tDepth.value = u.tDepth.value = read.depthTexture;
      this.shade.render(renderer, this.half, read, dt, mask);
      this.smooth.render(renderer, this.even, this.half, dt, mask);
      u.tShade.value = this.even.texture;
    }
    super.render(renderer, write, read, dt, mask);
  }
}

export class Post {
  composer: EffectComposer;
  bloom: UnrealBloomPass;
  grade: GradePass;
  mirror: MirrorPass;
  fxaa: ShaderPass;
  private w = 1;
  private h = 1;

  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene, private camera: THREE.PerspectiveCamera, samples = 4) {
    const size = renderer.getSize(new THREE.Vector2());
    this.w = size.x || 1; this.h = size.y || 1;
    // reversed depth needs a floating-point depth buffer for its precision
    const depthTexture = renderer.capabilities.reversedDepthBuffer ? new THREE.DepthTexture(this.w, this.h, THREE.FloatType) : null;
    const rt = new THREE.WebGLRenderTarget(this.w, this.h, { type: THREE.HalfFloatType, samples, depthTexture });
    this.composer = new EffectComposer(renderer, rt);
    this.composer.setPixelRatio(renderer.getPixelRatio());
    this.composer.addPass(new RenderPass(scene, camera));
    this.mirror = new MirrorPass(camera);
    this.composer.addPass(this.mirror);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(this.w / 2, this.h / 2), 0.2, 0.55, 2.5);
    const pick = this.bloom.materialHighPassFilter, read = 'vec4 texel = texture2D( tDiffuse, vUv );';
    if (!pick.fragmentShader.includes(read)) console.warn('bloom shader changed: broken pixels are not filtered');
    pick.fragmentShader = pick.fragmentShader.replace('void main()', `${SANE}\nvoid main()`).replace(read, 'vec4 texel = sane( texture2D( tDiffuse, vUv ), 40.0 );');
    this.composer.addPass(this.bloom);
    this.grade = new GradePass();
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
    // cheap edge smoothing for when multisampling is off (low quality)
    this.fxaa = new ShaderPass(FXAAShader);
    this.fxaa.enabled = samples === 0;
    this.composer.addPass(this.fxaa);
    this.updateFxaa();
  }

  /** Multisampling on the scene render: 4 on high quality, 0 (FXAA instead) on low. */
  setSamples(samples: number) {
    for (const rt of [this.composer.renderTarget1, this.composer.renderTarget2]) {
      rt.samples = samples;
      rt.dispose();
    }
    this.fxaa.enabled = samples === 0;
  }

  setSize(w: number, h: number) {
    this.w = w; this.h = h;
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
    this.updateFxaa();
  }

  private updateFxaa() {
    const pr = this.renderer.getPixelRatio();
    (this.fxaa.uniforms.resolution.value as THREE.Vector2).set(1 / (this.w * pr), 1 / (this.h * pr));
  }

  /** night: 0 day .. 1 night; sun: the way to it, and its light (black when it is down) */
  update(night: number, sun: THREE.Vector3, light: THREE.Color) {
    this.look(sun, light);
    this.mirror.enabled = wet.uWet.value > 0.03 && this.grade.shading;
    // by day the bloom is barely visible, so skip the pass and save its cost
    this.bloom.enabled = night > 0.12;
    // only real light sources (lamp heads, lit signs) should glow, not lit walls or vehicles
    this.bloom.strength = 0.04 + 0.2 * night;
    this.bloom.threshold = 3.4 - 1.5 * night;
    this.bloom.radius = 0.45;
    const u = this.grade.uniforms;
    u.uSat.value = 0.95 + 0.04 * night;
    u.uContrast.value = 1.16 - 0.08 * night;
    (u.uWarm.value as THREE.Vector3).set(1.05, 1.0, 0.92).lerp(new THREE.Vector3(1.06, 0.99, 0.92), night);
    (u.uShadowTint.value as THREE.Vector3).set(1.0, 1.0, 1.02).lerp(new THREE.Vector3(0.9, 0.98, 1.12), night);
    u.uVignette.value = 0.26 + 0.04 * night;
  }

  private v = new THREE.Vector3();
  private look(sun: THREE.Vector3, light: THREE.Color) {
    const c = this.camera, P = c.projectionMatrix.elements;
    for (const u of [this.grade.uniforms, this.grade.shade.uniforms, this.mirror.find.uniforms]) {
      u.uTan.value.set(1 / P[0], 1 / P[5]);
      u.uZ.value.set(P[10], P[14]);
      u.uFlip.value = this.renderer.capabilities.reversedDepthBuffer ? 1 : 0;
      u.uSunV.value.copy(sun).transformDirection(c.matrixWorldInverse);
    }
    const v = this.v.copy(this.grade.uniforms.uSunV.value), ahead = -v.z, g = this.grade.uniforms, s = this.grade.shade.uniforms;
    g.uGlow.value.copy(light);
    // no rays when the sun is behind you or high overhead
    const rays = light.r > 0.01 ? THREE.MathUtils.smoothstep(ahead, 0.25, 0.6) : 0;
    g.uRays.value = s.uRays.value = rays;
    if (rays) s.uSunUv.value.set(((v.x / ahead) * P[0] + 1) / 2, ((v.y / ahead) * P[5] + 1) / 2);
  }

  /** everything turns the colour of the water; call after update */
  submerge(murky: boolean) {
    const u = this.grade.uniforms;
    (u.uWarm.value as THREE.Vector3).set(...(murky ? [0.85, 1, 0.7] : [0.62, 1, 1.05]) as [number, number, number]);
    (u.uShadowTint.value as THREE.Vector3).set(...(murky ? [0.8, 1, 0.7] : [0.55, 1, 1.12]) as [number, number, number]);
    u.uVignette.value = 0.45;
    u.uGlow.value.setRGB(0, 0, 0);
  }

  /**
   * Has the graphics driver work out the shaders of all that is in the scene, many at a time and beside the game's
   * own work. Left to the first picture they are done one by one, and the game stands still until the last.
   * `wait`: until they are done, or `wait` milliseconds have passed. With `at`, only what can be made out from there.
   */
  async warmUp(all: THREE.Scene | THREE.Object3D[], wait = 0, at?: THREE.Vector3) {
    if (Array.isArray(all)) return this.compile(all);
    if (PHONE) return this.warmUpGently(all, wait, at);
    const some: THREE.Object3D[] = [];
    // one of each kind will do: the shader depends on the material, how the thing is drawn and what its points carry
    const seen = new Set<string>();
    all.traverse((o) => {
      const m = o as THREE.InstancedMesh, g = m.geometry;
      if (!m.material || !g || (at && (!this.seenFrom(o, at) || this.away(m, at)))) return;
      let k = `${[m.material].flat().map((q) => q.id)},${m.type},${!!m.isInstancedMesh},${!!m.instanceColor},${!!m.morphTexture},${!!(m as unknown as THREE.SkinnedMesh).isSkinnedMesh},${m.receiveShadow}`;
      for (const n in g.attributes) k += `,${n}${g.attributes[n].itemSize}`;
      for (const n in g.morphAttributes) k += `,${n}${g.morphAttributes[n as 'position']!.length}`;
      if (!seen.has(k)) { seen.add(k); some.push(o); }
    });
    const done = this.compile(some, !!wait);
    if (wait) await Promise.race([done, new Promise((r) => setTimeout(r, wait))]);
  }

  /** has the shaders of these worked out, and those of the shadows they cast; resolves when they are done, if `wait` */
  private compile(some: THREE.Object3D[], wait = false) {
    const list = (l: THREE.Object3D[]) => ({ traverse: (f: (o: THREE.Object3D) => void) => l.forEach(f), traverseVisible: () => {} }) as unknown as THREE.Object3D;
    const r = this.renderer, old = r.getRenderTarget(), shades = some.flatMap((o) => this.shades(o)), fog = this.scene.fog;
    // they depend on what they draw to
    r.setRenderTarget(this.composer.readBuffer);
    const run = (l: THREE.Object3D[]) => (wait ? r.compileAsync(list(l), this.camera, this.scene) : r.compile(list(l), this.camera, this.scene));
    const done = [run(some)];
    if (shades.length) { this.scene.fog = null; done.push(run(shades)); this.scene.fog = fog; }
    r.setRenderTarget(old);
    return Promise.all(done);
  }

  private shadowKinds = new Map<string, THREE.Material>();
  /** the same thing as it is drawn into the shadow map: three.js gives it a plain material there (see its WebGLShadowMap) */
  private shades(o: THREE.Object3D): THREE.Object3D[] {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.castShadow) return [];
    return [m.material].flat().map((q) => {
      const s = q as THREE.MeshStandardMaterial, side = s.shadowSide ?? [THREE.BackSide, THREE.FrontSide, THREE.DoubleSide][s.side];
      let d = m.customDepthMaterial;
      if (!d) {
        const k = `${side},${s.map?.uuid},${s.alphaMap?.uuid},${s.alphaTest}`;
        d = this.shadowKinds.get(k);
        if (!d) this.shadowKinds.set(k, (d = new THREE.MeshDepthMaterial({ side, map: s.map ?? null, alphaMap: s.alphaMap ?? null, alphaTest: s.alphaTest })));
      } else d.side = side;
      const twin = Object.create(m) as THREE.Mesh;
      twin.material = d;
      return twin;
    });
  }

  /** what stands far off and has a shader of its own (the towers on the skyline) starts in plain paint, and gets
   *  its own look as soon as the driver has it ready: the game need not wait for some forty of them */
  standIns(all: THREE.Scene, at: THREE.Vector3) {
    const key = (m: THREE.Material) => m.customProgramCacheKey(), near = new Set<string>(), far: [THREE.Mesh, THREE.Material][] = [];
    all.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.material) return;
      if (this.away(m, at) && !Array.isArray(m.material)) far.push([m, m.material]);
      else for (const q of [m.material].flat()) near.add(key(q));
    });
    const by = new Map<string, [THREE.Mesh, THREE.Material][]>();
    for (const q of far) if (this.seenFrom(q[0], at)) { const k = key(q[1]); if (!near.has(k)) (by.get(k) ?? by.set(k, []).get(k)!).push(q); }
    const plain = new Map<string, THREE.Material>();
    const stand = (m: THREE.Material) => {
      const s = m as THREE.MeshStandardMaterial;
      if (m.transparent) return plain.get('') ?? plain.set('', new THREE.MeshBasicMaterial({ visible: false })).get('')!;
      const c = s.color?.getHexString() ?? 'ffffff', v = s.vertexColors, k = c === 'ffffff' && !v ? 'a7a8a6' : c;
      return plain.get(k + v) ?? plain.set(k + v, new THREE.MeshStandardMaterial({ color: `#${k}`, roughness: 0.8, vertexColors: v })).get(k + v)!;
    };
    const kinds = [...by.values()];
    for (const l of kinds) for (const [m, own] of l) m.material = stand(own);
    const next = async () => {
      const some = kinds.splice(0, 6);
      if (!some.length) { for (const m of plain.values()) m.dispose(); return; }
      const twins = some.flat().map(([m, own]) => { const t = Object.create(m) as THREE.Mesh; t.material = own; return t; });
      await Promise.race([this.compile(twins, true), new Promise((r) => setTimeout(r, 15000))]);
      for (const l of some) for (const [m, own] of l) m.material = own;
      setTimeout(next, 50);
    };
    setTimeout(next, 100);
  }

  private away(m: THREE.Mesh, at: THREE.Vector3) {
    if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || (m as unknown as THREE.SkinnedMesh).isSkinnedMesh || !m.frustumCulled) return false;
    if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
    m.updateWorldMatrix(true, false);
    const b = this.ball.copy(m.geometry.boundingSphere!).applyMatrix4(m.matrixWorld);
    return Math.hypot(b.center.x - at.x, b.center.z - at.z) - b.radius > 600;
  }

  private ball = new THREE.Sphere();
  private seenFrom(o: THREE.Object3D, at: THREE.Vector3) {
    const m = o as THREE.InstancedMesh;
    if (!m.material) return false;
    // (crowds of one thing are all over the city)
    if (!m.isMesh || m.isInstancedMesh || !m.frustumCulled || (m as unknown as THREE.SkinnedMesh).isSkinnedMesh) return true;
    if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
    m.updateWorldMatrix(true, false);
    const b = this.ball.copy(m.geometry.boundingSphere!).applyMatrix4(m.matrixWorld), d = Math.hypot(b.center.x - at.x, b.center.z - at.z);
    return !(d - b.radius > 500 && b.radius < d * 0.012);
  }

  /** a few at a time: a phone that works out a hundred at once runs out of memory */
  private async warmUpGently(scene: THREE.Scene, wait: number, at?: THREE.Vector3) {
    if (!wait) return;
    const seen = new Set<string>(), list: THREE.Object3D[] = [], end = performance.now() + wait;
    scene.traverse((o) => {
      const m = o as THREE.InstancedMesh;
      if (!m.material || (at && (!this.seenFrom(o, at) || this.away(m, at)))) return;
      const k = `${[m.material].flat().map((q) => q.id)} ${!!m.isInstancedMesh} ${!!m.instanceColor} ${!!(m as unknown as THREE.SkinnedMesh).isSkinnedMesh} ${m.receiveShadow}`;
      if (!seen.has(k)) { seen.add(k); list.push(o); }
    });
    for (let i = 0; i < list.length && performance.now() < end; i += 24) {
      await Promise.race([this.compile(list.slice(i, i + 24), true), new Promise((r) => setTimeout(r, 6000))]);
    }
  }

  render() { this.composer.render(); }
}
