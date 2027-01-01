/**
 * Counts visits with GoatCounter (https://www.goatcounter.com): no cookies, no names, nothing about what a
 * player does beyond the steps below. Put the site code here (the "mycode" in mycode.goatcounter.com).
 * While it is empty nothing is loaded and nothing is sent. Local copies of the game are never counted.
 */
const SITE = '';

/** minutes of unpaused play that are worth knowing about */
const MINUTES = [5, 20];

type Counter = { count?: (v: { path: string; title: string; event: boolean }) => void };

const waiting: [string, string][] = [];
let played = 0, next = 0;

function send(): void {
  const counter = (window as { goatcounter?: Counter }).goatcounter;
  if (!counter?.count) return;
  for (const [path, title] of waiting.splice(0)) counter.count({ path, title, event: true });
}

function event(path: string, title: string): void {
  if (!SITE) return;
  waiting.push([path, title]);
  send();
}

/** counts the visit itself; the script does that when it arrives */
export function countVisit(): void {
  if (!SITE) return;
  const s = document.createElement('script');
  s.async = true;
  s.src = 'https://gc.zgo.at/count.v5.js';
  s.integrity = 'sha384-atnOLvQb9t+jTSipvd75X2yginT4PjVbqDdlJAmxMm+wYElFmeR6EmLP5bYeoRVQ';
  s.crossOrigin = 'anonymous';
  s.dataset.goatcounter = `https://${SITE}.goatcounter.com/count`;
  s.addEventListener('load', send);
  document.head.appendChild(s);
}

/** the city has loaded and the player has pressed a key */
export function countStart(): void { event('started-playing', 'Started playing'); }

/** call every frame with the seconds of play since the last one */
export function countPlay(seconds: number): void {
  played += seconds;
  if (next < MINUTES.length && played >= MINUTES[next] * 60) {
    const m = MINUTES[next++];
    event(`played-${m}-minutes`, `Played ${m} minutes`);
  }
}
