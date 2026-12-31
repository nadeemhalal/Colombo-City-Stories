import type * as THREE from 'three';
import type { Look } from '../people/looks';
import type { Circle } from '../traffic/traffic';
import type { Line } from '../talk/talk';
import type { CityData } from '../types';
import type { Collision } from '../world/collision';
import type { Plan } from '../world/interiors';
import type { Episode } from '../ui/phone';
import type { Stage } from './episode1';
import type { Contact } from './people';

// Where a further episode plugs in. The game runs without one.

/** what a further episode can use besides the stage of the first */
export interface WideStage extends Stage {
  /** words at the bottom of the screen that nobody in particular says */
  think(title: string, line: Line, done?: () => void): void;
  /** the building he is in */
  inside(): string | null;
  /** minutes since midnight */
  now(): number;
  /** only walking: no running, jumping, fighting or telephone */
  calm(on: boolean): void;
  /** put this outfit on him by name; null: what he wore before */
  wear(name: string | null): void;
}
export interface FurtherEpisode {
  readonly on: boolean;
  readonly done: boolean;
  readonly title: string;
  entries(): Episode[];
  /** the call that starts it */
  ring(): void;
  /** the game was closed in the middle of it */
  resume(): boolean;
  stop(): void;
  prompt(): { text: string; go: () => void } | null;
  update(dt: number, t: number): void;
  circles(out: Circle[]): void;
  judge(): string;
  /** what somebody says on the telephone; null: what they would say anyway */
  answer(id: string): Line | null;
}
export interface Extra {
  cast: { id: string; look: Look }[];
  contacts: Contact[];
  talk: Record<string, [string, string][]>;
  /** before anything is built */
  prepare(city: CityData): void;
  /** where no grass grows */
  bare(x: number, z: number): boolean;
  build(collision: Collision): { group: THREE.Group; update(night: number): void };
  plans(): Plan[];
  episode(s: WideStage, ready: () => boolean): FurtherEpisode;
}

const found = import.meta.glob<{ extra: Extra }>('./private/index.ts', { eager: true });
export const EXTRA: Extra | null = Object.values(found)[0]?.extra ?? null;
