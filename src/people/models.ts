import * as THREE from 'three';
import { PHONE } from '../ui/device';
import { addLampLight } from '../world/lamplight';

// Pedestrians: everyone is drawn from one mesh per level of detail, made in Blender
// (scripts/blender/people.py -> public/models/people.bin) and drawn with InstancedMesh. Every outfit,
// hairstyle, hat and accessory is in that mesh; each person shows only their own (the vertex shader
// collapses the rest to a point), so the whole crowd is a handful of draw calls.
//
// Per vertex:
//   aPart = (colour slot, limb, how far the limb moves this point, how far its second joint does)
//     slot: 0 fixed colour (vertex colour), 1 skin, 2 top, 3 lower, 4 hair, 5 accent, 6 shoes
//     limb: 0 body, 1 left leg, 2 right leg, 3 left arm, 4 right arm, 5 head, 6 skirts and hems
//   aWhen = group * 4096 + mask, when the part shows. Group 0: always. 1 to 4 (lower, top, hair,
//     head): bit <style> of the mask is set. 5: the person carries it (mask is the ACC bit). 6: they
//     don't. 7: figure (1 men, 2 women; + 4: but not with the sleek hair; + 8: children, whose mesh has only their own heads).
//   uv: place in faces.webp: skin, lips and eyes relative to the slot's colour (x 0.7), alpha: 1 skin, 0.1 eyebrow,
//     which takes the hair's colour. Everything but heads points at a plain patch.
//   colour: shading and tint of the slot's colour, 255 = 1.25; alpha: whiskers, 0 none; on hair, how far it has thinned out to skin
// Per instance: aOpt = styles (lower, top, hair, head), aAcc = accessory bits, aColA / aColB =
// palette indices (skin, top, lower, hair / accent, shoes) plus figure and stoop, aAnim = pose.
// Local forward is +Z, the person's left is +X, feet at y = 0, top of the head about 1.72 m.

export const LOWER = { trousers: 0, shorts: 1, sarong: 2, longSkirt: 3, kneeDress: 4, sareeSkirt: 5 } as const;
/** shirt: long sleeves, tucked in; shortShirt: short sleeves, worn out; blouse: fitted, tucked in; kurta: loose, no collar, sleeves rolled up; longSaree: a saree with a V-necked blouse, sleeves below the elbow */
export const TOP = { tshirt: 0, shirt: 1, hoodie: 2, saree: 3, vest: 4, shortShirt: 5, blouse: 6, kurta: 7, longSaree: 8 } as const;
export const HAIR = { none: 0, short: 1, long: 2, bun: 3, ponytail: 4, curly: 5, bob: 6, buzz: 7, swept: 8, sleek: 9 } as const;
/** peaked: a police officer's cap, and the black belt that goes with it */
export const HEAD = { none: 0, cap: 1, sunhat: 2, hijab: 3, peaked: 4 } as const;
/** swept: short sides, tousled on top; sleek: parted in the middle, low bun (and a smile) */
export const ACC = { backpack: 1, shoulderBag: 2, camera: 4, phone: 8, umbrella: 16, sunglasses: 32, shoppingBag: 64, sandals: 128, moustache: 256, beard: 512, watch: 1024, scruff: 2048 } as const;
/** what is printed on the cloth, kept in the accessory bits above those: PRINT.x * ON_TOP, PRINT.x * ON_LOWER */
export const PRINT = { plain: 0, checks: 1, stripes: 2, flowers: 3, motifs: 4, hoops: 5, chest: 6 } as const;
export const ON_TOP = 4096, ON_LOWER = 32768;

/** joints, as in people.py */
export const HIP_Y = 0.928;
const KNEE_Y = 0.518, SHOULDER_Y = 1.34, ELBOW_Y = 1.1, NECK_Y = 1.47;

interface Level { position: Float32Array; when: Uint16Array; normal: Int8Array; color: Uint8Array; part: Uint8Array; uv: Uint16Array; index: Uint16Array }
let levels: Level[] = [];
/** close up, across the street, far away */
export const DETAIL_LEVELS = 3;

/** the picture of faces; until it is there, plain skin */
const faces = { value: plainFace() as THREE.Texture };
function plainFace() {
  const t = new THREE.DataTexture(new Uint8Array([218, 218, 218, 255]), 1, 1);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}
async function loadFaces(url: string) {
  try {
    const t = await new THREE.TextureLoader().loadAsync(url);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    faces.value = t;
  } catch (e) {
    console.warn('the picture of faces could not be loaded:', e);
  }
}

