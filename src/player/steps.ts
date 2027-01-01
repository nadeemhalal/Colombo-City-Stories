import type { Input } from './input';

/** the longest a single picture may take (s) and still be made up for: below eight a second the world slows down instead */
export const LONGEST = 0.125;
/** nothing that bumps into things moves for longer than this (s) at a time */
export const STEP = 0.05;

/** how many steps a picture that took `dt` seconds is walked through in: one, unless the game is struggling */
export const stepsFor = (dt: number) => Math.max(1, Math.ceil(dt / STEP - 1e-6));

/**
 * Goes through a long moment in short steps, so that on a slow computer he still moves at full speed, but never
 * through a wall. A key pressed counts once, in the first step. `go` returns true to stop there (after a crash).
 */
export function inSteps(dt: number, input: Pick<Input, 'again'>, go: (h: number) => boolean | void) {
  const n = stepsFor(dt);
  for (let i = 0; i < n; i++) {
    input.again = i > 0;
    if (go(dt / n)) break;
  }
  input.again = false;
}
