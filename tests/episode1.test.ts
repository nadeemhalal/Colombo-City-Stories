import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { Episode1, STORY_KEY, type Stage } from '../src/story/episode1';
import { Wallet } from '../src/game/wallet';
import type { Actor } from '../src/people/pedestrians';
import type { Line } from '../src/talk/talk';
import { talk, text } from './helpers';

/** the lane in Pettah */
const LANE = { x: 879, z: -262 };

function setup() {
  const wallet = new Wallet(), pos = { x: 0, z: 0 }, cast = new Map<string, Actor>(), banner = vi.fn();
  for (const id of ['gamini', 'blade', 'kite', 'dilani', 'officer1', 'officer2']) cast.set(id, { id, on: false, tx: 0, tz: 0, heading: 0, speed: 0, watch: false, safe: false, held: false, ped: { x: 0, z: 0, heading: 0, downT: 0, fall: 0, reach: 0 } } as unknown as Actor);
  const camera = new THREE.PerspectiveCamera(20, 16 / 9, 0.1, 1000);
  const phone = { open: false, selfie: false, wants: null as null | { sent: () => void }, ring: vi.fn(), message: vi.fn(), after: (_: number, go: () => void) => go() };
  const spoken: string[] = [];
  let answer = 0;
  const g = { aboard: false };
  const stage = {
    player: { pos, teleport: (x: number, z: number) => { pos.x = x; pos.z = z; } }, peds: { cast }, collision: { pointBlocked: () => false }, phone, wallet, camera, scene: new THREE.Scene(),
    free: () => !g.aboard, aboard: () => g.aboard, look: () => {}, hasGoal: () => false, lead: () => {}, unlead: () => {},
    say: (_: Actor, __: string, line: Line, done?: () => void) => { spoken.push(...talk(line, answer)); done?.(); },
    fade: (_: string, then: () => void) => then(), hour: () => {}, way: () => null, banner, sfx: () => {},
  } as unknown as Stage;
  const ep = new Episode1(stage);
  let t = 0;
  const run = (secs: number) => { for (let i = 0; i < secs * 20; i++) ep.update(0.05, (t += 0.05)); };
  const go = (x: number, z: number) => { pos.x = x; pos.z = z; run(0.1); };
  const near = (id: string, off = 1) => { const p = cast.get(id)!.ped; go(p.x + off, p.z); };
  return { g, ep, wallet, pos, cast, camera, phone, banner, spoken, run, go, near, reply: (n: number) => { answer = n; } };
}
type Game = ReturnType<typeof setup>;

const meeting = (g: Game, n = 0) => { g.reply(n); g.ep.begin(); g.go(LANE.x, LANE.z + 30); g.near('gamini'); const p = g.ep.prompt(); expect(p?.text).toBe('Talk to the men'); p!.go(); expect(g.ep.step).toBe('leave'); };
const callPolice = (g: Game) => { g.go(LANE.x, LANE.z + 60); talk(g.ep.police()); expect(g.ep.step).toBe('photo'); };
/** where the men can be photographed from, with the camera on them */
const aim = (g: Game) => { const p = g.cast.get('gamini')!.ped; g.go(p.x + 4, p.z + 24); g.camera.position.set(g.pos.x, 1.6, g.pos.z); g.camera.lookAt(p.x, 1.35, p.z); };
const photo = (g: Game) => { aim(g); expect(g.ep.judge()).toBe('ok'); g.phone.wants!.sent(); expect(g.ep.step).toBe('hold'); };
/** keeps out of reach of the men, near the lane, until the police are there */
const holdOut = (g: Game) => { g.go(LANE.x, LANE.z + 60); g.run(50); expect(g.ep.step).toBe('after'); };
const report = (g: Game) => { g.near('dilani'); const p = g.ep.prompt(); expect(p?.text).toBe('Talk to Inspector Dilani'); p!.go(); };

describe('from the first call to the end', () => {
  it.each([[0, 'the first'], [9, 'the last']])('can be finished with %s · %s answer to everything', (n) => {
    const g = setup(); meeting(g, n); callPolice(g); photo(g); holdOut(g); report(g);
    expect(g.ep.step).toBe('off'); expect(g.ep.done).toBe(true);
    expect(g.banner).toHaveBeenLastCalledWith('Episode 1 complete');
    expect(g.wallet.money).toBe(10500);
    expect(g.spoken.join(' ')).toContain('your photo puts him here');
  });

  it('pays the reward only the first time', () => {
    const g = setup();
    for (let i = 0; i < 2; i++) { meeting(g); callPolice(g); photo(g); holdOut(g); report(g); }
    expect(g.wallet.money).toBe(10500);
  });

  it('can be started from the phone call', () => {
    const g = setup(); g.ep.ring();
    talk((g.phone.ring.mock.calls[0][1] as () => Line)()); expect(g.ep.step).toBe('go');
  });
});

