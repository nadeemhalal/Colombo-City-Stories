// The words that come and go at the top of the screen. On a phone they stand under one another in one
// column (#msgs), so they can never lie on top of each other, and besides the job only one shows at a time.

/** the first of these that is up is the one that shows; the others wait their turn */
const TURNS = ['choice', 'banner', 'job-toast', 'card', 'phone-note', 'tip'];

/** on a phone: something more pressing has the screen, so this message (and its clock) waits */
export function waits(id: string) {
  if (!document.body.classList.contains('touch')) return false;
  return TURNS.slice(0, TURNS.indexOf(id)).some((q) => document.getElementById(q)!.classList.contains('show'));
}

/** a tap on a message puts it away */
export function tapAway(away: Record<string, () => void>) {
  for (const [id, go] of Object.entries(away)) document.getElementById(id)!.addEventListener('click', go);
}
