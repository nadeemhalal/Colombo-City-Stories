import type { Venue } from './venues';

// Where the police and the ambulances belong: the three stations and the three hospitals (their buildings are in venues.ts).

export interface Site {
  id: string; name: string; kind: 'hospital' | 'police'; free: boolean; er: boolean; minor: boolean;
  /** in front of the door, and the way out of it */
  x: number; z: number; h: number;
  /** middle of the front at the wall, outwards normal, its width and how far the porch comes out */
  wx: number; wz: number; nx: number; nz: number; w: number; d: number;
}

export class Services {
  readonly sites: Site[];
  constructor(venues: Venue[]) {
    this.sites = venues.filter((v) => v.kind === 'hospital' || v.kind === 'police').map((v) => ({
      id: v.id, name: v.name, kind: v.kind as 'hospital' | 'police', free: true, er: true, minor: false, x: v.x + v.nx * 2.2, z: v.z + v.nz * 2.2, h: Math.atan2(v.nx, v.nz), wx: v.x, wz: v.z, nx: v.nx, nz: v.nz, w: v.w, d: 3,
    }));
  }
  /** where somebody badly hurt is taken */
  ward(x: number, z: number): Site {
    return this.sites.filter((s) => s.kind === 'hospital').sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
  }
}
