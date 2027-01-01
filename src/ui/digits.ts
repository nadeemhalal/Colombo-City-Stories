/**
 * The big figures of the clock and the money. Each is one thick rounded line, drawn here rather than taken from a
 * font, so that they look the same on every device. The middle of the line runs from 0 to 8 down.
 */
const LOOP = 'M2 0H3A2 2 0 0 1 5 2V6A2 2 0 0 1 3 8H2A2 2 0 0 1 0 6V2A2 2 0 0 1 2 0Z';
const GLYPHS: Record<string, [width: number, line: string]> = {
  0: [5, LOOP], 1: [2.2, 'M0 1.5L2.2 0V8'],
  2: [5, 'M0 1.8A2 1.8 0 0 1 2 0H3A2 2 0 0 1 5 2V2.3A2.4 2.4 0 0 1 4.1 4.1L0 8H5'],
  3: [5, 'M0 0H5L2.5 3.3H3A2 2 0 0 1 5 5.300V6A2 2 0 0 1 3 8H2A2 2 0 0 1 0 6.5'],
  4: [5, 'M3.4 0L0 5.700H5M3.9 3.300V8'],
  5: [5, 'M4.7 0H.3V3.400H3A2 2 0 0 1 5 5.400V6A2 2 0 0 1 3 8H2A2 2 0 0 1 0 6.6'],
  6: [5, 'M4.7 0H2.500A2.5 2.5 0 0 0 0 2.500V6A2 2 0 0 0 2 8H3A2 2 0 0 0 5 6V5.500A2 2 0 0 0 3 3.500H0'],
  7: [5, 'M0 0H5L1.7 8'],
  8: [5, 'M2 0H3A1.9 1.9 0 0 1 3 3.800H2A1.9 1.9 0 0 1 2 0ZM2 3.800H3A2.1 2.1 0 0 1 3 8H2A2.1 2.1 0 0 1 2 3.800Z'],
  9: [5, 'M.3 8H2.500A2.5 2.5 0 0 0 5 5.500V2A2 2 0 0 0 3 0H2A2 2 0 0 0 0 2V2.500A2 2 0 0 0 2 4.500H5'],
  ':': [0, 'M0 2.200V2.300M0 5.700V5.8'], ',': [0.5, 'M.5 7.700L0 9.2'], '-': [3, 'M0 4H3'],
  R: [4.8, 'M0 8V0H2.800A2 2 0 0 1 2.8 4.300H0M2.6 4.300L4.8 8'],
  s: [3.4, 'M3.4 3.600Q3 3 1.7 3Q0 3 0 4.250Q0 5.4 1.7 5.500Q3.4 5.6 3.4 6.750Q3.4 8 1.7 8Q.3 8 0 7.3'],
};
const GAP = 2.9;
let made = 0;

/** writes `text` (figures, a colon, a comma, "Rs") into `el`; `say` is what a screen reader is told */
export function blockText(el: HTMLElement, text: string, say = text) {
  if (el.dataset.v === text) return;
  el.dataset.v = text;
  let x = 0, d = '';
  for (const c of text) {
    const g = GLYPHS[c];
    if (!g) { x += c === ' ' ? 1.6 : 0; continue; }
    d += `<path transform="translate(${x.toFixed(2)} 0)" d="${g[1]}"/>`;
    x += g[0] + GAP;
  }
  const id = `shine${++made}`;
  el.innerHTML = `<svg viewBox="-2 -2 ${(x - GAP + 4).toFixed(2)} 12.2" aria-hidden="true" fill="none" stroke-linecap="round" stroke-linejoin="round">`
    + `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="-1" y2="9"><stop offset=".1" stop-color="#fff" stop-opacity=".62"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".2"/></linearGradient>`
    + `<g stroke="#14121a" stroke-width="3.7">${d}</g><g stroke="currentColor" stroke-width="1.9">${d}</g><g stroke="url(#${id})" stroke-width="1.9">${d}</g></svg>`;
  el.setAttribute('role', 'img'); el.setAttribute('aria-label', say);
}
