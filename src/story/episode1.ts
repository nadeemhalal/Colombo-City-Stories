import * as THREE from 'three';
import { read, store, type Wallet } from '../game/wallet';
import type { Actor, Pedestrians } from '../people/pedestrians';
import type { PlayerController } from '../player/controller';
import type { Collision } from '../world/collision';
import type { Circle } from '../traffic/traffic';
import { VEHICLE_TYPES } from '../traffic/models';
import { Vehicle } from '../player/vehicle';
import type { Line, Reply } from '../talk/talk';
import type { Phone } from '../ui/phone';

// Episode 1, "No Business". The men Midan's brother worked for want him to take over. Whatever the player
// answers, Midan never takes their money: he gets clear, calls the police, and brings them what they need.

export interface Stage {
  player: PlayerController; peds: Pedestrians; collision: Collision; phone: Phone; wallet: Wallet; camera: THREE.PerspectiveCamera; scene: THREE.Scene;
  /** on foot and able to act */
  free(): boolean;
  /** in a vehicle of any kind */
  aboard(): boolean;
  /** turn him, and the camera behind him, this way */
  look(heading: number): void;
  hasGoal(): boolean;
  lead(x: number, z: number, label: string): void;
  unlead(): void;
  say(who: Actor, name: string, line: Line, done?: () => void): void;
  /** black, with a few words, while `then` changes the scene */
  fade(words: string, then: () => void): void;
  /** put the clock to this hour and keep it there (null: let it run again) */
  hour(h: number | null): void;
  /** a way along the streets as x, z, x, z… */
  way(x: number, z: number, tx: number, tz: number): number[] | null;
  banner(text: string): void;
  sfx(kind: 'siren' | 'hit' | 'ding', volume?: number): void;
}

type Step = 'off' | 'go' | 'meet' | 'leave' | 'photo' | 'hold' | 'after';
export const STORY_KEY = 'seeColombo.story';
/** how far into the episode he was, for when the game is closed in the middle of it */
const POINT_KEY = 'seeColombo.episode';
type Point = '' | 'go' | 'leave' | 'photo';
const TITLE = 'Episode 1 · No Business';
/** the lane in Pettah: a spot on the road, the way it runs, and the pavement on its west side, by closed shutters */
const LANE = { x: 879, z: -262, h: 0.13 }, dx = Math.sin(LANE.h), dz = Math.cos(LANE.h);
const spot = (along: number, left: number) => ({ x: LANE.x + dx * along + dz * left, z: LANE.z + dz * along - dx * left });
const GANG = ['gamini', 'blade', 'kite'] as const, AWAY = 70, PLACE = { gamini: spot(0, -3.7), blade: spot(1.7, -3.5), kite: spot(-1.6, -3.6) }, TOUGH = 7;

export class Episode1 {
  step: Step = 'off';
  private hurt = 0;
  private eta = 0;
  private seen = false;
  private called = false;
  private cd = 0;
  private told = false;
  private escape = 0;
  private car: Vehicle | null = null;
  private lights: THREE.MeshBasicMaterial[] = [];
  private way: { p: number[]; cum: number[] } | null = null;
  private run = 0;
  private sirenT = 0;
  private busy = false;
  private quiet = 0;
  private point = (read(POINT_KEY) ?? '') as Point;
  private waiting = this.point !== '';

  constructor(private s: Stage) {}

  get done() { return Number(read(STORY_KEY) ?? 0) >= 1; }
  /** from the moment he meets them until it is over he can't travel off by the map or the way home; says so */
  stays() {
    if (this.step === 'off' || this.step === 'go') return false;
    this.s.wallet.toast('Not in the middle of this. To leave it, open Story on your phone and stop the episode.', 6);
    return true;
  }
  private actor(id: string) { return this.s.peds.cast.get(id)!; }
  private far(a: { x: number; z: number }) { return Math.hypot(a.x - this.s.player.pos.x, a.z - this.s.player.pos.z); }

