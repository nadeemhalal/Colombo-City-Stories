import type { Menu } from '../src/game/wallet';
import type { Line } from '../src/talk/talk';

export const text = (id: string) => document.getElementById(id)!.textContent ?? '';
/** a save, as the game left it in the browser */
export const saved = (key: string) => JSON.parse(localStorage.getItem(`seeColombo.${key}`) ?? 'null');

/** presses the number of the first choice that says this, as a player would. False when it can't be chosen. */
export function choose(menu: Menu, label: string | RegExp) {
  const row = [...document.querySelectorAll<HTMLElement>('#menu [data-pick]')].find((e) => { const t = e.querySelector('em')?.textContent ?? ''; return typeof label === 'string' ? t === label : label.test(t); });
  if (!row) return false;
  menu.update((code) => code === `Digit${row.dataset.pick}`, 0, 0);
  return true;
}

/** talks to the end, always with this answer (or the last one, when there are fewer) */
export function talk(line: Line | null, answer = 0) {
  const said: string[] = [];
  while (line) {
    said.push(line.say);
    if (said.length > 40) throw new Error(`This talk never ends: ${line.say}`);
    const r = line.replies![Math.min(answer, line.replies!.length - 1)];
    line = r.to?.() ?? null;
  }
  return said;
}
