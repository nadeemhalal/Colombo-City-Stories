import * as THREE from 'three';
import type { CityData } from '../types';
import { RoadGraph } from '../traffic/roadGraph';
import type { Box, Circle, Traffic } from '../traffic/traffic';
import { Light, type StreetFurniture } from '../world/streetFurniture';
import type { Collision } from '../world/collision';
import type { Sight } from '../world/sight';
import { GET, floor, lying, reel, reeling, steady } from './blows';
import { DETAIL_LEVELS, HIP_Y, personDepthMaterial, personGeometry, personMaterial, setPeopleTime, type Wardrobe } from './models';
import { dress, kidLook, looks, soloLook, visitorKid, type Kind, type Look } from './looks';

/** a spot to walk to; at a gate (the kerb) they look and wait until the road to the next spot is clear */
interface Way { x: number; z: number; gate?: boolean; road?: boolean; light?: number }

export interface Ped {
  /** the way round a corner or over a road, then where they carry on along the pavement */
  way: Way[]; then: { edge: number; side: number; s: number; cut: number } | null;
  /** seconds spent waiting at the kerb, time to the next look, crossing now, and until they think of crossing over */
  planT: number; kerbT: number; lookT: number; crossing: boolean; whimT: number;
  /** 0 adult, 1 child (which body) */
  mesh: number;
  inst: number;
  /** per-person shader inputs: styles (4), palette A (4), palette B (4), accessory bits (1) */
  attrs: Float32Array;
  edge: number; // -1 = inactive
  s: number;
  side: number; // +1 left pavement, -1 right pavement (relative to the edge direction)
  lat: number; // squeeze towards the kerb when a building is in the way
  speed: number;
  x: number; z: number; heading: number;
  phase: number;
  amp: number;
  idleT: number;
  fleeT: number; fx: number; fz: number;
  scale: number;
  /** knocked down: seconds left on the ground, fall progress 0..1, slide velocity */
  downT: number; fall: number; vx: number; vz: number;
  /** how a blow is taken, worked out in blows.ts: turned about their own length, the turn they come to rest at,
   * seconds since they went down, height off the ground and speed up, how far the hips are from the feet along it */
  roll: number; rest: number; spin: number; fallT: number; yo: number; vy: number; along: number; rise: number; landed: boolean; lieArms: number;
  /** reeling from a punch: seconds left, of how many, and whether it was the face; punches taken lately, and seconds since */
  stunT: number; stun0: number; stunHead: boolean; hits: number; hitT: number;
  /** what they do about it: hit back, or beg; for how long; how far through a punch; and until the next one */
  act: '' | 'fight' | 'beg'; actT: number; jab: number; jabT: number; jabL: boolean;
  /** what they are like, 0 (hits back) to 1 (runs); seconds they still limp */
  mood: number; limpT: number;
  /** health, 1 to 0; `hurt`: too badly hurt to get up, for how long, and seconds they have been looked at by a paramedic */
  hp: number; hurt: boolean; hurtT: number; care: number;
  /** seconds the bar over their head is still shown; `calm`: they don't run off once they are up */
  barT: number; calm: boolean;
  /** running away along the pavements (seconds left) */
  runT: number;
  /** pose for the shader: upper-body bend about the hips and arm reach (radians) */
  bend: number; reach: number;
  /** width factor (instance x/z scale) and walking speed factor */
  girth: number; speedMul: number;
  /** walking with others: group id (-1 alone), the leader's index (-1 if this is the leader or alone),
   * place relative to the leader (m, leader's left and forward), and whether they've split up */
  gid: number; leader: number; ox: number; oz: number; detached: boolean;
  followers: number[];
  /** a child, or a child in school uniform: they are only out at certain hours */
  kid: boolean; school: boolean;
  /** taxi fare: 0 no, 1 waiting at the kerb waving, 2 riding in the player's tuk-tuk (not drawn) */
  fare: number;
  /** while riding: height of the instance root so the hips rest on the tuk-tuk's bench */
  sy: number;
  kind: Kind; fem: boolean;
  /** stopped to talk to the player */
  talk: boolean;
  /** somebody who is always in the same place, filming themselves */
  post: Post | null;
  /** a part in the story: goes where the story says */
  actor: Actor | null;
  /** how fast they really moved last frame, and where they were */
  mx: number; mz: number; lx: number; lz: number;
  /** stepping aside for somebody: -1 right .. 1 left; and how long they have been held up */
  dodge: number; heldT: number;
  /** walking in single file for a moment, so that others can pass */
  tuckT: number;
  /** stopped to chat with somebody they met, and time until they would again */
  chat: number; chatT: number; metT: number;
  /** stopped to look at something that happened */
  watchT: number; wx: number; wz: number;
  /** waiting for a bus, and time until they next think of it */
  busT: number; busC: number;
  /** one of those who wait on platforms and at bus stands: the place they have, if any */
  waiter: boolean; spot: Spot | null;
}

/** somewhere to wait for a train or a bus */
export interface Spot { x: number; z: number; y: number; h: number; sit?: boolean; taken?: boolean; cool?: number }

/** somebody in the story. Only out while `on`. */
export interface Actor {
  id: string; look: Look; on: boolean;
  /** where to stand and which way to look once there; how fast to get there (m/s) */
  tx: number; tz: number; heading: number; speed: number;
  /** face the player instead */
  watch: boolean;
  /** cannot be knocked over */
  safe: boolean;
  /** hands held behind, head down */
  held: boolean;
  /** hands up */
  beg?: boolean;
  /** can be spoken to */
  chat?: boolean;
  ped: Ped;
}

/** a named person with a place of their own; nobody can knock them over */
export interface Post { look: Look; wardrobe?: Look[]; x: number; z: number; heading: number; name: 'manoj' }

export interface Threat { x: number; z: number; heading: number; speed: number }

// adults and children are two instanced meshes (two draw calls for everyone)
const ADULTS = 150, KIDS = 40, COUNT = ADULTS + KIDS;

interface Layer {
  mesh: THREE.InstancedMesh;
  opt: THREE.InstancedBufferAttribute; colA: THREE.InstancedBufferAttribute; colB: THREE.InstancedBufferAttribute;
  acc: THREE.InstancedBufferAttribute; anim: THREE.InstancedBufferAttribute;
  /** which person is in each slot (attributes are only copied when that changes) */
  occ: Int32Array;
  n: number; dirty: boolean;
}
const SPAWN_MIN = 14, SPAWN_MAX = 175, DESPAWN = 210;
/** somebody further off than this is too small to be seen coming or going */
const FAR = 150;
/** how many wait on platforms and at bus stands near the player */
const WAITERS = 30;
const PAVE_Y = 0.04;
const R = 0.3;
const WALK_CLASSES = ['trunk', 'primary', 'secondary', 'tertiary', 'residential', 'service', 'footway'];
/** wider roads than this (m) are only crossed at the lights */
const EASY_ROAD = 9.5;
const FOOTWAY = 7;
const SERVICE = 6;

/** a phone on a stick, held in the right hand (see the filming pose in models.ts) */
function selfieStick(p: Ped): THREE.Object3D {
  const g = new THREE.Group(), dark = new THREE.MeshStandardMaterial({ color: 0x1b1c1f, roughness: 0.5 });
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.013, 0.85, 8), dark);
  // from the hand, forwards and up
  const A = 0.85;
  stick.position.set(-0.25, 1.23 + 0.36 * Math.cos(A), 0.44 + 0.36 * Math.sin(A));
  stick.rotation.x = A;
  const phone = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.078, 0.011), dark);
  phone.position.set(-0.25, 1.23 + 0.8 * Math.cos(A), 0.44 + 0.8 * Math.sin(A));
  phone.rotation.x = 0.12;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.143, 0.068), new THREE.MeshBasicMaterial({ color: 0x9fd4e6 }));
  screen.position.z = -0.0062; screen.rotation.y = Math.PI;
  phone.add(screen);
  g.add(stick, phone);
  for (const m of [stick, phone]) m.castShadow = true;
  g.scale.setScalar(p.scale);
  // follows whoever holds it
  g.updateMatrix = function () { this.position.set(p.x, PAVE_Y, p.z); this.rotation.y = p.heading; THREE.Object3D.prototype.updateMatrix.call(this); };
  return g;
}

let seed = 11;
const rand = () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};

/** two one-way carriageways no further apart than this have a dividing strip between them, not a street (m) */
const MEDIAN = 12;

/** People walking the pavements, idling, crossing side streets and jumping out of the way of the player's tuk-tuk. */
export class Pedestrians {
  group = new THREE.Group();
  peds: Ped[] = [];
  /** the people in the story, by name */
  cast = new Map<string, Actor>();
  /** traffic lights and zebra crossings (set by main once built) */
  furniture: StreetFurniture | null = null;
  graph: RoadGraph;
  /** per body (adult, child): a layer for each level of detail, the furthest without shadows. People who are out are packed into them every frame. */
  private layers: Layer[][] = [];
  private hash = new Map<number, number[]>();
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private up = new THREE.Vector3(0, 1, 0);
  private xAxis = new THREE.Vector3(1, 0, 0);
  private qf = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private sc = new THREE.Vector3();
  private time = 0;
  /** distance (m) within which people get the close-up body */
  closeUp = 11;
  /** the tuk-tuk is not drawn around him now (he looks out of it), so neither is his passenger */
  hideFare = false;
  /** how far behind him people are drawn too (m), for the mirrors */
  rear = 0;
  /** people closer than this (m) get the middle body, the rest the plain one */
  near = 40;
  /** time of day, 0 to 24 */
  hour = 12;
  private frustum = new THREE.Frustum();
  private ball = new THREE.Sphere();

  /** change somebody's clothes, to one of the looks known from the start */
  redress: (p: Ped, l: Look) => void = () => {};