/** folds, prints and hair (cloth.py), a layer each: slope across and up, height */
const LAYERS = 10;
const cloth = { value: arrayOf(new Uint8Array(LAYERS * 4).map((_, i) => (i % 4 < 2 ? 128 : i % 4 < 3 ? 64 : 255)), 1) as THREE.Texture };
function arrayOf(px: Uint8Array, size: number) {
  const t = new THREE.DataArrayTexture(px as Uint8Array<ArrayBuffer>, size, size, LAYERS);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = size > 1 ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.generateMipmaps = size > 1;
  t.needsUpdate = true;
  return t;
}
/** metres round and up that each layer covers, and how high it stands (m) */
const SPAN: [number, number, number][] = [[1, 0.75, 0.0052], [0.42, 0.65, 0.005], [0.5, 1, 0.006], [1.1, 1, 0.009], [1, 1, 0], [1, 1, 0], [1, 1, 0], [1, 1, 0], [0.2, 0.2, 0.0022], [0.13, 0.13, 0.004]];
async function loadCloth(url: string) {
  try {
    const im = await new THREE.ImageLoader().loadAsync(url), n = PHONE ? 256 : 512;
    const c = document.createElement('canvas');
    c.width = c.height = n;
    const g = c.getContext('2d', { willReadFrequently: true })!, out = new Uint8Array(n * n * 4 * LAYERS), h = new Float32Array(n * n);
    SPAN.forEach(([w, tall, high], k) => {
      g.drawImage(im, 0, k * im.width, im.width, im.width, 0, 0, n, n);
      const d = g.getImageData(0, 0, n, n).data;
      for (let i = 0; i < h.length; i++) h[i] = d[i * 4];
      const kx = (((high / 255) * n) / w / 2 / 1.5) * 127, ky = (((high / 255) * n) / tall / 2 / 1.5) * 127;
      for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i++) {
        const row = y * n, up = (k < 4 ? Math.max(0, y - 1) : (y + n - 1) % n) * n, dn = (k < 4 ? Math.min(n - 1, y + 1) : (y + 1) % n) * n, at = (k * n * n + i) * 4;
        out[at] = Math.max(0, Math.min(255, 128 + (h[row + ((x + 1) % n)] - h[row + ((x + n - 1) % n)]) * kx));
        out[at + 1] = Math.max(0, Math.min(255, 128 + (h[up + x] - h[dn + x]) * ky));
        out[at + 2] = h[i];
        out[at + 3] = 255;
      }
    });
    const t = arrayOf(out, n);
    t.anisotropy = PHONE ? 2 : 4;
    t.onUpdate = () => { t.image = { data: new Uint8Array(0) as Uint8Array<ArrayBuffer>, width: n, height: n, depth: LAYERS }; }; // the graphics chip has it now
    cloth.value = t;
  } catch (e) {
    console.warn('the picture of cloth could not be loaded:', e);
  }
}

export async function loadPeople(base: string) {
  try {
    const [r] = await Promise.all([fetch(`${base}people.bin`), loadFaces(`${base}faces.webp`), loadCloth(`${base}cloth.webp`)]);
    if (!r.ok) throw new Error(`${r.status}`);
    let buf = await r.arrayBuffer(), dv = new DataView(buf);
    // the browser may still hold the file of an older version
    if (dv.getUint32(0, false) !== 0x50504c32) { buf = await (await fetch(`${base}people.bin`, { cache: 'reload' })).arrayBuffer(); dv = new DataView(buf); }
    if (dv.getUint32(0, false) !== 0x50504c32) throw new Error('not a people file'); // 'PPL2'
    const n = dv.getUint32(4, true);
    const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n))) as { points: number; index: number }[];
    let at = 8 + n;
    const take = (bytes: number) => { const o = at; at += Math.ceil(bytes / 4) * 4; return o; };
    levels = head.map(({ points: p, index }) => {
      const raw = new Int16Array(buf, take(p * 6), p * 3);
      const when = new Uint16Array(buf, take(p * 2), p);
      const normal = new Int8Array(buf, take(p * 4), p * 4);
      const cs = new Uint8Array(buf, take(p * 4), p * 4);
      const limb = new Uint8Array(buf, take(p * 4), p * 4);
      const uv = new Uint16Array(buf, take(p * 4), p * 2);
      const color = new Uint8Array(p * 4), part = new Uint8Array(p * 4);
      for (let i = 0; i < p * 4; i += 4) {
        color.set([cs[i], cs[i + 1], cs[i + 2], limb[i + 3]], i);
        part.set([cs[i + 3], limb[i], limb[i + 1], limb[i + 2]], i);
      }
      return { position: Float32Array.from(raw, (v) => v / 12000), when, normal, color, part, uv, index: new Uint16Array(buf, take(index * 2), index) };
    });
  } catch (e) {
    console.warn('people could not be loaded, the streets will be empty:', e);
  }
}

