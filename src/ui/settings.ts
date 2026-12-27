import { read, store } from '../game/wallet';

const KEY = 'seeColombo.settings';
export interface Settings { /** 0 to 1 */ volume: number; /** 1 is the usual speed */ look: number; /** 1 is the usual size */ text: number }

/** Volume, look speed and text size, on the pause screen. */
export class SettingsPanel {
  s: Settings = { volume: 1, look: 1, text: 1 };

  constructor(private apply: (s: Settings) => void) {
    try {
      const o = JSON.parse(read(KEY) ?? '{}') as Partial<Settings>;
      const num = (v: unknown, lo: number, hi: number, or: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or);
      this.s = { volume: num(o.volume, 0, 1, 1), look: num(o.look, 0.3, 2.5, 1), text: num(o.text, 1, 1.3, 1) };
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
    const row = document.createElement('div'), name = document.createElement('span'), picks = document.createElement('div');
    name.textContent = 'Text size'; picks.className = 'picks';
    const all = ([['Normal', 1], ['Large', 1.15], ['Largest', 1.3]] as const).map(([label, v]) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = label;
      b.addEventListener('click', () => { this.s.text = v; this.set(); mark(); b.blur(); });
      picks.append(b);
      return [b, v] as const;
    });
    const mark = () => { for (const [b, v] of all) b.setAttribute('aria-pressed', String(Math.abs(v - this.s.text) < 0.01)); };
    mark();
    row.append(name, picks); box.append(row);
    this.apply(this.s);
  }
  private set() { store(KEY, JSON.stringify(this.s)); this.apply(this.s); }
}