  /** the game was closed in the middle of the episode: carry on from there. False when there is nothing to carry on */
  resume(): boolean {
    if (!this.waiting) return false;
    this.waiting = false;
    const at = this.point;
    if (at === 'go') { this.begin(); return true; }
    if (at !== 'leave' && at !== 'photo') { this.point = ''; store(POINT_KEY, ''); return false; }
    this.begin();
    this.busy = true;
    this.s.fade(at === 'photo' ? 'Pettah. The police are on their way.' : 'Pettah. He has just walked away from them.', () => {
      const p = spot(-52, 3.6);
      this.s.player.teleport(p.x, p.z);
      this.s.look(LANE.h);
      this.s.hour(18.25);
      this.gang(); this.busy = false;
      this.called = at === 'photo';
      if (this.called) { this.step = 'photo'; this.want(); } else this.step = 'leave';
    });
    return true;
  }
  private mark() {
    const at: Point = this.step === 'off' ? '' : this.step === 'go' || this.step === 'meet' ? 'go' : this.called || this.step === 'after' ? 'photo' : 'leave';
    if (at !== this.point) { this.point = at; store(POINT_KEY, at); }
  }

  // ---------------------------------------------------------------- the first call
  ring() {
    if (this.step !== 'off') return;
    const R = (text: string, to?: () => Line | null): Reply => ({ text, to });
    const come = (): Line => ({ say: 'Not on the phone. Pettah, the lane behind the Khan Clock Tower. Six o’clock. Come by yourself.', replies: [R('I’ll come and listen.', () => { this.begin(); return null; }), R('Leave my family alone.', () => ({ say: 'Your brother said that too. Once.', replies: [R('(Hang up)', () => { this.later(); return null; }), R('…Six o’clock. I’ll be there.', () => { this.begin(); return null; })] }))] });
    const why = (): Line => ({ say: 'Somebody he worked with. Ruwan left something unfinished. There is money in it, and by rights it is your family’s.', replies: [R('My brother was a clerk at the port.', () => ({ say: 'Is that what he told you?', replies: [R('What do you mean?', come), R('What do you want?', come)] })), R('What do you want?', come)] });
    this.s.phone.ring('unknown', () => ({ say: 'Midan Dias. Ruwan’s brother. They sent you home with nothing, I hear. I am sorry. For him also.', replies: [R('Who is this?', why), R('How did you know Ruwan?', why)] }), () => this.later());
  }
  private later() { this.s.phone.message('unknown', 'Think about it. We know where to find you.'); this.s.wallet.toast('When you are ready, start Episode 1 from Story on your phone.', 6); }

  begin() {
    this.stop();
    this.step = 'go';
    this.told = this.seen = this.called = false; this.hurt = 0;
    this.s.banner('Episode 1: No Business');
  }
  stop() {
    this.step = 'off'; this.busy = false;
    for (const a of this.s.peds.cast.values()) a.on = false;
    this.s.phone.wants = null;
    if (this.car) this.car.group.visible = false;
    this.way = null;
    this.s.hour(null);
    this.s.unlead();
  }
  private put(id: string, at: { x: number; z: number }, heading = 0, watch = true) {
    const a = this.actor(id);
    a.on = true; a.held = a.safe = false; a.watch = watch; a.heading = heading; a.tx = a.ped.x = at.x; a.tz = a.ped.z = at.z; a.speed = 1.4;
    a.ped.downT = a.ped.fall = 0; a.ped.heading = heading;
    return a;
  }
  private gang() { for (const id of GANG) this.put(id, PLACE[id], LANE.h + Math.PI / 2, id !== 'kite').safe = true; }

