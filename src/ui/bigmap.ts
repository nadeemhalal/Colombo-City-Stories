import { SEA_BLUE, around, paintAround } from './mapLand';
import type { CityData } from '../types';
import { PHONE } from './device';
import { MAP_MPP } from './mapRender';
import { mapBounds } from '../world/airportSite';
import { drawPin, kindName, mapPlaces, sprite, type MapKind, type MapPlace } from './mapIcons';

const R = PHONE ? 13 : 11;
/** corners of the city's own names that say little at a glance: only once zoomed in */
const MINOR = /gate|jct|junction|scheme|corner|square/i;

/**
 * Full-screen north-up map. Drag to pan, wheel to zoom, click a spot to put a marker there or to fast-travel to it. Only the parts of the
 * city are named; every other place is an icon, whose name comes up under the mouse, or at a tap.
 */
export class BigMap {
  open = false;
  private ctx: CanvasRenderingContext2D;
  private scale = 0.5; // screen px per map px
  private cx = 0; // map px at screen centre
  private cz = 0;
  private bounds: CityData['bounds'];
  private drag: { x: number; y: number; moved: boolean } | null = null;
  private player = { x: 0, z: 0, facing: 0 };
  /** what he owns, and what is for sale */
  estate: MapPlace[] = [];
  onTravel: (x: number, z: number) => void = () => {};
  /** the player's own marker, and what to do when they set or remove it */
  pin: { x: number; z: number; name: string } | null = null;
  onPin: (at: { x: number; z: number; name: string } | null) => void = () => {};

