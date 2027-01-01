import { Beacon } from '../game/wallet';
import * as THREE from 'three';
import { km, read, store } from '../game/wallet';
import type { Line, Reply } from '../talk/talk';

// The first morning, one small step at a time: his mother, the phone, the tuk-tuk, the first fare, and the
// first money for the hospital. After that the rest of the game is shown a piece at a time, as he plays.

const KEY = 'seeColombo.guide';
type Step = 'amma' | 'phone' | 'tuk' | 'fare' | 'pay' | 'done';
/** parts of the game that wait to be shown */
export type Part = 'phone' | 'map' | 'ride' | 'view' | 'fight' | 'garage' | 'fishing' | 'bus' | 'train' | 'race' | 'fly' | 'more';
const PARTS: Part[] = ['phone', 'map', 'ride', 'view', 'fight', 'garage', 'fishing', 'bus', 'train', 'race', 'fly', 'more'];

export interface Scene {
  dt: number; touch: boolean;
  x: number; y: number; z: number;
  /** nothing else is asking for attention: no phone, talk, menu, map or black screen */
  quiet: boolean;
  /** Episode 1 is being played */
  episode: boolean;
  home: boolean;
  earned: number;
  /** paid towards the operation */
  paid: number;
  /** Grace's message is still unread */
  unread: boolean;
  phoneOpen: boolean;
  amma: { x: number; y: number; z: number } | null;
  /** the front door at home */
  door: { x: number; y: number; z: number };
  tuk: { x: number; y: number; z: number } | null;
  driving: string; speed: number; fuel: number; condition: number; hp: number; wanted: boolean;
  swimming: boolean; flying: string; sailing: boolean;
  fare: '' | 'pickup' | 'ride';
}
interface Tip { id: string; title: string; keys: string; touch: string; opens?: Part[]; when(s: Scene, c: Coach): boolean }

