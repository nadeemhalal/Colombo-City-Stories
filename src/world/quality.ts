import { PHONE } from '../ui/device';
import * as THREE from 'three';
import type { Post } from './post';

export type Quality = 'high' | 'low';
const KEY = 'seeColombo.quality';

/** Integrated and mobile GPUs start on low quality; anything else on high. A saved choice wins. */
export function detectQuality(renderer: THREE.WebGLRenderer): Quality {
  // phones report chips such as "Apple GPU" that say nothing about how fast they are
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'high' || saved === 'low') return saved;
  } catch { /* storage blocked */ }
  if (PHONE) return 'low';
  const gl = renderer.getContext();
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
  return /Intel|Mali|Adreno|PowerVR|SwiftShader|llvmpipe|Basic Render/i.test(name) ? 'low' : 'high';
}

// The graphics stopped on this device before, or can hardly keep up: draw as little as possible from the start.
// (phones start afresh under a new name: what stopped them before was put right)
const GENTLE = PHONE ? 'seeColombo.light' : 'seeColombo.gentle';
let gentle = false;
try { gentle = localStorage.getItem(GENTLE) === '1'; } catch { /* storage blocked */ }
export const isGentle = () => gentle;

// A phone short of memory stops the page without a word, and then opens it again: if the last game ended with
// neither a goodbye nor a switch to another app, take the lighter way this time instead of stopping again.
const ALIVE = 'seeColombo.alive';
/** the last game on this phone was cut off */
export let cutOff = false;
if (PHONE) {
  const say = (on: boolean) => { try { if (on) localStorage.setItem(ALIVE, '1'); else localStorage.removeItem(ALIVE); } catch { /* storage blocked */ } };
  try { cutOff = localStorage.getItem(ALIVE) === '1'; } catch { /* storage blocked */ }
  if (cutOff) { gentle = true; try { localStorage.setItem(GENTLE, '1'); } catch { /* storage blocked */ } }
  say(!document.hidden);
  document.addEventListener('visibilitychange', () => say(!document.hidden));
  window.addEventListener('pagehide', () => say(false));
  window.addEventListener('pageshow', () => say(!document.hidden));
}
/** remember it until the player picks a quality */
export function goGentle(on: boolean) {
  gentle = on;
  try { if (on) localStorage.setItem(GENTLE, '1'); else localStorage.removeItem(GENTLE); } catch { /* storage blocked */ }
}

export function saveQuality(q: Quality) {
  try { localStorage.setItem(KEY, q); } catch { /* storage blocked */ }
}

/** dots per screen dot, step by step down for a device that can't keep up */
const STEPS: Record<Quality, number[]> = PHONE ? { low: [2, 1.7, 1.4, 1.1], high: [2.5, 2, 1.6, 1.3] } : { low: [1.25, 1, 0.86], high: [1.5, 1.25, 1] };
let step = 0, slowT = 0, fastT = 0, raises = 0, wait = 8, crawlT = 0;
/** the rate before the last step down, and what came of it; some devices are held to a low rate to save power, whatever they draw */
let before = 0, afterT = 0, afterN = 0, held = false;
/**
 * How much far-off detail is left out, 0 to 2. What slows most laptops down is how much there is to draw, not how
 * sharply it is drawn, so this comes before the picture gets coarser. It comes back after a long smooth stretch.
 */
export class Spare {
  level = 0;
  private slowT = 0; private fastT = 0; private wait = 12; private raises = 0;
  /** once in a while, with the rate since the last time; true when the level has changed */
  feel(fps: number, dt: number): boolean {
    // (next to nothing drawn: the window is covered by another one, or the computer was asleep)
    if (fps < 4) { this.slowT = 0; return false; }
    if ((this.wait -= dt) > 0) return false;
    this.slowT = fps < 36 ? this.slowT + dt : 0;
    this.fastT = fps > 52 ? this.fastT + dt : 0;
    if (this.slowT > 2.5 && this.level < 2) { this.level++; this.slowT = this.fastT = 0; this.wait = 3; return true; }
    // (only twice: else it would go back and forth for as long as he plays)
    if (this.fastT > 25 && this.level > 0 && this.raises < 2) { this.level--; this.raises++; this.slowT = this.fastT = 0; this.wait = 3; return true; }
    return false;
  }
  reset() { this.level = 0; this.slowT = this.fastT = this.raises = 0; this.wait = 4; }
}

/** draw fewer dots when the game can't keep up; true when the picture size should change */
export function easeDevice(q: Quality, fps: number, dt: number): boolean {
  if (document.hidden) { slowT = crawlT = 0; return false; }
  if (gentle) return false;
  // not while the first streets are still being built
  if ((wait -= dt) > 0) return false;
  // crawling: the driver stops a program whose pictures take seconds, so don't go down step by step
  crawlT = fps < 10 ? crawlT + dt : 0;
  if (crawlT > 2) { crawlT = 0; gentle = true; return true; }
  // did fewer dots help at all? If not, give the sharper picture back and leave it at that
  if (before) {
    afterT += dt; afterN += fps * dt;
    if (afterT < 5) return false;
    const gain = afterN / afterT / before;
    before = 0;
    if (gain < 1.07) { held = true; step--; return true; }
  }
  // back up again after a long smooth stretch, but only try that twice
  fastT = fps > 50 ? fastT + dt : 0;
  if (step > 0 && raises < 2 && fastT > 20) { fastT = 0; raises++; step--; return true; }
  if (held || step >= STEPS[q].length - 1) return false;
  slowT = fps < 28 ? slowT + dt : 0;
  if (slowT < 3) return false;
  slowT = 0; step++;
  before = fps; afterT = -1; afterN = -fps;
  return true;
}
/** another quality was chosen: start again */
export const resetEase = () => { step = 0; slowT = fastT = crawlT = 0; raises = 0; wait = 4; before = 0; held = false; };

/**
 * high: up to 1.5x pixel ratio, 4x multisampling, 2048 shadow map.
 * (and high too once two steps of far-off detail are gone, but for the pixel ratio)
 * low: up to 1.25x pixel ratio, FXAA instead of multisampling, 1024 shadow map.
 */
export function applyQuality(q: Quality, renderer: THREE.WebGLRenderer, post: Post, sun: THREE.DirectionalLight, spare = 0) {
  const low = q === 'low' || spare > 1;
  // a phone's screen is small but very dense: one picture dot per CSS pixel would look coarse there
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, gentle ? (PHONE ? 1.5 : Math.min(...STEPS[q])) : STEPS[q][step]));
  const size = renderer.getSize(new THREE.Vector2());
  renderer.setSize(size.x, size.y, false);
  post.setSamples(low || gentle ? 0 : 4);
  // a phone's chip draws in tiles, and reading the depth back is what costs it most
  post.grade.shading = !(PHONE && q === 'low') && !gentle;
  post.setSize(size.x, size.y);
  const res = low ? 1024 : 2048;
  // fewer dots to go round: spread them over a smaller area
  const cam = sun.shadow.camera, half = low ? 105 : 140;
  if (cam.right !== half) { cam.left = cam.bottom = -half; cam.right = cam.top = half; cam.updateProjectionMatrix(); }
  if (sun.shadow.mapSize.x !== res) {
    sun.shadow.mapSize.set(res, res);
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
  }
}
