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
const GENTLE = 'seeColombo.gentle';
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
const STEPS: Record<Quality, number[]> = PHONE ? { low: [1.5, 1.2, 1, 0.8], high: [2, 1.6, 1.3, 1] } : { low: [1.25, 1, 0.86], high: [1.5, 1.25, 1] };
let step = 0, slowT = 0, fastT = 0, raises = 0, wait = 8, crawlT = 0;
/** draw fewer dots when the game can't keep up; true when the picture size should change */
export function easeDevice(q: Quality, fps: number, dt: number): boolean {
  if (document.hidden) { slowT = crawlT = 0; return false; }
  if (gentle) return false;
  // not while the first streets are still being built
  if ((wait -= dt) > 0) return false;
  // crawling: the driver stops a program whose pictures take seconds, so don't go down step by step
  crawlT = fps < 10 ? crawlT + dt : 0;
  if (crawlT > 2) { crawlT = 0; gentle = true; return true; }
  // back up again after a long smooth stretch, but only try that twice
  fastT = fps > 50 ? fastT + dt : 0;
  if (step > 0 && raises < 2 && fastT > 20) { fastT = 0; raises++; step--; return true; }
  if (step >= STEPS[q].length - 1) return false;
  slowT = fps < 28 ? slowT + dt : 0;
  if (slowT < 3) return false;
  slowT = 0; step++;
  return true;
}
/** another quality was chosen: start again */
export const resetEase = () => { step = 0; slowT = fastT = crawlT = 0; raises = 0; wait = 4; };

/**
 * high: up to 1.5x pixel ratio, 4x multisampling, 2048 shadow map.
 * low: up to 1.25x pixel ratio, FXAA instead of multisampling, 1024 shadow map.
 */
export function applyQuality(q: Quality, renderer: THREE.WebGLRenderer, post: Post, sun: THREE.DirectionalLight) {
  const low = q === 'low';
  // a phone's screen is small but very dense: one picture dot per CSS pixel would look coarse there
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, gentle ? (PHONE ? 1 : Math.min(...STEPS[q])) : STEPS[q][step]));
  const size = renderer.getSize(new THREE.Vector2());
  renderer.setSize(size.x, size.y, false);
  post.setSamples(low || gentle ? 0 : 4);
  // a phone's chip draws in tiles, and reading the depth back is what costs it most
  post.grade.shading = !(PHONE && low) && !gentle;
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