  constructor(city: CityData, private collision: Collision, start: THREE.Vector3, posts: Post[] = [], cast: { id: string; look: Look }[] = [], private dry: (x: number, z: number) => boolean = () => true) {
    this.group.name = 'pedestrians';
    this.graph = new RoadGraph(city, { classes: WALK_CLASSES, ignoreOneway: true });
    // ---- who is out: families, tourist couples, groups of friends, school children, older couples,
    // office workers walking together, and everyone else on their own
    interface Member { look: Look; kid: boolean; school?: boolean; ox: number; oz: number }
    const groups: Member[][] = [];
    let adults = ADULTS, kids = KIDS;
    const side = () => (rand() < 0.5 ? 1 : -1);
    const take = (m: Member[]) => { groups.push(m); for (const x of m) { if (x.kid) kids--; else adults--; } };
    for (let f = 0; f < 11 && kids >= 1 && adults >= 2; f++) {
      const visitors = rand() < 0.25, sx = side();
      const mum = visitors ? looks.tourist(rand, true) : (rand() < 0.5 ? looks.sareeLady(rand) : looks.dressLady(rand));
      const dad = visitors ? looks.tourist(rand, false) : (rand() < 0.5 ? looks.casualMan(rand) : looks.officeMan(rand));
      const m: Member[] = [{ look: dad, kid: false, ox: 0, oz: 0 }, { look: mum, kid: false, ox: 0.7 * sx, oz: 0 }];
      const n = Math.min(kids, rand() < 0.45 ? 2 : 1);
      for (let k = 0; k < n; k++) {
        const fem = rand() < 0.5;
        m.push({ look: visitors ? visitorKid(rand, fem) : kidLook(rand, false, fem), kid: true, ox: (k === 0 ? 0.35 : -0.35) * sx, oz: 0.85 });
      }
      take(m);
    }
    while (kids >= 2) {
      const n = Math.min(kids, rand() < 0.5 ? 3 : 2), m: Member[] = [];
      for (let k = 0; k < n; k++) m.push({ look: kidLook(rand, false, rand() < 0.5), kid: true, ox: [0, 0.6, -0.6][k], oz: 0 });
      take(m);
    }
    if (kids === 1 && groups.length) { groups[0].push({ look: kidLook(rand, false, rand() < 0.5), kid: true, ox: 0, oz: 1.1 }); kids--; }
    const pair = (a: Look, b: Look) => take([{ look: a, kid: false, ox: 0, oz: 0 }, { look: b, kid: false, ox: 0.65 * side(), oz: 0 }]);
    for (let k = 0; k < 7; k++) pair(looks.tourist(rand, rand() < 0.5), looks.tourist(rand, rand() < 0.5));
    for (let k = 0; k < 6; k++) {
      const n = rand() < 0.5 ? 3 : 2, m: Member[] = [];
      for (let j = 0; j < n; j++) m.push({ look: looks.genz(rand, rand() < 0.5), kid: false, ox: [0, 0.62, -0.62][j], oz: 0 });
      take(m);
    }
    // police constables on their beat, two together and one alone
    pair(looks.officer(rand), looks.officer(rand, true)); pair(looks.officer(rand), looks.officer(rand));
    take([{ look: looks.officer(rand), kid: false, ox: 0, oz: 0 }]);
    for (let k = 0; k < 2; k++) pair(looks.elder(rand, false), looks.elder(rand, true));
    for (let k = 0; k < 3; k++) pair(rand() < 0.5 ? looks.officeMan(rand) : looks.officeWoman(rand), rand() < 0.5 ? looks.officeMan(rand) : looks.officeWoman(rand));
    while (adults > 0) take([{ look: soloLook(rand), kid: false, ox: 0, oz: 0 }]);
    const waiters: Look[] = [];
    for (let k = 0; k < WAITERS; k++) { const l = soloLook(rand); dress(rand, l, false); waiters.push(l); }

    // ---- palette of every colour used, in a float texture the shader indexes
    const palette: number[] = [], palIndex = new Map<number, number>();
    const ci = (hex: number) => {
      let i = palIndex.get(hex);
      if (i === undefined) { i = palette.length; palIndex.set(hex, i); palette.push(hex); }
      return i;
    };
    for (const g of groups) for (const m of g) dress(rand, m.look, m.kid);
    const perMesh: { look: Look; ped: Ped }[][] = [[], []];
    groups.forEach((g, gi) => {
      const solo = g.length === 1;
      const leaderIdx = this.peds.length;
      const slow = Math.min(...g.map((m) => m.look.speed));
      g.forEach((m, j) => {
        const mesh = m.kid ? 1 : 0;
        const ped: Ped = { mx: 0, mz: 0, lx: 0, lz: 0, dodge: 0, heldT: 0, tuckT: 0, chat: -1, chatT: 0, metT: rand() * 40, watchT: 0, wx: 0, wz: 0, busT: 0, busC: rand() * 30, waiter: false, spot: null, way: [], then: null, planT: 0, kerbT: 0, lookT: 0, crossing: false, whimT: 5 + rand() * 60, mesh, inst: perMesh[mesh].length, attrs: new Float32Array(13), edge: -1, s: 0, side: 1, lat: 0, speed: 0, x: 0, z: 0, heading: 0,
          phase: rand() * 6.28, amp: 0, idleT: 0, fleeT: 0, fx: 0, fz: 0, downT: 0, fall: 0, vx: 0, vz: 0, roll: 0, rest: 0, spin: 0, fallT: 0, yo: 0, vy: 0, along: 0, rise: 0, landed: false, lieArms: 51.95, stunT: 0, stun0: 1, stunHead: false, hits: 0, hitT: 0, act: '', actT: 0, jab: 0, jabT: 0, jabL: false, mood: rand(), limpT: 0, hp: 1, hurt: false, hurtT: 0, care: 0, barT: 0, calm: false, runT: 0, bend: 0, reach: 0, fare: 0, sy: 0,
          scale: m.look.height / 1.73, girth: m.look.girth, speedMul: j === 0 ? slow : m.look.speed,
          gid: solo ? -1 : gi, leader: j === 0 ? -1 : leaderIdx, ox: m.ox, oz: m.oz, detached: false, followers: [], kid: g.some((x) => x.kid), school: g.some((x) => x.school), kind: m.look.kind, fem: m.look.fem > 0, talk: false, post: null, actor: null };
        if (j > 0) this.peds[leaderIdx].followers.push(this.peds.length);
        this.peds.push(ped);
        perMesh[mesh].push({ look: m.look, ped });
      });
    });
    posts.forEach((post, k) => {
      const p: Ped = { ...this.peds[0], way: [], followers: [], mesh: 0, inst: perMesh[0].length, edge: 0, x: post.x, z: post.z, heading: post.heading, idleT: 0, leader: -1, gid: 10000 + k, kid: false, school: false,
        scale: post.look.height / 1.73, girth: post.look.girth, kind: post.look.kind, fem: post.look.fem > 0, post };
      this.peds.push(p);
      perMesh[0].push({ look: post.look, ped: p });
      this.group.add(selfieStick(p));
    });
    cast.forEach(({ id, look }, k) => {
      const p: Ped = { ...this.peds[0], way: [], followers: [], mesh: 0, inst: perMesh[0].length, edge: -1, leader: -1, gid: 20000 + k, kid: false, school: false, fare: 0,
        scale: look.height / 1.73, girth: look.girth, kind: look.kind, fem: look.fem > 0, post: null };
      p.actor = { id, look, on: false, tx: 0, tz: 0, heading: 0, speed: 1.4, watch: false, safe: false, held: false, ped: p };
      this.cast.set(id, p.actor);
      this.peds.push(p);
      perMesh[0].push({ look, ped: p });
    });
    waiters.forEach((look, k) => {
      const p: Ped = { ...this.peds[0], way: [], followers: [], mesh: 0, inst: perMesh[0].length, edge: -1, leader: -1, gid: 30000 + k, kid: false, school: false, fare: 0,
        scale: look.height / 1.73, girth: look.girth, kind: look.kind, fem: look.fem > 0, post: null, actor: null, waiter: true };
      this.peds.push(p);
      perMesh[0].push({ look, ped: p });
    });
    // (and whatever the people with a place of their own can change into)
    const spare = posts.flatMap((p) => p.wardrobe ?? []);
    for (const list of [...perMesh.map((l) => l.map((x) => x.look)), spare]) for (const look of list) for (const c of [look.skin, look.topC, look.lowerC, look.hairC, look.accent, look.shoe]) ci(c);
    const palData = new Float32Array(256 * 4), col = new THREE.Color();
    palette.slice(0, 256).forEach((hex, i) => { col.setHex(hex); palData.set([col.r, col.g, col.b, 1], i * 4); });
    const palTex = new THREE.DataTexture(palData, 256, 1, THREE.RGBAFormat, THREE.FloatType);
    palTex.needsUpdate = true;

    const mat = personMaterial(palTex);
    const depth = personDepthMaterial();
    perMesh.forEach((list, mi) => {
      const n = list.length;
      const attrs = (l: Look) => new Float32Array([l.lower, l.top, l.hair, l.head, ci(l.skin), ci(l.topC), ci(l.lowerC), ci(l.hairC), ci(l.accent), ci(l.shoe), mi === 1 ? l.fem * 0.5 : l.fem, l.stoop, l.acc]);
      for (const { look, ped } of list) ped.attrs = attrs(look);
      const outfits = list.map((x) => x.look);
      if (mi === 0) {
        outfits.push(...spare);
        this.redress = (p, l) => {
          p.attrs = attrs(l);
          for (const L of this.layers[0]) L.occ.fill(-1); // copied afresh next frame
        };
      }
      const all = (k: 'lower' | 'top' | 'hair' | 'head') => new Set(outfits.map((l) => l[k]));
      const worn: Wardrobe = { lower: all('lower'), top: all('top'), hair: all('hair'), head: all('head'), acc: outfits.reduce((a, l) => a | l.acc, 0) };
      const layers: Layer[] = [];
      for (let level = 0; level < DETAIL_LEVELS; level++) {
        const geo = personGeometry(mi === 1, level, worn);
        const dyn = (size: number) => {
          const a = new THREE.InstancedBufferAttribute(new Float32Array(n * size), size);
          a.setUsage(THREE.DynamicDrawUsage);
          return a;
        };
        const L: Layer = { mesh: null!, opt: dyn(4), colA: dyn(4), colB: dyn(4), acc: dyn(1), anim: dyn(4), occ: new Int32Array(n).fill(-1), n: 0, dirty: false };
        geo.setAttribute('aOpt', L.opt);
        geo.setAttribute('aColA', L.colA);
        geo.setAttribute('aColB', L.colB);
        geo.setAttribute('aAcc', L.acc);
        geo.setAttribute('aAnim', L.anim);
        const mesh = new THREE.InstancedMesh(geo, mat, n);
        mesh.customDepthMaterial = depth;
        mesh.castShadow = true; // far ones too, or their shadows would come and go as you walk
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        mesh.count = 0;
        L.mesh = mesh;
        layers.push(L);
        this.group.add(mesh);
      }
      this.layers.push(layers);
    });
    for (const p of this.peds) if (p.leader < 0 && !p.post && !p.actor && !p.waiter) this.spawn(p, start, 4, SPAWN_MAX);
  }

  private forget(p: Ped) { p.way.length = 0; p.then = null; p.crossing = false; p.kerbT = 0; }

  /** the edge's pavement line: offset to the left of its direction for a side (+1 left, -1 right) */
  private kerbside(edge: number, side: number) {
    const e = this.graph.edges[edge];
    return side * (e.cls === FOOTWAY ? 0.35 : e.w / 2 + (e.cls === SERVICE ? 0.6 : 0.9));
  }

  private spots = new Map<number, boolean>();
  /** is this spot on a carriageway? Remembered per half metre, as the same corners are walked again and again */
  private onTarmac(x: number, z: number): boolean {
    const ix = Math.round(x * 2), iz = Math.round(z * 2), key = (ix + 50000) * 100000 + iz + 50000;
    let hit = this.spots.get(key);
    if (hit === undefined) {
      if (this.spots.size > 60000) this.spots.clear();
      this.spots.set(key, (hit = this.roadAt(ix / 2, iz / 2)));
    }
    return hit;
  }

  /** is this spot on a carriageway? (only counting roads that run along `beside`, if given) */
  private roadAt(x: number, z: number, beside?: { dx: number; dz: number }): boolean {
    const g = this.graph;
    for (const id of g.edgesNear(x, z, 40)) {
      const o = g.edges[id], m = g.nodes[o.a];
      if (o.cls >= SERVICE || (beside && Math.abs(o.dx * beside.dx + o.dz * beside.dz) < 0.6)) continue;
      const u = THREE.MathUtils.clamp((x - m.x) * o.dx + (z - m.z) * o.dz, 0, o.len);
      if (Math.hypot(x - m.x - o.dx * u, z - m.z - o.dz * u) < o.w / 2 - 0.1) return true;
    }
    return false;
  }

  /** is this spot, on the given side of a one-way carriageway, the strip between it and the one coming the other way? */
  private onMedian(e: { dx: number; dz: number; w: number; cls: number; oneway: boolean }, cx: number, cz: number, side: number): boolean {
    if (!e.oneway || e.cls >= SERVICE) return false;
    const g = this.graph, ux = e.dz * side, uz = -e.dx * side;
    for (const id of g.edgesNear(cx, cz, 90)) {
      const o = g.edges[id], m = g.nodes[o.a];
      if (!o.oneway || o.cls >= SERVICE || Math.abs(o.dx * e.dx + o.dz * e.dz) < 0.9) continue;
      const u = (cx - m.x) * o.dx + (cz - m.z) * o.dz;
      if (u < -1 || u > o.len + 1) continue;
      const gap = (m.x + o.dx * u - cx) * ux + (m.z + o.dz * u - cz) * uz - e.w / 2 - o.w / 2;
      if (gap > -e.w / 2 && gap < MEDIAN) return true;
    }
    return false;
  }