/** which styles a crowd wears, so that the rest can be left out of its mesh */
export interface Wardrobe { lower: Set<number>; top: Set<number>; hair: Set<number>; head: Set<number>; acc: number }

/** the mesh for one level of detail; children get a bigger head for their body (the instance scale makes them small) */
export function personGeometry(kid: boolean, level: number, worn: Wardrobe): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const L = levels[level];
  if (!L) {
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(0), 3));
    return g;
  }
  const any = (s: Set<number>, mask: number) => [...s].some((v) => (mask >> v) & 1);
  const used = (w: number) => {
    const grp = w >> 12, m = w & 4095;
    return grp === 1 ? any(worn.lower, m) : grp === 2 ? any(worn.top, m) : grp === 3 ? any(worn.hair, m) : grp === 4 ? any(worn.head, m) : grp === 5 ? (worn.acc & m) > 0 : grp === 7 ? (m & 8) > 0 === kid : true;
  };
  const map = new Int32Array(L.when.length).fill(-1), from: number[] = [], index: number[] = [];
  for (const i of L.index) {
    if (map[i] < 0) {
      if (!used(L.when[i])) continue; // parts share no points, so whole triangles go
      map[i] = from.length;
      from.push(i);
    }
    index.push(map[i]);
  }
  const n = from.length;
  const pos = new Float32Array(n * 3), nor = new Int8Array(n * 4), col = new Uint8Array(n * 4), part = new Uint8Array(n * 4), when = new Uint16Array(n), uv = new Uint16Array(n * 2);
  from.forEach((i, k) => {
    const s = kid && L.part[i * 4 + 1] === 5 ? 1 + (0.28 * L.part[i * 4 + 2]) / 255 : 1;
    pos[k * 3] = L.position[i * 3] * s;
    pos[k * 3 + 1] = NECK_Y + (L.position[i * 3 + 1] - NECK_Y) * s;
    pos[k * 3 + 2] = -0.03 + (L.position[i * 3 + 2] + 0.03) * s;
    for (let c = 0; c < 4; c++) { nor[k * 4 + c] = L.normal[i * 4 + c]; col[k * 4 + c] = L.color[i * 4 + c]; part[k * 4 + c] = L.part[i * 4 + c]; }
    when[k] = L.when[i] >> 12 === 7 ? L.when[i] & ~8 : L.when[i];
    uv[k * 2] = L.uv[i * 2]; uv[k * 2 + 1] = L.uv[i * 2 + 1];
  });
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true));
  g.setAttribute('color', new THREE.BufferAttribute(col, 4, true));
  g.setAttribute('aPart', new THREE.BufferAttribute(part, 4));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2, true));
  g.setAttribute('aWhen', new THREE.BufferAttribute(when, 1));
  g.setIndex(index);
  return g;
}