  // ---------------------------------------------------------------- the meeting
  private meet() {
    const R = (text: string, to?: () => Line | null): Reply => ({ text, to });
    const threat = (): Line => ({ say: 'Then you have until midnight to find a better answer. Go home, Midan. Walk slowly. And talk to nobody.', replies: [R('(Walk away)', () => { this.step = 'leave'; return null; })] });
    const money = (): Line => ({ say: 'Think about your mother. The house in Maradana, no? Blue door. She leaves a light on at night. Take the envelope.', replies: [R('Keep it. My answer is no.', threat), R('If you go near her, I’ll bury you.', () => ({ say: 'Listen to him, Blade. Ruwan talked the same way. The very same words.', replies: [R('What did you do to him?', threat), R('I don’t want your money.', threat)] }))] });
    const no = (): Line => ({ say: 'Everybody does business with me. Some of them just find out later.', replies: [R('Not me. Not my family.', money), R('We’re finished here.', money)] });
    const deal = (): Line => ({ say: 'Every week a sealed box goes from this lane to a warehouse by the harbour. You drive it. You don’t open it. One and a half lakhs a trip. One trip, and you can fly back to your wife. Nobody ever stops a tuk-tuk.', replies: [
      R('No. She wouldn’t want me back on that money.', no),
      R('What’s in the boxes?', () => ({ say: 'Ruwan asked that. It’s a bad habit in your family.', replies: [R('Then the answer is no.', no)] })),
      R('Ruwan did this for you?', () => ({ say: 'Two years. It paid your mother’s hospital bills. He never told you? He was ashamed, I think. Then he wanted to stop.', replies: [R('And then he drowned.', () => ({ say: 'The harbour is dark at night. People fall.', replies: [R('I won’t carry anything for you.', no)] })), R('So now you want me. No.', no)] })),
    ] });
    this.busy = true;
    this.s.say(this.actor('gamini'), 'Thel Gamini', { say: 'You have his eyes. The same way of looking for the door, too.', replies: [R('What happened to my brother?', () => ({ say: 'The sea happened to him. Very sad. But the work goes on, and I am one driver short.', replies: [R('What work?', deal)] })), R('Say what you want to say.', deal)] }, () => { this.busy = false; });
  }

  // ---------------------------------------------------------------- calling the police
  /** 119, or the inspector's own number. null: nobody picks up */
  police(): Line | null {
    const R = (text: string, to?: () => Line | null): Reply => ({ text, to });
    if (this.step === 'leave') {
      if (this.far(this.actor('gamini').ped) < 32) { this.s.wallet.toast('They can hear you from here. Get further away, then call.', 5); return null; }
      const task = (): Line => ({ say: 'I’m eight minutes away. Without faces, he walks out by breakfast. Can you get a photo of them? From a distance, without being seen. If they notice you, run. No heroes, Mr Dias.', replies: [R('I’ll get it.', () => { this.called = true; this.step = 'photo'; this.want(); return null; })] });
      const who = (): Line => ({ say: 'Thel Gamini. Six years I’ve wanted that man, and nobody in this city will stand up and say his name. Is he still there?', replies: [R('Yes. Three of them.', task), R('What about my mother?', () => ({ say: 'A car is going to her now. Two officers I trust. You have my word.', replies: [R('Thank you. They’re still here.', task)] }))] });
      const insp = (): Line => ({ say: 'Inspector Jayasuriya. Before anything else: did you take money from them? Anything at all?', replies: [R('No. Nothing.', () => ({ say: 'Good. The day you take it, you belong to them. Who did the talking?', replies: [R('An older man. Thel Gamini.', who)] }))] });
      return { say: '119, police emergency. What is happening?', replies: [R('Men in Pettah want me to move sealed boxes for them.', () => ({ say: 'Are you safe where you are?', replies: [R('For now. They threatened my mother.', () => ({ say: 'Stay on the line. I’m putting you through to an inspector.', replies: [R('(Wait)', insp)] }))] })), R('I think they killed my brother.', () => ({ say: 'Sir, stay on the line. I’m putting you through to an inspector.', replies: [R('(Wait)', insp)] }))] };
    }
    if (this.step === 'photo' || this.step === 'hold') return { say: this.step === 'photo' ? 'We’re on the way. Get me that photo if you can, and keep your distance.' : 'We’re nearly there. Keep moving! Don’t let them corner you!', replies: [R('Hurry.')] };
    if (this.step === 'go' || this.step === 'meet') return { say: '119, police emergency. What is happening?', replies: [R('Not yet. I’ll call you back.', () => ({ say: 'If you’re in danger, call at once. Don’t wait to be sure.', replies: [R('I will.')] }))] };
    return { say: '119, police emergency. What is happening?', replies: [R('Sorry, wrong number.', () => ({ say: 'No problem, sir. Please keep the line free.', replies: [R('(Hang up)')] })), R('There’s been an accident.', () => ({ say: 'Move away from the road if you can. We’ll pass it to the nearest station.', replies: [R('Thank you.')] }))] };
  }
  private want() { this.s.phone.wants = { to: 'dilani', label: 'Get Gamini and his men in the picture. Zoom in on them.', sent: () => { this.s.phone.after(2, () => { if (this.step !== 'photo') return; this.s.phone.message('dilani', 'That’s him. That’s all of them. We’re turning into Pettah now. Get away from there.'); this.spotted(false); }); } }; }

