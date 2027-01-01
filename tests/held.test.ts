import { describe, expect, it } from 'vitest';
import { showHeld, type Held } from '../src/ui/held';

describe('what he has in his hand', () => {
  it('has a drawing and words for each thing, in black and white only', () => {
    const el = document.createElement('div'), seen = new Set<string>();
    for (const k of ['fist', 'rod', 'phone', 'dumbbell', 'barbell', 'grip', 'food'] as Held[]) {
      showHeld(el, k);
      expect(el.querySelector('svg path, svg rect')).toBeTruthy();
      expect(el.getAttribute('aria-label')).toMatch(/^In hand: \w/);
      expect(el.innerHTML).not.toMatch(/undefined|NaN/);
      expect(new Set(el.innerHTML.match(/#[0-9a-f]{3,6}/g))).toEqual(new Set(['#14121a', '#fff']));
      seen.add(el.innerHTML);
    }
    expect(seen.size).toBe(7);
  });
  it('leaves the drawing alone while it stays the same', () => {
    const el = document.createElement('div');
    showHeld(el, 'rod');
    const was = el.firstChild;
    showHeld(el, 'rod');
    expect(el.firstChild).toBe(was);
  });
});
