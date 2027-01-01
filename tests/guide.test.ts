import { describe, expect, it, vi } from 'vitest';
import { Way } from '../src/game/way';
import { Coach, type Scene } from '../src/story/coach';

describe('the line to a passenger’s destination', () => {
  const setup = () => { const find = vi.fn((x: number, z: number, tx: number, tz: number): number[] | null => [x, z, tx, tz]); return { find, way: new Way(find) }; };

  it('is worked out once, and is gone when the trip is over', () => {
    const { find, way } = setup(), to = { x: 1000, z: 0 };
    for (let i = 0; i < 100; i++) way.update(0.1, i * 10, 5, to);
    expect(way.path).toEqual([0, 5, 1000, 0]); expect(find).toHaveBeenCalledOnce();
    way.update(0.1, 990, 0, null); expect(way.path).toBeNull();
  });

  it('is worked out again when he takes another road, or the destination changes', () => {
    const { find, way } = setup(), to = { x: 1000, z: 0 };
    way.update(0, 0, 0, to);
    way.update(5, 500, 200, to); expect(way.path).toEqual([500, 200, 1000, 0]);
    way.update(0.1, 500, 200, { x: 0, z: 900 }); expect(way.path).toEqual([500, 200, 0, 900]);
    expect(find).toHaveBeenCalledTimes(3);
  });

  it('does without a line when there is no way by road', () => {
    const { find, way } = setup(); find.mockReturnValue(null);
    way.update(0, 0, 0, { x: 1, z: 1 }); way.update(1, 0, 0, { x: 1, z: 1 });
    expect(way.path).toBeNull(); expect(find).toHaveBeenCalledOnce();
  });
});

describe('the first money', () => {
  const door = { x: 0, y: 0, z: 0 }, amma = { x: 5, y: 0, z: 9 };
  const scene = (o: Partial<Scene>): Scene => ({ dt: 0.1, touch: false, x: 600, y: 0, z: 0, quiet: true, episode: false, home: false, earned: 500, paid: 0, unread: false, phoneOpen: false, amma, door, tuk: null, driving: 'tuktuk', speed: 5, fuel: 1, condition: 1, hp: 1, wanted: false, swimming: false, flying: '', sailing: false, fare: '', ...o });
  const paying = () => { const c = new Coach(true); c.step = 'fare'; return c; };

  it('leads him to the front door, then to Amma', () => {
    const c = paying(), said = c.update(scene({}));
    expect(c.step).toBe('pay'); expect(said![1]).toContain('600 m');
    expect(c.marker).toMatchObject([{ x: door.x, z: door.z }]);
    c.update(scene({ home: true, x: 1, z: 1, driving: '' }));
    expect(c.marker).toMatchObject([{ x: amma.x, z: amma.z }]);
  });

  it('takes the marker away once he has given her something', () => {
    const c = paying(); c.update(scene({}));
    c.update(scene({ paid: 500 }));
    expect(c.step).toBe('done'); expect(c.marker).toEqual([]);
  });

  it('lets him go his own way after a while, but not while he is at home with her', () => {
    const c = paying(); c.update(scene({}));
    for (let i = 0; i < 300; i++) c.update(scene({ dt: 1, home: true })); expect(c.step).toBe('pay');
    for (let i = 0; i < 300; i++) c.update(scene({ dt: 1 })); expect(c.step).toBe('done'); expect(c.marker).toEqual([]);
  });

  it('shows the way home with light and a line from far off, and the small marker at the door', () => {
    const c = paying(), small = () => c.group.children[0].visible, light = () => c.group.children[1].visible;
    c.update(scene({ x: door.x + 900, z: door.z })); expect([small(), light()]).toEqual([false, true]); expect(c.far).toMatchObject({ x: door.x, z: door.z });
    c.update(scene({ x: door.x + 12, z: door.z })); expect([small(), light()]).toEqual([true, false]); expect(c.far).toBeNull();
    expect(c.group.children[0].position.y).toBeLessThan(2);
  });
  it('keeps the marker for as long as he is on his way home, however slow', () => {
    const c = paying();
    for (let i = 0; i < 600; i++) c.update(scene({ dt: 1, x: 1800 - i * 2 }));
    expect(c.step).toBe('pay'); expect(c.marker).toHaveLength(1);
  });

  it('keeps out of the way during an episode', () => {
    const c = paying(); c.update(scene({})); c.update(scene({ episode: true })); expect(c.marker).toEqual([]);
  });
});
