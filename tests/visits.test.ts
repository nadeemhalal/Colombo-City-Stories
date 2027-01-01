// The visit counter: silent until it has a site code, and then no more than it says
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';

const src = readFileSync('src/visits.ts', 'utf8');
/** the same code with this site code filled in */
async function withSite(site: string) {
  expect(src).toMatch(/const SITE = '[a-z0-9-]*';/);
  const file = `tests/.visits-${site || 'off'}.ts`;
  writeFileSync(file, src.replace(/const SITE = '[^']*';/, `const SITE = '${site}';`));
  try { vi.resetModules(); return await import(/* @vite-ignore */ `./${file.slice(6)}`) as typeof import('../src/visits'); } finally { rmSync(file); }
}
const added = vi.fn();
beforeEach(() => { added.mockClear(); vi.spyOn(document.head, 'appendChild').mockImplementation((e) => { added(e); return e; }); delete (window as { goatcounter?: unknown }).goatcounter; });

describe('the visit counter', () => {
  it('does nothing without a site code', async () => {
    const v = await withSite(''); v.countVisit(); v.countStart(); v.countPlay(9999); expect(added).not.toHaveBeenCalled();
  });
  it('loads once, and tells of the start, of 5 and of 20 minutes, each once', async () => {
    const v = await withSite('demo'), count = vi.fn();
    v.countVisit(); expect(added).toHaveBeenCalledTimes(1);
    const s = added.mock.calls[0][0] as HTMLScriptElement;
    expect(s.dataset.goatcounter).toBe('https://demo.goatcounter.com/count');
    v.countStart(); // before the counter is there: kept for later
    (window as { goatcounter?: unknown }).goatcounter = { count }; s.dispatchEvent(new Event('load'));
    for (let i = 0; i < 2000; i++) v.countPlay(1);
    expect(count.mock.calls.map((c) => c[0].path)).toEqual(['started-playing', 'played-5-minutes', 'played-20-minutes']);
  });
});
