import { read, store } from '../game/wallet';

const KEY = 'seeColombo.settings';
export interface Settings { /** 0 to 1 */ volume: number; /** 1 is the usual speed */ look: number; /** 1 is the usual size */ text: number; /** see through his own eyes */ first: boolean; /** turn the phone to steer */ tilt: boolean }

/** Volume, look speed and text size, on the pause screen. */
export class SettingsPanel {
  s: Settings = { volume: 1, look: 1, text: 1, first: false, tilt: false };
  private marks: (() => void)[] = [];

  constructor(private apply: (s: Settings) => void, canTilt: boolean) {
    try {
      const o = JSON.parse(read(KEY) ?? '{}') as Partial<Settings>;
      const num = (v: unknown, lo: number, hi: number, or: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or);
      this.s = { volume: num(o.volume, 0, 1, 1), look: num(o.look, 0.3, 2.5, 1), text: num(o.text, 1, 1.3, 1), first: o.first === true, tilt: canTilt && o.tilt === true };
    } catch { /* the usual ones */ }
    const box = document.getElementById('settings')!;
    // using a setting must not also resume the game
    for (const e of ['click', 'pointerdown', 'mousedown']) box.addEventListener(e, (ev) => ev.stopPropagation());
    const slider = (label: string, key: 'volume' | 'look', min: number, max: number) => {
      const row = document.createElement('label'), name = document.createElement('span'), r = document.createElement('input'), val = document.createElement('output');
      r.type = 'range'; r.min = String(min); r.max = String(max); r.step = '5'; r.value = String(Math.round(this.s[key] * 100));
      name.textContent = label; val.textContent = `${r.value}%`;
      r.addEventListener('input', () => { this.s[key] = Number(r.value) / 100; val.textContent = `${r.value}%`; this.set(); });
      // the slider gives the keyboard back to the game
      r.addEventListener('change', () => r.blur());
      row.append(name, r, val); box.append(row);
    };
    slider('Volume', 'volume', 0, 100);
    slider('Look speed', 'look', 30, 250);
    const pick = <K extends 'text' | 'first' | 'tilt'>(label: string, key: K, options: [string, Settings[K]][]) => {
      const row = document.createElement('div'), name = document.createElement('span'), picks = document.createElement('div');
      name.textContent = label; picks.className = 'picks';
      const all = options.map(([text, v]) => {
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = text;
        b.addEventListener('click', () => { this.change(key, v); b.blur(); });
        picks.append(b);
        return [b, v] as const;
      });
      this.marks.push(() => { for (const [b, v] of all) b.setAttribute('aria-pressed', String(v === this.s[key])); });
      row.append(name, picks); box.append(row);
    };
    pick('Text size', 'text', [['Normal', 1], ['Large', 1.15], ['Largest', 1.3]]);
    pick('View', 'first', [['Behind him', false], ['First person', true]]);
    if (canTilt) pick('Steering', 'tilt', [['Thumb', false], ['Tilt the phone', true]]);
    for (const m of this.marks) m();
    this.apply(this.s);
  }
  change<K extends keyof Settings>(key: K, v: Settings[K]) { this.s[key] = v; for (const m of this.marks) m(); this.set(); }
  private set() { store(KEY, JSON.stringify(this.s)); this.apply(this.s); }
}
