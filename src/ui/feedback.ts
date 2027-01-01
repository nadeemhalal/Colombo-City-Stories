/**
 * The feedback page of the pause menu. Nothing is sent by the game itself: the player shares or copies the message,
 * or opens it in a new tab, and sees all of it first.
 */

/** A form of our own (a Google Form, say), best with FIELD as the name of its text box ("entry.123"). Empty: GitHub, where it is public. */
const FORM = '', FIELD = '';
const GITHUB = 'https://github.com/nadeemhalal/Colombo-City-Stories/issues/new';
/** longer addresses are cut off by some browsers and refused by some sites */
const MOST = 1500;

export interface Facts { place: string; fps: string; quality: string; build: string }

/** "Chrome on Android": enough to find a fault by, and nothing that tells one player from another */
export function device(ua: string, touch = false): string {
  const on = /iPhone|iPod/.test(ua) ? 'iPhone' : /iPad/.test(ua) || (/Macintosh/.test(ua) && touch) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /CrOS/.test(ua) ? 'Chromebook' : /Linux/.test(ua) ? 'Linux' : 'another device';
  const by = /Edg/.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /OPR\//.test(ua) ? 'Opera' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'another browser';
  return `${by} on ${on}`;
}

export function message(words: string, f: Facts, on: string, screen: string): string {
  return `Colombo City Stories feedback\n\n${words.trim()}\n\n${[on, `screen ${screen}`, `graphics ${f.quality}`, f.fps, f.place && `near ${f.place}`, `version ${f.build}`].filter(Boolean).join(', ')}`;
}

export function address(text: string): string {
  const u = new URL(FORM || GITHUB), t = text.length > MOST ? `${text.slice(0, MOST)}…` : text;
  if (!FORM) { u.searchParams.set('title', 'Feedback'); u.searchParams.set('body', t); } else if (FIELD) u.searchParams.set(FIELD, t);
  return u.href;
}

export class Feedback {
  constructor(facts: () => Facts) {
    const $ = (id: string) => document.getElementById(id)!, box = $('fb-words') as HTMLTextAreaElement, note = $('fb-note');
    const share = $('fb-share'), copy = $('fb-copy'), open = $('fb-open');
    const text = () => message(box.value, facts(), device(navigator.userAgent, navigator.maxTouchPoints > 1), `${innerWidth}x${innerHeight}`);
    const ready = () => { if (box.value.trim()) return true; note.textContent = 'Write a few words first.'; box.focus(); return false; };
    share.hidden = typeof navigator.share !== 'function';
    open.textContent = FORM ? 'Open the feedback form' : 'Post on GitHub';
    box.addEventListener('input', () => (note.textContent = ''));
    share.addEventListener('click', () => { if (ready()) navigator.share({ text: text() }).then(() => (note.textContent = 'Thank you!'), () => {}); });
    copy.addEventListener('click', () => {
      if (!ready()) return;
      const fail = () => (note.textContent = 'Your browser did not allow copying. Select the words and copy them yourself.');
      if (!navigator.clipboard) { fail(); return; }
      navigator.clipboard.writeText(text()).then(() => (note.textContent = 'Copied. Paste it to whoever sent you the game.'), fail);
    });
    open.addEventListener('click', () => { if (ready()) window.open(address(text()), '_blank', 'noopener'); });
  }
}