  constructor(private el: HTMLCanvasElement, private map: HTMLCanvasElement, private city: CityData, private visited: Set<string>) {
    this.ctx = el.getContext('2d')!;
    this.bounds = mapBounds(city.bounds);
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.scale = Math.min(4, Math.max(0.15, this.scale * (e.deltaY > 0 ? 0.85 : 1.18)));
      this.draw();
    }, { passive: false });
    // two fingers zoom
    const fingers = this.fingers;
    let gap = 0, pinched = false;
    el.addEventListener('pointerdown', (e) => {
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.size > 1) { this.drag = null; gap = 0; pinched = true; return; }
      pinched = false;
      this.drag = { x: e.clientX, y: e.clientY, moved: false };
    });
    window.addEventListener('pointermove', (e) => {
      const f = fingers.get(e.pointerId);
      if (!f) return;
      f.x = e.clientX; f.y = e.clientY;
      if (fingers.size !== 2 || !this.open) return;
      const [a, b] = [...fingers.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      if (gap) { this.scale = Math.min(4, Math.max(0.15, (this.scale * d) / gap)); this.draw(); }
      gap = d;
    });
    for (const n of ['pointerup', 'pointercancel']) window.addEventListener(n, (e) => { fingers.delete((e as PointerEvent).pointerId); gap = 0; if (pinched) this.drag = null; }, true);
    window.addEventListener('pointermove', (e) => {
      if (!this.drag || !this.open) return;
      const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
      // a finger is never quite still: a tap may wander a little
      if (!this.drag.moved && Math.abs(dx) + Math.abs(dy) <= (e.pointerType === 'touch' ? 10 : 3)) return;
      this.drag.moved = this.moved = true;
      this.cx -= dx / this.scale; this.cz -= dy / this.scale;
      this.drag.x = e.clientX; this.drag.y = e.clientY;
      this.draw();
    });
    window.addEventListener('pointerup', (e) => {
      if (!this.drag || !this.open) return;
      const wasClick = !this.drag.moved;
      this.drag = null;
      if (wasClick && e.target === el) {
        const r = el.getBoundingClientRect();
        const hit = this.at(e.clientX - r.left, e.clientY - r.top);
        const at = hit ?? this.spot(e.clientX - r.left, e.clientY - r.top);
        // the card offers a marker there, or to go there at once; the right button sets the marker straight away
        if (e.button === 2) this.setPin(at); else this.pick(at);
      }
    });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('resize', () => this.open && this.draw());
    el.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || this.drag?.moved) return;
      const b = el.getBoundingClientRect(), hit = this.at(e.clientX - b.left, e.clientY - b.top);
      el.style.cursor = hit ? 'pointer' : '';
      if (hit !== this.hover) { this.hover = hit; this.draw(); }
    });
    el.addEventListener('pointerleave', () => { if (this.hover) { this.hover = null; this.draw(); } });
    const $ = (id: string) => document.getElementById(id)!;
    $('map-go').addEventListener('click', () => { const c = this.card; this.pick(null); if (c) this.onTravel(c.x, c.z); });
    $('map-pin').addEventListener('click', () => { const c = this.card; if (c) this.setPin(this.pinned(c) ? null : c); });
    $('map-x').addEventListener('click', () => this.pick(null));
  }

  /** can he stand there */
  land: (x: number, z: number) => boolean = () => true;
  private all: MapPlace[] | null = null;
  /** what is drawn now, and where on the screen */
  private seen: { p: MapPlace; x: number; y: number }[] = [];
  private hover: MapPlace | null = null;
  private card: MapPlace | null = null;

  private at(x: number, y: number): MapPlace | null {
    let best: MapPlace | null = null, d = R + (PHONE ? 9 : 3);
    for (const s of this.seen) { const q = Math.hypot(s.x - x, s.y - y); if (q < d) { d = q; best = s.p; } }
    return best;
  }
  /** an ordinary spot on the map, or the marker if that is what was touched */
  private spot(sx: number, sy: number): MapPlace {
    const w = this.el.clientWidth, h = this.el.clientHeight, b = this.bounds;
    const x = (this.cx + (sx - w / 2) / this.scale) * MAP_MPP + b.minX, z = (this.cz + (sy - h / 2) / this.scale) * MAP_MPP + b.minZ, q = this.pin;
    // (the pin's head stands above the place it marks)
    if (q && Math.abs(((q.x - x) / MAP_MPP) * this.scale) < 14 && Math.abs(((q.z - z) / MAP_MPP) * this.scale - 14) < 22) return { x: q.x, z: q.z, name: q.name, kind: 'spot' as MapKind, rank: 0 };
    let near = '', d = 900;
    for (const p of this.city.places) { const l = Math.hypot(p.x - x, p.z - z); if (l < d) { d = l; near = p.n; } }
    return { x, z, name: near ? `Near ${near}` : 'This spot', kind: 'spot' as MapKind, rank: 0 };
  }
  private pinned(p: { x: number; z: number }) { return !!this.pin && Math.hypot(this.pin.x - p.x, this.pin.z - p.z) < 1; }
  private setPin(p: MapPlace | null) {
    this.pin = p && { x: p.x, z: p.z, name: p.name };
    this.onPin(this.pin);
    this.pick(null);
  }
  private pick(p: MapPlace | null) {
    this.card = p;
    const el = document.getElementById('map-card')!;
    el.classList.toggle('show', !!p);
    if (p) {
      document.getElementById('map-name')!.textContent = p.name;
      const spot = (p.kind as string) === 'spot', on = this.pinned(p), btn = document.getElementById('map-pin')!;
      document.getElementById('map-kind')!.textContent = on ? 'Your marker' : spot ? '' : kindName(p.kind);
      btn.textContent = on ? 'Remove marker' : 'Set marker'; btn.classList.toggle('off', on);
      document.getElementById('map-go')!.hidden = !this.land(p.x, p.z);
    }
    if (this.open) this.draw();
  }
  /** what each icon means */
  private key(kinds: Set<MapKind>) {
    const box = document.getElementById('map-key-list')!;
    if (box.childElementCount) return;
    for (const k of kinds) {
      const row = document.createElement('div'), pic = document.createElement('canvas'), s = sprite(k, 10, 2);
      pic.width = s.width; pic.height = s.height; pic.getContext('2d')!.drawImage(s, 0, 0);
      row.append(pic, kindName(k)); box.append(row);
    }
  }

  private fingers = new Map<number, { x: number; y: number }>();
  pads: { x: number; z: number; name?: string }[] = [];
  route: number[] | null = null;
  shops: { x: number; z: number; name: string; kind: string }[] = [];
  /** where bus drivers start */
  stands: { x: number; z: number; name: string }[] = [];
  goal: { x: number; z: number } | null = null;
  /** boats you can take */
  boats: { pos: { x: number; z: number }; spec?: { label: string } }[] = [];

  show(px: number, pz: number, facing: number) {
    this.open = true;
    this.fingers.clear();
    this.drag = null;
    this.moved = false;
    this.player = { x: px, z: pz, facing };
    this.centre();
    this.el.parentElement!.classList.add('open');
    this.hover = null; this.pick(null);
    this.draw();
  }
  /** the map has been dragged away from the player, and stays where it was left */
  private moved = false;
  private centre() {
    this.cx = (this.player.x - this.bounds.minX) / MAP_MPP;
    this.cz = (this.player.z - this.bounds.minZ) / MAP_MPP;
  }
  private drawn = 0;
  /** called all the time while the map is open: the arrow goes and turns as he does, and the map with it */
  follow(x: number, z: number, facing: number) {
    const p = this.player, now = performance.now(), turn = Math.abs(Math.atan2(Math.sin(facing - p.facing), Math.cos(facing - p.facing)));
    if ((Math.hypot(x - p.x, z - p.z) < 0.3 && turn < 0.02) || now - this.drawn < 50) return;
    this.drawn = now;
    this.player = { x, z, facing };
    if (!this.moved) this.centre();
    this.draw();
  }
  hide() {
    this.open = false;
    this.el.parentElement!.classList.remove('open');
  }

  draw() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = this.el.clientWidth, h = this.el.clientHeight;
    this.el.width = w * dpr; this.el.height = h * dpr;
    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = SEA_BLUE;
    ctx.fillRect(0, 0, w, h);
    // the country round the city
    const k = this.scale / MAP_MPP;
    ctx.save(); ctx.translate(w / 2 - this.cx * this.scale, h / 2 - this.cz * this.scale); ctx.scale(k, k); ctx.translate(-this.bounds.minX, -this.bounds.minZ); paintAround(ctx, around(this.city)); ctx.restore();
    const toScreen = (x: number, z: number) => [
      w / 2 + ((x - this.bounds.minX) / MAP_MPP - this.cx) * this.scale,
      h / 2 + ((z - this.bounds.minZ) / MAP_MPP - this.cz) * this.scale,
    ];
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.map, w / 2 - this.cx * this.scale, h / 2 - this.cz * this.scale, this.map.width * this.scale, this.map.height * this.scale);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (this.route) {
      ctx.beginPath();
      for (let i = 0; i < this.route.length; i += 2) { const [sx, sy] = toScreen(this.route[i], this.route[i + 1]); ctx.lineTo(sx, sy); }
      ctx.lineJoin = ctx.lineCap = 'round';
      ctx.lineWidth = 7; ctx.strokeStyle = '#fff'; ctx.stroke(); ctx.lineWidth = 4; ctx.strokeStyle = '#1787d8'; ctx.stroke();
    }

    this.all ??= mapPlaces(this.city, this.shops, this.stands, this.pads).sort((a, b) => a.rank - b.rank);
    this.key(new Set<MapKind>(['boat', 'estate', 'sale', ...this.all.map((p) => p.kind)]));
    // nothing on top of anything else. Worked out for the whole city, not just what is on the screen, so that
    // nothing comes and goes while the map is dragged
    const taken: number[][] = [];
    const free = (x: number, y: number, a: number, b: number) => taken.every((t) => Math.abs(t[0] - x) >= t[2] + a || Math.abs(t[1] - y) >= t[3] + b);
    if (this.city.home) { const [x, y] = toScreen(this.city.home.x, this.city.home.z); taken.push([x, y, 13, 13]); }

    // the icons: the best known first, the rest as there is room, so more of them come up on zooming in
    this.seen = [];
    const gap = R + (this.scale < 0.3 ? 5 : 2.5), put = (p: MapPlace, always = false) => {
      const [x, y] = toScreen(p.x, p.z);
      if (!always && !free(x, y, gap, gap)) return;
      taken.push([x, y, gap, gap]);
      if (x > -R && y > -R && x < w + R && y < h + R) this.seen.push({ p, x, y });
    };
    if (this.card && (this.card.kind as string) !== 'spot') put(this.card, true);
    for (const p of this.all) if (p.rank === 0 && p !== this.card) put(p);

    // the parts of the city, the only words on the map
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.lineJoin = 'round';
    const areas = [...this.city.places].sort((a, b) => +(a.kind !== 'suburb') - +(b.kind !== 'suburb'));
    const words: [string, number, number][] = [];
    for (const p of areas) {
      if (p.kind !== 'suburb' && this.scale < (MINOR.test(p.n) ? 0.9 : 0.45)) continue;
      const [x, y] = toScreen(p.x, p.z), a = ctx.measureText(p.n).width / 2 + 5;
      if (!free(x, y, a, 10)) continue;
      taken.push([x, y, a, 10]);
      words.push([p.n, x, y]);
    }

    for (const p of this.all) if (p.rank > 0 && p !== this.card && (p.rank < 5 || this.scale > 0.22)) put(p);
    for (const p of this.estate) if ((p.rank < 5 || this.scale > 0.22) && p.name !== this.card?.name) put(p);
    this.sea ??= this.boats.map((b) => ({ x: 0, z: 0, name: b.spec ? b.spec.label[0].toUpperCase() + b.spec.label.slice(1) : 'Boat', kind: 'boat', rank: 4 }));
    this.sea.forEach((p, i) => { p.x = this.boats[i].pos.x; p.z = this.boats[i].pos.z; if (p !== this.card) put(p); });
    for (const { p, x, y } of this.seen) {
      const big = p === this.card || p === this.hover ? R + 3 : R, s = sprite(p.kind, big, dpr);
      ctx.drawImage(s, x - big - 2, y - big - 2, big * 2 + 4, big * 2 + 4);
      if (!p.id || !this.visited.has(p.id)) continue;
      // been there
      ctx.beginPath(); ctx.arc(x + big * 0.75, y - big * 0.75, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#23a455'; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = '#fff'; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x + big * 0.75 - 2.3, y - big * 0.75); ctx.lineTo(x + big * 0.75 - 0.6, y - big * 0.75 + 1.8); ctx.lineTo(x + big * 0.75 + 2.4, y - big * 0.75 - 1.8);
      ctx.lineWidth = 1.5; ctx.stroke();
    }
    for (const [n, x, y] of words) {
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.fillStyle = '#3f434a';
      ctx.strokeText(n, x, y); ctx.fillText(n, x, y);
    }
    if (this.goal && !(this.pin && this.pinned(this.goal))) {
      const [sx, sy] = toScreen(this.goal.x, this.goal.z);
      ctx.beginPath(); ctx.arc(sx, sy, 15, 0, Math.PI * 2); ctx.lineWidth = 4; ctx.strokeStyle = '#ffc928'; ctx.stroke();
    }
    if (this.city.home) {
      const [sx, sy] = toScreen(this.city.home.x, this.city.home.z);
      ctx.beginPath(); ctx.moveTo(sx, sy - 10); ctx.lineTo(sx + 10, sy - 1); ctx.lineTo(sx + 6.5, sy - 1); ctx.lineTo(sx + 6.5, sy + 8); ctx.lineTo(sx - 6.5, sy + 8); ctx.lineTo(sx - 6.5, sy - 1); ctx.lineTo(sx - 10, sy - 1); ctx.closePath();
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#2463a8'; ctx.lineWidth = 2.5; ctx.fill(); ctx.stroke();
    }
    if (this.card && (this.card.kind as string) === 'spot' && !this.pinned(this.card)) {
      const [x, y] = toScreen(this.card.x, this.card.z);
      ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,59,47,0.35)'; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = '#ff3b2f'; ctx.stroke();
    }
    if (this.pin) { const [x, y] = toScreen(this.pin.x, this.pin.z); drawPin(ctx, x, y, 10); }
    // player
    const [px, py] = toScreen(this.player.x, this.player.z);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(Math.PI - this.player.facing);
    ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(8.5, 8.5); ctx.lineTo(0, 4); ctx.lineTo(-8.5, 8.5); ctx.closePath();
    ctx.fillStyle = '#1e6fd9'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.fill(); ctx.stroke();
    ctx.restore();
    // the name of what the mouse is on
    const over = this.seen.find((s) => s.p === this.hover);
    if (over) {
      ctx.font = '600 13px system-ui, sans-serif';
      const n = over.p.name, a = ctx.measureText(n).width / 2 + 9, x = Math.min(w - a - 6, Math.max(a + 6, over.x)), y = over.y < 50 ? over.y + 30 : over.y - 30;
      ctx.beginPath(); ctx.roundRect(x - a, y - 13, a * 2, 26, 8); ctx.fillStyle = 'rgba(22,24,28,0.92)'; ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillText(n, x, y + 0.5);
    }
  }
  private sea: MapPlace[] | null = null;
}
