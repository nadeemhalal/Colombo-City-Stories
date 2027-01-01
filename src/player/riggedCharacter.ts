import * as THREE from 'three';
import type { FallPose } from './tumble';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { addIndoorLight, indoor } from '../world/interiorKit';
import { addLampLight } from '../world/lamplight';
import { OUTFITS, type Outfit } from './character';
import { fabric } from './fabrics';
import { Tailor } from './tailor';
import { SPEED } from './controller';
import type { Limb, Pose } from './moves';

/**
 * The protagonist as a rigged, skinned glTF model (public/models/player.glb) played with real
 * animation clips. Same outside interface as the procedural Character, so main.ts can use either.
 * Local forward is +Z, feet on y = 0.
 *
 * Swapping in another model: any .glb with a humanoid skeleton works as long as it carries clips
 * whose names match CLIP_NAMES below (case-insensitive). Missing optional clips fall back sensibly.
 */

/**
 * How the player holds on to a vehicle, in the vehicle's own space (x left, y up, z forward).
 * Left-hand values; the right side mirrors x unless given separately.
 */
export interface RidePose {
  /** hip bone */
  hip: [number, number, number];
  /** forward lean of the upper body (radians) */
  lean: number;
  wrist: [number, number, number];
  /** middle of the handlebar grip */
  grip: [number, number, number];
  ankle: [number, number, number];
  ankleR?: [number, number, number];
  /** how far the knees point outwards */
  knees: number;
  /** left ankle when a foot goes down at a standstill */
  prop?: [number, number, number];
  stand?: boolean;
  /** the line the handlebars turn about (see FORKS), and how far they are turned: the hands go with them */
  bars?: [number, number, number];
  turn?: number;
}

export interface PlayerFigure {
  root: THREE.Object3D;
  seated: boolean;
  /** set while on a vehicle: the root then sits at the vehicle's origin and tilts with it */
  ride?: RidePose | null;
  /** speed of that vehicle, for putting a foot down */
  rideSpeed?: number;
  /** thrown to the ground, or getting up from it */
  fall?: FallPose | null;
  /** worked out limb by limb (see moves.ts) instead of the animation library */
  posed?: Pose | null;
  /** holding a fishing rod at this angle (radians up from level) */
  rod?: number | null;
  /** the mobile phone: looking at it, at the ear, or held out for a selfie */
  phone?: PhonePose | null;
  /** seen through his own eyes: the head is not drawn */
  headless?: boolean;
  /** the middle of his head, in his own space */
  headAt?(out: THREE.Vector3): boolean;
  outfit: number;
  setOutfit(i: number): Outfit;
  /** how fat and how muscular he is, 0 to 1 */
  shape?(fat: number, muscle: number): void;
  /** 0 the left, 1 the right; left out: the other one */
  punch(side?: number): boolean;
  animate(dt: number, speed: number, onGround: boolean, velY: number, sprint: boolean): void;
}

/** key poses from lying face down to standing: hips [y, z], tilt of hips and back, wrists and ankles (left side, root space) */
interface Key { hip: [number, number]; pelvis: number; back: number; wrist: [number, number, number]; ankle: [number, number, number]; knee: [number, number, number] }
const GET_UP: Key[] = [
  { hip: [0.17, 0], pelvis: 1.55, back: 1.55, wrist: [0.42, 0.08, 0.62], ankle: [0.17, 0.1, -0.82], knee: [0.3, -1, 0.1] },
  { hip: [0.42, -0.02], pelvis: 1.3, back: 1.02, wrist: [0.27, 0.07, 0.56], ankle: [0.15, 0.1, -0.44], knee: [0.15, -1, 0.5] },
  { hip: [0.5, -0.08], pelvis: 0.75, back: 0.8, wrist: [0.24, 0.3, 0.46], ankle: [0.14, 0.1, -0.02], knee: [0.3, 0.1, 1] },
  { hip: [0.8, -0.04], pelvis: 0.3, back: 0.4, wrist: [0.25, 0.75, 0.3], ankle: [0.12, 0.09, 0], knee: [0.2, 0.1, 1] },
];
const smooth = (x: number) => x * x * (3 - 2 * x);

/** where a fishing rod is held, in the figure's own space */
export type PhonePose = 'look' | 'call' | 'selfie';
/** where the phone is for each: beside the right hand, in root space, and its tilt about x and y */
const PHONE_AT: Record<PhonePose, [number, number, number, number, number]> = { look: [-0.12, 1.24, 0.34, -0.9, 0], call: [-0.115, 1.6, 0.05, -0.25, 1.35 - Math.PI], selfie: [-0.52, 1.36, 0.5, 0, 0] };
export const ROD_HAND = new THREE.Vector3(-0.08, 1.06, 0.4);

const HEIGHT = 1.74;
const PUNCH_SPEED = 2.2;
/** multiplied into the hair's grey picture: near black */
const HAIR_TINT = 0x4b403a;

/** name patterns per animation slot, first match wins */
const CLIP_NAMES: Record<string, RegExp[]> = {
  idle: [/^idle_loop$/i, /^idle$/i, /idle/i],
  walk: [/^walk_loop$/i, /^walk_fwd/i, /^walk/i],
  jog: [/^jog_fwd_loop$/i, /^jog/i, /^run$/i, /run_loop/i],
  sprint: [/^sprint_loop$/i, /sprint/i, /run_fast/i],
  jumpUp: [/^jump_start$/i, /jump_up/i, /^jump$/i],
  air: [/^jump_loop$/i, /fall/i, /jump_idle/i],
  punchL: [/punch_jab/i, /punch_left/i, /^punch/i],
  punchR: [/punch_cross/i, /punch_right/i, /^punch/i],
  sit: [/driving/i, /sitting_idle/i, /sit.*loop/i, /^sit/i],
};

