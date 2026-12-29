/**
 * Steering by turning the phone, like a wheel. Only gravity counts, so it makes no difference which way the player
 * faces or how flat the phone is held. Leaning it back and forth is measured from how it was held at the start.
 */
const FREE = 2.5, FULL = 27; // degrees of turn before anything happens, and for full lock
const LEAN_FREE = 5, LEAN_FULL = 26;
type Asks = { requestPermission?: () => Promise<string> };

/** 0 inside the free play, then a gentle start up to 1 */
export const ease = (deg: number, free: number, full: number) => {
  const a = Math.min(1, Math.max(0, (Math.abs(deg) - free) / (full - free)));
  return Math.sign(deg) * a * (0.55 + 0.45 * a);
};

export class Tilt {
  /** the player wants it */
  on = false;
  /** right is positive, -1 to 1 */
  turn = 0;
  /** top edge away from you is positive, -1 to 1 */
  lean = 0;
  onRefused = () => {};
  private listening = false;
  private asking = false;
  private last = -1e9;
  private rest: number | null = null;
  private up = { x: 0, y: 1, z: 0 };

  static get supported() { return typeof DeviceOrientationEvent !== 'undefined'; }
  /** this phone does give readings */
  get heard() { return this.last > 0; }
  /** readings are coming in */
  get live() { return this.on && performance.now() - this.last < 700; }
  /** how it is held now is level flight */
  centre() { this.rest = null; }

  /** iPhones ask the player first, and only from a tap */
  async start() {
    this.on = true;
    if (this.listening || this.asking) return;
    const ask = (DeviceOrientationEvent as unknown as Asks).requestPermission;
    if (ask) {
      this.asking = true;
      try { if ((await ask.call(DeviceOrientationEvent)) !== 'granted') { this.on = false; this.onRefused(); return; } }
      catch { return; } // not from a tap: the next one asks again
      finally { this.asking = false; }
    }
    this.listening = true;
    window.addEventListener('deviceorientation', this.read);
    window.addEventListener('orientationchange', () => this.centre());
  }
  stop() { this.on = false; this.turn = this.lean = 0; }

  private read = (e: DeviceOrientationEvent) => {
    if (e.beta === null || e.gamma === null) return;
    const R = Math.PI / 180, b = e.beta * R, g = e.gamma * R;
    const x = -Math.cos(b) * Math.sin(g), y = Math.sin(b), z = Math.cos(b) * Math.cos(g);
    // the way up, as seen on the screen: across it, along it, and out of it
    const a = (screen.orientation?.angle ?? (window as unknown as { orientation?: number }).orientation ?? 0) * R, c = Math.cos(a), s = Math.sin(a);
    let sx = x * c - y * s, sy = x * s + y * c;
    // nobody plays with the screen upside down: the browser counts its turns the other way round
    if (sy < -0.35) { sx = -sx; sy = -sy; }
    // take the shake out of the hands
    const now = performance.now(), k = this.last < 0 ? 1 : 1 - Math.exp(-(now - this.last) / 45), u = this.up;
    this.last = now;
    u.x += (sx - u.x) * k; u.y += (sy - u.y) * k; u.z += (z - u.z) * k;
    this.turn = ease(Math.asin(Math.max(-1, Math.min(1, -u.x))) / R, FREE, FULL);
    const back = Math.atan2(u.z, u.y) / R;
    this.rest ??= Math.max(10, Math.min(80, back));
    this.lean = ease(back - this.rest, LEAN_FREE, LEAN_FULL);
  };
}