const f = (v: number) => v.toFixed(3);
const INJECT_DECL = /* glsl */ `
attribute vec4 aPart;
attribute float aWhen;
attribute vec4 aAnim; // phase, swing amplitude, upper-body bend, arm reach (10 + t: waving down a ride; 20: seated; 30: filming themselves;
// 40 + t: fists up, t a punch with the right, 1 + t with the left; 50 + how much: hands to the face, 51 stomach, 52 one to the head,
// 53 one to the ribs, walking; 60 + how much: hands up). A swing below 0 folds the legs by so much, the phase then being how far they are on one knee
attribute vec4 aOpt;  // styles: lower, top, hair, head
attribute vec4 aColA; // palette: skin, top, lower, hair
attribute vec4 aColB; // palette: accent, shoes; figure (0 man, 0.5 girl, 1 woman); stoop
attribute float aAcc; // accessory bits
uniform float uTime;
float pBit(float v, float b) { return mod(floor(v / exp2(b)), 2.0); }
void pRot(inout vec3 p, inout vec3 n, vec2 at, float a) {
  float c = cos(a), s = sin(a);
  vec2 q = p.yz - at;
  p.yz = at + vec2(q.x * c - q.y * s, q.x * s + q.y * c);
  n.yz = vec2(n.y * c - n.z * s, n.y * s + n.z * c);
}
const vec2 HIP = vec2(${f(HIP_Y)}, -0.03), KNEE = vec2(${f(KNEE_Y)}, -0.03), SHOULDER = vec2(${f(SHOULDER_Y)}, -0.055), ELBOW = vec2(${f(ELBOW_Y)}, -0.06), NECK = vec2(${f(NECK_Y)}, -0.03);
const float THIGH = ${f(HIP_Y - KNEE_Y)}, SHIN = ${f(KNEE_Y)};
void pose(inout vec3 p, inout vec3 n) {
  float grp = floor(aWhen / 4096.0), msk = mod(aWhen, 4096.0);
  bool fem = aColB.z > 0.25;
  if (grp > 0.5) {
    float show;
    if (grp < 4.5) show = pBit(msk, grp < 1.5 ? aOpt.x : grp < 2.5 ? aOpt.y : grp < 3.5 ? aOpt.z : aOpt.w);
    else if (grp < 6.5) { show = mod(floor(aAcc / msk), 2.0); if (grp > 5.5) show = 1.0 - show; }
    else show = (mod(msk, 4.0) > 1.5) == fem && !(msk > 3.5 && aOpt.z > 8.5 && aOpt.z < 9.5) ? 1.0 : 0.0;
    if (grp > 4.5 && grp < 5.5 && ((msk == 16.0 && aAnim.w > 19.5 && aAnim.w < 25.0) || ((msk == 16.0 || msk == 8.0) && (aAnim.w > 39.5 || aAnim.y < 0.0)))) show = 0.0; // umbrella folded away in a tuk-tuk; dropped in a fight
    if (show < 0.5) { p = vec3(0.0); return; }
  }
  float limb = aPart.y, w = aPart.z / 255.0, k = aPart.w / 255.0;
  bool leg = limb > 0.5 && limb < 2.5, arm = limb > 2.5 && limb < 4.5, head = limb > 4.5 && limb < 5.5, skirt = limb > 5.5;

  // figure: fuller hips and bust, a narrower waist and shoulders for women
  if (aColB.z > 0.75) {
    float y = p.y, trunk = arm || head || leg || skirt ? 1.0 - w : 1.0;
    if (arm) {
      float cx = sign(p.x) * (0.153 + (${f(SHOULDER_Y)} - y) * 0.123);
      p.x = mix(p.x, cx + (p.x - cx) * 0.88 - sign(p.x) * 0.02, w);
      p.z = mix(p.z, -0.055 + (p.z + 0.055) * 0.88, w);
    }
    p.x *= 1.0 + trunk * (0.07 * exp(-pow((y - 0.9) / 0.08, 2.0)) - 0.1 * exp(-pow((y - 1.09) / 0.07, 2.0)) - 0.1 * smoothstep(1.2, 1.34, y) * (1.0 - smoothstep(1.39, 1.45, y)));
    p.z = -0.02 + (p.z + 0.02) * (1.0 - 0.1 * trunk * exp(-pow((y - 1.09) / 0.08, 2.0)));
    vec2 b = vec2((abs(p.x) - 0.064) / 0.062, (y - 1.235) / (y > 1.235 ? 0.085 : 0.062));
    float h = trunk * 0.031 * exp(-dot(b, b)) * smoothstep(0.0, 0.06, p.z);
    p.z += h;
    n = normalize(n + vec3(sign(p.x) * b.x / 0.055, b.y / 0.06, 0.0) * h * 1.4 * step(0.0, n.z));
  }
  // no two faces quite the same
  vec3 rnd = fract(sin(vec3(dot(aColA, vec4(12.9, 78.2, 37.7, 4.1)), dot(aColA, vec4(39.3, 11.1, 83.2, 9.7)), dot(aColB.xy, vec2(7.1, 31.3)) + aColA.y)) * 43758.5);
  if (head) {
    p.x *= 1.0 + w * 0.12 * (rnd.x - 0.5);
    p.y += w * (p.y - 1.5) * 0.12 * (rnd.y - 0.5);
    p.x *= 1.0 + w * 0.16 * (rnd.z - 0.5) * (1.0 - smoothstep(1.5, 1.62, p.y));
  }

  float fold = max(0.0, -aAnim.y), one = fold > 0.0 ? clamp(aAnim.x, 0.0, 1.0) : 0.0;
  float ph = aAnim.x, amp = max(0.0, aAnim.y), sw = sin(ph) * amp, sunk = THIGH * (1.0 - cos(fold));
  bool sit = aAnim.w > 19.5 && aAnim.w < 25.0, film = aAnim.w > 25.0 && aAnim.w < 35.0;
  float longSkirt = (aOpt.x > 1.5 && aOpt.x < 3.5) || aOpt.x > 4.5 ? 1.0 : 0.0;
  // matched to how fast people move, so that feet don't slide; shorter steps in a sarong or long skirt
  float stride = longSkirt > 0.5 ? 0.5 : 0.68;
  if (leg || skirt) {
    if (sit) {
      // seated: thighs forward, shins down; skirts and shirt hems fold onto the lap
      pRot(p, n, KNEE, 1.5 * k);
      pRot(p, n, HIP, -1.5 * w);
    } else if (fold > 0.0) {
      // on the way down or up: thighs forward, shins in line with the body; or one knee on the ground
      float back = limb > 1.5 && leg ? one : 0.0;
      if (leg) pRot(p, n, KNEE, mix(fold, acos(clamp(1.0 - sunk / SHIN, -1.0, 1.0)), back) * k);
      pRot(p, n, HIP, -fold * (skirt ? 1.0 - 0.4 * one : mix(1.0, 0.05, back)) * w);
    } else {
      float dir = skirt ? mix(-1.0, 1.0, smoothstep(-0.1, 0.1, p.x)) : limb < 1.5 ? 1.0 : -1.0;
      // the knee bends most while the leg swings forward; cloth just follows the legs
      if (leg) pRot(p, n, KNEE, amp * (0.1 + 0.95 * max(0.0, -cos(ph) * dir)) * stride * (longSkirt > 0.5 ? 0.35 : 1.0) * k);
      pRot(p, n, HIP, sw * dir * stride * w);
    }
  } else if (arm) {
    float dir = limb > 3.5 ? 1.0 : -1.0;
    float wave = aAnim.w > 9.5 && aAnim.w < 19.5 ? aAnim.w - 10.0 : -1.0, turn = 0.0;
    float sh = sw * dir * 0.6 - (aAnim.w > 9.5 ? 0.0 : aAnim.w), el = -(0.16 + 0.45 * amp);
    if (sit) { sh = -0.3; el = -1.0; }
    else if (aAnim.w > 39.5) {
      float code = floor(aAnim.w + 0.001), m = fract(aAnim.w + 0.001), a = sh, b = el;
      if (code < 45.0) {
        // fists up in front of the chin, one shooting out
        float jab = (limb > 3.5) == (code < 40.5) ? pow(sin(3.1416 * m), 1.5) : 0.0;
        sh = mix(-0.7, -1.5, jab); el = mix(-2.15, -0.08, jab); turn = mix(0.35, 0.2, jab);
      } else {
        if (code < 50.5) { a = -1.0; b = -2.3; turn = 0.6; }
        else if (code < 51.5) { a = -0.2; b = -1.4; turn = 1.15; }
        else if (code < 52.5) { if (limb > 3.5) { a = -1.25; b = -2.35; turn = 0.45; } else { a = -0.45; b = -0.7; turn = 0.5; } }
        else if (code < 53.5) { if (limb > 3.5) { a = -0.1; b = -1.5; turn = 1.25; } }
        else { a = -1.35; b = -1.35; turn = -0.15; }
        sh = mix(sh, a, m); el = mix(el, b, m); turn *= m;
      }
    }
    else if (film) {
      // the right arm holds a selfie stick out, the left one talks
      if (limb > 3.5) { sh = -1.15; el = -0.35; }
      else { sh = -0.35 + 0.15 * sin(uTime * 2.1); el = -1.25 + 0.4 * sin(uTime * 3.3); }
    }
    else if (wave >= 0.0 && limb > 3.5) {
      // right arm up, hand flapping: hailing a tuk-tuk
      sh = -2.35 + 0.22 * sin(wave * 6.0);
      el = -0.55 - 0.4 * sin(wave * 6.0 + 1.2);
    } else if (limb > 3.5) {
      // right hand holds an umbrella up, or a phone in front
      if (mod(floor(aAcc / 16.0), 2.0) > 0.5) { sh = -0.55; el = -2.45; }
      else if (mod(floor(aAcc / 8.0), 2.0) > 0.5) { sh = -0.3 + sw * 0.05; el = -1.75; }
    }
    pRot(p, n, ELBOW, el * k);
    if (turn != 0.0) {
      // the forearm in across the body
      float sg = sign(p.x), c = cos(turn * k), s = sin(turn * k), ex = sg * 0.185;
      vec2 q = vec2(p.x - ex, p.z - ELBOW.y);
      p.xz = vec2(ex + q.x * c - sg * q.y * s, ELBOW.y + sg * q.x * s + q.y * c);
      n.xz = vec2(n.x * c - sg * n.z * s, sg * n.x * s + n.z * c);
    }
    pRot(p, n, SHOULDER, sh * w);
  } else if (head) {
    // look about when standing still, less when walking; down at a phone; older people look ahead
    float still = 1.0 - min(1.0, amp * 2.0), t = uTime * 0.35 + rnd.x * 60.0;
    bool phone = mod(floor(aAcc / 8.0), 2.0) > 0.5 && aAnim.w < 9.5;
    float yaw = aAnim.z > 0.01 ? 0.0 : (phone ? 0.08 : 0.12 + 0.5 * still) * (sin(t) * 0.6 + sin(t * 2.3 + rnd.y * 9.0) * 0.4);
    pRot(p, n, NECK, w * ((phone ? 0.3 : 0.05 * sin(t * 1.7)) - aColB.w * 0.7));
    float c = cos(yaw * w), s = sin(yaw * w);
    p.xz = vec2(p.x * c + (p.z + 0.03) * s, -p.x * s + (p.z + 0.03) * c - 0.03);
    n.xz = vec2(n.x * c + n.z * s, -n.x * s + n.z * c);
  }
  // bend the upper body about the hips: getting up, and older people's stoop (skirts stay put)
  float bend = aAnim.z + aColB.w;
  if (bend != 0.0) {
    if (leg || skirt) bend *= 1.0 - w;
    else if (limb < 0.5) bend *= smoothstep(0.9, 0.98, p.y);
    pRot(p, n, HIP, bend);
  }
  p.y += abs(cos(ph)) * 0.03 * min(amp, 1.0) - sunk;
}
`;

