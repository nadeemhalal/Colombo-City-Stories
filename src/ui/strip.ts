/**
 * The black strip on an iPhone: opened from the Home Screen with the phone on its side, iOS can keep the height of the
 * upright status bar free, and the page can't draw there (WebKit bugs 336512 and 313800). No page can take it back;
 * turning the phone upright and back does. So say that, and only when it has happened.
 */
export function stripLeft(w: number, h: number, screenW: number, screenH: number): boolean {
  // (an iPhone's screen keeps its upright measures when it is turned)
  const lost = Math.min(screenW, screenH) - h;
  return w > h && lost > 30 && lost < 110;
}

/** only from the Home Screen: in Safari the bars take their room by right */
export const fromHomeScreen = () => /iPhone/.test(navigator.userAgent) && (navigator as { standalone?: boolean }).standalone === true;

export function watchStrip(hint: HTMLElement) {
  if (!fromHomeScreen()) return;
  let n = 0;
  setInterval(() => {
    // (not while the phone is still turning, or while he is typing: the keyboard takes its room too)
    const typing = /^(TEXTAREA|INPUT)$/.test(document.activeElement?.tagName ?? '');
    n = !typing && !document.hidden && stripLeft(innerWidth, innerHeight, screen.width, screen.height) ? n + 1 : 0;
    hint.classList.toggle('show', n > 2);
  }, 500);
}