  /** is this picture any use? 'ok', or what is wrong with it */
  judge(): string {
    if (this.step !== 'photo' || !this.s.phone.wants) return '';
    if (this.s.phone.selfie) return 'That is a very good picture of you. Flip the camera.';
    const cam = this.s.camera, v = new THREE.Vector3();
    cam.updateMatrixWorld();
    const inView = GANG.filter((id) => {
      const p = this.actor(id).ped;
      v.set(p.x, 1.35, p.z);
      const n = cam.position.distanceTo(v), at = v.clone().project(cam);
      if (Math.abs(at.x) > 0.95 || Math.abs(at.y) > 0.95 || v.clone().applyMatrix4(cam.matrixWorldInverse).z > 0) return false;
      for (let d = 0.6; d < n - 0.6; d += 0.5) { const k = d / n; if (this.s.collision.pointBlocked(cam.position.x + (v.x - cam.position.x) * k, cam.position.y + (v.y - cam.position.y) * k, cam.position.z + (v.z - cam.position.z) * k)) return false; }
      return true;
    });
    if (!inView.length) return 'They aren’t in the picture.';
    if (!inView.includes('gamini')) return 'Gamini isn’t in it. He’s the one that matters.';
    // tall enough in the picture to tell who it is
    const size = 1.7 / (this.far(this.actor('gamini').ped) * 2 * Math.tan((cam.fov * Math.PI) / 360)) * cam.zoom;
    if (size < 0.17) return 'Too small to make out the faces. Zoom in, or go a little closer.';
    if (inView.length < 2) return 'Get at least one of his men in it too.';
    return 'ok';
  }