describe('on the way', () => {
  it('will not let him call where they can hear', () => { const g = setup(); meeting(g); expect(g.ep.police()).toBeNull(); expect(text('job-toast')).toContain('They can hear you'); expect(g.ep.step).toBe('leave'); });

  it('turns down a useless photo and says why', () => {
    const g = setup(); meeting(g); callPolice(g); aim(g);
    g.phone.selfie = true; expect(g.ep.judge()).toContain('Flip the camera'); g.phone.selfie = false;
    g.camera.rotateY(Math.PI); expect(g.ep.judge()).toBe('They aren’t in the picture.');
    aim(g); g.camera.fov = 90; g.camera.updateProjectionMatrix(); expect(g.ep.judge()).toContain('Too small');
  });

  it('goes on without the photo when they notice him', () => {
    const g = setup(); meeting(g); callPolice(g); g.near('gamini', 5); expect(g.ep.step).toBe('hold');
    holdOut(g); report(g); expect(g.ep.done).toBe(true); expect(g.spoken.join(' ')).toContain('No photo');
  });

  it('lets him try again after a beating', () => {
    const g = setup(); meeting(g); callPolice(g); photo(g);
    for (let i = 0; i < 20 * 20 && g.ep.step === 'hold'; i++) { for (const id of ['blade', 'kite']) Object.assign(g.cast.get(id)!.ped, { x: g.pos.x + 1, z: g.pos.z }); g.run(0.05); }
    expect(g.ep.step).toBe('photo'); expect(g.phone.wants).not.toBeNull(); expect(g.ep.done).toBe(false);
    photo(g); holdOut(g); report(g); expect(g.ep.done).toBe(true);
  });
});

describe('the fight', () => {
  const fight = () => { const g = setup(); meeting(g); callPolice(g); photo(g); return g; };

  it('is not won by waiting far away', () => {
    const g = fight(); g.go(LANE.x, LANE.z + 110); g.run(120);
    expect(g.ep.step).toBe('hold'); expect(text('job-info')).toContain('Go back');
    holdOut(g); report(g); expect(g.ep.done).toBe(true);
  });

  it('is not won by sitting in a vehicle', () => {
    const g = fight(); g.go(LANE.x, LANE.z + 40); g.g.aboard = true; g.run(120);
    expect(g.ep.step).toBe('hold'); expect(text('job-info')).toContain('Get out');
    g.g.aboard = false; holdOut(g); expect(g.ep.step).toBe('after');
  });
});

describe('closing the game in the middle', () => {
  it.each([
    ['go', (g: Game) => { g.ep.begin(); g.run(0.1); }, 'go'],
    ['leave', (g: Game) => { meeting(g); g.run(0.1); }, 'leave'],
    ['photo', (g: Game) => { meeting(g); callPolice(g); g.run(0.1); }, 'photo'],
    ['the fight', (g: Game) => { meeting(g); callPolice(g); photo(g); g.run(0.1); }, 'photo'],
  ] as [string, (g: Game) => void, string][])('carries on from "%s"', (_, play, step) => {
    play(setup());
    const g = setup(); expect(g.ep.resume()).toBe(true); expect(g.ep.step).toBe(step);
    if (step === 'photo') { photo(g); holdOut(g); report(g); expect(g.ep.done).toBe(true); }
  });

  it('has nothing to carry on after the end', () => {
    const g = setup(); meeting(g); callPolice(g); photo(g); holdOut(g); report(g); g.run(0.1);
    const again = setup(); expect(again.ep.resume()).toBe(false); expect(again.ep.done).toBe(true); expect(localStorage.getItem(STORY_KEY)).toBe('1');
  });
});

it('lets him travel to the meeting, but not away from it until it is over', () => {
  const g = setup(); expect(g.ep.stays()).toBe(false);
  g.ep.begin(); expect(g.ep.stays()).toBe(false);
  meeting(g); expect(g.ep.stays()).toBe(true); expect(text('job-toast')).toContain('stop the episode');
  callPolice(g); expect(g.ep.stays()).toBe(true); photo(g); expect(g.ep.step).toBe('hold'); expect(g.ep.stays()).toBe(true);
  holdOut(g); expect(g.ep.stays()).toBe(true); report(g); expect(g.ep.stays()).toBe(false);
  g.ep.begin(); meeting(g); g.ep.stop(); expect(g.ep.stays()).toBe(false);
});
