/** The big block figures of the clock and the money, drawn here so that they look the same on every device. */
const GLYPHS: Record<string, string> = {
  0: '11111 11011 11011 11011 11011 11011 11111', 1: '1110 1110 0110 0110 0110 1111 1111', 2: '11111 00011 00011 11111 11000 11000 11111',
  3: '11111 00011 00011 01111 00011 00011 11111', 4: '11011 11011 11011 11111 00011 00011 00011', 5: '11111 11000 11000 11111 00011 00011 11111',
  6: '11111 11000 11000 11111 11011 11011 11111', 7: '11111 11111 00011 00110 00110 01100 01100', 8: '11111 11011 11011 11111 11011 11011 11111',
  9: '11111 11011 11011 11111 00011 00011 11111', ':': '00 11 11 00 11 11 00', '-': '000 000 000 111 111 000 000',
  R: '11110 11011 11011 11110 11110 11011 11011', s: '0000 0000 1111 1100 1111 0011 1111',
};

/** writes `text` (figures, a colon, "Rs") into `el`; `say` is what a screen reader is told */
export function blockText(el: HTMLElement, text: string, say = text) {
  if (el.dataset.v === text) return;
  el.dataset.v = text;
  let x = 0, d = '';
  for (const c of text) {
    const rows = GLYPHS[c]?.split(' ');
    if (!rows) continue;
    rows.forEach((row, y) => { for (const m of row.matchAll(/1+/g)) d += `M${(x + m.index).toFixed(1)} ${y}h${m[0].length}v${y < 6 ? 1.05 : 1}h-${m[0].length}z`; });
    x += rows[0].length + 1.1;
  }
  el.innerHTML = `<svg viewBox="-1 -1 ${(x + 0.9).toFixed(1)} 9" aria-hidden="true"><path d="${d}" fill="currentColor" stroke="#14171b" stroke-width="1.7" stroke-linejoin="round" paint-order="stroke"/></svg>`;
  el.setAttribute('role', 'img'); el.setAttribute('aria-label', say);
}