/** natural ground speed of each locomotion clip, for matching foot speed to the controller */
const LOCO = [
  { key: 'walk', speed: SPEED.walk },
  { key: 'jog', speed: SPEED.jog },
  { key: 'sprint', speed: SPEED.sprint },
] as const;

/** bones the punch overrides (the legs keep walking underneath) */
const UPPER = /spine|chest|neck|head|clavicle|shoulder|upperarm|lowerarm|forearm|arm|hand|finger|thumb|index|middle|ring|pinky/i;

/** hair and eyes; everything else that isn't clothes is skin */
const NOT_SKIN = /hair|eye|brow|lash|teeth|tongue|beard/i;

const damp =(cur: number, target: number, rate: number, dt: number) => cur + (target - cur) * (1 - Math.exp(-rate * dt));

export class RiggedCharacter implements PlayerFigure {
  root = new THREE.Group();
  seated = false;
  outfit = 0;

  ride: RidePose | null = null;
  rideSpeed = 0;
  private propW = 0;
  private bones = new Map<string, THREE.Object3D>();
  /** the head's turn in the model's rest pose (facing straight ahead), and fingers closed into a fist */
  private restHead = new THREE.Quaternion();
  private fist: [THREE.Object3D, THREE.Quaternion, THREE.Quaternion][] = [];