/** what is new, in this order, one at a time. Money or time brings the next: nobody is kept waiting for good */
const NEWS: Tip[] = [
  { id: 'map', title: 'The map', keys: 'Press M. Click any place to be led there, or to go there at once.', touch: 'Tap the small map. Touch any place to be led there, or to go there at once.', opens: ['map'], when: (_, c) => c.free > 4 },
  { id: 'ride', title: 'Call a tuk-tuk', keys: 'On foot, press V and one comes to take you anywhere.', touch: 'On foot, tap Ride and one comes to take you anywhere.', opens: ['ride'], when: (_, c) => c.free > 75 },
  { id: 'fishing', title: 'New job: fishing', keys: 'Press K to see your jobs. You need a permit first, then sell what you catch.', touch: 'Tap ☰, then Jobs. You need a permit first, then sell what you catch.', opens: ['fishing', 'garage'], when: (s, c) => s.earned > 1400 || c.free > 200 },
  { id: 'view', title: 'Look around', keys: 'Y sees through his eyes. The mouse wheel moves the camera closer.', touch: 'View sees through his eyes. In a vehicle, Tilt steers by turning your phone.', opens: ['view', 'fight'], when: (_, c) => c.free > 320 },
  { id: 'bus', title: 'New job: bus driver', keys: 'Press K and pick a bus. Stop in the blue light at each stop.', touch: 'Tap ☰, then Jobs, and pick a bus. Stop in the blue light at each stop.', opens: ['bus'], when: (s, c) => s.earned > 3500 || c.free > 480 },
  { id: 'train', title: 'New job: train driver', keys: 'Press K. Board the front car when the train stops.', touch: 'Tap ☰, then Jobs. Board the front car when the train stops.', opens: ['train'], when: (s, c) => s.earned > 6000 || c.free > 720 },
  { id: 'race', title: 'The race track', keys: 'Look for the chequered flag on the map, in Port City.', touch: 'Look for the chequered flag on the map, in Port City.', opens: ['race'], when: (s, c) => s.earned > 8000 || c.free > 960 },
  { id: 'fly', title: 'The sky and the sea', keys: 'Helicopters, planes and boats are on the map too. Walk up to one and press Enter.', touch: 'Helicopters, planes and boats are on the map too. Walk up to one and tap the yellow button.', opens: ['fly', 'more'], when: (s, c) => s.earned > 10000 || c.free > 1200 },
  { id: 'estate', title: 'Land and houses', keys: 'Open Property on your phone to see what is for sale. What you buy is yours to keep, live in or let.', touch: 'Open Property on your phone to see what is for sale. What you buy is yours to keep, live in or let.', when: (s, c) => s.earned > 12000 || c.free > 1500 },
];
/** said the first time it matters */
const FIRSTS: Tip[] = [
  { id: 'swim', title: 'Swimming', keys: 'Hold C to dive and Space to come up. Watch your air.', touch: 'Hold Dive to go down and Up to come back. Watch your air.', when: (s) => s.swimming },
  { id: 'heli', title: 'Helicopter', keys: 'Space goes up, C goes down. W and S move, A and D turn.', touch: 'Up and Down lift and land. The stick moves and turns.', when: (s) => s.flying === 'heli' },
  { id: 'plane', title: 'Taking off', keys: 'Hold W to speed up along the runway, then Space to climb.', touch: 'Push the stick up to speed along the runway, then hold Up to climb.', when: (s) => !!s.flying && s.flying !== 'heli' },
  { id: 'boat', title: 'Boats', keys: 'W and S work the engine, A and D steer, Space stops.', touch: 'The stick steers and works the engine. Stop slows down.', when: (s) => s.sailing },
  { id: 'wanted', title: 'The police want you', keys: 'Get out of sight and stay away until they give up.', touch: 'Get out of sight and stay away until they give up.', when: (s) => s.wanted },
  { id: 'hurt', title: 'You are hurt', keys: 'The red bar is your health. It comes back with rest, or at a hospital.', touch: 'The red bar is your health. It comes back with rest, or at a hospital.', opens: ['fight'], when: (s) => s.hp < 0.7 },
  { id: 'fuel', title: 'Running low', keys: 'Press B and you will be led to the nearest pump.', touch: 'Tap Fuel and you will be led to the nearest pump.', opens: ['garage'], when: (s) => !!s.driving && s.fuel < 0.35 },
  { id: 'dents', title: 'It is badly damaged', keys: 'Press B at a filling station to have it repaired.', touch: 'Tap Fuel at a filling station to have it repaired.', opens: ['garage'], when: (s) => !!s.driving && s.condition < 0.5 },
];

/** at the end of Episode 1 the number of all he owns comes on the screen */
const WORTH: Tip = { id: 'worth', title: 'Your net worth', keys: 'The smaller number under your money is everything you own: cash, land, houses, businesses and vehicles. Open Property on your phone to make it grow.', touch: 'Everything you own, added together: cash, land, houses, businesses and vehicles. Open Property on your phone to make it grow.', when: () => true };
const WORTH_KEY = 'seeColombo.worth';

const $ = (id: string) => document.getElementById(id)!;

/** closer than this (m) the small marker shows */
const NEAR = 35;

export class Coach {
  readonly group = new THREE.Group();
  /** the small marker close by; from further off a column of light, like a fare's: a small one seen through the houses looks as if it hung on the nearest of them */
  private mark = new THREE.Group();
  private beam = new Beacon(0xffc928, 2.5);
  private at: { x: number; z: number } | null = null;
  /** seconds since the first morning was over */
  free = 0;
  step: Step = 'done';
  private seen: string[] = [];
  private open = new Set<Part>(PARTS);
  /** this player began with the guide */
  private began = false;
  private moved = 0;
  /** seconds he has driven in the first lesson, and looked for a passenger after it */
  private drove = 0;
  private looked = 0;
  /** the step whose words the player has tapped away */
  private quiet = '';
  private lastX = NaN; private lastZ = 0;
  private payT = 0;
  private payD = Infinity;
  private gap = 0;
  private up: { t: number } | null = null;
  /** seconds until the net worth is shown to him, once Episode 1 is over */
  private worthT = read(WORTH_KEY) === 'soon' ? 6 : -1;
  /** the net worth has still to be introduced */
  get worthWaits() { return this.worthT >= 0; }
  introduceWorth() { this.worthT = 11; store(WORTH_KEY, 'soon'); }
  private saveT = 0;
  private bob = 0;
  /** what the panel says now */
  private words: [string, string] = ['', ''];
  /** Amma has been spoken to: the messages may come */
  onAmma: () => void = () => {};
  /** the first morning is over */
  onDone: () => void = () => {};
  ding: () => void = () => {};