const uTime = { value: 0 };
/** seconds, for people looking about */
export const setPeopleTime = (t: number) => { uTime.value = t; };

/** what cloth and hair look like close to: colour, and the slope of the surface over the screen */
const CLOTH = /* glsl */ `
uniform highp sampler2DArray uCloth;
varying vec4 vRest;
varying vec3 vWear; // how much this is sleeve, print, style above the waist
vec2 clSlope = vec2(0.0);
vec3 clAt(float layer, vec2 st, vec2 gx, vec2 gy, vec2 size, float much) {
  vec3 c = textureGrad(uCloth, vec3(st.x / size.x, -st.y / size.y, layer), gx / size, gy / size).rgb;
  vec2 s = (c.rg - 0.502) * 3.0 * much; // across, up
  clSlope += vec2(dot(s, gx), dot(s, gy));
  return c;
}
float wear(inout vec3 col, float thin) {
  vec3 p = vRest.xyz;
  float kind = floor(vRest.w + 0.5), print = floor(vWear.y + 0.5);
  if (kind > 3.5 && kind < 5.5) {
    vec3 q = p - vec3(0.0, 1.635, -0.012);
    float top = smoothstep(0.045, 0.085, q.y) * step(-0.12, q.z), h;
    vec2 a = vec2(atan(q.x, q.z) * 0.1, p.y), b = vec2(q.x, q.z);
    vec2 ax = dFdx(a), ay = dFdy(a), bx = dFdx(b), by = dFdy(b);
    if (abs(ax.x) > 0.3) ax.x -= sign(ax.x) * 0.62832;
    if (abs(ay.x) > 0.3) ay.x -= sign(ay.x) * 0.62832;
    float layer = kind < 4.5 ? 8.0 : 9.0, size = kind < 4.5 ? 0.2 : 0.13;
    h = 0.0;
    if (top < 0.99) h += clAt(layer, a, ax, ay, vec2(size), 1.0 - top).b * (1.0 - top);
    if (top > 0.01) h += clAt(layer, b, bx, by, vec2(size), top).b * top;
    col *= kind < 4.5 ? 0.45 + 1.1 * h : 0.35 + 1.3 * h;
    return smoothstep(0.2, 0.9, thin + (0.5 - h) * 0.6);
  }
  // round the body, the arm, the leg or the skirt, starting at the back; and up; in metres
  float layer, w, y0 = 0.0, y1 = 1.0, much = 1.0;
  vec2 c;
  if (kind < 1.5) {
    if (vWear.x > 0.5) { layer = 1.0; w = 0.42; y0 = 0.75; y1 = 1.4; c = vec2(p.x - sign(p.x) * (0.153 + (1.34 - p.y) * 0.123), p.z + 0.055); if (p.x < 0.0) c.x = -c.x; }
    else { layer = 0.0; w = 1.0; y0 = 0.75; y1 = 1.5; c = vec2(p.x, p.z + 0.02); }
  } else if (kind < 2.5) { layer = 2.0; w = 0.5; c = vec2(p.x - sign(p.x) * 0.09, p.z + 0.03); if (p.x < 0.0) c.x = -c.x; much = 1.0 - smoothstep(0.86, 0.95, p.y); }
  else if (kind < 3.5) { layer = 3.0; w = 1.1; c = vec2(p.x, p.z + 0.03); much = 1.0 - smoothstep(0.9, 1.0, p.y); }
  else { layer = 3.0; w = 1.1; c = vec2(p.x, p.z + 0.03); y0 = 0.9; y1 = 1.9; much = 0.7 * (1.0 - smoothstep(1.45, 1.56, p.y)); }
  vec2 st = vec2((atan(c.x, c.y) / 6.28319 + 0.5) * w, clamp(p.y, y0 + 0.004, y1 - 0.004) - y1);
  vec2 gx = dFdx(st), gy = dFdy(st);
  if (abs(gx.x) > w * 0.5) gx.x -= sign(gx.x) * w;
  if (abs(gy.x) > w * 0.5) gy.x -= sign(gy.x) * w;
  // where a sleeve is sewn on, the two ways of measuring meet: no steeper there than the surface itself
  vec2 lim = vec2(length(dFdx(p)), length(dFdy(p))) * 1.6 + 1e-5;
  gx = clamp(gx, -lim.x, lim.x); gy = clamp(gy, -lim.y, lim.y);
  float lum = dot(col, vec3(0.3, 0.6, 0.1));
  if (print > 0.5) {
    vec3 other = lum > 0.32 ? col * col * vec3(0.3, 0.36, 0.45) : mix(col * 1.6, vec3(0.75, 0.7, 0.58), 0.62);
    float k = 0.0;
    vec2 at = vec2(st.x, p.y);
    if (print < 1.5) k = 0.75 * textureGrad(uCloth, vec3(at / 0.125, 4.0), gx / 0.125, gy / 0.125).b;
    else if (print < 2.5) k = 0.6 * textureGrad(uCloth, vec3(at / 0.1, 5.0), gx / 0.1, gy / 0.1).b;
    else if (print < 3.5) k = 0.85 * textureGrad(uCloth, vec3(at / 0.25, 6.0), gx / 0.25, gy / 0.25).b;
    else if (print < 4.5) k = 0.7 * textureGrad(uCloth, vec3(at / 0.125, 7.0), gx / 0.125, gy / 0.125).b;
    else if (print < 5.5) k = 0.85 * textureGrad(uCloth, vec3(at.yx / 0.4, 5.0), gx.yx / 0.4, gy.yx / 0.4).b;
    else if (vWear.x < 0.5 && p.z > 0.0) {
      // something printed on the chest
      vec2 e = abs(vec2(p.x, p.y - 1.245)) - vec2(0.075, 0.05);
      float in_ = 1.0 - smoothstep(-0.003, 0.003, max(e.x, e.y));
      k = in_ * (0.35 + 0.6 * textureGrad(uCloth, vec3(at / 0.15, 6.0), gx / 0.15, gy / 0.15).b);
    }
    col = mix(col, other, k);
  }
  // the weave, while it is big enough to see
  float fine = 1.0 - smoothstep(0.0006, 0.0022, length(vec2(length(gx), length(gy))));
  if (fine > 0.0) {
    vec2 t = vec2(st.x, p.y) * 2100.0;
    col *= 1.0 + fine * 0.1 * (kind > 1.5 && kind < 2.5 ? sin(t.x + t.y) : sin(t.x) * sin(t.y));
  }
  float h = clAt(layer, st, gx, gy, vec2(w, y1 - y0), much).b;
  col *= mix(1.0, 0.8 + 0.5 * h, much);
  return thin;
}
`;