  /** they have seen him. The police are already coming. */
  private spotted(early: boolean) {
    this.step = 'hold';
    this.seen = early; this.hurt = 0; this.cd = 1.5;
    this.s.phone.wants = null;
    this.eta = early ? 45 : 34;
    for (const id of GANG) this.actor(id).safe = id === 'gamini';
    this.s.wallet.toast('Blade: “Hey! He’s got a phone out! Get him!”', 5);
    this.s.unlead();
    this.dispatch();
  }
  private dispatch() {
    if (!this.car) {
      this.car = new Vehicle(VEHICLE_TYPES.findIndex((v) => v.name === 'suv'), 0x1d3f7a);
      const bar = new THREE.Group();
      for (const [i, c] of [0x2f6bff, 0xff2a2a].entries()) {
        const m = new THREE.MeshBasicMaterial({ color: c, toneMapped: false }), b = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.13, 0.24), m);
        b.position.x = i ? -0.27 : 0.27; bar.add(b); this.lights.push(m);
      }
      // on the roof, wherever that is on this model
      const box = new THREE.Box3().setFromObject(this.car.group), at = box.getCenter(new THREE.Vector3());
      bar.position.set(0, box.max.y - this.car.group.position.y + 0.05, at.z - this.car.group.position.z - 0.2);
      this.car.group.add(bar);
      this.s.scene.add(this.car.group);
    }
    // from a few streets away, by road
    const end = spot(-9, 1.2);
    this.way = null;
    for (let r = 260; r > 90 && !this.way; r -= 30) for (let a = 0; a < 6.28 && !this.way; a += 0.8) {
      const w = this.s.way(LANE.x + Math.sin(a) * r, LANE.z + Math.cos(a) * r, end.x, end.z);
      if (!w || w.length < 8) continue;
      const p = w.slice(2), cum = [0]; // (the first point is wherever we asked from, not on the road)
      for (let i = 2; i < p.length; i += 2) cum.push(cum[cum.length - 1] + Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]));
      if (cum[cum.length - 1] > 120 && cum[cum.length - 1] < 480) this.way = { p, cum };
    }
    this.run = 0;
    this.car.group.visible = false;
  }
  private drive(dt: number) {
    const car = this.car!, w = this.way, end = spot(-9, 1.2);
    if (!w) { if (this.eta <= 0) { car.group.visible = true; car.place(end.x, end.z, LANE.h); return true; } return false; }
    const total = w.cum[w.cum.length - 1], need = total / 14;
    if (this.eta > need) return false;
    const left = total - this.run;
    this.run += Math.min(left, Math.max(2.5, Math.min(14, left * 0.9)) * dt);
    let i = 0;
    while (i < w.cum.length - 2 && w.cum[i + 1] < this.run) i++;
    const len = w.cum[i + 1] - w.cum[i] || 1, k = (this.run - w.cum[i]) / len, ax = w.p[i * 2], az = w.p[i * 2 + 1], ux = (w.p[i * 2 + 2] - ax) / len, uz = (w.p[i * 2 + 3] - az) / len;
    const last = i === w.cum.length - 2, off = last ? 0 : 1.5, h = Math.atan2(ux, uz);
    const x = ax + ux * len * k + uz * off, z = az + uz * len * k - ux * off;
    const first = !car.group.visible, turn = Math.atan2(Math.sin(h - car.heading), Math.cos(h - car.heading));
    // round the corners smoothly
    const m = first ? 1 : 1 - Math.exp(-5 * dt);
    car.group.visible = true;
    car.place(car.pos.x + (x - car.pos.x) * m, car.pos.z + (z - car.pos.z) * m, first ? h : car.heading + turn * m);
    return left < 1.2;
  }
  /** the police car, as something solid */
  circles(out: Circle[]) { if (this.car?.group.visible) this.car.circles(out); }
  /** the car they come in, as an outline */
  get carBox() { return this.car?.group.visible ? this.car.box : null; }

  private beaten() {
    this.busy = true;
    this.s.fade('They left you in the gutter. Gamini’s boys were laughing.\n\nTry again.', () => {
      const p = spot(-52, 3.6);
      this.s.player.teleport(p.x, p.z);
      this.s.look(LANE.h);
      if (this.car) this.car.group.visible = false;
      this.gang(); this.hurt = 0; this.busy = false;
      if (this.called) { this.step = 'photo'; this.want(); } else this.step = 'leave';
    });
  }

  private arrive() {
    this.step = 'after';
    const car = this.car!, hx = Math.sin(car.heading), hz = Math.cos(car.heading);
    const beside = (f: number, l: number) => ({ x: car.pos.x + hx * f + hz * l, z: car.pos.z + hz * f - hx * l });
    const o1 = this.put('officer1', beside(0.6, 1.7)), o2 = this.put('officer2', beside(0.6, -1.7)), d = this.put('dilani', beside(2.9, -1.3));
    for (const a of [o1, o2, d]) { a.safe = true; a.speed = 2.4; }
    ['blade', 'kite'].forEach((id, i) => {
      const a = this.actor(id), to = spot(-5.4 + i * 1.5, -3.7), by = spot(-5.4 + i * 1.5, -2.4), o = [o1, o2][i];
      // wherever the chase had taken them, they are brought back out of sight
      if (this.far(a.ped) > 45 || Math.hypot(a.ped.x - to.x, a.ped.z - to.z) > 22) { a.ped.x = to.x; a.ped.z = to.z; }
      a.held = a.safe = true; a.watch = false; a.speed = 2.6; a.heading = LANE.h - Math.PI / 2; a.tx = to.x; a.tz = to.z;
      o.watch = false; o.heading = LANE.h - Math.PI / 2; o.tx = by.x; o.tz = by.z;
    });
    // Gamini has done this before
    const g = this.actor('gamini'), out = spot(75, 1);
    g.safe = true; g.watch = false; g.speed = 5; g.tx = out.x; g.tz = out.z; this.escape = 9;
    this.s.wallet.toast('Police! Nobody move!', 4);
  }
  private report() {
    const R = (text: string, to?: () => Line | null): Reply => ({ text, to });
    const end = (): Line => ({ say: 'He’ll know by tonight who called us. Save my number. If anybody else says he is police, ring me first. Anybody. Do you understand?', replies: [R('I understand.', () => { this.finish(); return null; })] });
    const file = (): Line => ({ say: 'I went through the file. Drowned, it says. There is a page missing between two and four. I noticed it three months ago, and I was told not to notice.', replies: [R('Told by who?', end), R('Then we’ll find that page.', end)] });
    this.busy = true;
    this.s.say(this.actor('dilani'), 'Inspector Dilani', { say: `Two out of three. Gamini went over a wall the moment he heard us. ${this.seen ? 'No photo, but these two will do for a start.' : 'But your photo puts him here, and nobody has ever done that before.'} You did right, Mr Dias. Most people take the money.`, replies: [R('My brother took it.', () => ({ say: 'I know. Ruwan Dias. I’m sorry.', replies: [R('You know about Ruwan?', file)] })), R('He won’t forget this, will he?', () => ({ say: 'No. And I won’t lie to you about it. But you should know something about your brother.', replies: [R('Tell me.', file)] }))] }, () => { this.busy = false; });
  }
  private finish() {
    const first = !this.done;
    this.step = 'off';
    if (first) store(STORY_KEY, '1');
    this.s.hour(null);
    this.s.sfx('ding');
    this.s.banner('Episode 1 complete');
    if (first) this.s.wallet.earn(10000);
    if (first) this.s.phone.after(4, () => this.s.wallet.toast('Rs 10,000, the reward for information. Inspector Dilani is in your contacts.', 6));
    this.s.phone.after(9, () => this.s.phone.message('dilani', 'This is my own number. Use it. DJ'));
    this.s.phone.after(24, () => this.s.phone.message('unknown', 'So you called the police. Your brother called them too.'));
    this.quiet = 45;
  }

  // ---------------------------------------------------------------- what Enter does here
  prompt(): { text: string; go: () => void } | null {
    if (this.busy || !this.s.free()) return null;
    if (this.step === 'meet' && this.far(this.actor('gamini').ped) < 4.5) return { text: 'Talk to the men', go: () => this.meet() };
    if (this.step === 'after' && this.far(this.actor('dilani').ped) < 3.6) return { text: 'Talk to Inspector Dilani', go: () => this.report() };
    return null;
  }

  update(dt: number, t: number) {
    if (!this.waiting && !this.busy) this.mark();
    const { player, wallet } = this.s, at = Math.hypot(player.pos.x - LANE.x, player.pos.z - LANE.z), on = this.s.phone.open;
    if (this.car?.group.visible) {
      const k = Math.floor(t * 5) % 2;
      this.lights.forEach((m, i) => m.color.setHex(k === i ? [0x2f6bff, 0xff2a2a][i] : 0x14161c));
      if (this.step === 'hold' && (this.sirenT -= dt) <= 0) { this.sirenT = 1.1; this.s.sfx('siren', Math.max(0.12, 1 - this.far(this.car.pos) / 260)); }
    }
    if (this.quiet > 0 && this.step === 'off') {
      // once the player has gone, so has everyone else
      this.quiet -= dt;
      if (at > 90 || this.quiet <= 0 && at > 45) { this.quiet = 0; for (const a of this.s.peds.cast.values()) a.on = false; if (this.car) this.car.group.visible = false; }
      else this.quiet = Math.max(this.quiet, 0.1);
    }
    if (this.step === 'off' || this.busy) return;
    const lead = (label: string, near: number, x = LANE.x, z = LANE.z) => { if (at > near && !this.s.hasGoal()) this.s.lead(x, z, label); };
    switch (this.step) {
      case 'go':
        lead('The lane behind the Khan Clock Tower', 45);
        wallet.panel(TITLE, `Meet the caller in Pettah · ${Math.round(at)} m`);
        if (at < 40) {
          this.busy = true;
          this.s.fade('Six o’clock. Pettah.', () => { this.s.unlead(); this.s.hour(18.15); this.gang(); this.step = 'meet'; this.busy = false; });
        }
        break;
      case 'meet':
        wallet.panel(TITLE, this.s.aboard() ? 'Get out and walk over to them' : 'Three men are waiting. Hear what they want.');
        lead('The lane behind the Khan Clock Tower', 70);
        break;
      case 'leave': {
        const d = this.far(this.actor('gamini').ped);
        wallet.panel(TITLE, d < 32 ? 'Say nothing. Walk away from them.' : `Call the police now: ${on ? 'dial 119' : 'take out your phone and dial 119'}`);
        break;
      }
      case 'photo': {
        const d = this.far(this.actor('gamini').ped);
        lead('Back to the lane', 75);
        wallet.panel(TITLE, this.s.phone.wants ? (d > 45 ? 'Go back, but keep your distance' : `Photograph them with your phone’s camera · ${Math.round(d)} m away${d < 16 ? ', too close!' : ''}`) : 'Wait for the inspector');
        if (d < 10 && !this.s.aboard()) this.spotted(true);
        break;
      }
      case 'hold': {
        this.cd -= dt;
        // the police only come to where he can point them out: no waiting it out streets away, or in a vehicle
        const away = at > AWAY || this.s.aboard();
        if (away) {
          wallet.panel(TITLE, this.s.aboard() ? 'Get out. The police need you there on foot' : `Go back, or they will get away · ${Math.round(at)} m`, this.hurt / TOUGH);
          if (!this.s.aboard()) lead('Back to the lane', AWAY);
        } else {
          this.eta -= dt;
          if (this.drive(dt)) { this.arrive(); break; }
          wallet.panel(`Police in ${Math.max(1, Math.ceil(this.eta))} s`, `Run, or fight back${document.body.classList.contains('touch') ? '' : ' with F'}. Don’t let them corner you.`, this.hurt / TOUGH);
        }
        GANG.forEach((id, i) => {
          const a = this.actor(id), p = a.ped, d = this.far(p);
          a.watch = true;
          if (id === 'gamini' || d > 75) { a.tx = PLACE[id].x; a.tz = PLACE[id].z; a.speed = 3; return; } // he has people for that
          if (p.downT > 0) return;
          a.speed = 4.4 - i * 0.5;
          // up to arm's length, one from each side
          const k = Math.max(0, 1 - 0.85 / (d || 1));
          a.tx = p.x + (player.pos.x - p.x) * k; a.tz = p.z + (player.pos.z - p.z) * k;
          if (d < 1.25 && this.cd <= 0 && this.s.free()) { this.cd = 0.95; this.hurt++; p.reach = 1.5; this.s.sfx('hit'); if (this.hurt >= TOUGH) this.beaten(); }
        });
        break;
      }
      case 'after': {
        const g = this.actor('gamini');
        if (g.on && ((this.escape -= dt) <= 0 || Math.hypot(g.tx - g.ped.x, g.tz - g.ped.z) < 1)) g.on = false;
        const d = this.actor('dilani').ped;
        lead('Inspector Dilani', 30, d.x, d.z);
        wallet.panel(TITLE, 'Talk to Inspector Dilani');
        break;
      }
    }
    if (!this.told && this.step === 'leave' && this.far(this.actor('gamini').ped) > 32) { this.told = true; wallet.toast('Do it now, before you can talk yourself out of it. Call 119.', 6); }
  }
}