  fall: FallPose | null = null;
  posed: Pose | null = null;
  /** the last one, while he comes out of it, and how much of it shows */
  private lastPose: Pose | null = null;
  private poseW = 0;
  private poseKey = '';
  /** how he stood last frame, and at the moment one pose gave way to another */
  private shown = new Map<THREE.Object3D, THREE.Quaternion>();
  private froze: { q: Map<THREE.Object3D, THREE.Quaternion>; at: THREE.Vector3; k: number } | null = null;
  private shownAt = new THREE.Vector3();
  private restLocal = new Map<THREE.Object3D, THREE.Quaternion>();
  phone: PhonePose | null = null;
  private handset: THREE.Mesh | null = null;
  rod: number | null = null;
  private mixer: THREE.AnimationMixer;
  private model: THREE.Object3D;
  private baseY = 0;
  /** how the bones are turned in the rest pose, and how high the ankles are */
  private rest = new Map<string, THREE.Quaternion>();
  private ankleY = 0.08;
  /** 0 while punching, back to 1 after: how far the arms hang loose */
  private slack = 1;
  private hips: THREE.Object3D | null = null;
  private standHipY = 0;
  private tmp = new THREE.Vector3();
  private actions: Record<string, THREE.AnimationAction | undefined> = {};
  private w: Record<string, number> = {};
  private phase = 0;
  private punchT = 0;
  private punchSide = 0;
  /** the clothes' materials, by the names hero.py gives them */
  private wear: Partial<Record<'Shirt' | 'Trousers' | 'Shoes' | 'Soles' | 'Trim', THREE.MeshStandardMaterial>> = {};
  private tailor: Tailor | null = null;
  /** what was cut for him besides: long sleeves, a sarong, a tie with its shirt front, dark glasses */
  private extra: Partial<Record<'sleeves' | 'sarong' | 'front' | 'tie' | 'shades' | 'trousers' | 'trim', THREE.Object3D>> = {};
  private wrap = new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide });
  private tie = new THREE.MeshStandardMaterial({ roughness: 0.5 });
  /** how much wider than usual he is: his arms hang further out */
  private girth = 0;

  /** Loads the model; resolves to null if the file is missing or broken, so the caller can fall back. */
  static async load(url: string): Promise<RiggedCharacter | null> {
    try {
      const gltf = await new GLTFLoader().loadAsync(url);
      if (!gltf.animations.length) { console.warn('player.glb has no animations, using the built-in character'); return null; }
      return new RiggedCharacter(gltf.scene, gltf.animations);
    } catch (e) {
      console.warn('Could not load the rigged player model, using the built-in character', e);
      return null;
    }
  }

  private constructor(model: THREE.Object3D, clips: THREE.AnimationClip[]) {
    // scale to a fixed height with the feet on y = 0
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const s = HEIGHT / Math.max(0.01, box.max.y - box.min.y);
    model.scale.multiplyScalar(s);
    model.position.y -= box.min.y * s;
    this.root.add(model);
    this.model = model;
    this.baseY = model.position.y;
    // the game seats the figure by its standing hip height (as the old figure did), so remember it
    model.traverse((o) => { if ((o as THREE.Bone).isBone) this.bones.set(o.name.toLowerCase(), o); });
    model.traverse((o) => { if (!this.hips && /hips|pelvis/i.test(o.name) && (o as THREE.Bone).isBone) this.hips = o; });
    if (this.hips) {
      this.root.updateMatrixWorld(true);
      this.standHipY = this.hips.getWorldPosition(new THREE.Vector3()).y - this.root.position.y;
    }

    model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = true;
      m.receiveShadow = true;
      // skinned bounds don't follow the animation; the figure is always near the camera anyway
      m.frustumCulled = false;
      m.renderOrder = -15; // with the interiors: before their doorway sheets
      const cloth = /^MI_(Shirt|Trousers|Shoes|Soles|Trim)$/.exec((m.material as THREE.Material).name)?.[1] as keyof RiggedCharacter['wear'] | undefined;
      if (cloth) this.wear[cloth] = m.material as THREE.MeshStandardMaterial;
      const skin = !cloth && !NOT_SKIN.test(`${m.name} ${(m.material as THREE.Material).name}`);
      const mats = (Array.isArray(m.material) ? m.material : [m.material]) as THREE.MeshStandardMaterial[];
      for (const mt of mats) {
        if (!mt.isMeshStandardMaterial) continue;
        // the hairstyle textures are neutral grey, meant to be tinted
        if (/hair|brow|beard/i.test(`${m.name} ${mt.name}`)) mt.color.setHex(HAIR_TINT);
        // skin: the pack's roughness map reads glossy and washed out under the tropical sun
        if (skin) { mt.roughnessMap = null; mt.metalnessMap = null; mt.roughness = 0.66; mt.metalness = 0; }
        addLampLight(mt, 1, 0);
        addIndoorLight(mt, indoor.player);
      }
    });

    this.root.updateMatrixWorld(true);
    this.bones.get('head')?.getWorldQuaternion(this.restHead);
    for (const [n, b] of this.bones) { this.rest.set(n, b.getWorldQuaternion(new THREE.Quaternion())); this.restLocal.set(b, b.quaternion.clone()); }
    this.ankleY = this.bones.get('foot_l')?.getWorldPosition(this.tmp).y ?? this.ankleY;
    // closed hands for holding handlebars, borrowed from the middle of the punch, and open ones
    const punch = clips.find((c) => CLIP_NAMES.punchL[0].test(c.name));
    for (const t of punch?.tracks ?? []) {
      const [bone, prop] = t.name.split('.');
      const b = this.bones.get(bone.toLowerCase());
      if (b && prop === 'quaternion' && /^(index|middle|ring|pinky|thumb)_/i.test(bone)) {
        const i = Math.floor(t.times.length * 0.4) * 4, v = t.values.slice(i, i + 4);
        this.fist.push([b, new THREE.Quaternion(v[0], v[1], v[2], v[3]), b.quaternion.clone()]);
      }
    }

    this.mixer = new THREE.AnimationMixer(model);
    const find = (key: string) => {
      for (const re of CLIP_NAMES[key]) {
        const c = clips.find((cl) => re.test(cl.name));
        if (c) return c;
      }
      return undefined;
    };
    for (const key of Object.keys(CLIP_NAMES)) {
      let clip = find(key);
      if (!clip) continue;
      if (key === 'punchL' || key === 'punchR') {
        // upper body only, so a punch thrown while walking keeps the legs walking
        clip = clip.clone();
        clip.tracks = clip.tracks.filter((t) => UPPER.test(t.name.split('.')[0]));
      }
      const a = this.mixer.clipAction(clip);
      a.enabled = true;
      a.setEffectiveWeight(0);
      if (key === 'jumpUp' || key.startsWith('punch')) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
      // the library's punches start from a guard stance and run about a second; play them snappier
      if (key.startsWith('punch')) a.timeScale = PUNCH_SPEED;
      a.play();
      this.actions[key] = a;
      this.w[key] = 0;
    }
    // locomotion clips are driven by hand (shared phase), not by the mixer clock
    for (const l of LOCO) if (this.actions[l.key]) this.actions[l.key]!.timeScale = 0;
    if (this.actions.idle) this.w.idle = 1;
    this.fitOut(model);
    this.setOutfit(0);
  }

  private fitOut(model: THREE.Object3D) {
    const by = (n: string) => { let r: THREE.SkinnedMesh | null = null; model.traverse((o) => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh && (m.material as THREE.Material).name === n) r = m; }); return r as THREE.SkinnedMesh | null; };
    const body = by('MI_Skin'), shirt = by('MI_Shirt'), trousers = by('MI_Trousers'), eyes = by('MI_Eyes'), trim = by('MI_Trim');
    if (!body || !shirt || !trousers || !eyes) return;
    const T = (this.tailor = new Tailor(body)), white = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.8 }), dark = new THREE.MeshStandardMaterial({ color: 0x0a0b0d, roughness: 0.15, metalness: 0.4, side: THREE.DoubleSide });
    for (const m of [this.wrap, this.tie, white, dark]) { addLampLight(m, 1, 0); addIndoorLight(m, indoor.player); }
    const E = this.extra;
    E.trousers = trousers; if (trim) E.trim = trim;
    E.sleeves = T.sleeves(shirt.material as THREE.Material) ?? undefined; E.sarong = T.sarong(trousers, this.wrap); [E.front, E.tie] = T.front(shirt, white, this.tie); E.shades = T.shades(eyes, dark);
    for (const m of [body, shirt, trousers, trim]) if (m) T.take(m);
  }

  /** fat and muscle, 0 to 1 (0.35 and 0.25 are where he starts) */
  shape(fat: number, muscle: number) {
    this.girth = Math.max(0, (fat - 0.35) / 0.65) * 0.085 + Math.max(0, muscle - 0.25) * 0.06;
    this.tailor?.fit(fat > 0.35 ? (fat - 0.35) / 0.65 : (fat - 0.35) / 0.35, (muscle - 0.25) / 0.75);
  }

  setOutfit(i: number) {
    this.outfit = ((i % OUTFITS.length) + OUTFITS.length) % OUTFITS.length;
    const o = OUTFITS[this.outfit];
    const { Shirt, Trousers, Shoes, Soles } = this.wear;
    const put = (m: THREE.MeshStandardMaterial | undefined, color: number, kind?: Outfit['print']) => {
      if (!m) return;
      const map = kind ? fabric(kind) : null;
      if (m.map !== map) { if (!m.map !== !map) m.needsUpdate = true; m.map = map; }
      m.color.setHex(kind === 'palm' ? 0xffffff : color);
    };
    put(Shirt, o.shirt, o.print); put(Trousers, o.lower, o.weave); put(this.wrap, o.lower, o.weave);
    Shoes?.color.setHex(o.sneakers ? 0xe4e2dc : o.slipper);
    Soles?.color.setHex(o.sneakers ? 0xf4f3ee : 0x2a2522);
    const show = (k: keyof RiggedCharacter['extra'], on: boolean) => { const m = this.extra[k]; if (m) m.visible = on; };
    show('sleeves', !!o.sleeves); show('sarong', !!o.sarong); show('trousers', !o.sarong); show('trim', o.tie === undefined); show('front', o.tie !== undefined); show('tie', o.tie !== undefined); show('shades', !!o.shades);
    if (o.tie !== undefined) this.tie.color.setHex(o.tie);
    return o;
  }

  punch(side = 1 - this.punchSide): boolean {
    if (!(this.actions.punchL || this.actions.punchR)) return false;
    this.punchT = 1e-4;
    this.actions.punchL?.setEffectiveWeight(0); this.actions.punchR?.setEffectiveWeight(0);
    this.punchSide = side;
    const a = this.punchSide === 0 ? this.actions.punchL : this.actions.punchR ?? this.actions.punchL;
    a?.reset().play();
    return true;
  }

  animate(dt: number, speed: number, onGround: boolean, velY: number, sprint: boolean) {
    const target: Record<string, number> = {};
    for (const k of Object.keys(this.w)) target[k] = 0;

    if (this.ride?.stand) target.idle = 1;
    else if (this.seated) {
      if (this.actions.sit) target.sit = 1; else target.idle = 1;
    } else if (!onGround) {
      if (velY > 0.5 && this.actions.jumpUp) target.jumpUp = 1;
      else if (this.actions.air) target.air = 1;
      else target.jumpUp = 1;
    } else {
      // blend idle → walk → jog → sprint by speed
      const v = sprint ? Math.max(speed, SPEED.jog + 0.01) : speed;
      if (v < 0.15) target.idle = 1;
      else if (v <= SPEED.walk) { const t = v / SPEED.walk; target.idle = 1 - t; target.walk = t; }
      else if (v <= SPEED.jog) { const t = (v - SPEED.walk) / (SPEED.jog - SPEED.walk); target.walk = 1 - t; target.jog = t; }
      else { const t = Math.min(1, (v - SPEED.jog) / (SPEED.sprint - SPEED.jog)); target.jog = 1 - t; target.sprint = t; }
      // missing clips hand their weight to the nearest one that exists
      if (!this.actions.sprint) { target.jog = (target.jog ?? 0) + (target.sprint ?? 0); target.sprint = 0; }
      if (!this.actions.jog) { target.walk = (target.walk ?? 0) + (target.jog ?? 0); target.jog = 0; }
      // shared stride phase: advance at the rate the blended clips would, scaled to the real speed
      let rate = 0, wsum = 0;
      for (const l of LOCO) {
        const a = this.actions[l.key], wt = target[l.key] ?? 0;
        if (!a || wt <= 0) continue;
        rate += wt * (Math.max(speed, 0.4) / l.speed) / a.getClip().duration;
        wsum += wt;
      }
      if (wsum > 0) this.phase = (this.phase + dt * rate / wsum) % 1;
    }
    if (!this.seated && onGround && this.w.jumpUp > 0.01 && this.actions.jumpUp) this.actions.jumpUp.reset();

    // fade weights (fast in the air so the jump reads immediately)
    const rate = !onGround ? 14 : 9;
    for (const k of Object.keys(this.w)) {
      if (k.startsWith('punch')) continue;
      this.w[k] = damp(this.w[k], target[k] ?? 0, rate, dt);
      this.actions[k]?.setEffectiveWeight(this.w[k]);
    }
    for (const l of LOCO) {
      const a = this.actions[l.key];
      if (a) a.time = this.phase * a.getClip().duration;
    }

    // punch: a heavy weight on the upper body overrides the walk/idle underneath
    if (this.punchT > 0) {
      const a = this.punchSide === 0 ? this.actions.punchL : this.actions.punchR ?? this.actions.punchL;
      const D = a ? a.getClip().duration / PUNCH_SPEED : 0.5;
      this.punchT += dt;
      const t = this.punchT / D;
      const e = t < 0.15 ? t / 0.15 : t > 0.8 ? Math.max(0, (1 - t) / 0.2) : 1;
      a?.setEffectiveWeight(e * 20);
      if (t >= 1) { this.punchT = 0; a?.setEffectiveWeight(0); }
    }
    this.bones.get('head')?.scale.setScalar(this.headless ? 0.001 : 1);
    this.mixer.update(dt);

    // seated clips put the hips at chair height above the feet; lift the body so the hips sit
    // where the vehicle seat expects them (the standing hip height above the seat point)
    const sitW = this.w.sit ?? 0;
    this.model.position.set(0, this.baseY, 0);
    if (this.handset) this.handset.visible = false;
    if (this.ride) { this.hold(this.ride, dt); return; }
    this.propW = 0;
    if (this.fall) { this.poseW = 0; this.sprawl(this.fall); return; }
    if (this.posed) this.lastPose = this.posed;
    this.poseW = damp(this.poseW, this.posed ? 1 : 0, this.posed ? this.posed.rate ?? 9 : 9, dt);
    if (this.poseW < 0.01) this.lastPose = null;
    if (this.posed && this.posed.key !== this.poseKey) {
      this.froze = this.poseW > 0.25 && this.shown.size ? { q: new Map([...this.shown].map(([b, q]) => [b, q.clone()])), at: this.shownAt.clone(), k: 0 } : null;
      this.poseKey = this.posed.key ?? '';
    }
    if (this.froze && (this.froze.k += dt * (this.posed?.rate ?? 9) * 0.45) >= 1) this.froze = null;
    if (!this.lastPose) { this.froze = null; this.shown.clear(); }
    if (this.lastPose && this.poseW > 0.985) { this.strike(this.lastPose, 1); this.holdPhone(null); return; }
    this.relax(this.seated || !onGround ? 0 : this.w.idle ?? 0, onGround && !this.seated ? (this.w.walk ?? 0) : 0, dt);
    if (this.lastPose) this.strike(this.lastPose, this.poseW);
    if (this.rod !== null) this.holdRod(this.rod);
    this.holdPhone(this.rod === null ? this.phone : null);
    if (this.hips && sitW > 0.001) {
      this.root.updateMatrixWorld(true);
      const hipY = this.hips.getWorldPosition(this.tmp).y - this.root.getWorldPosition(new THREE.Vector3()).y;
      this.model.position.y = this.baseY + (this.standHipY - hipY) * sitW;
    }
  }

  /**
   * The library's idle is a fighter's: feet wide, knees bent, elbows out. Standing, bring the feet under
   * the hips and let the arms hang; walking, keep the elbows closer in.
   */
  private relax(stand: number, walk: number, dt: number) {
    this.slack = damp(this.slack, this.punchT > 0 ? 0 : 1, this.punchT > 0 ? 25 : 8, dt);
    if (stand + walk < 0.01 || !this.hips) return;
    const B = (n: string) => this.bones.get(n), hips = this.hips, w = smooth(Math.min(1, stand));
    this.root.updateMatrixWorld(true);
    const own = (o: THREE.Object3D) => this.root.worldToLocal(o.getWorldPosition(new THREE.Vector3()));
    const world = (x: number, y: number, z: number) => this.root.localToWorld(new THREE.Vector3(x, y, z));
    const dir = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).transformDirection(this.root.matrixWorld);
    const facing = this.root.getWorldQuaternion(new THREE.Quaternion());
    // loose hands, not fists
    for (const [b, q, open] of this.fist) b.quaternion.slerp(open.clone().slerp(q, /thumb/.test(b.name) ? 0.25 : 0.3), Math.min(1, stand + walk) * this.slack);
    if (w > 0.01) {
      const h = own(hips), feet = new Map<string, THREE.Vector3>();
      for (const k of ['l', 'r']) { const f = B(`foot_${k}`); if (f) feet.set(k, own(f)); }
      this.model.position.add(new THREE.Vector3(0.012 - h.x, this.standHipY - 0.012 - h.y, -0.02 - h.z).multiplyScalar(w));
      this.model.updateMatrixWorld(true);
      // square the hips and the back to where he is facing
      for (const n of ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01']) {
        const b = B(n), q = this.rest.get(n);
        if (b && q) this.setWorldTurn(b, b.getWorldQuaternion(new THREE.Quaternion()).slerp(facing.clone().multiply(q), w * 0.72));
      }
      for (const [k, side] of [['l', 1], ['r', -1]] as const) {
        const th = B(`thigh_${k}`), calf = B(`calf_${k}`), foot = B(`foot_${k}`), at = feet.get(k), q = this.rest.get(`foot_${k}`);
        if (!th || !calf || !foot || !at || !q) continue;
        at.lerp(new THREE.Vector3(0.098 * side, this.ankleY, side > 0 ? 0.0 : -0.04), w);
        this.reach(th, calf, foot, world(at.x, at.y, at.z), dir(0.18 * side, 0, 1));
        const turned = facing.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.2 * side)).multiply(q);
        this.setWorldTurn(foot, foot.getWorldQuaternion(new THREE.Quaternion()).slerp(turned, w));
      }
    }
    for (const [k, side] of [['l', 1], ['r', -1]] as const) {
      const ua = B(`upperarm_${k}`), la = B(`lowerarm_${k}`), hand = B(`hand_${k}`), mid = B(`middle_01_${k}`), idx = B(`index_01_${k}`), pinky = B(`pinky_01_${k}`);
      if (!ua || !la || !hand || !mid || !idx || !pinky || this.slack < 0.01) continue;
      const v = w * this.slack, p = own(hand), s = own(ua);
      p.x += (side * 0.255 - p.x) * 0.6 * walk * (1 - w) * this.slack;
      p.lerp(new THREE.Vector3(s.x + (0.075 + this.girth) * side, s.y - 0.453, s.z + 0.05), v);
      this.reach(ua, la, hand, world(p.x, p.y, p.z), dir(0.35 * side, 0, -1));
      if (v > 0.01) {
        // fingers down, thumb forward
        const q0 = hand.quaternion.clone(), at = hand.getWorldPosition(new THREE.Vector3()), at2 = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());
        this.aim(hand, at2(mid), at.clone().addScaledVector(dir(0.02 * side, -1, 0.16), 1));
        const axis = at2(mid).sub(at).normalize(), flat = (v: THREE.Vector3) => v.addScaledVector(axis, -v.dot(axis));
        const have = flat(at2(idx).sub(at2(pinky))), want = flat(dir(-0.35 * side, 0, 1));
        const ang = Math.atan2(have.clone().cross(want).dot(axis), have.dot(want));
        this.setWorldTurn(hand, new THREE.Quaternion().setFromAxisAngle(axis, ang).multiply(hand.getWorldQuaternion(new THREE.Quaternion())));
        const q1 = hand.quaternion.clone();
        hand.quaternion.copy(q0).slerp(q1, v);
      }
    }
  }

  headless = false;
  headAt(out: THREE.Vector3) {
    const h = this.bones.get('head');
    if (!h) return false;
    // the bone starts at the top of the neck
    this.root.worldToLocal(h.getWorldPosition(out)).y += 0.1;
    return true;
  }

  /** turn a bone so that the point `from` on it swings round to `to` (world space) */
  private aim(bone: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3) {
    const o = bone.getWorldPosition(new THREE.Vector3());
    const turn = new THREE.Quaternion().setFromUnitVectors(from.clone().sub(o).normalize(), to.clone().sub(o).normalize());
    this.setWorldTurn(bone, turn.multiply(bone.getWorldQuaternion(new THREE.Quaternion())));
  }

  private setWorldTurn(bone: THREE.Object3D, q: THREE.Quaternion) {
    bone.quaternion.copy(bone.parent!.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q));
    bone.updateMatrixWorld(true);
  }

  /** bend a limb (upper, lower, end bone) so its end lands on the target, with the joint towards `pole` */
  private reach(upper: THREE.Object3D, lower: THREE.Object3D, end: THREE.Object3D, target: THREE.Vector3, pole: THREE.Vector3) {
    const at = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());
    const s = at(upper), j = at(lower), e = at(end);
    const a = s.distanceTo(j), b = j.distanceTo(e);
    const dir = target.clone().sub(s), d = THREE.MathUtils.clamp(dir.length(), Math.abs(a - b) + 0.01, (a + b) * 0.998);
    dir.normalize();
    const along = (a * a - b * b + d * d) / (2 * d), off = Math.sqrt(Math.max(0, a * a - along * along));
    const side = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
    this.aim(upper, j, s.clone().addScaledVector(dir, along).addScaledVector(side, off));
    this.aim(lower, at(end), s.clone().addScaledVector(dir, d));
  }

  /** flung through the air, flat out on the ground, and getting back up on hands and feet */
  private sprawl(f: FallPose) {
    const B = (n: string) => this.bones.get(n), hips = this.hips, spine = B('spine_01'), neck = B('neck_01'), head = B('head');
    if (!hips || !spine || !neck || !head) return;
    this.root.updateMatrixWorld(true);
    const at = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());
    const dir = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).transformDirection(this.root.matrixWorld);
    const world = (x: number, y: number, z: number) => this.root.localToWorld(new THREE.Vector3(x, y, z));
    const tip = (o: THREE.Object3D, a: number) => this.setWorldTurn(o, new THREE.Quaternion().setFromAxisAngle(dir(1, 0, 0), a).multiply(o.getWorldQuaternion(new THREE.Quaternion())));
    const own = (k: string) => this.root.worldToLocal(at(B(k)!));
    // where the running clip has the limbs, to blend back into it at the end
    const std: Record<string, THREE.Vector3> = { hip: this.root.worldToLocal(at(hips)) };
    for (const k of ['hand_l', 'hand_r', 'foot_l', 'foot_r']) std[k] = own(k);
    let K: Key, w = 1;
    if (f.air) {
      const t = f.time * 9;
      K = { hip: [0.95, 0], pelvis: f.roll, back: f.roll + 0.25, wrist: [0.6, 0.5 + 0.12 * Math.sin(t), 0.25], ankle: [0.22, -0.68, -0.15 + 0.2 * Math.sin(t * 0.7)], knee: [0.3, 0.2, 1] };
      w = Math.min(1, f.time * 6);
    } else {
      const s = f.up * GET_UP.length, i = Math.min(GET_UP.length - 1, Math.floor(s)), u = smooth(Math.min(1, s - i)), a = GET_UP[i], b = GET_UP[Math.min(GET_UP.length - 1, i + 1)];
      const mix = (x: number, y: number) => x + (y - x) * u, v3 = (x: number[], y: number[]) => x.map((q, n) => mix(q, y[n])) as [number, number, number];
      K = { hip: [mix(a.hip[0], b.hip[0]), mix(a.hip[1], b.hip[1])], pelvis: mix(a.pelvis, b.pelvis), back: mix(a.back, b.back), wrist: v3(a.wrist, b.wrist), ankle: v3(a.ankle, b.ankle), knee: v3(a.knee, b.knee) };
      if (i === GET_UP.length - 1) w = 1 - u;
    }
    const hip = new THREE.Vector3(0, K.hip[0], K.hip[1]).lerp(std.hip, 1 - w);
    this.model.position.add(hip.clone().sub(std.hip));
    this.model.updateMatrixWorld(true);
    tip(hips, K.pelvis * w);
    tip(spine, (K.back - K.pelvis) * w);
    if (!f.air) tip(head, -0.35 * w * Math.min(1, f.up * 3));
    const c = Math.cos(K.pelvis), n = Math.sin(K.pelvis);
    for (const [k, side] of [['l', 1], ['r', -1]] as const) {
      const ua = B(`upperarm_${k}`), la = B(`lowerarm_${k}`), hand = B(`hand_${k}`), th = B(`thigh_${k}`), calf = B(`calf_${k}`), foot = B(`foot_${k}`);
      if (!ua || !la || !hand || !th || !calf || !foot) continue;
      const kick = f.air ? side * 0.16 * Math.sin(f.time * 7) : 0;
      let a = new THREE.Vector3(K.wrist[0] * side, K.wrist[1], K.wrist[2] + kick), g = new THREE.Vector3(K.ankle[0] * side, K.ankle[1], K.ankle[2] - kick);
      let pole = new THREE.Vector3(K.knee[0] * side, K.knee[1], K.knee[2]);
      if (f.air) {
        // limbs go round with the body
        const turn = (v: THREE.Vector3) => new THREE.Vector3(v.x, v.y * c - v.z * n, v.y * n + v.z * c);
        a = turn(a).add(hip); g = turn(g).add(hip); pole = turn(pole);
      }
      a.lerp(std[`hand_${k}`], 1 - w); g.lerp(std[`foot_${k}`], 1 - w);
      this.reach(ua, la, hand, world(a.x, a.y, a.z), dir(side, f.air ? 0 : 0.35, -0.5));
      this.reach(th, calf, foot, world(g.x, g.y, g.z), dir(pole.x, pole.y, pole.z));
    }
  }

  private holdPhone(pose: PhonePose | null) {
    if (this.handset) this.handset.visible = !!pose;
    if (!pose) return;
    if (!this.handset) {
      this.handset = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.15, 0.01), new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.3 }));
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.066, 0.138), new THREE.MeshBasicMaterial({ color: 0x9fd4e6 }));
      glass.position.z = -0.0056; glass.rotation.y = Math.PI;
      this.handset.add(glass);
      this.root.add(this.handset);
    }
    const [x, y, z, tilt, turn] = PHONE_AT[pose], ua = this.bones.get('upperarm_r'), la = this.bones.get('lowerarm_r'), hand = this.bones.get('hand_r');
    this.handset.position.set(x, y, z);
    this.handset.rotation.set(tilt, turn, 0);
    if (!ua || !la || !hand) return;
    this.root.updateMatrixWorld(true);
    const dir = new THREE.Vector3(-0.8, -1, -0.2).transformDirection(this.root.matrixWorld);
    for (const [b, q] of this.fist) if (b.name.endsWith('_r')) b.quaternion.copy(q);
    // the closed hand goes round the lower end of the phone: reach, see where the hand came to, and correct
    const grip = [this.bones.get('middle_01_r'), this.bones.get('middle_03_r'), this.bones.get('thumb_03_r')];
    const want = new THREE.Vector3(0, -0.045, 0).applyEuler(this.handset.rotation).add(this.handset.position), wrist = want.clone(), v = new THREE.Vector3(), held = new THREE.Vector3();
    for (let i = 0; i < 3; i++) {
      this.reach(ua, la, hand, this.root.localToWorld(v.copy(wrist)), dir);
      this.root.updateMatrixWorld(true);
      held.set(0, 0, 0);
      let n = 0;
      for (const b of grip) if (b) { held.add(b.getWorldPosition(v)); n++; }
      if (!n) return;
      this.root.worldToLocal(held.divideScalar(n));
      if (i < 2) wrist.add(want).sub(held);
    }
    this.handset.position.add(held).sub(want);
  }

  /** both hands on the rod: the right at the grip (see ROD_HAND), the left further up */
  private holdRod(a: number) {
    this.root.updateMatrixWorld(true);
    const dir = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).transformDirection(this.root.matrixWorld);
    for (const [k, side, up] of [['r', -1, -0.04], ['l', 1, 0.24]] as const) {
      const ua = this.bones.get(`upperarm_${k}`), la = this.bones.get(`lowerarm_${k}`), hand = this.bones.get(`hand_${k}`);
      if (!ua || !la || !hand) continue;
      const p = new THREE.Vector3(ROD_HAND.x + 0.03 * side, ROD_HAND.y + Math.sin(a) * up - 0.03, ROD_HAND.z + Math.cos(a) * up - 0.06);
      this.reach(ua, la, hand, this.root.localToWorld(p), dir(0.7 * side, -1, -0.3));
    }
    for (const [b, q] of this.fist) b.quaternion.copy(q);
  }

  /** take up a pose, all of it or part of the way from whatever he was doing */
  private strike(P: Pose, w: number) {
    const B = (n: string) => this.bones.get(n), hips = this.hips;
    if (!hips) return;
    const was = w < 1 ? [...this.restLocal.keys()].map((b) => [b, b.quaternion.clone()] as const) : null, from = this.model.position.clone();
    // start from the plain standing figure, so that nothing of the clip underneath is left in it
    for (const [b, q] of this.restLocal) b.quaternion.copy(q);
    this.model.position.set(0, this.baseY, 0);
    this.root.updateMatrixWorld(true);
    const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), Q = (a: THREE.Vector3, r: number) => new THREE.Quaternion().setFromAxisAngle(a, r);
    const at = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3()), facing = this.root.getWorldQuaternion(new THREE.Quaternion());
    const world = (v: THREE.Vector3) => this.root.localToWorld(v), dir = (v: readonly number[]) => new THREE.Vector3(v[0], v[1], v[2]).transformDirection(this.root.matrixWorld);
    this.model.position.add(new THREE.Vector3(...P.hip).sub(this.root.worldToLocal(at(hips))));
    this.model.updateMatrixWorld(true);
    const [p, y, r, roll] = P.turn, body = Q(Y, y).multiply(Q(X, p)).multiply(Q(Z, r)).multiply(Q(Y, roll));
    const put = (n: string, q: THREE.Quaternion) => { const b = n === 'pelvis' ? hips : B(n), rest = this.rest.get(n === 'pelvis' ? hips.name.toLowerCase() : n); if (b && rest) this.setWorldTurn(b, facing.clone().multiply(q).multiply(rest)); };
    put('pelvis', body);
    const bend = (k: number) => body.clone().multiply(Q(Y, P.back[1] * k)).multiply(Q(X, P.back[0] * k)).multiply(Q(Z, P.back[2] * k));
    put('spine_01', bend(0.33)); put('spine_02', bend(0.67)); put('spine_03', bend(1));
    const head = Q(Y, P.head[1]).multiply(Q(X, P.head[0])).multiply(Q(Z, P.head[2]));
    put('neck_01', bend(1).slerp(head, 0.5)); put('head', head);
    const arm = (k: string, L: Limb) => {
      const ua = B(`upperarm_${k}`), la = B(`lowerarm_${k}`), hand = B(`hand_${k}`), mid = B(`middle_01_${k}`);
      if (!ua || !la || !hand) return;
      const t = new THREE.Vector3(...L.at);
      if (L.from) t.add(this.root.worldToLocal(at(ua)));
      this.reach(ua, la, hand, world(t), dir(L.pole));
      if (mid && L.point) this.aim(hand, at(mid), at(hand).add(dir(L.point)));
    };
    const leg = (k: string, L: Limb) => {
      const th = B(`thigh_${k}`), calf = B(`calf_${k}`), foot = B(`foot_${k}`);
      if (!th || !calf || !foot) return;
      this.reach(th, calf, foot, world(new THREE.Vector3(...L.at)), dir(L.pole));
      put(`foot_${k}`, Q(Y, L.out ?? 0).multiply(Q(X, L.toe ?? 0)));
    };
    arm('l', P.handL); arm('r', P.handR); leg('l', P.footL); leg('r', P.footR);
    for (const [b, q, open] of this.fist) b.quaternion.copy(P.fists ? q : open.clone().slerp(q, 0.18));
    if (was) { this.model.position.lerpVectors(from, this.model.position.clone(), w); for (const [b, q] of was) b.quaternion.copy(q.slerp(b.quaternion, w)); }
    if (this.froze) { const k = smooth(this.froze.k); this.model.position.lerpVectors(this.froze.at, this.model.position.clone(), k); for (const [b, q] of this.froze.q) b.quaternion.copy(q.clone().slerp(b.quaternion, k)); }
    this.shownAt.copy(this.model.position);
    for (const b of this.restLocal.keys()) { const q = this.shown.get(b); if (q) q.copy(b.quaternion); else this.shown.set(b, b.quaternion.clone()); }
    this.root.updateMatrixWorld(true);
  }

  /** on a vehicle: hips on the saddle, hands on the grips, feet on the pegs, whatever clip is playing */
  private hold(r: RidePose, dt: number) {
    const B = (n: string) => this.bones.get(n);
    const hips = this.hips, spine = B('spine_01'), neck = B('neck_01'), head = B('head');
    if (!hips || !spine || !neck || !head) return;
    this.root.updateMatrixWorld(true);
    const world = (x: number, y: number, z: number) => this.root.localToWorld(new THREE.Vector3(x, y, z));
    const dir = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).transformDirection(this.root.matrixWorld);
    // hips first; everything else hangs off them
    this.model.position.add(new THREE.Vector3(...r.hip).sub(this.root.worldToLocal(hips.getWorldPosition(new THREE.Vector3()))));
    this.model.updateMatrixWorld(true);
    // lean the back, and keep the head looking ahead
    const turn = r.turn ?? 0, bars = r.bars, bc = Math.cos(turn), bs = Math.sin(turn);
    // turning the bars, the shoulders come round with them
    const bow = r.lean + Math.abs(turn) * 0.3, square = turn * 0.7;
    const s0 = spine.getWorldPosition(new THREE.Vector3());
    this.aim(spine, neck.getWorldPosition(new THREE.Vector3()), s0.addScaledVector(dir(0, Math.cos(bow), Math.sin(bow)), 1));
    // square the shoulders to the handlebars (the clip sits a little sideways)
    const at = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());
    const twist = (bone: THREE.Object3D, axis: THREE.Vector3, have: THREE.Vector3, want: THREE.Vector3) => {
      const h = have.clone().addScaledVector(axis, -have.dot(axis)), w = want.clone().addScaledVector(axis, -want.dot(axis));
      if (h.lengthSq() < 1e-8 || w.lengthSq() < 1e-8) return;
      const ang = Math.atan2(h.clone().cross(w).dot(axis), h.dot(w));
      this.setWorldTurn(bone, new THREE.Quaternion().setFromAxisAngle(axis, ang).multiply(bone.getWorldQuaternion(new THREE.Quaternion())));
    };
    const sl = B('upperarm_l'), sr = B('upperarm_r');
    if (sl && sr) twist(spine, dir(0, Math.cos(bow), Math.sin(bow)), at(sl).sub(at(sr)), dir(Math.cos(square), 0, -Math.sin(square)));
    this.setWorldTurn(head, this.root.getWorldQuaternion(new THREE.Quaternion()).multiply(this.restHead));
    for (const [b, q] of this.fist) b.quaternion.copy(q);

    const onBars = (x: number, y: number, z: number) => {
      if (!bars || !turn) return world(x, y, z);
      const v = new THREE.Vector3(x, y - bars[0], z - bars[1]).applyAxisAngle(new THREE.Vector3(0, Math.cos(bars[2]), -Math.sin(bars[2])), turn);
      return world(v.x, v.y + bars[0], v.z + bars[1]);
    };
    const stopped = !!r.prop && Math.abs(this.rideSpeed) < 0.8;
    this.propW = damp(this.propW, stopped ? 1 : 0, stopped ? 6 : 9, dt);
    for (const [k, side] of [['l', 1], ['r', -1]] as const) {
      const ua = B(`upperarm_${k}`), la = B(`lowerarm_${k}`), hand = B(`hand_${k}`);
      if (ua && la && hand) this.reach(ua, la, hand, onBars(r.wrist[0] * side, r.wrist[1], r.wrist[2]), dir(0.75 * side, -1, -0.35));
      const mid = B(`middle_01_${k}`), idx = B(`index_01_${k}`), pinky = B(`pinky_01_${k}`);
      if (hand && mid && idx && pinky) {
        // knuckles over the grip, palm down, index finger towards the middle of the bars
        const g = onBars(r.grip[0] * side, r.grip[1] + 0.03, r.grip[2]);
        this.aim(hand, at(mid), g);
        twist(hand, g.sub(at(hand)).normalize(), at(idx).sub(at(pinky)), dir(-side * bc, 0.1, side * bs));
      }
      const th = B(`thigh_${k}`), calf = B(`calf_${k}`), foot = B(`foot_${k}`), ball = B(`ball_${k}`);
      if (!th || !calf || !foot) continue;
      const a = new THREE.Vector3(...(side < 0 && r.ankleR ? r.ankleR : r.ankle));
      if (side < 0 && !r.ankleR) a.x *= -1;
      const w = side > 0 && r.prop ? this.propW : 0;
      if (w > 0.001) {
        // swing the foot out as it goes down, and find the ground even if the bike leans
        a.lerp(new THREE.Vector3(...r.prop!), w);
        a.x += Math.sin(Math.PI * w) * 0.06;
      }
      this.reach(th, calf, foot, world(a.x, a.y, a.z), dir(r.knees * side + w * 0.15 * side, 0.25, 1));
      if (ball) {
        const f = foot.getWorldPosition(new THREE.Vector3());
        this.aim(foot, ball.getWorldPosition(new THREE.Vector3()), f.addScaledVector(dir(0.12 * side, -0.62, 1), 1));
      }
    }
  }
}
