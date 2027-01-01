import { read, rs, store } from '../game/wallet';
import type { Line, Reply } from '../talk/talk';
import { waits } from './messages';
import { CONTACTS, contact, FEED, SMALL_TALK, TIKTOKS, type Contact } from '../story/people';

// Midan's smartphone: calls, messages, a camera with a gallery, and made-up Facebook and TikTok feeds.
// Nothing leaves the game: the posts, the people and the likes are all invented.

type App = 'home' | 'dial' | 'contacts' | 'contact' | 'messages' | 'thread' | 'camera' | 'gallery' | 'photo' | 'facebook' | 'tiktok' | 'story' | 'estate' | 'call';
interface Msg { me?: boolean; text?: string; photo?: number; t: number }
interface Photo { id: number; src: string; where: string; t: number }
interface Post { photo: number; text: string; likes: number; to: 'facebook' | 'tiktok' }
interface Saved { threads: Record<string, Msg[]>; unread: Record<string, number>; posts: Post[]; liked: string[]; recent: { id: string; in?: boolean; missed?: boolean; t: number }[] }
export interface Need { title: string; about: string; done: string; cost: number; paid: number; pay(sum: number): void }
export interface Episode { title: string; about: string; state: 'play' | 'on' | 'done' | 'soon'; start?: () => void; stop?: () => void }
/** what he owns and what he could buy, for the app */
export interface EstateView { total: string; day: string; parts: [string, string][]; groups: { title: string; none: string; rows: { name: string; note: string; about?: string; does: [string, () => void][] }[] }[] }
interface Call { who: Contact; state: 'in' | 'out' | 'on' | 'over'; t: number; line: Line | null; begin: () => Line | null; missed?: () => void; nobody?: boolean }