/** what people say when Midan rings them */
export function answers(id: string, ep: Episode1, done: boolean, tuk: () => string | null): Line | null {
  const R = (text: string, to?: () => Line | null): Reply => ({ text, to }), bye = [R('Bye.')];
  const one = (say: string, ...r: [string, string][]): Line => ({ say, replies: [...r.map(([a, b]) => R(a, () => ({ say: b, replies: bye }))), R('I have to go.')] });
  switch (id) {
    case 'police': return ep.police();
    case 'dilani': return ep.step === 'off' ? one('Jayasuriya. Is this line private?', ['Any news on Gamini?', 'He’s moving every night. Somebody tells him when we’re coming. I’m working out who.'], ['Is my mother safe?', 'I changed the officers this morning. I chose them myself.']) : ep.police();
    case 'amma': return done ? one('Midan? There’s a police car outside. They won’t tell me anything. What have you done?', ['The right thing, Amma.', 'That is what Ruwan said, the last time he rang me. Those words. Come home, putha.'], ['Stay inside tonight.', 'I’ve lost one son. I’m not hiding from the people who took him.'])
      : one('Putha? Did you eat?', ['Yes, Amma.', 'You’re lying, I can hear it. They hurt you, no? Come home and sit down for once.'], ['How is your heart?', 'Still going. The doctor talks about an operation. I told him my son has only just come home.'], ['Did Ruwan have enemies?', 'He had work. At the end he came home at two, three in the morning, and washed his hands for a long time.']);
    case 'grace': return done ? one('Midan? Your voice is different. What happened?', ['I told the police everything.', 'Good. God, I’m scared. But good. That’s the man I married.'], ['They offered me the ticket home.', 'And you said no. I know you did. I’d rather wait ten years.'])
      : one('Midan! Hold on, let me go outside. Okay. Talk to me.', ['I had five hundred rupees when I got here.', 'Then you’ve started with less than we did. We had a sofa. You’ll do it again.'], ['Did they tell you anything?', 'Only that it was final. The lawyer says nothing is final. It just costs money.']);
    case 'nilu': return { say: done ? 'I heard about Pettah. Everybody heard. Are you hurt?' : 'Garage. If it’s smoking, turn it off and walk away. Oh, it’s you.', replies: [R('I need a tuk-tuk.', () => ({ say: tuk() ?? 'Nothing close to you, sorry. Try the stand by the station.', replies: bye })), R('What did Ruwan leave with you?', () => ({ say: 'A key. He said I’d know when to give it to you. I don’t know, Midan. Is it now?', replies: [R('Soon. Keep it safe.')] })), R('Just checking in.')] };
    case 'farook': return one('Farook Traders, best price. Ah, Midan. Speak quietly.', ['Who is Thel Gamini?', 'A man who sold lamp oil when I was a boy. Now he sells silence. Do no business with him, son. None.'], ['Can you find something for me?', 'I can find anything. Whether you should have it, that’s a different shop.']);
    case 'selvam': return one('Hello? Hello! I am pressing the green one. Is it on?', ['It’s on, Captain.', 'Good. Your brother rang me that night. I was asleep. An old man sleeps, and look.'], ['What did you see at the harbour?', 'A boat with no lights. More than that I will tell a judge, not a telephone.']);
  }
  return null;
}
