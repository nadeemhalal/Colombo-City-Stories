import { beforeEach, describe, expect, it } from 'vitest';
import { Wallet } from '../src/game/wallet';
import { Coach, type Scene } from '../src/story/coach';
import { tapAway, waits } from '../src/ui/messages';

const $ = (id: string) => document.getElementById(id)!, up = (id: string) => $(id).classList.contains('show');
const scene = (o: Partial<Scene>): Scene => ({ dt: 0.5, touch: true, x: 600, y: 0, z: 0, quiet: true, episode: false, home: false, earned: 0, paid: 0, unread: false, phoneOpen: false, amma: null, door: { x: 0, y: 0, z: 0 }, tuk: null, driving: 'tuktuk', speed: 0, fuel: 1, condition: 1, hp: 1, wanted: false, swimming: false, flying: '', sailing: false, fare: '', ...o });

describe('messages on a phone', () => {
  beforeEach(() => document.body.classList.add('touch'));

  it('all stand in the one column, so none can lie on another', () => {
    for (const id of ['job', 'job-toast', 'tip', 'card', 'phone-note', 'banner', 'air', 'choice']) expect($(id).parentElement!.id).toBe('msgs');
  });

  it('take turns: one waits while a more pressing one is up', () => {
    $('phone-note').classList.add('show'); expect([waits('card'), waits('phone-note'), waits('tip')]).toEqual([false, false, true]);
    $('job-toast').classList.add('show'); expect([waits('job-toast'), waits('card'), waits('phone-note')]).toEqual([false, true, true]);
    $('choice').classList.add('show'); expect(waits('job-toast')).toBe(true);
    document.body.classList.remove('touch'); expect(waits('tip')).toBe(false);
  });

  it('go away at a tap', () => {
    const w = new Wallet(); w.toast('Hello'); tapAway({ 'job-toast': () => w.hush() });
    expect(up('job-toast')).toBe(true); $('job-toast').click(); expect(up('job-toast')).toBe(false);
  });

  it('a job folds up to its name, stays so while it lasts, and the next job opens in full', () => {
    const w = new Wallet(), small = () => $('job').classList.contains('small'); w.panel('138', 'Stop 1'); w.update(0.1); w.shrink();
    for (let i = 0; i < 50; i++) { w.panel('138', `Stop ${i}`); w.update(0.1); } expect(small()).toBe(true);
    for (let i = 0; i < 30; i++) w.update(0.1); expect(small()).toBe(false);
  });
});

describe('the driving lesson', () => {
  const lesson = () => { const c = new Coach(true); c.step = 'fare'; return c; };

  it('goes away by itself once he can drive', () => {
    const c = lesson();
    for (let i = 0; i < 40; i++) expect(c.update(scene({}))![0]).toBe('Drive');
    for (let i = 0; i < 12; i++) c.update(scene({ speed: 6 }));
    expect(c.update(scene({ speed: 6 }))![0]).toBe('Find a passenger');
    for (let i = 0; i < 20; i++) c.update(scene({ speed: 6 }));
    expect(c.update(scene({ speed: 6 }))).toBeNull(); expect(c.step).toBe('fare');
  });

  it('goes away at a tap, and the next step still speaks', () => {
    const c = lesson(); c.update(scene({}));
    expect(c.hush('Some job')).toBe(false); expect(c.hush('Drive')).toBe(true); expect(c.update(scene({}))).toBeNull();
    expect(c.update(scene({ earned: 500 }))![0]).toBe('Your first money!');
  });
});
