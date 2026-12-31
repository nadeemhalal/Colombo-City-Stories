import { SEA_BLUE, around, paintAround } from './mapLand';
import type { CityData } from '../types';
import { mapBounds } from '../world/airportSite';
import { MAP_MPP, type RoadLabel } from './mapRender';
import { drawPin, landmarkKind, sprite, type MapKind } from './mapIcons';

/** Rotating circular minimap: camera forward is always up. */
export class Minimap {
  private ctx: CanvasRenderingContext2D;
  private size = 210;
  private dpr = Math.min(window.devicePixelRatio || 1, 2);
  zoom = 1.1; // screen px per map px
  /** job markers (taxi pick-up, drop-off): pinned to the rim when off the map */
  markers: { x: number; z: number; color: string }[] = [];
  /** the player's own marker */
  pin: { x: number; z: number } | null = null;
  /** a line to follow: x, z pairs */
  route: number[] | null = null;
  shops: { x: number; z: number; kind: string }[] = [];
  /** what he owns, and what is for sale */
  estate: { x: number; z: number; kind: string }[] = [];

  /** the label up for each street: one at a time, and the same one for as long as it is in view */
  private bounds: CityData['bounds'];
  private shown = new Map<string, RoadLabel>();

  constructor(el: HTMLCanvasElement, private map: HTMLCanvasElement, private labels: RoadLabel[], private city: CityData, private visited: Set<string>) {
    this.bounds = mapBounds(city.bounds);
    el.width = this.size * this.dpr;
    el.height = this.size * this.dpr;
    el.style.width = el.style.height = `${this.size}px`;
    this.ctx = el.getContext('2d')!;
  }