  private badSides = new Map<number, boolean>();
  /** a pavement that lies on another road (where carriageways run together), or down the middle of a dual road, is no place to walk */
  private onRoad(edge: number, side: number): boolean {
    const key = edge * 2 + (side > 0 ? 1 : 0);
    let bad = this.badSides.get(key);
    if (bad === undefined) {
      const e = this.graph.edges[edge], n = this.graph.nodes[e.a], off = this.kerbside(edge, side);
      // (everybody walks at street level: under a raised road there may be water, or a wall)
      let hits = e.up ? 99 : 0, all = 0, wet = 0;
      for (let s = Math.min(6, e.len / 2); s <= Math.max(e.len - 6, e.len / 2); s += 3) {
        const x = n.x + e.dx * s + e.dz * off, z = n.z + e.dz * s - e.dx * off;
        all++;
        if (!this.dry(x, z)) wet++;
        if (this.roadAt(x, z, e) || this.onMedian(e, n.x + e.dx * s, n.z + e.dz * s, side)) hits++;
      }
      bad = hits > all * 0.35 || wet > 0;
      this.badSides.set(key, bad);
    }
    return bad;
  }

  /** Walk a -> b, adding a stop at the kerb and a spot on the far side for every carriageway on the line. */
  private leg(out: Way[], ax: number, az: number, bx: number, bz: number) {
    const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(len / 0.4));
    const at = (k: number) => ({ x: ax + ((bx - ax) * k) / n, z: az + ((bz - az) * k) / n });
    let on = false;
    for (let k = 0; k <= n; k++) {
      const p = at(k), road = this.onTarmac(p.x, p.z);
      if (road && !on) out.push({ ...at(Math.max(0, k - 1)), gate: true });
      else if (!road && on) out.push({ ...p, road: true });
      on = road;
    }
    out.push({ x: bx, z: bz, road: on });
  }

  /** choose the next street at the end of this one and work out how to walk there: round the corner, or over the side road */
  private planCorner(p: Ped): boolean {
    for (let k = 0; k < 5; k++) {
      if (!this.tryCorner(p, k === 4)) return false;
      // nobody waits in the middle of a road, or carries on along it
      if (!(p.then && this.onRoad(p.then.edge, p.then.side)) && !p.way.some((w, i) => (w.gate || i === p.way.length - 1) && this.roadAt(w.x, w.z))) return true;
      if (k < 4) this.forget(p);
    }
    return true;
  }

  private tryCorner(p: Ped, turnBack: boolean): boolean {
    const g = this.graph, e = g.edges[p.edge];
    if (turnBack) {
      // turn back, on the same pavement
      const back = g.nodes[e.b].out.find((id) => g.edges[id].b === e.a);
      if (back !== undefined) { p.edge = back; p.side = -p.side; p.s = g.edges[back].len - p.s; return true; }
    }
    let nxt = g.next(p.edge, rand);
    if (nxt < 0) return !turnBack && this.tryCorner(p, true); // the edge of the map
    for (let k = 0; k < 6 && nxt >= 0 && this.onRoad(nxt, 1) && this.onRoad(nxt, -1); k++) nxt = g.next(p.edge, rand);
    if (nxt < 0) return false;
    const f = g.edges[nxt], N = g.nodes[e.b];
    const o1 = this.kerbside(p.edge, p.side);
    let side = p.side;
    if (e.cls === FOOTWAY && f.cls !== FOOTWAY) {
      // a path joining a street: take the pavement on the side it comes in from
      side = (p.x - N.x) * f.dz - (p.z - N.z) * f.dx >= 0 ? 1 : -1;
    }
    if (this.onRoad(nxt, side) && !this.onRoad(nxt, -side)) side = -side;
    const o2 = this.kerbside(nxt, side);
    const ax = N.x + e.dz * o1, az = N.z - e.dx * o1, bx = N.x + f.dz * o2, bz = N.z - f.dx * o2;
    // the widest other road here decides how far from the middle they stop and carry on
    let hw = 0;
    for (const id of N.out) {
      const o = g.edges[id];
      if (id === nxt || o.b === e.a || o.cls >= SERVICE) continue;
      hw = Math.max(hw, o.w / 2 + 0.9);
    }
    if (e.cls === FOOTWAY && f.cls < SERVICE) hw = Math.max(hw, f.w / 2 + 0.9);
    const cross = e.dx * f.dz - e.dz * f.dx;
    let cut = hw, s = hw, via: [number, number] | null = null;
    if (Math.abs(cross) > 0.2) {
      const t1 = ((bx - ax) * f.dz - (bz - az) * f.dx) / cross, t2 = ((bx - ax) * e.dz - (bz - az) * e.dx) / cross;
      if (t1 <= 0) {
        // the near corner: just follow the pavement round
        cut = Math.min(-t1, e.len); s = Math.max(0, t2);
      } else if (t1 < 16) via = [ax + e.dx * t1, az + e.dz * t1];
    }
    s = Math.min(s, f.len);
    p.then = { edge: nxt, side, s, cut: Math.max(0, e.len - cut) };
    const start = Math.max(p.s, p.then.cut), A = g.nodes[e.a];
    let x = A.x + e.dx * start + e.dz * o1, z = A.z + e.dz * start - e.dx * o1;
    // the pavement line may be on another road here: set out from where they are
    if (this.onTarmac(x, z) && !this.onTarmac(p.x, p.z)) { x = p.x; z = p.z; }
    const way: Way[] = [];
    if (via) { this.leg(way, x, z, via[0], via[1]); [x, z] = via; }
    this.leg(way, x, z, bx + f.dx * s, bz + f.dz * s);
    // corners inside a building: keep closer to the street
    for (const w of way) for (let k = 0; k < 4 && this.collision.pointBlocked(w.x, 0.5, w.z); k++) { w.x += (N.x - w.x) * 0.15; w.z += (N.z - w.z) * 0.15; }
    p.way = way;
    return true;
  }

  /** the way ahead runs onto a road: stop at the kerb, and cross to where it carries on */
  private pathOverRoad(p: Ped) {
    const e = this.graph.edges[p.edge], t = { x: 0, z: 0 }, s0 = p.s;
    for (let s = s0 + 1; s < e.len; s++) {
      p.s = s;
      this.target(p, t);
      if (this.onTarmac(t.x, t.z)) continue;
      p.s = s0;
      this.leg(p.way, p.x, p.z, t.x, t.z);
      p.then = { edge: p.edge, side: p.side, s, cut: 0 };
      return;
    }
    p.s = s0;
    if (!this.planCorner(p)) p.edge = -1;
  }

  /** cross to the pavement opposite, from where they are */
  private crossOver(p: Ped, light?: number) {
    const e = this.graph.edges[p.edge], n = this.graph.nodes[e.a];
    const h = e.w / 2 + 0.35, x = n.x + e.dx * p.s, z = n.z + e.dz * p.s;
    const far = this.kerbside(p.edge, -p.side);
    if (this.onRoad(p.edge, -p.side) || this.collision.pointBlocked(x + e.dz * far, 0.5, z - e.dx * far)) return;
    p.way = [
      { x: x + e.dz * h * p.side, z: z - e.dx * h * p.side, gate: true, light },
      { x: x - e.dz * h * p.side, z: z + e.dx * h * p.side, road: true },
    ];
    p.then = { edge: p.edge, side: -p.side, s: p.s, cut: 0 };
  }

  /** step towards a spot at no more than `v` m/s, turning to face the way they go; returns the distance left */
  private step(p: Ped, x: number, z: number, v: number, dt: number): number {
    const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
    if (d < 1e-3) return 0;
    let ux = dx / d, uz = dz / d;
    if (!p.actor && Math.abs(p.x - this.me.x) < 90 && Math.abs(p.z - this.me.z) < 90) {
      v *= this.giveWay(p, ux, uz, v, dt);
      const k = p.dodge * Math.min(1, d / 0.6);
      if (Math.abs(k) > 0.02) { const nx = ux + uz * k, nz = uz - ux * k, l = Math.hypot(nx, nz); ux = nx / l; uz = nz / l; }
    }
    // nobody slides sideways: turn first, then walk
    const h = Math.atan2(ux, uz);
    if (!p.actor) v *= THREE.MathUtils.clamp(0.35 + 0.65 * Math.cos(h - p.heading), 0.15, 1);
    const m = Math.min(d, v * dt);
    p.x += ux * m; p.z += uz * m;
    if (d > 0.05) this.face(p, h, 7 * dt);
    return Math.hypot(x - p.x, z - p.z);
  }

  /** what the player sees (set by main) */
  sight: Sight | null = null;
  /** where bus stops are (set by main) */
  busStops: { x: number; z: number }[] = [];
  private me = { x: 0, z: 0, r: 0, mx: 0, mz: 0 };

  /**
   * Look a few steps ahead: whoever is in the way there is passed on the free side, and people coming towards
   * each other both keep left. Sets how far to step aside (p.dodge) and returns how much to slow down (0 to 1).
   */
  private giveWay(p: Ped, ux: number, uz: number, v: number, dt: number): number {
    let push = 0, slow = 1;
    const i = this.now;
    const meet = (x: number, z: number, mx: number, mz: number, room: number, q: Ped | null, j: number) => {
      const rx = x - p.x, rz = z - p.z, ahead = rx * ux + rz * uz;
      if (ahead <= 0 || ahead > 5) return;
      const along = mx * ux + mz * uz, closing = v - along;
      if (closing < 0.12) return;
      const t = ahead / closing;
      if (t > 3) return;
      // to our left when we meet
      const side = rx * uz - rz * ux + (mx * uz - mz * ux) * t;
      if (Math.abs(side) > room) return;
      const soon = 1 - t / 3, coming = along < -0.2;
      push += (Math.abs(side) > (coming ? 0.3 : 0.04) ? -Math.sign(side) : 1) * (0.35 + soon) * (1.15 - (0.5 * Math.abs(side)) / room);
      if (coming && p.followers.length) p.tuckT = 1.6;
      // right in front already: let the other one go first, unless they are standing
      if (ahead < 0.85 && Math.abs(rx * uz - rz * ux) < 0.4) slow = Math.min(slow, q && Math.hypot(mx, mz) > 0.3 && j < i ? 0.25 : 0.6);
      if (q && coming && ahead < 2.4) this.greet(p, i, q, j);
    };
    const cx = Math.floor(p.x / 4), cz = Math.floor(p.z / 4);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const c = this.hash.get((cx + a + 8000) * 16000 + cz + b + 8000);
      if (c) for (const j of c) {
        const q = this.peds[j];
        if (q === p || q.edge < 0 || (p.gid >= 0 && q.gid === p.gid)) continue;
        meet(q.x, q.z, q.mx, q.mz, q.downT > 0 ? 1.1 : 0.72, q, j);
      }
    }
    if (this.me.r > 0) meet(this.me.x, this.me.z, this.me.mx, this.me.mz, this.me.r + 0.42, null, -1);
    push = THREE.MathUtils.clamp(push, -1.1, 1.1);
    // not into the road or a wall: the other side then, or wait
    if (Math.abs(push) > 0.05) {
      const free = (k: number) => { const x = p.x + ux * 0.7 + uz * k, z = p.z + uz * 0.7 - ux * k; return (p.crossing || !this.onTarmac(x, z)) && !this.collision.pointBlocked(x, 0.5, z); };
      if (!free(Math.sign(push) * 0.65)) { if (free(-Math.sign(push) * 0.65)) push = -push; else { push = 0; slow = Math.min(slow, 0.5); } }
    }
    p.dodge += (push - p.dodge) * Math.min(1, (push ? 6 : 2.2) * dt);
    // held up for a while: go round, whichever way
    p.heldT = slow < 0.5 ? p.heldT + dt : Math.max(0, p.heldT - dt);
    return p.heldT > 1.2 ? 0.8 : slow;
  }
  private now = 0;

  /** two people meet: once in a while they know each other */
  private greet(p: Ped, i: number, q: Ped, j: number) {
    const ok = (a: Ped) => a.metT <= 0 && a.gid < 0 && !a.kid && !a.actor && !a.post && !a.fare && !a.crossing && !a.way.length && a.runT <= 0 && a.fleeT <= 0 && a.downT <= 0 && !a.talk && a.busT <= 0 && a.chatT <= 0;
    if (!ok(p) || !ok(q)) return;
    p.metT = q.metT = 20;
    if (rand() > 0.12 || this.onTarmac(p.x, p.z) || this.onTarmac(q.x, q.z)) return;
    p.chat = j; q.chat = i;
    p.chatT = q.chatT = 8 + rand() * 16;
    p.metT = q.metT = 150;
  }

  /** something bad has happened: the nearest run, those further off stop and stare */
  alarm(x: number, z: number) {
    for (const p of this.peds) {
      if (p.edge < 0 || p.post || p.actor || p.waiter || p.fare || p.downT > 0 || p.runT > 0 || p.crossing || p.leader >= 0) continue;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d > 20) continue;
      p.chatT = p.idleT = p.busT = 0;
      if (d < 6.5) { if (this.reattach(p, x, z)) p.runT = 4 + rand() * 3; }
      else if (rand() < 0.7) { p.watchT = 3 + rand() * 5; p.wx = x; p.wz = z; }
    }
  }

  // ---------------------------------------------------------------- waiting for trains and buses

  /** places on platforms and at bus stands (set by main) */
  setSpots(l: Spot[]) { this.waits = l; }
  private waits: Spot[] = [];
  private waitT = 0;
  /** fill the places near the player, out of their sight */
  private seat(player: THREE.Vector3, jumped: boolean, share: number) {
    for (const s of this.waits) if (s.cool) s.cool = Math.max(0, s.cool - 0.5);
    for (const p of this.peds) if (p.waiter && p.spot && p.edge >= 0) {
      const d = Math.hypot(p.x - player.x, p.z - player.z);
      if (d > DESPAWN || (jumped && d > 120)) { p.spot.taken = false; p.spot = null; p.edge = -1; }
    }
    const idle = this.peds.filter((p) => p.waiter && p.edge < 0 && p.fare !== 2);
    this.waits.forEach((s, i) => {
      if (!idle.length || s.taken || s.cool || ((i * 7919) % 100) / 100 > share * 1.3) return;
      const d = Math.hypot(s.x - player.x, s.z - player.z);
      if (d > SPAWN_MAX || (!jumped && this.sight?.sees(s.x, s.z, 1, FAR))) return;
      const p = idle.pop()!;
      s.taken = true;
      Object.assign(p, { spot: s, x: s.x, z: s.z, heading: s.h, edge: 0, amp: 0, reach: 0, bend: 0, fall: 0, downT: 0, fare: 0, talk: false, runT: 0, fleeT: 0, crossing: false });
    });
  }
  private wait(p: Ped, i: number, dt: number, player: THREE.Vector3) {
    const s = p.spot!;
    p.amp = Math.max(0, p.amp - dt * 4);
    if (s.sit) { p.reach = 20; p.sy = s.y + 0.53 - HIP_Y * p.scale; p.heading = s.h; return; }
    p.sy = s.y;
    p.reach = p.talk ? Math.max(0, 0.22 * Math.sin(this.time * 2.3 + i)) : 0;
    this.face(p, p.talk ? Math.atan2(player.x - p.x, player.z - p.z) : s.h + 0.7 * Math.sin(this.time * 0.11 + i * 2.1) * Math.sin(this.time * 0.043 + i), 2.5 * dt);
  }
  /** a train has opened its doors: those waiting near one walk to it and get on */
  boardTrain(doors: { x: number; z: number }[]) {
    for (const p of this.peds) {
      if (!p.waiter || !p.spot || p.edge < 0 || p.fare || p.talk || rand() < 0.25) continue;
      let best = 9, to: { x: number; z: number } | null = null;
      for (const q of doors) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < best) { best = d; to = q; } }
      if (to) { p.fare = 4; p.fx = to.x; p.fz = to.z; p.reach = 0; p.sy = p.spot.y; }
    }
  }

  private face(p: Ped, h: number, k: number) {
    const dh = Math.atan2(Math.sin(h - p.heading), Math.cos(h - p.heading));
    p.heading += dh * Math.min(1, k);
  }

  // ---------------------------------------------------------------- health

  /** somebody (or somebody's index) has just been hurt too badly to get up */
  onHurt: ((p: Ped) => void) | null = null;
  /** force in m/s: a punch is 3, a car at 50 km/h 12 */
  private wound(p: Ped, force: number) {
    p.hp = Math.max(0, p.hp - (force < 3.5 ? 0.17 : Math.min(1, (force - 1.5) / 13)));
    p.barT = 6; p.calm = false;
    if (p.hp > 0 || p.hurt) return;
    p.hurt = true; p.hurtT = p.care = 0;
    this.onHurt?.(p);
  }
  private well(p: Ped) { steady(p); p.act = ''; p.hits = p.limpT = p.rise = p.downT = 0; p.hp = 1; p.hurt = p.calm = false; p.hurtT = p.care = p.barT = 0; }
  /** on their feet, and nothing wrong with them */
  fresh(p: Ped) { this.well(p); }
  /** looked after: they can get up again */
  revive(p: Ped) { p.hurt = false; p.hp = Math.max(p.hp, 0.75); p.downT = GET + 0.2; p.calm = true; p.barT = 5; p.limpT = 12; }
  /** people whose health is worth showing: just hit, or lying hurt */
  ailing(x: number, z: number, r: number): Ped[] { return this.peds.filter((p) => p.edge >= 0 && (p.barT > 0 || p.hurt) && Math.hypot(p.x - x, p.z - z) < r); }

  /** pushed along, but not into walls or water */
  private slide(p: Ped, dt: number) {
    const nx = p.x + p.vx * dt, nz = p.z + p.vz * dt;
    if (!this.collision.pointBlocked(nx, 0.5, nz) && this.dry(nx, nz)) { p.x = nx; p.z = nz; } else { p.vx *= -0.3; p.vz *= -0.3; }
    this.roundVehicles(p, dt);
    const f = Math.exp((p.yo > 0.05 ? -0.6 : -4.5) * dt);
    p.vx *= f; p.vz *= f;
  }
  /** knocked down: slide to a stop, lie there, get up. True once they are back on their feet */
  private lie(p: Ped, dt: number): boolean { this.slide(p, dt); return lying(p, dt, this.time); }

  /** back on their feet after a blow: hit back, beg, or get away */
  private react(p: Ped, player: THREE.Vector3) {
    const near = player.y < 2 && Math.hypot(p.x - player.x, p.z - player.z) < 18;
    if (near && !p.kid && p.hp > 0.3 && (p.kind === 'police' || p.act === 'fight' || p.mood < (p.fem ? 0.12 : 0.42))) { this.provoke(p); return; }
    p.act = '';
    if (near && !p.kid && p.mood > 0.78) { p.act = 'beg'; p.actT = 2.6 + rand() * 1.5; return; }
    this.leave(p, player);
  }
  /** off along the pavements, away from the player */
  private leave(p: Ped, player: THREE.Vector3) {
    p.act = ''; p.bend = p.reach = 0;
    if (this.reattach(p, player.x, player.z)) { p.runT = 6 + rand() * 4; return; }
    const ax = p.x - player.x, az = p.z - player.z, d = Math.hypot(ax, az) || 1;
    p.fx = (ax / d) * 4.2; p.fz = (az / d) * 4.2; p.fleeT = 2;
  }
  /** standing up to the player, or backing off with their hands up */
  private stand(p: Ped, dt: number, player: THREE.Vector3, playerR: number, threat: Threat | null) {
    const dx = player.x - p.x, dz = player.z - p.z, d = Math.hypot(dx, dz) || 1, ox = p.x, oz = p.z, gap = d - Math.max(0, playerR) - R;
    p.actT -= dt;
    const gone = player.y > 2 || d > 20 || (threat && Math.abs(threat.speed) > 5);
    if (gone) p.actT -= dt * 3;
    if (p.actT <= 0 || (p.act === 'fight' && p.hp < 0.28)) {
      const hurt = p.hp < 0.28 || p.act === 'beg';
      p.act = ''; p.bend = p.reach = 0; p.jab = 0;
      if (hurt) this.leave(p, player); else if (!this.reattach(p, player.x, player.z)) p.edge = -1;
      return;
    }
    this.face(p, Math.atan2(dx, dz), 9 * dt);
    if (p.act === 'beg') {
      p.reach = 60 + 0.98 * Math.min(1, (p.actT < 0.4 ? p.actT / 0.4 : 1)); p.bend = 0.12;
      const nx = p.x - (dx / d) * 0.9 * dt, nz = p.z - (dz / d) * 0.9 * dt;
      if (d < 4 && !this.collision.pointBlocked(nx, 0.5, nz) && this.dry(nx, nz)) { p.x = nx; p.z = nz; }
    } else {
      if (gap > 0.62) {
        const v = gap > 2.5 ? 3.9 : 1.9, nx = p.x + (dx / d) * v * dt, nz = p.z + (dz / d) * v * dt;
        if (this.dry(nx, nz)) { p.x = nx; p.z = nz; }
      } else if (p.jab <= 0) {
        // shuffling about, looking for an opening
        const w = Math.sin(this.time * 1.3 + p.mood * 40) * 0.5 * dt;
        p.x += (dz / d) * w; p.z -= (dx / d) * w;
        if ((p.jabT -= dt) <= 0) { p.jab = 0.001; p.jabL = !p.jabL; p.jabT = 0.75 + rand() * 1.1; }
      }
      if (p.jab > 0) {
        const was = p.jab;
        p.jab += dt / 0.46;
        if (was < 0.5 && p.jab >= 0.5 && gap < 0.95) this.onJab?.(p);
        if (p.jab >= 1) p.jab = 0;
      }
      p.reach = gap > 3.5 ? 0 : 40 + (p.jabL ? 1 : 0) + Math.min(0.99, p.jab);
      p.bend = gap > 3.5 ? 0.12 : 0.1 + 0.16 * Math.sin(Math.PI * p.jab);
    }
    this.collision.resolve(p, R, 0.2);
    this.roundVehicles(p, dt);
    const min = Math.max(0, playerR) + R + 0.18, ex = p.x - player.x, ez = p.z - player.z, l = Math.hypot(ex, ez);
    if (l < min && l > 1e-3) { p.x = player.x + (ex / l) * min; p.z = player.z + (ez / l) * min; }
    const v = Math.hypot(p.x - ox, p.z - oz) / Math.max(dt, 1e-3);
    p.amp += ((v > 0.15 ? Math.min(1.1, 0.35 + v * 0.22) : 0) - p.amp) * Math.min(1, 8 * dt);
    p.phase += dt * (v > 0.15 ? 2.4 + v * 2.6 : 0) * (p.act === 'beg' ? -1 : 1);
    p.lx = p.x; p.lz = p.z;
  }

  /** people on the road, as something for the traffic to brake for: where they'll be in a moment */
  crossers(out: Circle[] = []): Circle[] {
    for (const p of this.peds) {
      if (p.edge < 0 || p.fare === 2 || !(p.crossing || this.peds[p.leader]?.crossing)) continue;
      for (const k of [0.8, 1.6]) out.push({ x: p.x + Math.sin(p.heading) * k, z: p.z + Math.cos(p.heading) * k, r: R });
    }
    return out;
  }

  private shifts = new Map<number, number>();
  /** how much further out than usual the pavement runs here, because another road (a slip road, a wider
   * stretch) covers the usual line. Remembered per 2 m of street. */
  private shift(edge: number, side: number, s: number): number {
    const k = Math.max(0, Math.round(s / 2)), key = (edge * 2 + (side > 0 ? 1 : 0)) * 4096 + Math.min(4095, k);
    let out = this.shifts.get(key);
    if (out === undefined) {
      const e = this.graph.edges[edge], n = this.graph.nodes[e.a], u = Math.min(e.len, k * 2), base = Math.abs(this.kerbside(edge, side));
      out = 0;
      for (let d = 0; d <= 7; d += 0.5) {
        const off = side * (base + d), x = n.x + e.dx * u + e.dz * off, z = n.z + e.dz * u - e.dx * off;
        if (this.roadAt(x, z)) continue;
        if (!this.collision.pointBlocked(x, 0.5, z)) out = d;
        break;
      }
      this.shifts.set(key, out);
    }
    return out;
  }

  /** every vehicle about, set by main each frame */
  vehicles: Box[] = [];
  /** nobody walks through a vehicle: out of its nearest side, and along it to the nearer end */
  private roundVehicles(p: Ped, dt: number) {
    for (const b of this.vehicles) {
      const dx = p.x - b.x, dz = p.z - b.z, far = b.l + b.w + R;
      if (Math.abs(dx) > far || Math.abs(dz) > far) continue;
      const u = dx * b.hz - dz * b.hx, v = dx * b.hx + dz * b.hz, eu = b.w + R - Math.abs(u), ev = b.l + R - Math.abs(v);
      if (eu <= 0 || ev <= 0) continue;
      const su = u < 0 ? -1 : 1, sv = v < 0 ? -1 : 1, slip = p.downT <= 0 && p.amp > 0.15 ? 1.9 * dt : 0;
      const mu = eu < ev ? eu * su : slip * su, mv = eu < ev ? slip * sv : ev * sv;
      const x = p.x + b.hz * mu + b.hx * mv, z = p.z - b.hx * mu + b.hz * mv;
      if (this.collision.pointBlocked(x, 0.5, z)) continue;
      p.x = x; p.z = z;
    }
  }

  /** someone who has ended up on the road without crossing it: walk them to its nearer side */
  private offRoad(p: Ped, dt: number) {
    if (!this.onTarmac(p.x, p.z)) return;
    const g = this.graph;
    let best = 1e9, bx = 0, bz = 0;
    for (const id of g.edgesNear(p.x, p.z, 40)) {
      const o = g.edges[id], m = g.nodes[o.a];
      if (o.cls >= SERVICE) continue;
      const u = THREE.MathUtils.clamp((p.x - m.x) * o.dx + (p.z - m.z) * o.dz, 0, o.len);
      if (Math.hypot(p.x - m.x - o.dx * u, p.z - m.z - o.dz * u) >= o.w / 2 + 0.2) continue;
      // both kerbs of this road, unless that is another road again
      for (const sd of [1, -1]) {
        const h = sd * (o.w / 2 + 0.7), x = m.x + o.dx * u + o.dz * h, z = m.z + o.dz * u - o.dx * h, d = Math.hypot(x - p.x, z - p.z);
        if (d < best && !this.onTarmac(x, z) && !this.collision.pointBlocked(x, 0.5, z)) { best = d; bx = x; bz = z; }
      }
    }
    if (best > 20) return;
    const k = Math.min(1, (2.4 * dt) / Math.max(best, 1e-3));
    p.x += (bx - p.x) * k; p.z += (bz - p.z) * k;
  }

  private offset(p: Ped): number {
    const e = this.graph.edges[p.edge];
    if (e.cls === FOOTWAY) return p.side * 0.35;
    const base = e.w / 2 + (e.cls === SERVICE ? 0.6 : 0.9);
    const sh = this.shift(p.edge, p.side, p.s);
    return p.side * (Math.max(e.w / 2 + 0.25, base + (sh ? Math.max(0, p.lat) : p.lat)) + sh);
  }

  private target(p: Ped, out: { x: number; z: number }) {
    const e = this.graph.edges[p.edge];
    const n = this.graph.nodes[e.a];
    const off = this.offset(p);
    out.x = n.x + e.dx * p.s + e.dz * off;
    out.z = n.z + e.dz * p.s - e.dx * off;
    return out;
  }

  private spawn(p: Ped, around: THREE.Vector3, minD: number, maxD: number, hide = false) {
    const g = this.graph;
    const cand = g.edgesNear(around.x, around.z, maxD);
    const t = { x: 0, z: 0 };
    // out where there is hardly a pavement, not everybody has to crowd onto it
    let room = 0;
    for (const id of cand) if (g.live[id]) room += g.edges[id].len;
    if (room < this.peds.length * 8 && this.peds.indexOf(p) * 8 > room) { p.edge = -1; return; }
    for (let tries = 0; tries < 10 && cand.length; tries++) {
      const id = cand[Math.floor(rand() * cand.length)];
      const e = g.edges[id];
      if (e.len < 4 || !g.live[id]) continue;
      p.edge = id;
      p.s = rand() * e.len;
      p.side = rand() < 0.5 ? 1 : -1;
      p.lat = (rand() - 0.5) * 0.6;
      this.target(p, t);
      const d = Math.hypot(t.x - around.x, t.z - around.z);
      if (d < minD || d > maxD) continue;
      if (this.onRoad(id, p.side) || !this.dry(t.x, t.z) || this.roadAt(t.x, t.z) || this.collision.pointBlocked(t.x, 0.5, t.z)) continue;
      if (hide && this.sight?.sees(t.x, t.z, p.followers.length ? 1.6 : 0.8, FAR)) continue;
      this.well(p); for (const f of p.followers) this.well(this.peds[f]);
      p.x = p.lx = t.x; p.z = p.lz = t.z; p.mx = p.mz = p.dodge = p.chatT = p.watchT = p.busT = 0;
      this.forget(p);
      p.heading = Math.atan2(e.dx, e.dz);
      p.speed = (1.05 + rand() * 0.35) * p.speedMul;
      p.idleT = rand() < 0.15 ? 3 + rand() * 15 : 0;
      p.fleeT = 0;
      this.gather(p, around);
      return;
    }
    p.edge = -1;
  }

  /** put a leader's companions in place beside them (those not already off on their own nearby) */
  private gather(L: Ped, player: THREE.Vector3) {
    const t = { x: 0, z: 0 };
    for (const fi of L.followers) {
      const f = this.peds[fi];
      if (f.detached && f.edge >= 0 && Math.hypot(f.x - player.x, f.z - player.z) < 60) continue;
      this.slot(f, L, t);
      f.x = t.x; f.z = t.z; f.heading = L.heading; f.edge = L.edge; f.side = L.side;
      f.lx = f.x; f.lz = f.z; f.mx = f.mz = 0;
      f.detached = false; f.downT = 0; f.fall = 0; f.runT = 0; f.fleeT = 0; f.idleT = 0; f.bend = 0; f.reach = 0;
    }
  }

  /** where a companion walks: beside or a little ahead of the leader, turned with them */
  private slot(f: Ped, L: Ped, out: { x: number; z: number }) {
    const c = Math.cos(L.heading), sn = Math.sin(L.heading);
    if (L.tuckT > 0) {
      // somebody is coming the other way: one behind the other until they are past
      const back = 0.8 * (1 + L.followers.findIndex((k) => this.peds[k] === f));
      out.x = L.x - sn * back; out.z = L.z - c * back;
      return out;
    }
    out.x = L.x + c * f.ox + sn * f.oz;
    out.z = L.z - sn * f.ox + c * f.oz;
    if (this.collision.pointBlocked(out.x, 0.5, out.z) || (!L.crossing && !this.onTarmac(L.x, L.z) && this.onTarmac(out.x, out.z))) {
      // no room beside them (a wall, a pillar): fall in behind
      out.x = L.x - sn * (0.8 + Math.abs(f.ox) * 0.5);
      out.z = L.z - c * (0.8 + Math.abs(f.ox) * 0.5);
    }
    return out;
  }

  /** move a companion towards their place in the group; returns their speed, for the walk cycle */
  private follow(f: Ped, L: Ped, dt: number) {
    const t = this.slot(f, L, { x: 0, z: 0 });
    f.edge = L.edge; f.side = L.side; f.s = L.s;
    const ox = f.x, oz = f.z;
    const d = Math.hypot(t.x - f.x, t.z - f.z);
    if (d > 8) { f.x = t.x; f.z = t.z; }
    else {
      const k = 1 - Math.exp(-5 * dt);
      // no faster than a brisk catch-up walk
      const m = Math.min(d * k, 2.6 * dt);
      if (d > 1e-4) { f.x += ((t.x - f.x) / d) * m; f.z += ((t.z - f.z) / d) * m; }
    }
    const mx = f.x - ox, mz = f.z - oz, v = Math.hypot(mx, mz) / Math.max(dt, 1e-3);
    // standing about, they turn to each other
    let want = v > 0.3 ? Math.atan2(mx, mz) : L.idleT > 0 && d < 0.5 ? Math.atan2(L.x - f.x, L.z - f.z) : L.heading;
    let dh = want - f.heading;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    f.heading += dh * Math.min(1, 6 * dt);
    return v > 0.25 ? Math.min(v, 2.5) : 0;
  }

  /**
   * Put someone at (x,z), e.g. a driver the player pulled out of their vehicle, running away from
   * (fromX,fromZ). Reuses the person furthest from there. They join the nearest pavement afterwards.
   */
  dropAt(x: number, z: number, fromX: number, fromZ: number): Ped | null {
    let best: Ped | null = null, bd = -1;
    for (const p of this.peds) {
      if (p.downT > 0 || p.gid >= 0 || p.fare || p.kind === 'police') continue;
      // somebody who isn't out at the moment, or else the furthest away
      const d = p.edge < 0 ? 1e6 : Math.hypot(p.x - x, p.z - z);
      if (d > bd && (d === 1e6 || !this.sight?.sees(p.x, p.z, 0.8, FAR))) { bd = d; best = p; }
    }
    if (!best) return null;
    const p = best;
    this.well(p);
    p.x = p.lx = x; p.z = p.lz = z;
    p.heading = Math.atan2(x - fromX, z - fromZ);
    p.fleeT = 0; p.idleT = 0; p.downT = 0; p.fall = 0; p.bend = 0; p.reach = 0;
    if (!this.reattach(p, fromX, fromZ)) { p.edge = -1; return null; }
    p.runT = 7;
    return p;
  }
  /** they go for the player */
  provoke(p: Ped, secs = 16) {
    if (p.kid) return;
    p.runT = p.idleT = p.fleeT = p.watchT = p.chatT = 0;
    this.forget(p);
    if (p.leader >= 0) p.detached = true;
    p.act = 'fight'; p.actT = secs; p.jab = 0; p.jabT = 0.5 + rand() * 0.5;
  }
  /** shaken: holding their head, or looking at the damage, before they walk off */
  daze(p: Ped, x: number, z: number) { p.runT = 0; p.watchT = 9 + rand() * 8; p.wx = x; p.wz = z; p.limpT = 7; }

  /** put somebody at (x, z) who has just been knocked off a bike: they slide, lie there, get up and leave */
  throwAt(x: number, z: number, vx: number, vz: number, force: number): Ped | null {
    const p = this.dropAt(x, z, x - vx, z - vz);
    if (!p) return null;
    p.runT = 0; p.vx = vx; p.vz = vz;
    p.heading = Math.atan2(-vx, -vz);
    floor(p, p.heading + (rand() - 0.5) * 2, 1.5 + Math.min(4, force * 0.3), Math.min(3.6, force * 0.26));
    this.wound(p, force * 0.9);
    return p;
  }

  /**
   * Join the nearest pavement from wherever the person is now, heading away from (fromX,fromZ).
   * Used after being knocked down, dodging or fleeing, so they carry on from where they are
   * instead of being pulled back to the spot on the pavement they had before.
   */
  private reattach(p: Ped, fromX: number, fromZ: number): boolean {
    this.forget(p);
    const g = this.graph;
    let edge = -1, es = 0, ed = 1e9;
    for (const id of g.edgesNear(p.x, p.z, 45)) {
      const e = g.edges[id], n = g.nodes[e.a];
      const s = THREE.MathUtils.clamp((p.x - n.x) * e.dx + (p.z - n.z) * e.dz, 0, e.len);
      const d = Math.hypot(n.x + e.dx * s - p.x, n.z + e.dz * s - p.z);
      if (d < ed - 0.01) { ed = d; edge = id; es = s; }
    }
    if (edge < 0) return false;
    let e = g.edges[edge];
    // face away from the threat: take the same street the other way if this one leads towards it
    if (e.dx * (p.x - fromX) + e.dz * (p.z - fromZ) < 0) {
      const back = g.nodes[e.b].out.find((id) => g.edges[id].b === e.a);
      if (back !== undefined) { edge = back; es = g.edges[back].len - es; e = g.edges[back]; }
    }
    const n = g.nodes[e.a];
    p.edge = edge; p.s = es; p.lat = 0;
    p.side = ((p.x - n.x) * e.dz - (p.z - n.z) * e.dx) >= 0 ? 1 : -1;
    if (this.onRoad(edge, p.side) && !this.onRoad(edge, -p.side)) {
      // in the middle of a dual road: over to the pavement
      p.side = -p.side;
      const t = this.target(p, { x: 0, z: 0 });
      this.leg(p.way, p.x, p.z, t.x, t.z);
      p.then = { edge, side: p.side, s: es, cut: 0 };
    }
    return true;
  }

  // ---------------------------------------------------------------- taxi fares

  /**
   * Pick someone walking on their own 50-170 m from (x, z), preferably ahead along `heading`, on a
   * pavement beside a real road, to stand at the kerb and wave down the player's tuk-tuk.
   * Returns their index, or -1 if nobody suitable is around.
   */
  hail(x: number, z: number, heading: number): number {
    const hx = Math.sin(heading), hz = Math.cos(heading);
    let best = -1, bestScore = -Infinity;
    this.peds.forEach((p, i) => {
      if (p.edge < 0 || p.mesh !== 0 || p.gid >= 0 || p.downT > 0 || p.runT > 0 || p.fleeT > 0 || p.fare || p.way.length || p.kind === 'police') return;
      const cls = this.graph.edges[p.edge].cls;
      if (cls === FOOTWAY || cls === SERVICE) return;
      const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz);
      if (d < 50 || d > 170) return;
      const score = (dx * hx + dz * hz) / d + rand() * 0.6;
      if (score > bestScore) { bestScore = score; best = i; }
    });
    if (best >= 0) {
      const p = this.peds[best];
      this.forget(p);
      p.fare = 1; p.idleT = 0; p.amp = 0;
    }
    return best;
  }

  /** where a fare is, and whether they're still waiting (false once knocked down or gone) */
  fareAt(i: number) {
    const p = this.peds[i];
    return { x: p.x, z: p.z, waiting: p.fare === 1 && p.edge >= 0 && p.downT <= 0 };
  }

  /** the fare gets in: off the pavement, sitting in the tuk-tuk (placed by seatFare each frame) */
  boardFare(i: number) {
    const p = this.peds[i];
    p.fare = 2; p.edge = -1; p.amp = 0; p.bend = 0;
    p.reach = 20; // the shader's seated pose
  }

  /** put a riding fare's hips on a seat whose top is at (x, seatY, z), facing `heading`; tall people
   * sink into the cushion a little so their head stays under `ceiling` */
  seatFare(i: number, x: number, seatY: number, z: number, heading: number, ceiling = Infinity) {
    const p = this.peds[i];
    if (p.fare !== 2) return;
    p.x = x; p.z = z; p.heading = heading;
    // seated, the top of the head is about 0.84 above the hips (body model units)
    p.sy = Math.min(seatY + 0.07 - HIP_Y * p.scale, ceiling - (HIP_Y + 0.84) * p.scale);
  }

  /** the fare gets out at (x, z) and walks off, away from the tuk-tuk at (fromX, fromZ) */
  dropFare(i: number, x: number, z: number, fromX: number, fromZ: number) {
    const p = this.peds[i];
    p.fare = 0; p.reach = 0;
    p.x = x; p.z = z;
    p.heading = Math.atan2(x - fromX, z - fromZ);
    p.fleeT = 0; p.idleT = 0; p.downT = 0; p.runT = 0;
    if (!this.reattach(p, fromX, fromZ)) p.edge = -1;
  }

  // ---------------------------------------------------------------- bus passengers

  /** up to n people waiting at a bus stop; only those out of sight of the player are moved there */
  waitForBus(x: number, z: number, dx: number, dz: number, n: number): number[] {
    const out: number[] = [];
    for (let i = 0; i < this.peds.length && out.length < n; i++) {
      const p = this.peds[(i * 37 + 11) % this.peds.length];
      if (p.edge < 0 || p.mesh !== 0 || p.gid >= 0 || p.downT > 0 || p.fare || this.sight?.sees(p.x, p.z, 0.8, FAR)) continue;
      const k = out.length;
      // along the kerb, on the pavement to the left of the road
      p.x = x + dx * (k * 0.8 - 1.4) + dz * (2.6 + (k % 2) * 0.5); p.z = z + dz * (k * 0.8 - 1.4) - dx * (2.6 + (k % 2) * 0.5);
      if (this.collision.pointBlocked(p.x, 0.5, p.z)) { p.x -= dz * 1.1; p.z += dx * 1.1; }
      p.heading = Math.atan2(-dz, dx) + (rand() - 0.5) * 0.8;
      if (!this.reattach(p, x - dx, z - dz)) { p.edge = -1; continue; }
      p.fleeT = p.idleT = p.runT = p.amp = p.bend = p.reach = p.fall = 0;
      p.fare = 3;
      out.push(this.peds.indexOf(p));
    }
    return out;
  }
  /** walk to the door and get on */
  boardAt(i: number, x: number, z: number) { const p = this.peds[i]; if (p.fare === 3) { p.fare = 4; p.fx = x; p.fz = z; } }
  /** no bus after all */
  scatter(list: number[]) { for (const i of list) if (this.peds[i].fare === 3) this.peds[i].fare = 0; }
  /** somebody steps off at (x, z) and walks away */
  alight(x: number, z: number, fromX: number, fromZ: number) {
    this.dropAt(x, z, fromX, fromZ);
    const p = this.peds.find((q) => q.edge >= 0 && q.x === x && q.z === z && q.runT === 7);
    if (p) p.runT = 0;
  }
  private forBus(p: Ped, dt: number) {
    p.reach = 0; p.phase += dt * (p.fare === 4 ? 6 : 0);
    p.busT = 0;
    p.amp += ((p.fare === 4 ? 0.65 : 0) - p.amp) * Math.min(1, 8 * dt);
    if (p.fare !== 4) return;
    const dx = p.fx - p.x, dz = p.fz - p.z, d = Math.hypot(dx, dz);
    if (d < 0.35) { p.fare = 0; p.edge = -1; p.fx = p.fz = 0; if (p.spot) { p.spot.taken = false; p.spot.cool = 50 + rand() * 60; p.spot = null; } return; }
    p.heading = Math.atan2(dx, dz); p.x += (dx / d) * 1.9 * dt; p.z += (dz / d) * 1.9 * dt;
  }

  /** the fare is called off (the player gave up): they carry on walking */
  releaseFare(i: number) {
    const p = this.peds[i];
    if (p.fare === 2) { p.fare = 0; p.edge = -1; return; }
    p.fare = 0; p.reach = 0;
  }

  /** standing at the kerb facing the road, waving */
  private waitForRide(p: Ped, dt: number) {
    const e = this.graph.edges[p.edge];
    const face = Math.atan2(-e.dz * p.side, e.dx * p.side);
    let dh = face - p.heading;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    p.heading += dh * Math.min(1, 4 * dt);
    p.amp = Math.max(0, p.amp - dt * 4);
    p.phase += dt;
    // the shader waves at 6 rad/s; wrap so the float stays small
    p.reach = 10 + ((p.phase * 6) % (Math.PI * 2)) / 6;
  }

  // ---------------------------------------------------------------- conversations

  /** the grown-up in front of the player who could stop for a chat, or -1 */
  /** somebody still on their feet in front of him, to aim a blow at */
  closest(x: number, z: number, r: number, facing: number): { x: number; z: number } | null {
    let best: Ped | null = null, bs = r;
    for (const p of this.peds) {
      if (p.edge < 0 || p.downT > 0 || p.post || p.waiter || p.actor?.safe) continue;
      const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz);
      if (d < bs && dx * Math.sin(facing) + dz * Math.cos(facing) > d * 0.3) { bs = d; best = p; }
    }
    return best;
  }

  nearTalk(x: number, z: number, facing: number): number {
    let best = -1, bs = Infinity;
    this.peds.forEach((p, i) => {
      if (p.edge < 0 || (p.actor && !p.actor.chat) || p.mesh !== 0 || p.spot?.sit || p.downT > 0 || p.runT > 0 || p.fleeT > 0 || p.fare || p.crossing || (p.leader >= 0 && this.peds[p.leader].crossing)) return;
      const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz);
      if (d > (p.post ? 3 : 2.1)) return;
      const ahead = (dx * Math.sin(facing) + dz * Math.cos(facing)) / (d || 1);
      if (ahead < 0.1 && d > 0.9) return;
      const s = d - ahead - (p.post ? 5 : 0);
      if (s < bs) { bs = s; best = i; }
    });
    return best;
  }
  /** they stop and turn to the player, and so does whoever is with them */
  setTalk(i: number, on: boolean) {
    const p = this.peds[i];
    p.reach = 0;
    for (const q of p.gid < 0 ? [p] : this.peds) if (q.gid === p.gid) q.talk = on;
  }
  /** people who never move, as something solid */
  postCircles(out: Circle[]) { for (const p of this.peds) if (p.post) out.push({ x: p.x, z: p.z, r: R }); }

  /** collision circles for the player and the traffic */
  circles(out: Circle[] = []): Circle[] {
    for (const p of this.peds) if (p.edge >= 0) out.push({ x: p.x, z: p.z, r: R * p.scale, y: p.spot ? p.spot.y : 0 });
    return out;
  }

  /**
   * camera: people out of its view are not drawn (everyone is, without it).
   * player: where the player (or their tuk-tuk) is; threat: the player's moving tuk-tuk, if any.
   * density: 0..1 share of people out on the streets (fewer at night).
   */
  /**
   * Knock down everyone within radius of (x,z), shoved away from (fromX,fromZ). force is the shove in
   * m/s: a punch is about 3, a tuk-tuk at speed 8 or more. Returns how many were hit.
   */
  /** the kind of person last hit (police before anybody else) */
  struck: Kind | null = null;
  /** whoever the last hit put on the ground */
  floored: Ped | null = null;
  /** they were all going for him themselves */
  fair = false;
  /** how many are about */
  about(x: number, z: number, r: number) { let n = 0; for (const p of this.peds) if (p.edge >= 0 && !p.actor && Math.hypot(p.x - x, p.z - z) < r) n++; return n; }
  /** somebody has landed a punch on the player */
  onJab: ((p: Ped) => void) | null = null;
  /** the officers among those just hit */
  cops: Ped[] = [];
  /** fist: a punch. It takes three to put somebody down */
  hitAt(x: number, z: number, radius: number, fromX: number, fromZ: number, force: number, fist = false, heavy = false): number {
    let n = 0;
    this.struck = null; this.floored = null; this.fair = true; this.cops = [];
    for (const p of this.peds) {
      if (p.edge < 0 || p.downT > 0 || p.post || p.waiter || p.actor?.safe) continue;
      const dx = p.x - x, dz = p.z - z;
      if (dx * dx + dz * dz > (radius + R) * (radius + R)) continue;
      let ax = p.x - fromX, az = p.z - fromZ;
      const d = Math.hypot(ax, az) || 1;
      ax /= d; az /= d;
      p.fleeT = p.idleT = p.runT = p.watchT = p.chatT = p.busT = p.fare = 0;
      this.forget(p);
      if (p.leader >= 0) p.detached = true;
      if (p.act !== 'fight' && !(p.hitT < 6 && p.mood < 0.42)) this.fair = false;
      p.hits = p.hitT > 11 ? 1 : p.hits + 1; p.hitT = 0;
      if (fist && !heavy && p.hits < 3) {
        reel(p, ax, az, p.hits === 1, p.hits - 1);
        // turned by the blow
        p.heading += (p.hits === 1 ? 0.3 : -0.2) * (rand() < 0.5 ? 1 : -1);
        this.wound(p, force);
        if (p.hurt) { const was = p.heading; p.heading = Math.atan2(-ax, -az); floor(p, was, 2, 0); }
      } else {
        const was = p.heading;
        if (fist) force = heavy ? 3.6 : 2.2;
        p.vx = ax * force; p.vz = az * force;
        p.heading = Math.atan2(-ax, -az);
        floor(p, was, (fist ? 1.6 : 1 + Math.min(3.5, force * 0.3)) + rand() * 1.8, fist ? 0 : force > 6 ? Math.min(4.6, force * 0.3) : 0.8);
        this.wound(p, fist ? 3 : force);
        this.floored = p; p.hits = 0;
      }
      if (p.kind === 'police') this.cops.push(p);
      this.struck = this.struck === 'police' ? 'police' : p.kind;
      // whoever they were with scatters too
      if (p.gid >= 0) {
        for (const q of this.peds) {
          if (q === p || q.gid !== p.gid || q.edge < 0 || q.downT > 0) continue;
          if (q.leader >= 0) q.detached = true;
          // or one of them steps in
          if (fist && !q.kid && !q.fem && q.mood < 0.4 && !q.act) this.provoke(q);
          else if (!q.act && this.reattach(q, fromX, fromZ)) { q.runT = 5 + rand() * 3; q.idleT = 0; }
        }
      }
      n++;
    }
    if (n) this.alarm(x, z);
    return n;
  }

  update(dt: number, player: THREE.Vector3, playerR: number, threat: Threat | null, density = 1, solids: Circle[] = [], camera?: THREE.Camera, traffic?: Traffic) {
    if (player.y > 3) playerR = -1; // overhead: nobody has to step aside
    const g = this.graph;
    const active = Math.round(COUNT * density);
    setPeopleTime(this.time += dt);
    const me = this.me, moved = Math.hypot(player.x - me.x, player.z - me.z), jumped = moved > 60;
    me.mx = jumped || dt <= 0 ? 0 : (player.x - me.x) / dt; me.mz = jumped || dt <= 0 ? 0 : (player.z - me.z) / dt;
    me.x = player.x; me.z = player.z; me.r = playerR;
    let births = 0;
    if ((this.waitT -= dt) <= 0 || jumped) { this.waitT = 0.5; this.seat(player, jumped, density); }
    const t = { x: 0, z: 0 };

    this.hash.clear();
    this.peds.forEach((p, i) => {
      if (p.edge < 0) return;
      const k = (Math.floor(p.x / 4) + 8000) * 16000 + Math.floor(p.z / 4) + 8000;
      let c = this.hash.get(k);
      if (!c) this.hash.set(k, (c = []));
      c.push(i);
    });

    for (const p of this.peds) {
      p.hitT += dt;
      if (p.barT > 0) p.barT -= dt;
      if (p.hp < 1 && !p.hurt && p.downT <= 0) p.hp = Math.min(1, p.hp + dt * 0.006);
    }
    this.peds.forEach((p, i) => {
      // thin out at night by parking the higher indices
      // (companions go with their leader)
      if (p.fare === 2) return; // in the player's tuk-tuk
      if (p.fare === 1 && p.downT <= 0 && p.edge >= 0) { this.waitForRide(p, dt); return; }
      if (p.fare >= 3 && p.downT <= 0 && p.edge >= 0) { this.forBus(p, dt); return; }
      if (p.waiter) { if (p.edge >= 0 && p.spot) this.wait(p, i, dt, player); return; }
      this.now = i;
      p.metT -= dt; p.tuckT -= dt; p.busC -= dt;
      if (p.actor) {
        const a = p.actor;
        if (!a.on) { p.edge = -1; if (p.downT || p.hp < 1 || p.stunT) this.well(p); return; }
        p.edge = 0;
        if (p.downT > 0) { this.lie(p, dt); return; }
        if (p.stunT > 0) { this.slide(p, dt); reeling(p, dt); return; }
        const ox = p.x, oz = p.z, left = Math.hypot(a.tx - p.x, a.tz - p.z);
        if (left > 0.15) {
          this.step(p, a.tx, a.tz, a.speed, dt);
          this.collision.resolve(p, R, 0.2);
        } else this.face(p, a.watch || p.talk ? Math.atan2(player.x - p.x, player.z - p.z) : a.heading, 5 * dt);
        const v = Math.hypot(p.x - ox, p.z - oz) / Math.max(dt, 1e-3);
        p.amp += ((v > 0.1 ? Math.min(1.1, 0.35 + v * 0.22) : 0) - p.amp) * Math.min(1, 8 * dt);
        p.phase += dt * (v > 0.1 ? 2.4 + v * 2.6 : 0);
        p.bend = a.held ? 0.32 : 0;
        p.reach = a.beg ? 60.98 : a.held ? 0 : p.talk ? Math.max(0, 0.25 * Math.sin(this.time * 2.3 + i)) : 0;
        return;
      }
      if (p.post) {
        p.x = p.post.x; p.z = p.post.z; p.amp = 0; p.reach = 30;
        this.face(p, p.talk ? Math.atan2(player.x - p.x, player.z - p.z) : p.post.heading + 0.5 * Math.sin(this.time * 0.23), 3 * dt);
        return;
      }
      if (p.talk && p.downT <= 0 && p.edge >= 0) {
        this.face(p, Math.atan2(player.x - p.x, player.z - p.z), 6 * dt);
        p.amp = Math.max(0, p.amp - dt * 4);
        p.reach = Math.max(0, 0.22 * Math.sin(this.time * 2.3 + i));
        return;
      }
      p.talk = false;
      if (p.stunT > 0 && p.downT <= 0 && p.edge >= 0) { this.slide(p, dt); if (!reeling(p, dt)) this.react(p, player); return; }
      if (p.act && p.downT <= 0 && p.edge >= 0) { this.stand(p, dt, player, playerR, threat); return; }
      if (p.fare) p.fare = 0; // knocked down or gone: the fare is off
      const h = this.hour;
      const wanted = ((p.leader >= 0 ? p.leader : i) * 7919) % COUNT < active && (p.school ? h >= 6.5 && h < 17 : !p.kid || (h >= 6.5 && h < 21));
      if (!wanted && !(p.hurt && p.edge >= 0)) {
        // they leave once nobody is looking
        if (p.edge < 0 || !this.sight?.sees(p.x, p.z, p.followers.length ? 1.6 : 0.8, FAR)) { p.edge = -1; return; }
      }
      let moving = 0;
      if (p.leader >= 0 && !p.detached) {
        // walking with someone: keep to their side
        const L = this.peds[p.leader];
        if (L.edge < 0) { p.edge = -1; return; }
        moving = this.follow(p, L, dt);
      } else {
      if (p.edge < 0 || Math.hypot(p.x - player.x, p.z - player.z) > DESPAWN) {
        // a few a frame: looking for hidden places takes time
        if (!jumped && ++births > 4) { p.edge = -1; return; }
        this.spawn(p, player, jumped ? 5 : SPAWN_MIN, SPAWN_MAX, !jumped);
        if (p.edge < 0) return;
      }

      // knocked down: slide to a stop, lie there, get up and run from the player
      if (p.downT > 0) {
        this.lie(p, dt);
        if (p.hurt && p.hurtT > 150 && !this.sight?.sees(p.x, p.z, 0.9, FAR)) { p.edge = -1; this.well(p); return; }
        if (p.downT <= 0) {
          if (p.calm && this.reattach(p, p.x, p.z)) { p.calm = false; p.idleT = 5; return; }
          p.limpT = 9 + rand() * 6;
          this.react(p, player);
        }
        return;
      }

      // get out of the way of the player's tuk-tuk
      if (threat && Math.abs(threat.speed) > 1.5) {
        const hx = Math.sin(threat.heading) * Math.sign(threat.speed), hz = Math.cos(threat.heading) * Math.sign(threat.speed);
        const dx = p.x - threat.x, dz = p.z - threat.z;
        const ahead = dx * hx + dz * hz;
        const lat = dx * hz - dz * hx;
        if (ahead > -1 && ahead < 3 + Math.abs(threat.speed) * 0.7 && Math.abs(lat) < 2.2) {
          const sgn = lat >= 0 ? 1 : -1;
          p.fx = hz * sgn * 4.2 + hx * 1.2;
          p.fz = -hx * sgn * 4.2 + hz * 1.2;
          p.fleeT = 0.9;
          p.idleT = p.chatT = p.watchT = p.busT = 0;
        }
      }

      if (p.fleeT > 0) {
        p.fleeT -= dt;
        const nx = p.x + p.fx * dt, nz = p.z + p.fz * dt;
        if (!this.collision.pointBlocked(nx, 0.5, nz) && this.dry(nx, nz)) { p.x = nx; p.z = nz; }
        let dh = Math.atan2(p.fx, p.fz) - p.heading;
        dh = Math.atan2(Math.sin(dh), Math.cos(dh));
        p.heading += dh * Math.min(1, 10 * dt);
        moving = 4.2;
        // carry on from here when done, rather than being pulled back to the old spot
        if (p.fleeT <= 0) this.reattach(p, p.x - p.fx, p.z - p.fz);
      } else if (p.chatT > 0 && p.runT <= 0) {
        // talking to somebody they met: close enough, turned to them, taking turns
        const q = this.peds[p.chat], gap = q ? Math.hypot(q.x - p.x, q.z - p.z) : 99;
        p.chatT -= dt;
        if (!q || q.chat !== i || q.chatT <= 0 || q.edge < 0 || q.downT > 0 || gap > 4 || p.chatT <= 0) { p.chatT = 0; p.chat = -1; p.reach = 0; }
        else {
          this.face(p, Math.atan2(q.x - p.x, q.z - p.z), 5 * dt);
          if (gap > 1.15) { const k = 0.7 * dt / gap; p.x += (q.x - p.x) * k; p.z += (q.z - p.z) * k; moving = 0.7; }
          const mine = Math.floor(this.time / 3.4 + Math.min(i, p.chat)) % 2 === (i < p.chat ? 0 : 1);
          p.reach += ((mine && gap < 1.4 ? Math.max(0, 0.26 * Math.sin(this.time * 2.4 + i)) : 0) - p.reach) * Math.min(1, 6 * dt);
        }
      } else if (p.watchT > 0 && p.runT <= 0) {
        p.watchT -= dt;
        this.face(p, Math.atan2(p.wx - p.x, p.wz - p.z), 5 * dt);
      } else if (p.busT > 0 && p.runT <= 0) {
        // at a stop: watch the road, and get on the bus when it comes
        p.busT -= dt;
        const e = g.edges[p.edge];
        this.face(p, Math.atan2(-e.dz * p.side, e.dx * p.side) + 0.6 * Math.sin(this.time * 0.3 + i), 3 * dt);
        const door = traffic?.busDoor(p.x, p.z, 13);
        if (door) { p.fare = 4; p.fx = door.x; p.fz = door.z; }
      } else if (p.idleT > 0) {
        p.idleT -= dt;
        // stand facing the road, or whoever they are with
        const e = g.edges[p.edge], mate = p.followers.length ? this.peds[p.followers[0]] : null;
        const face = mate && !mate.detached ? Math.atan2(mate.x - p.x, mate.z - p.z) : Math.atan2(-e.dz * p.side, e.dx * p.side);
        let dh = face - p.heading;
        dh = Math.atan2(Math.sin(dh), Math.cos(dh));
        p.heading += dh * Math.min(1, 3 * dt);
      } else {
        // don't walk into the player
        const pdx = player.x - p.x, pdz = player.z - p.z;
        const hx = Math.sin(p.heading), hz = Math.cos(p.heading);
        const ahead = pdx * hx + pdz * hz;
        const blocked = ahead > 0 && ahead < playerR + 0.35 && Math.abs(pdx * hz - pdz * hx) < playerR + 0.15;
        const running = p.runT > 0;
        if (p.busC <= 0 && !running) {
          p.busC = 1;
          if (p.gid < 0 && !p.way.length && !p.kid && this.busStops.some((b) => Math.abs(b.x - p.x) < 3.5 && Math.abs(b.z - p.z) < 3.5)) { p.busC = 60; if (rand() < 0.45) p.busT = 25 + rand() * 50; }
        }
        if (running) p.runT -= dt;
        let sp = blocked && !running ? 0 : running ? 4.0 * Math.min(1, 0.4 + p.runT) : p.speed;
        if (p.limpT > 0) sp *= running ? 0.58 : 0.7;
        const ox = p.x, oz = p.z;
        // a vehicle driving past right in front: let it go by
        if (p.crossing && sp > 0 && traffic?.passing(p.x + hx * 0.8, p.z + hz * 0.8)) sp = 0;
        if (p.way.length && !running) {
          const w = p.way[0];
          if (w.gate && Math.hypot(w.x - p.x, w.z - p.z) < 0.35) {
            // at the kerb: look both ways, and go when it is clear (sooner or later they step out and make the cars stop)
            const far = p.way[1] ?? w;
            this.face(p, Math.atan2(far.x - p.x, far.z - p.z), 5 * dt);
            p.kerbT += dt; p.lookT -= dt;
            if (p.lookT <= 0) {
              p.lookT = 0.25 + rand() * 0.2;
              const len = Math.hypot(far.x - p.x, far.z - p.z), secs = len / (p.speed * 1.3);
              const green = w.light === undefined || !this.furniture || this.furniture.approachLight(w.light) === Light.Red;
              const mine = !threat || Math.abs(threat.speed) < 1 || Math.hypot(threat.x - p.x, threat.z - p.z) > 8 + Math.abs(threat.speed) * (secs + 1);
              // no gap in sight: walk on another way, or step out where there is no way back
              let back = false;
              if (p.kerbT > (w.light === undefined ? 22 : 45)) {
                this.target(p, t);
                back = [0.3, 0.6, 1].every((u) => !this.onTarmac(p.x + (t.x - p.x) * u, p.z + (t.z - p.z) * u));
              }
              if (back) { this.forget(p); p.whimT = 30; }
              else if ((p.kerbT > 35 && mine) || green && mine && (!traffic || traffic.clearToCross(p.x, p.z, far.x, far.z, secs, p.kerbT > 9 || w.light !== undefined))) {
                p.way.shift();
                p.kerbT = 0;
                p.crossing = true;
              }
            }
          } else {
            const left = this.step(p, w.x, w.z, w.road ? sp * 1.3 : sp, dt);
            if (left < 0.12 && !w.gate) {
              p.way.shift();
              if (w.road) p.crossing = false;
            }
          }
          if (!p.way.length && p.then) {
            const turned = p.then.edge !== p.edge;
            p.edge = p.then.edge; p.side = p.then.side; p.s = p.then.s; p.lat = 0; p.then = null; p.crossing = false;
            if (turned && rand() < 0.07) p.idleT = 3 + rand() * 12;
          }
        } else {
          let e = g.edges[p.edge];
          if (running) {
            if (p.way.length || p.then) this.forget(p);
            p.s += sp * dt;
            let guard = 0;
            while (p.s > g.edges[p.edge].len && guard++ < 6) {
              p.s -= g.edges[p.edge].len;
              // at a junction, take whichever way leads furthest from the player
              let bestE = -1, bestD = -1;
              for (let k = 0; k < 3; k++) {
                const c = g.next(p.edge, rand);
                if (c < 0 || (this.onRoad(c, p.side) && this.onRoad(c, -p.side))) continue;
                const nb = g.nodes[g.edges[c].b], dd = Math.hypot(nb.x - player.x, nb.z - player.z);
                if (dd > bestD) { bestD = dd; bestE = c; }
              }
              if (bestE < 0) { p.s = g.edges[p.edge].len; p.runT = 0; break; }
              p.edge = bestE;
              if (this.onRoad(bestE, p.side) && !this.onRoad(bestE, -p.side)) p.side = -p.side;
            }
            if (p.edge < 0) return;
          } else {
            // plan the corner once in good time; after turning back, not again until well under way
            p.planT -= dt;
            const plan = !p.then && p.s > e.len - 18 && (p.planT <= 0 || p.s >= e.len);
            if (plan) p.planT = 4;
            if (plan && !this.planCorner(p)) { p.s = Math.min(p.s, e.len); p.idleT = 4; if (!this.sight?.sees(p.x, p.z, 0.8, FAR)) p.edge = -1; return; }
            e = g.edges[p.edge];
            // the spot on the pavement they are heading for keeps just ahead of them
            this.target(p, t);
            if (!p.way.length && !p.then && this.onTarmac(t.x, t.z) && !this.onTarmac(p.x, p.z)) this.pathOverRoad(p);
            if (p.edge < 0) return;
            // (measured along the street: stepping aside for somebody doesn't hold them up)
            if (Math.abs((t.x - p.x) * e.dx + (t.z - p.z) * e.dz) < 0.9 && Math.hypot(t.x - p.x, t.z - p.z) < 2.6) p.s += sp * dt;
            // now and then, cross over: anywhere on a small street, at the lights on a big one
            p.whimT -= dt;
            if (p.whimT <= 0 && e.cls < SERVICE && p.s > 5 && p.s < (p.then?.cut ?? e.len) - 3) {
              const zebra = this.furniture?.crossingNear(p.x, p.z, e.dx, e.dz, 2.2);
              if (zebra !== undefined) { p.whimT = 60 + rand() * 120; this.crossOver(p, zebra); }
              else if (e.w <= EASY_ROAD) { p.whimT = 90 + rand() * 180; this.crossOver(p); }
            }
          }
          if (!p.way.length || running) {
            this.target(p, t);
            // squeeze towards the kerb when a building sits on the pavement
            if (this.collision.pointBlocked(t.x, 0.5, t.z)) p.lat = Math.max(-1.2, p.lat - dt * 3);
            else if (p.lat < 0) p.lat = Math.min(0, p.lat + dt * 0.3);
            if (sp > 0) this.step(p, t.x, t.z, sp * 1.5, dt);
          }
        }
        moving = Math.min(sp * 1.5, Math.hypot(p.x - ox, p.z - oz) / Math.max(dt, 1e-3));
      }

      }

      // nobody strolls along the carriageway: only crossing it, or running for it
      const lead = p.leader >= 0 && !p.detached ? this.peds[p.leader] : p;
      if (!lead.crossing && !lead.way[0]?.road && p.fleeT <= 0 && p.runT <= 0 && p.downT <= 0) this.offRoad(p, dt);

      const away = p.downT > 0 ? null : traffic?.stepBack(p.x, p.z);
      if (away) { p.x += away.x * 2.2 * dt; p.z += away.z * 2.2 * dt; }

      // personal space: push apart from neighbours and the player
      const cx = Math.floor(p.x / 4), cz = Math.floor(p.z / 4);
      for (let ix = -1; ix <= 1; ix++)
        for (let iz = -1; iz <= 1; iz++) {
          const c = this.hash.get((cx + ix + 8000) * 16000 + cz + iz + 8000);
          if (!c) continue;
          for (const j of c) {
            if (j <= i) continue;
            const o = this.peds[j];
            if (o.edge < 0) continue;
            const dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz), min = 0.62;
            if (d < min && d > 1e-4) {
              const push = (min - d) * 0.5;
              p.x -= (dx / d) * push; p.z -= (dz / d) * push;
              o.x += (dx / d) * push; o.z += (dz / d) * push;
            }
          }
        }
      const dx = p.x - player.x, dz = p.z - player.z, d = Math.hypot(dx, dz), min = playerR + R;
      if (d < min && d > 1e-4) { p.x = player.x + (dx / d) * min; p.z = player.z + (dz / d) * min; }
      // trains and other big things: step out of them
      for (const o of solids) {
        const ox = p.x - o.x, oz = p.z - o.z;
        if (Math.abs(ox) > o.r + R || Math.abs(oz) > o.r + R) continue;
        const od = Math.hypot(ox, oz), om = o.r + R;
        if (od < om && od > 1e-4) { p.x = o.x + (ox / od) * om; p.z = o.z + (oz / od) * om; }
      }

      if (d < 90) this.collision.trunks(p, R * 0.8);
      this.roundVehicles(p, dt);

      if (dt > 0) {
        const k = Math.min(1, 10 * dt);
        p.mx += ((p.x - p.lx) / dt - p.mx) * k; p.mz += ((p.z - p.lz) / dt - p.mz) * k;
      }
      p.lx = p.x; p.lz = p.z;

      // hurt: bent over it, a hand on the ribs
      if (p.limpT > 0) {
        p.limpT -= dt;
        const k = Math.min(1, p.limpT / 1.5);
        p.bend = 0.24 * k; p.reach = p.watchT > 0 ? 52 + 0.95 * k : 53 + 0.95 * k;
        if (p.limpT <= 0) p.bend = p.reach = 0;
      }

      // walk cycle
      const targetAmp = moving > 0.1 ? Math.min(1.1, 0.35 + moving * 0.22) : 0;
      p.amp += (targetAmp - p.amp) * Math.min(1, 8 * dt);
      p.phase += dt * (moving > 0.1 ? 2.4 + moving * 2.6 : 0);
    });

    // write instances: everyone who is out goes into the layer for their body and distance
    for (const ls of this.layers) for (const L of ls) { L.n = 0; L.dirty = false; }
    if (camera) {
      camera.updateMatrixWorld();
      this.frustum.setFromProjectionMatrix(this.m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    }
    for (let i = 0; i < this.peds.length; i++) {
      const p = this.peds[i];
      if (p.fare === 2 ? this.hideFare : p.edge < 0) continue;
      const d = Math.hypot(p.x - player.x, p.z - player.z);
      if (p.post && d > DESPAWN) continue;
      if (camera) {
        // room to spare for the camera moving before the frame is drawn, and close by for long shadows
        this.ball.center.set(p.x, 1, p.z);
        this.ball.radius = d < this.near ? 7 : 3;
        if (d > this.rear && !this.frustum.intersectsSphere(this.ball)) continue;
      }
      {
        this.q.setFromAxisAngle(this.up, p.heading);
        let y = p.fare === 2 || p.spot ? p.sy : PAVE_Y;
        if (p.downT > 0) {
          // tipped over backwards about the feet, and turned about their own length (see blows.ts)
          this.q.multiply(this.qf.setFromAxisAngle(this.xAxis, -p.fall * (Math.PI / 2 - 0.08)));
          if (p.roll) this.q.multiply(this.qf.setFromAxisAngle(this.up, p.roll));
          y += p.rise;
        }
        this.m4.compose(this.v.set(p.x, y, p.z), this.q, this.sc.set(p.scale * p.girth, p.scale, p.scale * p.girth));
      }
      const L = this.layers[p.mesh][d < this.closeUp ? 0 : d < this.near ? 1 : 2];
      const k = L.n++;
      if (L.occ[k] !== i) {
        L.occ[k] = i;
        const a = p.attrs;
        (L.opt.array as Float32Array).set(a.subarray(0, 4), k * 4);
        (L.colA.array as Float32Array).set(a.subarray(4, 8), k * 4);
        (L.colB.array as Float32Array).set(a.subarray(8, 12), k * 4);
        (L.acc.array as Float32Array)[k] = a[12];
        L.dirty = true;
      }
      L.mesh.setMatrixAt(k, this.m4);
      L.anim.setXYZW(k, p.phase, p.amp, p.bend, p.reach);
    }
    for (const ls of this.layers) for (const L of ls) {
      L.mesh.count = L.n;
      L.mesh.instanceMatrix.needsUpdate = true;
      L.anim.needsUpdate = true;
      if (L.dirty) { L.opt.needsUpdate = true; L.colA.needsUpdate = true; L.colB.needsUpdate = true; L.acc.needsUpdate = true; }
    }
  }
}

/** share of people out on the street by hour: busy by day, quiet in the evening, nearly empty from 1 to 5 am */
const CROWD: [number, number][] = [[0, 0.12], [1, 0.05], [5, 0.05], [6.5, 0.45], [8, 0.68], [19, 0.68], [21, 0.42], [23, 0.2], [24, 0.12]];
export function streetDensity(hour: number): number {
  for (let i = 1; i < CROWD.length; i++) {
    const [h0, d0] = CROWD[i - 1], [h1, d1] = CROWD[i];
    if (hour <= h1) return d0 + ((d1 - d0) * (hour - h0)) / (h1 - h0);
  }
  return CROWD[0][1];
}