function inject(shader: THREE.WebGLProgramParametersWithUniforms, colours: boolean, palette?: { value: THREE.Texture }) {
  shader.uniforms.uTime = uTime;
  shader.vertexShader = INJECT_DECL + shader.vertexShader;
  if (colours) {
    shader.uniforms.uPal = palette!;
    shader.uniforms.uFaces = faces;
    shader.uniforms.uCloth = cloth;
    shader.vertexShader = 'uniform sampler2D uPal;\nvarying vec4 vRest;\nvarying vec3 vWear;\nvarying float vRough;\nvarying float vHairy;\nvarying vec2 vFace;\nvarying vec3 vBrow;\n' + shader.vertexShader
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        vec3 posed = position;
        pose(posed, objectNormal);`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed = posed;`)
      .replace('#include <color_vertex>', `#include <color_vertex>
        {
          float sl = aPart.x;
          vHairy = vColor.a;
          vColor.a = 1.0;
          vFace = uv;
          vBrow = texelFetch(uPal, ivec2(int((sl > 3.5 && sl < 4.5 ? aColA.x : aColA.w) + 0.5), 0), 0).rgb;
          // for the folds and prints: where this is on the body as modelled, and what it is made of:
          // 1 above the waist, 2 trousers, 3 skirts, 4 hair, 5 curls, 6 a headscarf
          vRest = vec4(position, sl < 1.5 || sl > 5.5 ? 0.0 : sl < 2.5 ? 1.0 : sl < 3.5 ? (aOpt.x < 1.5 ? 2.0 : 3.0) : sl < 4.5 ? (aOpt.z > 4.5 && aOpt.z < 5.5 ? 5.0 : 4.0) : aOpt.w > 2.5 && aOpt.w < 3.5 && floor(aWhen / 4096.0) == 4.0 ? 6.0 : 0.0);
          vWear = vec3(aPart.y > 2.5 && aPart.y < 4.5 ? aPart.z / 255.0 : 0.0, sl < 2.5 ? mod(floor(aAcc / 4096.0), 8.0) : sl < 3.5 ? mod(floor(aAcc / 32768.0), 8.0) : 0.0, aOpt.y);
          vColor.rgb *= 1.25;
          vRough = sl < 0.5 ? 0.5 : sl < 1.5 ? 0.58 : sl < 3.5 ? 0.88 : sl < 4.5 ? 0.6 : 0.75;
          if (sl > 0.5) {
            float idx = sl < 1.5 ? aColA.x : sl < 2.5 ? aColA.y : sl < 3.5 ? aColA.z : sl < 4.5 ? aColA.w : sl < 5.5 ? aColB.x : aColB.y;
            vColor.rgb *= texelFetch(uPal, ivec2(int(idx + 0.5), 0), 0).rgb;
          }
        }`);
    shader.fragmentShader = CLOTH + 'uniform sampler2D uFaces;\nvarying float vRough;\nvarying float vHairy;\nvarying vec2 vFace;\nvarying vec3 vBrow;\n' + shader.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec4 fc = texture2D(uFaces, vFace);
          float thin = vHairy;
          if (vRest.w > 0.5) thin = wear(diffuseColor.rgb, thin);
          diffuseColor.rgb = mix(diffuseColor.rgb * fc.rgb / 0.7, vBrow, max((1.0 - fc.a) * 0.95, thin));
        }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (vRest.w > 0.5) {
          vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px);
          float det = dot(px, r1) * faceDirection;
          normal = normalize(abs(det) * normal - sign(det) * (clSlope.x * r1 + clSlope.y * r2));
        }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRough;');
  } else {
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        { vec3 nDummy = vec3(0.0, 1.0, 0.0); pose(transformed, nDummy); }`);
  }
}

/** palette: colours in a 256 x 1 float texture, looked up by the per-instance indices */
export function personMaterial(palette: THREE.DataTexture): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true });
  const pal = { value: palette as THREE.Texture };
  m.onBeforeCompile = (s) => inject(s, true, pal);
  m.customProgramCacheKey = () => 'pedestrian-v9';
  addLampLight(m);
  return m;
}

export function personDepthMaterial(): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (s) => inject(s, false);
  m.customProgramCacheKey = () => 'pedestrian-depth-v8';
  return m;
}
