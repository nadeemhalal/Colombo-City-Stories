// What he has in his hand, for the tile at the top left: simple black and white drawings with a thick outline.
// All are drawn on a square of 100.

export type Held = 'fist' | 'rod' | 'phone' | 'dumbbell' | 'barbell' | 'grip' | 'food';
const INK = '#14121a', PAPER = '#fff';

/** a white shape with its outline */
const shape = (d: string, w = 5) => `<path d="${d}" fill="${PAPER}" stroke="${INK}" stroke-width="${w}"/>`;
const line = (d: string, w = 3, colour = INK) => `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${w}"/>`;
/** a thick bar with round ends and an outline */
const bar = (d: string, w: number, edge = 4.5) => line(d, w + edge * 2) + line(d, w, PAPER);
const box = (x: number, y: number, w: number, h: number, r: number, edge = 5) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${PAPER}" stroke="${INK}" stroke-width="${edge}"/>`;

const fist = `<g transform="rotate(-17 50 54)">` + shape('M35 76L33 118H75L71 74Z')
  + shape('M15 42C13 62 22 76 37 81C50 85 62 83 71 77C83 69 88 54 86 34L60 30Z')
  + box(13, 27, 19, 34, 9) + box(29.5, 17, 20, 46, 9.5) + box(47, 11.5, 20.5, 50, 9.7) + box(65, 13, 20, 40, 9.5)
  // the thumb, laid across the first two fingers, grows out of the hand without a line between them
  + `<path d="M79.5 39C75 41 73 42.5 71 44L48 50C37 53 39 67 50 67.5L66 66C72 65.5 77 62.5 81 58.5Z" fill="${PAPER}"/>`
  + line('M78.5 39.5C75 41 73 42.5 71 44L48 50C37 53 39 67 50 67.5L66 66C72 65.5 77 62.5 80.5 58.5', 5)
  + line('M46 54.5L54 52.3Q57 55.5 55.5 59.5L47 61', 2.4) + line('M50 73C45.5 74 43 77 42.5 80') + '</g>';

const rod = bar('M14 87L29 69', 8) + bar('M43 70L40 84L47 87', 3, 3.4) + bar('M31 66.5L39 57', 7)
  + shape('M37 55.5Q57 29 81 10Q63 35 42.5 60Z', 4)
  + line('M50 65Q57 56 54 45Q66 42 67.5 29Q78 26 81 11', 2.8)
  + `<circle cx="46" cy="69" r="9" fill="${PAPER}" stroke="${INK}" stroke-width="4.5"/>` + line('M39 64.5L53 73.5')
  + line('M81 11C91 24 82 40 85 54', 2.8) + line('M85 70V81A6.5 6.5 0 0 1 72 81L71.5 76.5L76 79', 4)
  + shape('M85 53C91 53 93 58 92.5 62.5C92 68 89 71.5 85 71.5C81 71.5 78 68 77.5 62.5C77 58 79 53 85 53Z', 3.8) + line('M77.5 62.5H92.5', 3.4);

const phone = `<g transform="rotate(12 50 50)">` + shape('M35 70L31 116H74L72 66Z') + shape('M24 56C22 70 28 82 40 86H66C76 82 82 70 80 52Z')
  + box(27, 7, 45, 76, 8) + `<rect x="34" y="17" width="31" height="54" rx="2" fill="${INK}"/>` + line('M40 27H52M40 35H59', 3.4, PAPER)
  + box(67, 36, 19, 14, 6.5, 4.5) + box(67, 48.5, 19, 14, 6.5, 4.5) + box(66, 61, 19, 14, 6.5, 4.5)
  + shape('M22 78C15 66 17 54 23 46C27 40 36 43 34 51L32.5 60C38 66 38 76 34 82Z') + '</g>';

const dumbbell = '<g transform="rotate(-32 50 50)">' + bar('M10 50H90', 6) + box(13, 33, 11, 34, 4) + box(23, 25, 13, 50, 4) + box(64, 25, 13, 50, 4) + box(76, 33, 11, 34, 4) + '</g>';
const barbell = '<g transform="rotate(-24 50 50)">' + bar('M-8 50H108', 2.6, 3.4) + box(6, 35, 7, 30, 3) + box(13, 26, 9, 48, 3.5) + box(78, 26, 9, 48, 3.5) + box(87, 35, 7, 30, 3) + '</g>';
const grip = bar('M50 -4V26', 2, 3) + `<circle cx="50" cy="37" r="8" fill="none" stroke="${INK}" stroke-width="12"/><circle cx="50" cy="37" r="8" fill="none" stroke="${PAPER}" stroke-width="3.6"/>`
  + bar('M14 76L36 54H64L86 76', 6) + bar('M14 76L27 63', 11) + bar('M86 76L73 63', 11);
const food = line('M34 31C28 25 40 21 34 13M51 28C45 22 57 18 51 10', 3.6) + bar('M72 46L90 16', 3.6, 4)
  + shape('M16 54C18 36 34 32 46 37C56 28 80 34 84 54Z') + line('M30 46H31M43 45H44M56 45H57M69 46H70', 4) + shape('M9 54H91C90 74 74 88 50 88C26 88 10 74 9 54Z');

const DRAWN: Record<Held, [say: string, art: string]> = {
  fist: ['nothing', fist], rod: ['fishing rod', rod], phone: ['phone', phone], dumbbell: ['dumbbells', dumbbell],
  barbell: ['barbell', barbell], grip: ['cable bar', grip], food: ['food', food],
};

/** shows it in the tile; does nothing while it stays the same */
export function showHeld(el: HTMLElement, what: Held) {
  if (el.dataset.held === what) return;
  el.dataset.held = what;
  const [say, art] = DRAWN[what];
  el.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true" stroke-linecap="round" stroke-linejoin="round">${art}</svg>`;
  el.setAttribute('aria-label', `In hand: ${say}`);
}
