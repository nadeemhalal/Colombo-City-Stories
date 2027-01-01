// The black strip iOS leaves beside a game opened from the Home Screen
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stripLeft, watchStrip } from '../src/ui/strip';

const agent = (ua: string, standalone: boolean) => { Object.defineProperty(navigator, 'userAgent', { value: ua, configurable: true }); Object.defineProperty(navigator, 'standalone', { value: standalone, configurable: true }); };
const size = (w: number, h: number) => { Object.defineProperty(window, 'innerWidth', { value: w, configurable: true }); Object.defineProperty(window, 'innerHeight', { value: h, configurable: true }); };
const was = navigator.userAgent;
beforeEach(() => { vi.useFakeTimers(); Object.defineProperty(window, 'screen', { value: { width: 402, height: 874 }, configurable: true }); });
afterEach(() => { vi.useRealTimers(); agent(was, false); });

describe('the black strip', () => {
  it('is known by the height that is missing', () => {
    expect(stripLeft(874, 340, 402, 874)).toBe(true); // iPhone 16 Pro, as in the picture
    expect(stripLeft(932, 371, 430, 932)).toBe(true);
    expect(stripLeft(874, 402, 402, 874)).toBe(false); // the whole screen
    expect(stripLeft(402, 812, 402, 874)).toBe(false); // upright: the clock belongs there
  });
  it('is told of while it is there, and not after he has turned the phone', () => {
    agent('iPhone', true); const hint = document.createElement('div'); size(874, 340); watchStrip(hint);
    vi.advanceTimersByTime(600); expect(hint.className).toBe(''); // the phone may still be turning
    vi.advanceTimersByTime(1500); expect(hint.className).toBe('show');
    size(402, 812); vi.advanceTimersByTime(600); expect(hint.className).toBe('');
    size(874, 402); vi.advanceTimersByTime(3000); expect(hint.className).toBe('');
  });
  it('is never looked for in a browser with its own bars', () => {
    agent('iPhone', false); const hint = document.createElement('div'); size(874, 340); watchStrip(hint);
    vi.advanceTimersByTime(5000); expect(hint.className).toBe('');
  });
});
