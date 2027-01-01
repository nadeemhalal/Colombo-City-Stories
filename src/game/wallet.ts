import { blockText } from '../ui/digits';
import { waits } from '../ui/messages';
import * as THREE from 'three';

const $ = (id: string) => document.getElementById(id)!;
const MONEY_KEY = 'seeColombo.rupees';

export const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
export const store = (key: string, v: string) => { try { localStorage.setItem(key, v); } catch { /* storage blocked */ } };
export const rs = (n: number) => `Rs ${Math.round(n).toLocaleString()}`;
export const km = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);

/** The player's money, and the job panel and messages that every job shares. */
export class Wallet {
  /** a new game starts with the one note they missed */
  money = Number(read(MONEY_KEY) ?? 500) || 0;
  onEarn: (n: number) => void = () => {};
  private toastT = 0;
  private claimed = false;
  /** the player made the job panel small: it stays so until the job is over */
  private small = false;
  private idle = 0;

  /** some job has the panel this frame */
  get busy() { return this.claimed; }

  constructor(private onPaid: () => void = () => {}) { this.show(); }

  earn(n: number) { this.set(this.money + n); this.onEarn(n); this.onPaid(); }
  /** money that wasn't earned: the story takes no notice of it */
  gift(n: number) { this.set(this.money + n); this.onPaid(); }
  /** false when there isn't enough */
  spend(n: number) { if (this.money < n) return false; this.set(this.money - n); return true; }
  private set(n: number) { this.money = Math.max(0, Math.round(n)); store(MONEY_KEY, String(this.money)); this.show(true); }

  toast(msg: string, secs = 4.5) {
    $('job-toast').textContent = msg;
    $('job-toast').classList.add('show');
    this.toastT = secs;
  }
  /** the message is put away */
  hush() { this.toastT = 0; $('job-toast').classList.remove('show'); }
  /** the job panel down to its name, and back */
  shrink() { this.small = !this.small; $('job').classList.toggle('small', this.small); }
  /** what to do next; call every frame for as long as it should be up. bar: a gauge from 0 to 1 */
  panel(title: string, info: string, bar?: number) {
    this.claimed = true;
    if ($('job-title').textContent !== title) $('job-title').textContent = title;
    if ($('job-info').textContent !== info) $('job-info').textContent = info;
    const g = $('job-bar');
    g.classList.toggle('show', bar !== undefined);
    if (bar !== undefined) {
      const i = g.firstElementChild as HTMLElement;
      i.style.transform = `scaleX(${Math.min(1, Math.max(0, bar))})`;
      i.style.background = bar > 0.8 ? '#e5533d' : bar > 0.55 ? '#f2b33d' : '#3fbf8a';
    }
  }
  /** once a frame, after the jobs */
  update(dt: number) {
    if (this.toastT > 0 && !waits('job-toast') && (this.toastT -= dt) <= 0) $('job-toast').classList.remove('show');
    $('job').classList.toggle('show', this.claimed);
    this.idle = this.claimed ? 0 : this.idle + dt;
    if (this.small && this.idle > 2) this.shrink();
    this.claimed = false;
  }
  private show(flash = false) {
    const el = $('money');
    blockText(el, rs(Math.max(0, this.money)), rs(this.money));
    if (flash) { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
  }
}

export interface Option { label: string; note?: string; go?: () => void }

/** A numbered list to choose from with the number keys or a tap: shop counters, routes, jobs. */
export class Menu {
  open = false;
  private options: Option[] = [];
  private at: { x: number; z: number } | null = null;

  /** at: closes when the player walks away from here */
  show(title: string, text: string, options: Option[], at: { x: number; z: number } | null = null) {
    this.open = true; this.options = options; this.at = at;
    const el = $('menu');
    el.replaceChildren();
    const add = (tag: string, cls: string, t: string, to: HTMLElement = el) => { const e = document.createElement(tag); e.className = cls; e.textContent = t; to.append(e); return e; };
    add('h3', '', title);
    if (text) add('p', '', text);
    options.forEach((o, i) => {
      const row = add('span', o.go ? '' : 'off', '');
      if (o.go) row.dataset.pick = String(i + 1);
      add('b', '', o.go ? String(i + 1) : '', row); add('em', '', o.label, row);
      if (o.note) add('small', '', o.note, row);
    });
    const shut = add('span', 'close', '');
    shut.dataset.pick = '0';
    add('b', '', '0', shut); add('em', '', 'Close', shut);
    el.classList.add('show');
  }
  close() { this.open = false; $('menu').classList.remove('show'); }
  /** pressed: was this key pressed in this frame? */
  update(pressed: (code: string) => boolean, x: number, z: number) {
    if (!this.open) return;
    if (this.at && Math.hypot(this.at.x - x, this.at.z - z) > 6) { this.close(); return; }
    if (pressed('Digit0') || pressed('Numpad0')) { this.close(); return; }
    for (let i = 0; i < this.options.length; i++) {
      const go = this.options[i].go;
      if (go && (pressed(`Digit${i + 1}`) || pressed(`Numpad${i + 1}`))) { this.close(); go(); return; }
    }
  }
}

/** A tall see-through column of light over the place to go. */
export class Beacon {
  mesh: THREE.Mesh;
  x = 0; z = 0;
  constructor(color: number, private r = 5) {
    this.mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 400, 24, 1, true).translate(0, 200, 0),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false, toneMapped: false, fog: false }),
    );
    this.mesh.visible = false;
  }
  put(x: number, z: number) { this.x = x; this.z = z; this.mesh.position.set(x, 0, z); this.mesh.visible = true; }
  hide() { this.mesh.visible = false; }
  /** widen it with distance, so that it stays a few pixels wide from across the city */
  update(px: number, pz: number) { const k = this.r * Math.max(1, Math.hypot(this.x - px, this.z - pz) / 220); this.mesh.scale.set(k, 1, k); }
}

/** what a vehicle would fetch, in rupees: scaled down to what he can earn here, like the prices of land and houses */
const WORTH: Record<string, number> = {
  bicycle: 600, escooter: 2_500, moto: 9_000, tuktuk: 24_000, hatch: 90_000, car: 150_000, van: 180_000, suv: 360_000, bus: 240_000, metrobus: 600_000,
  mercedes: 1_900_000, audi: 1_800_000, porsche: 2_200_000, gtr: 1_700_000, ferrari: 3_800_000, lamborghini: 3_600_000, mclaren: 3_500_000, rolls: 4_400_000, bugatti: 22_000_000, f1: 48_000_000,
};
export const worthOf = (name: string) => WORTH[name] ?? 0;