const KEY = 'seeColombo.phone', PHOTOS = 'seeColombo.photos', KEEP = 10;
const load = <T>(key: string, or: T): T => { try { return { ...or, ...JSON.parse(read(key) ?? '{}') } as T; } catch { return or; } };
const el = (tag: string, cls = '', text = '', ...kids: Node[]) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; e.append(...kids); return e; };
const time = (m: number) => { const t = Math.floor(((m % 1440) + 1440) % 1440); return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
const many = (n: number) => (n < 1000 ? String(n) : `${(n / 1000).toFixed(n < 10000 ? 1 : 0)}K`);
const APPS: [App, string, string, string][] = [
  ['dial', '📞', 'Phone', '#2fae5a'], ['messages', '💬', 'Messages', '#2b8ae6'], ['contacts', '👤', 'Contacts', '#8a7a68'], ['camera', '📷', 'Camera', '#50555e'],
  ['gallery', '🖼️', 'Photos', '#c9553d'], ['facebook', '👥', 'Facebook', '#1877f2'], ['tiktok', '🎵', 'TikTok', '#101014'], ['estate', '🏠', 'Property', '#0b8f5a'], ['story', '🎬', 'Story', '#a3701a'],
];

export class Phone {
  open = false;
  app: App = 'home';
  /** the camera app: which way it points and how far it is zoomed in */
  selfie = false;
  zoom = 1;
  /** a picture is wanted at the end of this frame */
  shoot = false;
  paused = false;
  /** whoever is rung picks up with this (null: nobody answers) */
  answer: (id: string) => Line | null = () => null;
  /** looks at each picture taken; returns something to say about it */
  onPhoto: () => string = () => '';
  /** a picture that somebody is waiting for */
  wants: { to: string; label: string; sent: (photo: number) => void } | null = null;
  needs: () => Need[] = () => [];
  /** Grace is home */
  together: () => boolean = () => false;
  funds: () => number = () => 0;
  estate: () => EstateView | null = () => null;
  goHome: () => void = () => {};
  startOver: () => void = () => {};
  private sure = false;
  episodes: () => Episode[] = () => [];
  sfx: (kind: 'ring' | 'dial' | 'msg' | 'shutter' | 'tap') => void = () => {};
  /** the phone took or gave back the mouse */
  onMouse: (phone: boolean) => void = () => {};
  toast: (text: string) => void = () => {};
  /** how many messages wait */
  onBadge: (n: number) => void = () => {};
  /** the one thing to do next */
  next: () => string = () => '';
  private s = load<Saved>(KEY, { threads: {}, unread: {}, posts: [], liked: [], recent: [] });
  private photos = load<{ list: Photo[] }>(PHOTOS, { list: [] }).list;
  private offers: Record<string, { text: string; go: () => void }[]> = {};
  private call: Call | null = null;
  private arg = '';
  private digits = '';
  private tik = 0;
  private now = 0;
  private beep = 0;
  private mouse = false;
  private note = 0;
  private root = el('div'); private screen = el('div', 'screen'); private clock = el('b'); private finder = el('div'); private hint = el('p');
  private later: { t: number; go: () => void }[] = [];

  constructor() {
    this.root.id = 'phone';
    const back = this.button('', '‹ Back', () => this.back()), home = this.button('', '●', () => this.go('home')), shut = this.button('', 'Close ✕', () => this.close());
    this.root.append(el('div', 'bar', '', this.clock, el('span', '', 'Lanka 4G ▂▄▆  83%')), this.screen, el('div', 'nav', '', back, home, shut));
    this.finder.id = 'finder';
    const shot = this.button('shutter', '', () => (this.shoot = true)); shot.setAttribute('aria-label', 'Take the photo');
    this.finder.append(el('i', 'grid'), this.hint, el('div', 'row', '', this.button('', 'Photos', () => this.go('gallery')), this.button('', '−', () => this.wheel(1)), shot, this.button('', '+', () => this.wheel(-1)), this.button('', 'Flip', () => (this.selfie = !this.selfie)), this.button('', 'Close', () => this.close())));
    document.getElementById('hud')!.after(this.root, this.finder);
    // buttons must not keep the keyboard, or Space would press them again
    for (const r of [this.root, this.finder]) r.addEventListener('mousedown', (e) => e.preventDefault());
    this.screen.addEventListener('wheel', (e) => { if (this.app === 'tiktok') this.swipe(Math.sign(e.deltaY)); }, { passive: true });
    let y0 = 0;
    this.screen.addEventListener('touchstart', (e) => { y0 = e.touches[0].clientY; }, { passive: true });
    this.screen.addEventListener('touchend', (e) => { const d = y0 - e.changedTouches[0].clientY; if (this.app === 'tiktok' && Math.abs(d) > 45) this.swipe(Math.sign(d)); }, { passive: true });
    window.addEventListener('keydown', (e) => { if (this.key(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  }

  // ---------------------------------------------------------------- open, close, move about
  private button(cls: string, text: string, go: () => void, ...kids: Node[]) {
    const b = el('button', cls, text, ...kids) as HTMLButtonElement;
    b.type = 'button';
    b.addEventListener('click', () => { this.sfx('tap'); go(); });
    return b;
  }
  /** the player takes it out: the mouse belongs to the phone until it is put away */
  toggle() { if (this.open && !(this.call?.state === 'in')) this.close(); else { this.take(true); this.go(this.call ? 'call' : 'home'); } }
  private take(mouse: boolean) {
    this.open = true;
    if (mouse && !this.mouse) { this.mouse = true; this.onMouse(true); }
    document.body.classList.add('phoning');
  }
  close() {
    if (!this.open) return;
    if (this.call) this.hangUp();
    this.open = false; this.app = 'home';
    document.body.classList.remove('phoning', 'shooting');
    this.giveBack();
  }
  private giveBack() { if (this.mouse) { this.mouse = false; this.onMouse(false); } }
  private back() {
    const up: Partial<Record<App, App>> = { contact: 'contacts', thread: 'messages', photo: 'gallery', gallery: 'home' };
    if (this.app === 'home') this.close(); else this.go(up[this.app] ?? 'home', '');
  }
  go(app: App, arg = this.arg) {
    if (this.call && app !== 'call') this.hangUp();
    this.app = app; this.arg = arg; this.sure = false;
    const cam = app === 'camera';
    document.body.classList.toggle('shooting', cam);
    if (cam) { this.zoom = 1; this.hint.textContent = this.wants ? this.wants.label : document.body.classList.contains('touch') ? 'White button takes the photo · + and − zoom' : 'Click or Enter takes the photo · wheel zooms · X flips · Backspace leaves'; this.giveBack(); }
    else if (this.open && !this.mouse && !this.call) { this.mouse = true; this.onMouse(true); }
    this.draw();
  }
  wheel(d: number) { this.zoom = Math.min(5, Math.max(1, this.zoom * (d > 0 ? 0.85 : 1.18))); }
  private swipe(d: number) { const n = this.clips().length; this.tik = (this.tik + d + n) % n; this.draw(); }

  /** true when the phone took the key */
  private key(code: string): boolean {
    if (!this.open || this.paused || code === 'KeyP' || code === 'Escape') return false;
    const enter = code === 'Enter' || code === 'NumpadEnter', n = /^(?:Digit|Numpad)(\d)$/.exec(code)?.[1];
    if (this.app === 'camera') {
      if (enter) this.shoot = true; else if (code === 'KeyX') this.selfie = !this.selfie; else if (code === 'Backspace') this.back(); else return false;
      return true;
    }
    if (this.call) {
      const b = [...this.screen.querySelectorAll('button')];
      const pick = enter ? 0 : n ? Number(n) - 1 : -1;
      if (pick < 0) return false;
      b[pick]?.click();
      return true;
    }
    if (code === 'Backspace') { if (this.app === 'dial' && this.digits) { this.digits = this.digits.slice(0, -1); this.draw(); } else this.back(); return true; }
    if (this.app === 'dial' && n) { this.press(n); return true; }
    if (this.app === 'tiktok' && (code === 'ArrowDown' || code === 'ArrowUp')) { this.swipe(code === 'ArrowDown' ? 1 : -1); return true; }
    if (!enter && !code.startsWith('Arrow')) return false;
    // arrows go from button to button, Enter presses
    const all = [...this.screen.querySelectorAll('button')], at = all.find((b) => b.classList.contains('at'));
    if (enter) { at?.click(); return true; }
    if (!all.length) return true;
    const dir = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[code] ?? [0, 0], o = at?.getBoundingClientRect();
    let best = at ?? all[0], bs = Infinity;
    if (o) for (const b of all) {
      const r = b.getBoundingClientRect(), dx = r.x + r.width / 2 - o.x - o.width / 2, dy = r.y + r.height / 2 - o.y - o.height / 2, a = dx * dir[0] + dy * dir[1], c = Math.abs(dx * dir[1]) + Math.abs(dy * dir[0]);
      if (b !== at && a > 4 && a + c * 2.5 < bs) { bs = a + c * 2.5; best = b; }
    }
    at?.classList.remove('at'); best.classList.add('at'); best.scrollIntoView({ block: 'nearest' });
    return true;
  }

  // ---------------------------------------------------------------- calls
  /** somebody rings Midan. missed: not answered, or turned down */
  ring(id: string, begin: () => Line | null, missed: () => void) {
    if (this.call) return false;
    if (this.app === 'camera') this.go('home');
    this.call = { who: contact(id), state: 'in', t: 0, line: null, begin, missed };
    this.beep = 0;
    this.take(false);
    this.app = 'call'; this.draw();
    return true;
  }
  /** some numbers do something else; true when this was one of them */
  special: (digits: string) => Promise<boolean> = async () => false;
  private async tryNumber(d: string) {
    this.draw();
    const done = await this.special(d).catch(() => false);
    if (!done && this.open && this.app === 'dial' && !this.call) this.dial(`n${d}`);
  }
  dial(id: string) {
    const who = contact(id);
    this.call = { who, state: 'out', t: 0, line: null, begin: () => this.answer(id) };
    this.beep = 0;
    this.s.recent.unshift({ id, t: this.now }); this.s.recent.length = Math.min(12, this.s.recent.length);
    this.save();
    this.app = 'call'; this.draw();
  }
  private pickUp() {
    const c = this.call!;
    c.state = 'on'; c.t = 0; c.line = c.begin();
    if (c.missed) { this.s.recent.unshift({ id: c.who.id, in: true, t: this.now }); this.save(); }
    c.missed = undefined;
    if (!c.line) { c.state = 'over'; c.nobody = true; }
    this.draw();
  }
  hangUp() {
    const c = this.call;
    if (!c) return;
    this.call = null;
    if (c.missed) { this.s.recent.unshift({ id: c.who.id, in: true, missed: true, t: this.now }); this.save(); c.missed(); }
  }
  /** the call is over: back to what the phone was doing, or into the pocket if it only came out to ring */
  private endCall() { this.hangUp(); if (this.mouse) this.go('home'); else this.close(); }
  get calling() { return this.call?.state ?? null; }

  // ---------------------------------------------------------------- messages
  message(id: string, text: string, replies: { text: string; go: () => void }[] = []) {
    (this.s.threads[id] ??= []).push({ text, t: this.now });
    this.offers[id] = replies;
    if (this.open && this.app === 'thread' && this.arg === id) this.draw();
    else {
      this.s.unread[id] = (this.s.unread[id] ?? 0) + 1;
      this.note = 7;
      const n = document.getElementById('phone-note')!;
      n.replaceChildren(el('b', '', contact(id).name), el('span', '', text));
      if (this.open && this.app !== 'call' && this.app !== 'camera') this.draw();
    }
    this.sfx('msg');
    this.save();
  }
  /** the notice of a new message is put away; the message itself stays unread */
  hush() { this.note = 0; }
  private say(id: string, m: Msg) { (this.s.threads[id] ??= []).push({ me: true, ...m }); this.save(); }
  after(secs: number, go: () => void) { this.later.push({ t: secs, go }); }
  /** something from this person has not been read */
  waiting(id: string) { return !!this.s.unread[id]; }
  get unread() { return Object.values(this.s.unread).reduce((a, b) => a + b, 0); }

  // ---------------------------------------------------------------- photos
  /** the newest picture that shows what was asked for */
  private good = -1;
  private deliver(id: number) {
    const w = this.wants;
    if (!w) return;
    if (id === this.good) { this.wants = null; w.sent(id); }
    else this.after(2, () => this.message(w.to, 'I can’t use this one. I need to see their faces.'));
  }
  addPhoto(src: string, where: string) {
    const id = (this.photos[0]?.id ?? 0) + 1;
    this.photos.unshift({ id, src, where, t: this.now });
    this.photos.length = Math.min(KEEP, this.photos.length);
    store(PHOTOS, JSON.stringify({ list: this.photos }));
    this.sfx('shutter');
    this.finder.classList.remove('flash'); void this.finder.offsetWidth; this.finder.classList.add('flash');
    const about = this.onPhoto();
    if (about === 'ok') { this.good = id; this.go('photo', String(id)); } else this.hint.textContent = about || 'Saved to Photos.';
  }

  // ---------------------------------------------------------------- every frame
  update(dt: number, minutes: number) {
    this.now = minutes;
    const c = this.call, t = time(minutes);
    if (this.clock.textContent !== t) { this.clock.textContent = t; if (this.app === 'home') { const b = this.screen.querySelector('.big'); if (b) b.textContent = t; } }
    for (const l of this.later) l.t -= dt;
    const due = this.later.filter((l) => l.t <= 0);
    this.later = this.later.filter((l) => l.t > 0);
    for (const l of due) l.go();
    if (c) {
      c.t += dt;
      if ((c.state === 'in' || c.state === 'out') && (this.beep -= dt) <= 0) { this.beep = c.state === 'in' ? 2.4 : 2; this.sfx(c.state === 'in' ? 'ring' : 'dial'); }
      if (c.state === 'in' && c.t > 20) this.endCall();
      else if (c.state === 'out' && c.t > 3) this.pickUp();
      else if (c.state === 'over' && c.t > 1.6) this.endCall();
    }
    if (this.note > 0 && !waits('phone-note')) this.note -= dt;
    document.getElementById('phone-note')!.classList.toggle('show', this.note > 0 && !this.open);
    const badge = document.getElementById('phone-badge')!, n = this.unread;
    if (badge.dataset.n !== String(n)) { badge.dataset.n = String(n); badge.textContent = n ? String(n) : ''; this.onBadge(n); }
    const z = `${this.zoom.toFixed(1)}×`;
    if (this.app === 'camera' && this.finder.dataset.z !== z) this.finder.dataset.z = z;
  }
  private save() {
    for (const k of Object.keys(this.s.threads)) this.s.threads[k] = this.s.threads[k].slice(-30);
    this.s.recent.length = Math.min(12, this.s.recent.length);
    store(KEY, JSON.stringify(this.s));
  }

  // ---------------------------------------------------------------- what is on the screen
  private face(c: Contact, big = false) { const f = el('i', big ? 'face big' : 'face', c.name === c.number || c.id === 'unknown' ? '?' : c.name[0]); f.style.background = c.color; return f; }
  private pic(id: number) { const p = this.photos.find((q) => q.id === id), i = el('img') as HTMLImageElement; if (!p) return el('small', 'gone', 'Photo deleted'); i.src = p.src; i.alt = `Photo, ${p.where}`; return i; }
  private like(key: string, n: number) {
    const on = this.s.liked.includes(key), b = this.button(on ? 'like on' : 'like', `${on ? '♥' : '♡'} ${many(n + (on ? 1 : 0))}`, () => {
      const i = this.s.liked.indexOf(key); if (i < 0) this.s.liked.push(key); else this.s.liked.splice(i, 1);
      this.save(); this.draw();
    });
    return b;
  }
  private press(d: string) { if (this.digits.length < 12) this.digits += d; this.draw(); }

  private draw() {
    const S = this.screen, top = S.scrollTop, same = S.dataset.app === this.app + this.arg;
    S.className = `screen ${this.app}`; S.dataset.app = this.app + this.arg;
    S.replaceChildren(...this.view());
    S.scrollTop = this.app === 'thread' ? 1e6 : same ? top : 0;
  }
  private view(): Node[] {
    const head = (t: string) => el('h3', '', t);
    switch (this.app) {
      case 'home': return [el('div', 'big', time(this.now)), el('div', 'apps', '', ...APPS.map(([app, icon, name, color]) => {
        const i = el('i', '', icon); i.style.background = color;
        const n = app === 'messages' ? this.unread : 0;
        if (n) i.append(el('u', '', String(n)));
        return this.button('', '', () => this.go(app, ''), i, el('span', '', name));
      }))];
      case 'dial': {
        const who = CONTACTS.find((c) => c.number.replace(/\s/g, '') === this.digits);
        return [el('div', 'number', this.digits || ' '), el('div', 'who', who?.name ?? (this.digits ? '' : 'Type a number, or pick a recent call')),
          el('div', 'pad', '', ...'123456789*0#'.split('').map((d) => this.button('', d, () => this.press(d)))),
          this.button('go', 'Call', () => { const d = this.digits; this.digits = ''; if (who) this.dial(who.id); else if (d) void this.tryNumber(d); }),
          ...this.s.recent.slice(0, 5).map((r) => { const c = contact(r.id); return this.button('item', '', () => this.dial(r.id), this.face(c), el('span', '', c.name), el('small', r.missed ? 'bad' : '', `${r.missed ? 'missed' : r.in ? 'in' : 'out'} ${time(r.t)}`)); })];
      }
      case 'contacts': return [head('Contacts'), ...CONTACTS.filter((c) => !c.hidden || this.s.threads[c.id] || this.s.recent.some((r) => r.id === c.id)).map((c) => this.button('item', '', () => this.go('contact', c.id), this.face(c), el('span', '', c.name, el('small', '', c.role))))];
      case 'contact': { const c = contact(this.arg); return [this.face(c, true), head(c.name), el('p', 'mid', c.role), el('p', 'mid', c.number), this.button('go', 'Call', () => this.dial(c.id)), this.button('go alt', 'Message', () => this.go('thread', c.id))]; }
      case 'messages': {
        const ids = Object.keys(this.s.threads).sort((a, b) => (this.s.unread[b] ?? 0) - (this.s.unread[a] ?? 0));
        return [head('Messages'), ...(ids.length ? [] : [el('p', 'mid', 'Nothing yet. Pick somebody in Contacts.')]), ...ids.map((id) => {
          const c = contact(id), m = this.s.threads[id].at(-1), n = this.s.unread[id];
          return this.button(n ? 'item new' : 'item', '', () => this.go('thread', id), this.face(c), el('span', '', c.name, el('small', '', m ? (m.me ? 'You: ' : '') + (m.text ?? 'Photo') : '')), ...(n ? [el('u', '', String(n))] : []));
        })];
      }
      case 'thread': {
        const id = this.arg, c = contact(id), list = this.s.threads[id] ?? [];
        if (this.s.unread[id]) { delete this.s.unread[id]; this.note = 0; this.save(); }
        const said = new Set(list.filter((m) => m.me).map((m) => m.text)), offers = this.offers[id]?.length ? this.offers[id] : (SMALL_TALK[id] ?? []).filter((x) => !said.has(x[0])).slice(0, 3).map(([text, back]) => ({ text, go: () => this.after(2.5, () => this.message(id, back)) }));
        return [head(c.name), ...list.map((m) => el('div', m.me ? 'msg me' : 'msg', m.text ?? '', ...(m.photo ? [this.pic(m.photo)] : []))),
          el('div', 'offers', '', ...offers.map((o) => this.button('', o.text, () => { this.offers[id] = []; this.say(id, { text: o.text, t: this.now }); this.draw(); o.go(); })),
            ...(this.photos.length && c.number.length > 3 ? [this.button('alt', '📷 Send your last photo', () => { this.say(id, { photo: this.photos[0].id, t: this.now }); this.draw(); if (this.wants?.to === id) this.deliver(this.photos[0].id); else this.after(3, () => this.message(id, c.photo ?? 'Nice one.')); })] : []))];
      }
      case 'gallery': return [head('Photos'), ...(this.photos.length ? [] : [el('p', 'mid', 'No photos yet. Take one with the camera.')]), el('div', 'thumbs', '', ...this.photos.map((p) => this.button('', '', () => this.go('photo', String(p.id)), this.pic(p.id)))), this.button('go', 'Open the camera', () => this.go('camera'))];
      case 'photo': {
        const p = this.photos.find((q) => q.id === Number(this.arg));
        if (!p) return [el('p', 'mid', 'That photo is gone.')];
        const post = (to: Post['to']) => () => { this.s.posts.unshift({ photo: p.id, text: `${p.where}, ${time(p.t)}`, likes: 0, to }); this.s.posts.length = Math.min(8, this.s.posts.length); this.save(); this.tik = 0; this.go(to); };
        const w = this.wants;
        return [this.pic(p.id), el('p', 'mid', `${p.where} · ${time(p.t)}`),
          ...(w ? [this.button('go', `Send to ${contact(w.to).name}`, () => { this.say(w.to, { photo: p.id, t: this.now }); this.go('thread', w.to); this.deliver(p.id); })] : []),
          this.button('go alt', 'Post on Facebook', post('facebook')), this.button('go alt', 'Post on TikTok', post('tiktok')),
          this.button('go off', 'Delete', () => { this.photos = this.photos.filter((q) => q !== p); this.s.posts = this.s.posts.filter((q) => q.photo !== p.id); store(PHOTOS, JSON.stringify({ list: this.photos })); this.save(); this.go('gallery'); })];
      }
      case 'camera': return [];
      case 'facebook': return [el('h3', 'fb', 'Facebook'), this.button('box', 'What’s on your mind, Midan?  📷', () => this.go('gallery')),
        ...this.mine('facebook').map((p) => el('div', 'post', '', el('b', '', 'Midan Dias'), el('p', '', p.text), this.pic(p.photo), this.like(`m${p.photo}`, p.likes))),
        ...FEED().map((p) => el('div', 'post', '', el('b', '', p.by), el('small', '', p.when), el('p', '', p.text), el('div', 'row', '', this.like(p.id, p.likes), el('small', '', `${p.comments} comments`)), ...(p.top ? [el('p', 'comment', p.top)] : [])))];
      case 'tiktok': {
        const list = this.clips(), c = list[Math.min(this.tik, list.length - 1)];
        const art = c.photo ? [this.pic(c.photo)] : ['bg', 'fg'].map((k) => { const i = el('img', k) as HTMLImageElement; i.src = `${import.meta.env.BASE_URL}loading/${c.art}-${k}.webp`; i.alt = ''; return i; });
        return [el('div', 'clip', '', ...art), el('div', 'words', '', el('b', '', c.by), el('p', '', c.text)), el('div', 'side', '', this.like(c.id, c.likes), this.button('', '▲', () => this.swipe(-1)), this.button('', '▼', () => this.swipe(1)))];
      }
      case 'estate': {
        const e = this.estate();
        if (!e) return [];
        return [head(e.total ? 'Net worth' : 'What you have'), ...(e.total ? [el('div', 'worth', e.total)] : []), ...e.parts.map(([a, b]) => el('div', 'part', '', el('span', '', a), el('b', '', b))), el('p', 'mid', e.day),
          ...e.groups.flatMap((g) => [head(g.title), ...(g.rows.length ? [] : [el('p', 'mid', g.none)]), ...g.rows.map((r) => el('div', 'ep', '', el('b', '', r.name), el('p', '', r.note), ...(r.about ? [el('small', '', r.about)] : []),
            ...(r.does.length ? [el('div', 'sums', '', ...r.does.map(([text, go]) => this.button('go alt', text, () => { go(); if (text === 'Show the way') this.close(); else this.draw(); })))] : [])))])];
      }
      case 'story': return [head('Midan Dias'), el('p', 'next', '', el('b', '', 'Next: '), document.createTextNode(this.next())), el('p', '', `Deported, beaten and robbed. He landed with Rs 500. His mother needs an operation, ${this.together() ? 'and his wife used the ticket he paid for to come to him.' : 'and his wife is waiting in the US.'}`),
        ...this.needs().map((n) => {
          const bar = el('div', 'gauge', '', el('i')), money = this.funds(), left = n.cost - n.paid;
          (bar.firstChild as HTMLElement).style.width = `${(n.paid / n.cost) * 100}%`;
          const sums = [...new Set([500, 5000, money].map((k) => Math.min(k, left)))].filter((k) => k > 0 && k <= money).sort((a, b) => a - b);
          return el('div', left ? 'ep' : 'ep done', '', el('b', '', n.title), el('p', '', left ? n.about : n.done), bar, el('small', '', `${rs(n.paid)} of ${rs(n.cost)}`),
            ...(left ? [el('div', 'sums', '', ...(sums.length ? sums.map((k) => this.button('go alt', `Pay ${rs(k)}`, () => { n.pay(k); this.draw(); })) : [el('small', '', 'You have nothing to pay with yet.')]))] : []));
        }),
        this.button('go alt', 'Show me the way home', () => { this.close(); this.goHome(); }),
        head('The Last Lane'), el('p', '', 'His brother Ruwan drowned in the harbour while Midan was locked up abroad. The men Ruwan worked for have not finished with the family.'),
        ...this.episodes().map((e, i) => el('div', `ep ${e.state}`, '', el('b', '', `${i + 1}. ${e.title}`), el('p', '', e.about),
          ...(e.state === 'on' ? [this.button('go off', 'Stop this episode', () => { e.stop?.(); this.draw(); })] : e.start ? [this.button('go', e.state === 'done' ? 'Play again' : 'Start', () => { this.close(); e.start!(); })] : [el('small', '', 'Not made yet')]))),
        this.button('go off', this.sure ? 'Tap again to lose his money and progress' : 'Start his story over', () => { if (this.sure) this.startOver(); else { this.sure = true; this.draw(); } })];
      case 'call': {
        const c = this.call;
        if (!c) return [];
        const status = { in: 'is calling…', out: 'ringing…', on: 'on the line', over: c.nobody ? 'No answer' : 'Call ended' }[c.state];
        const say = c.line ? [el('p', 'say', c.line.say)] : [], pick = (r: Reply) => () => { const next = r.to?.() ?? null; if (this.call !== c) return; c.line = next; if (!next) { c.state = 'over'; c.t = 1; } this.draw(); };
        const buttons = c.state === 'in' ? [this.button('go', '1  Answer', () => this.pickUp()), this.button('go end', '2  Decline', () => this.endCall())]
          : c.state === 'on' ? c.line!.replies.map((r, i) => this.button('reply', '', pick(r), el('b', '', String(i + 1)), el('span', '', r.text))) : c.state === 'out' ? [this.button('go end', '1  Hang up', () => this.endCall())] : [];
        return [this.face(c.who, true), head(c.who.name), el('p', 'mid', status), ...say, el('div', 'offers', '', ...buttons)];
      }
    }
  }
  private mine(to: Post['to']) { return this.s.posts.filter((p) => p.to === to); }
  private clips(): { id: string; by: string; text: string; likes: number; art?: string; photo?: number }[] { return [...this.mine('tiktok').map((p) => ({ id: `m${p.photo}`, by: '@midan.dias', text: p.text, likes: p.likes, photo: p.photo })), ...TIKTOKS]; }
  /** the player's posts slowly collect likes */
  grow() { for (const p of this.s.posts) if (p.likes < 240) p.likes += Math.ceil(Math.random() * 6); if (this.s.posts.length) this.save(); }
}