  constructor(fresh: boolean) {
    try {
      const o = JSON.parse(read(KEY) ?? 'null') as { step: Step; seen: string[]; open: Part[]; free: number } | null;
      if (o && Array.isArray(o.seen) && Array.isArray(o.open)) { this.began = true; this.step = o.step; this.seen = o.seen; this.open = new Set(o.open); this.free = Number(o.free) || 0; }
      else if (fresh) this.start();
    } catch { if (fresh) this.start(); }
    const m = new THREE.MeshBasicMaterial({ color: 0xffc928, toneMapped: false, fog: false, depthTest: false, transparent: true });
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.3, 14).rotateX(Math.PI), m), ball = new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 10), m);
    ball.position.y = 0.22;
    cone.renderOrder = ball.renderOrder = 20;
    this.mark.add(cone, ball);
    this.group.add(this.mark, this.beam.mesh);
    this.group.visible = false;
    this.show();
  }
  private start() { this.began = true; this.step = 'amma'; this.seen = []; this.open = new Set(); this.free = 0; }
  private save() { if (this.began) store(KEY, JSON.stringify({ step: this.step, seen: this.seen, open: [...this.open], free: Math.round(this.free) })); }
  /** what isn't open yet stays off the screen */
  private show() {
    document.body.classList.toggle('guided', this.began);
    for (const p of PARTS) document.body.classList.toggle(`no-${p}`, !this.open.has(p));
  }
  /** has this part of the game been shown yet? */
  has(p: Part) { return this.open.has(p); }
  private unlock(...p: Part[]) { for (const q of p) this.open.add(q); this.show(); }
  /** the first morning is still being played */
  get early() { return this.step !== 'done'; }
  /** no new passengers while he is to take the first money home */
  get holdFares() { return this.step === 'pay'; }
  /** the first trip is a short one */
  get shortFare() { return this.step === 'fare'; }

  /** no more guiding: everything is there at once */
  skip() {
    if (!this.began) return;
    const was = this.early, waiting = this.step === 'amma';
    this.step = 'done';
    this.seen = [...NEWS, ...FIRSTS].map((t) => t.id);
    this.unlock(...PARTS);
    this.hide(); this.save();
    if (waiting) this.onAmma();
    if (was) this.onDone();
  }
  /** there is still something to be shown */
  get active() { return this.began && (this.early || NEWS.some((n) => !this.seen.includes(n.id))); }

  private to(step: Step) {
    if (this.step === step) return;
    this.step = step;
    this.ding();
    if (step === 'phone') { this.unlock('phone'); this.onAmma(); }
    if (step === 'tuk') this.unlock('phone');
    if (step === 'done') { this.free = 0; this.gap = 2; this.onDone(); }
    this.save();
  }
  /** he has finished talking to his mother */
  metAmma() { if (this.step === 'amma') this.to('phone'); }
  /** the first thing she says */
  morning(): Line {
    const R = (text: string, to?: () => Line | null): Reply => ({ text, to });
    const go = (): Line => ({ say: 'Then answer her, putha. And eat something before you go out.', replies: [R('I will, Amma.')] });
    const phone = (): Line => ({ say: 'They took it. Nilu left you an old one, and it has been buzzing all morning. Somebody is worried about you.', replies: [R('Grace.', go)] });
    return { say: 'You’re awake! Nilu brought you home last night. You couldn’t even stand up.', replies: [
      R('Where is my phone?', phone),
      R('How is your heart, Amma?', () => ({ say: 'The hospital wants forty thousand rupees to open me up. Don’t look at me like that. We’ll manage.', replies: [R('I’ll earn it. Where is my phone?', phone)] })),
    ] };
  }

  /** the one thing to do next, for the pause screen and the phone */
  next(s: { needs: { title: string; paid: number; cost: number }[]; episode: string }): string {
    const early: Partial<Record<Step, string>> = { amma: 'Talk to Amma.', phone: 'Read Grace’s message on your phone.', tuk: 'Take Nilu’s red tuk-tuk, outside the house.', fare: 'Drive your first passenger.', pay: 'Take some money home to Amma.' };
    if (early[this.step]) return early[this.step]!;
    if (s.episode) return s.episode;
    const n = s.needs.find((q) => q.paid < q.cost);
    return n ? `${n.title}: Rs ${n.paid.toLocaleString()} of Rs ${n.cost.toLocaleString()} paid.` : 'Go anywhere. The city is yours.';
  }

  private pin(at: { x: number; y: number; z: number } | null, s: Scene, h: number) {
    const g = this.mark, d = at ? Math.hypot(at.x - s.x, at.z - s.z) : 0;
    this.group.visible = !!at; this.at = at;
    if (!at) return;
    g.visible = s.home || d < NEAR;
    if (g.visible) this.beam.hide(); else { this.beam.put(at.x, at.z); this.beam.update(s.x, s.z); }
    // the same size to the eye once it is some way off
    const k = Math.max(1, d / 9);
    g.scale.setScalar(k);
    g.position.set(at.x, at.y + h + 0.2 * k + Math.sin(this.bob * 3) * 0.06 * k, at.z);
    g.rotation.y = this.bob * 1.5;
  }
  /** a tap on the panel: these words stay away until the next step. False when they aren't the guide's */
  hush(title: string) { if (!title || title !== this.words[0]) return false; this.quiet = title; return true; }
  /** the card with something new is put away */
  hushTip() { if (this.up) { this.up = null; this.gap = 35; } $('tip').classList.remove('show'); }
  /** for the small map */
  get marker() { return this.group.visible && this.at ? [{ x: this.at.x, z: this.at.z, color: '#ffc928' }] : []; }
  /** where the blue line on the maps leads, while it is too far to see the marker */
  get far() { return this.group.visible && this.beam.mesh.visible ? this.at : null; }

  private hide() { this.up = null; this.group.visible = false; $('tip').classList.remove('show'); }
  private tip(t: Tip, s: Scene) {
    this.seen.push(t.id);
    this.unlock(...(t.opens ?? []));
    $('tip').dataset.tip = t.id;
    $('tip-title').textContent = t.title;
    $('tip-text').textContent = s.touch ? t.touch : t.keys;
    this.up = { t: 11 };
    this.ding(); this.save();
  }

  /** once a frame while he plays. What it returns goes in the panel at the top */
  update(s: Scene): [string, string] | null {
    const { dt } = s;
    if (this.worthWaits && s.quiet && !s.episode && !this.up && (this.worthT -= dt) < 0) { store(WORTH_KEY, 'shown'); this.tip(WORTH, s); }
    if (!this.began) { this.card(s); return null; }
    this.bob += dt;
    if (isFinite(this.lastX)) this.moved += Math.min(1, Math.hypot(s.x - this.lastX, s.z - this.lastZ));
    this.lastX = s.x; this.lastZ = s.z;
    if ((this.saveT += dt) > 15) { this.saveT = 0; this.save(); }

    const words = s.episode ? null : this.lesson(s);
    if (!words) this.group.visible = false;

    // the card: it waits while something else has the screen
    this.card(s);
    if (!this.early) {
      this.free += dt;
      if (this.gap > 0) this.gap -= dt;
    }
    if (!this.up && s.quiet && !this.worthWaits) {
      const first = FIRSTS.find((t) => !this.seen.includes(t.id) && t.when(s, this));
      if (first) this.tip(first, s);
      else if (!this.early && !s.episode && this.gap <= 0 && !s.fare && s.speed < 3 && !s.flying && !s.sailing) {
        const n = NEWS.find((t) => !this.seen.includes(t.id));
        if (n?.when(s, this)) this.tip(n, s);
      }
    }
    if (!words) this.words[0] = '';
    return words && words[0] !== this.quiet ? words : null;
  }

  private card(s: Scene) {
    if (this.up && s.quiet && (this.up.t -= s.dt) <= 0) { this.up = null; this.gap = 35; }
    $('tip').classList.toggle('show', !!this.up && s.quiet);
  }

  private lesson(s: Scene): [string, string] | null {
    const say = (a: string, b: string) => { this.words[0] = a; this.words[1] = b; return this.words; };
    const far = (p: { x: number; z: number } | null) => (p ? Math.hypot(p.x - s.x, p.z - s.z) : 0);
    // whoever goes ahead by himself is not sent back
    if (s.paid > 0 && this.early) { this.unlock('phone'); if (this.step === 'amma') this.onAmma(); this.to('done'); return null; }
    if (s.earned > 0 && (this.step === 'phone' || this.step === 'tuk' || this.step === 'fare')) this.to('pay');
    if (s.driving === 'tuktuk' && (this.step === 'amma' || this.step === 'phone' || this.step === 'tuk')) { if (this.step === 'amma') { this.unlock('phone'); this.onAmma(); } this.to('fare'); }
    switch (this.step) {
      case 'amma':
        this.pin(s.amma, s, 1.75);
        if (this.moved < 1.2) return say('Say good morning to Amma', s.touch ? 'Left thumb: walk · Drag the right side: look' : 'W A S D: walk · Mouse: look');
        return say('Say good morning to Amma', far(s.amma) > 60 ? `She is at home · ${km(far(s.amma))}` : far(s.amma) > 3 ? 'Walk to the yellow marker' : s.touch ? 'Tap the yellow button to talk' : 'Press Enter to talk');
      case 'phone':
        this.group.visible = false;
        if (!s.unread && !s.phoneOpen) { this.to('tuk'); return null; }
        if (!s.unread) return say('Now put the phone away', s.touch ? 'Tap Close' : 'Press P');
        return say('Grace has written to you', s.phoneOpen ? 'Open Messages, then Grace' : s.touch ? 'Tap 📱 at the top right' : 'Press P to take out your phone');
      case 'tuk': {
        this.pin(s.tuk, s, 2.05);
        const d = far(s.tuk);
        return say('Nilu left you a red tuk-tuk', d > 3 ? (s.home ? 'Go out of the front door' : d < 10 ? 'It is right here. Walk up to it' : `Follow the yellow marker · ${km(d)}`) : s.touch ? 'Tap the yellow button to get in' : 'Press Enter to get in');
      }
      case 'fare':
        if (s.driving !== 'tuktuk') { this.pin(s.tuk, s, 2.05); return say('Get back in the tuk-tuk', far(s.tuk) > 10 ? `Follow the yellow marker · ${km(far(s.tuk))}` : s.touch ? 'Tap the yellow button to get in' : 'Press Enter to get in'); }
        this.group.visible = false;
        // the taxi job has the panel; until somebody waves, this is how to drive. Once he can, it goes away
        if (s.fare) return null;
        if (s.speed > 2) this.drove += s.dt;
        if (this.drove < 6) return say('Drive', s.touch ? 'Left thumb: up to go, sideways to steer · Brake stops' : 'W: go · A and D: steer · Space: stop');
        if ((this.looked += s.dt) % 90 < 9) return say('Find a passenger', 'Drive along the streets until somebody waves');
        return null;
      case 'pay':
        // he may do something else with it: after four minutes without coming any nearer to home he is left alone
        if (s.home || far(s.door) < this.payD - 5) { this.payT = 0; this.payD = far(s.door); }
        if ((this.payT += s.dt) > 240) { this.to('done'); return null; }
        // (at the height of his chest, in the open doorway of the veranda and not on its roof)
        this.pin(s.home ? s.amma : s.door, s, s.home ? 1.75 : 1.2);
        return say('Your first money!', !s.home ? `Take some home to Amma. Follow the blue line on the map · ${km(far(s.door))}` : far(s.amma) > 3 ? 'Give some to Amma, at the yellow marker' : s.touch ? 'Tap the yellow button to talk to Amma' : 'Press Enter to talk to Amma');
    }
    return null;
  }
}