  draw(px: number, pz: number, camYaw: number, facing: number) {
    const ctx = this.ctx, S = this.size, R = S / 2;
    const { minX, minZ } = this.bounds;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, S, S);
    ctx.save();
    ctx.beginPath();
    ctx.arc(R, R, R - 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = SEA_BLUE;
    ctx.fillRect(0, 0, S, S);

    // keep the same metres-per-pixel on screen whatever resolution the map was drawn at
    const zm = (this.zoom * MAP_MPP) / 2;
    const mx = (px - minX) / MAP_MPP, mz = (pz - minZ) / MAP_MPP;
    ctx.translate(R, R);
    ctx.rotate(camYaw);
    ctx.scale(zm, zm);
    // (the country round the city, only when some of it is in view)
    const reach = R / zm;
    if (mx < reach || mz < reach || mx > this.map.width - reach || mz > this.map.height - reach) { ctx.save(); ctx.scale(1 / MAP_MPP, 1 / MAP_MPP); ctx.translate(-px, -pz); paintAround(ctx, around(this.city)); ctx.restore(); }
    ctx.drawImage(this.map, -mx, -mz);

    if (this.route) {
      const p = this.route;
      ctx.beginPath();
      for (let i = 0; i < p.length; i += 2) ctx.lineTo((p[i] - px) / MAP_MPP, (p[i + 1] - pz) / MAP_MPP);
      ctx.lineJoin = ctx.lineCap = 'round';
      ctx.lineWidth = 7 / zm; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.stroke();
      ctx.lineWidth = 4 / zm; ctx.strokeStyle = '#1787d8'; ctx.stroke();
    }
    // the same signs as on the big map, upright
    const sign = (sx: number, sz: number, kind: MapKind, been = false) => {
      const x = (sx - px) / MAP_MPP, z = (sz - pz) / MAP_MPP;
      if (Math.hypot(x, z) * zm > R + 8) return;
      ctx.save(); ctx.translate(x, z); ctx.rotate(-camYaw); ctx.scale(1 / zm, 1 / zm);
      ctx.drawImage(sprite(kind, 8, this.dpr), -10, -10, 20, 20);
      if (been) { ctx.beginPath(); ctx.arc(6, -6, 3, 0, Math.PI * 2); ctx.fillStyle = '#23a455'; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = '#fff'; ctx.stroke(); }
      ctx.restore();
    };
    for (const q of this.estate) sign(q.x, q.z, q.kind as MapKind);
    for (const q of this.shops) {
      sign(q.x, q.z, q.kind as MapKind);
    }

    // landmarks
    for (const l of this.city.landmarks) {
      sign(l.x, l.z, landmarkKind(l.id), this.visited.has(l.id));
    }
    ctx.restore();

    // street names, upright
    ctx.save();
    ctx.font = '600 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const cos = Math.cos(camYaw), sin = Math.sin(camYaw);
    const inView = new Map<string, { lb: RoadLabel; d: number }>();
    for (const lb of this.labels) {
      const d = (Math.hypot(lb.x - px, lb.z - pz) / MAP_MPP) * zm;
      if (d > R - 18) continue;
      const was = inView.get(lb.n);
      if (!was || this.shown.get(lb.n) === lb || (d < was.d && this.shown.get(lb.n) !== was.lb)) inView.set(lb.n, { lb, d });
    }
    this.shown.clear();
    for (const [n, { lb }] of inView) {
      this.shown.set(n, lb);
      const dx = ((lb.x - px) / MAP_MPP) * zm, dz = ((lb.z - pz) / MAP_MPP) * zm;
      const sx = dx * cos - dz * sin, sy = dx * sin + dz * cos;
      let a = lb.a + camYaw;
      a = Math.atan2(Math.sin(a), Math.cos(a));
      if (a > Math.PI / 2) a -= Math.PI;
      if (a < -Math.PI / 2) a += Math.PI;
      ctx.save();
      ctx.translate(R + sx, R + sy);
      ctx.rotate(a);
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.fillStyle = lb.major ? '#5a3d00' : '#333';
      ctx.strokeText(lb.n, 0, 0);
      ctx.fillText(lb.n, 0, 0);
      ctx.restore();
    }
    ctx.restore();

    // job markers, upright; ones beyond the rim sit on it pointing the way
    const cs = Math.cos(camYaw), sn = Math.sin(camYaw);
    if (this.city.home) {
      // home: a little white house, on the rim when it is off the map
      const dx = ((this.city.home.x - px) / MAP_MPP) * zm, dz = ((this.city.home.z - pz) / MAP_MPP) * zm;
      let sx = dx * cs - dz * sn, sy = dx * sn + dz * cs;
      const d = Math.hypot(sx, sy), lim = R - 10;
      if (d > lim) { sx *= lim / d; sy *= lim / d; }
      ctx.save(); ctx.translate(R + sx, R + sy);
      ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(7, -0.5); ctx.lineTo(4.5, -0.5); ctx.lineTo(4.5, 6); ctx.lineTo(-4.5, 6); ctx.lineTo(-4.5, -0.5); ctx.lineTo(-7, -0.5); ctx.closePath();
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#2463a8'; ctx.lineWidth = 2; ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    if (this.pin) {
      const dx = ((this.pin.x - px) / MAP_MPP) * zm, dz = ((this.pin.z - pz) / MAP_MPP) * zm, d = Math.hypot(dx, dz), k = Math.min(1, (R - 9) / (d || 1));
      const x = (dx * cs - dz * sn) * k, y = (dx * sn + dz * cs) * k;
      drawPin(ctx, R + x, Math.max(20, R + y + (k < 1 ? 7 : 0)), 6);
    }
    for (const mk of this.markers) {
      const dx = ((mk.x - px) / MAP_MPP) * zm, dz = ((mk.z - pz) / MAP_MPP) * zm;
      let sx = dx * cs - dz * sn, sy = dx * sn + dz * cs;
      const d = Math.hypot(sx, sy), lim = R - 12;
      if (d > lim) { sx *= lim / d; sy *= lim / d; }
      ctx.beginPath();
      ctx.arc(R + sx, R + sy, 6.5, 0, Math.PI * 2);
      ctx.fillStyle = mk.color;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#1b1b1b';
      ctx.stroke();
    }

    // player arrow
    ctx.save();
    ctx.translate(R, R);
    ctx.rotate(Math.PI - facing + camYaw);
    ctx.beginPath();
    ctx.moveTo(0, -8); ctx.lineTo(6, 6); ctx.lineTo(0, 3); ctx.lineTo(-6, 6); ctx.closePath();
    ctx.fillStyle = '#1e6fd9';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.fill(); ctx.stroke();
    ctx.restore();

    // north marker
    const nx = R + Math.sin(camYaw) * (R - 11), ny = R - Math.cos(camYaw) * (R - 11);
    ctx.beginPath();
    ctx.arc(nx, ny, 8, 0, Math.PI * 2);
    ctx.fillStyle = '#222';
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', nx, ny + 0.5);

    ctx.beginPath();
    ctx.arc(R, R, R - 2, 0, Math.PI * 2);
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(20,20,20,0.75)';
    ctx.stroke();
  }
}
