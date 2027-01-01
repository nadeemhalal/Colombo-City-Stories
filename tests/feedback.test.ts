// The feedback page: what it says about the player, and that typing in it isn't taken for playing
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { address, device, Feedback, message } from '../src/ui/feedback';
import { PauseMenu } from '../src/ui/pauseMenu';

const F = { place: 'Pettah', fps: '24 fps', quality: 'high', build: 'abc' };
const html = readFileSync('index.html', 'utf8');
const $ = (id: string) => document.getElementById(id)!;
beforeEach(() => { document.body.innerHTML = /<body[^>]*>([\s\S]*)<\/body>/.exec(html)![1].replace(/<script[\s\S]*?<\/script>/g, ''); });

describe('feedback', () => {
  it('names the kind of device', () => {
    expect(device('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1')).toBe('Safari on iPhone');
    expect(device('Mozilla/5.0 (Linux; Android 14; SM-A155F) AppleWebKit/537.36 SamsungBrowser/25.0 Chrome/121.0 Mobile Safari/537.36')).toBe('Samsung Internet on Android');
    expect(device('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36 Edg/140.0')).toBe('Edge on Windows');
    expect(device('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.0 Safari/605.1.15', true)).toBe('Safari on iPad');
  });
  it('keeps his words and adds the facts', () => { const m = message('  The tuk-tuk & bus stuck? ', F, 'Chrome on Android', '800x360'); expect(m).toContain('\nThe tuk-tuk & bus stuck?\n'); expect(m).toContain('Chrome on Android, screen 800x360, graphics high, 24 fps, near Pettah, version abc'); });
  it('makes an address that holds all of it, and never too long a one', () => {
    expect(new URL(address('a & b #1\nසිංහල')).searchParams.get('body')).toBe('a & b #1\nසිංහල');
    expect(new URL(address('x'.repeat(5000))).searchParams.get('body')!.length).toBeLessThan(1600);
  });
  it('asks for words first, then copies them', async () => {
    new Feedback(() => F); const write = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: write }, configurable: true });
    $('fb-copy').click(); expect(write).not.toHaveBeenCalled(); expect($('fb-note').textContent).toContain('few words');
    ($('fb-words') as HTMLTextAreaElement).value = 'Too slow'; $('fb-copy').click(); await Promise.resolve(); await Promise.resolve();
    expect(write).toHaveBeenCalledWith(expect.stringContaining('Too slow')); expect($('fb-note').textContent).toContain('Copied');
  });
  it('lets him write W and S, and keeps the letters from the game', () => {
    new PauseMenu().show(true); const game = vi.fn(); window.addEventListener('keydown', game);
    for (const code of ['KeyW', 'KeyS', 'KeyG', 'Enter']) { const e = new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true }); $('fb-words').dispatchEvent(e); expect(e.defaultPrevented).toBe(false); }
    expect(game).not.toHaveBeenCalled(); window.removeEventListener('keydown', game);
  });
});
