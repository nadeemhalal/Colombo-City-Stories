const $ = (id: string) => document.getElementById(id)!;

/** something said, and what the player can answer. A reply without `to` ends the conversation. */
export interface Line { say: string; replies: Reply[] }
export interface Reply { text: string; to?: () => Line | null }

/** The conversation at the bottom of the screen: number keys, Enter for the first answer, or a tap. */
export class Talk {
  open = false;
  private replies: Reply[] = [];
  private done: () => void = () => {};
  /** the key that started it must not also give the first answer */
  private fresh = false;
  /** the player was already moving when it started: that isn't walking away */
  private held = true;
  private walkT = 0;

  constructor() {
    $('talk').addEventListener('click', (e) => {
      const n = (e.target as HTMLElement).closest<HTMLElement>('[data-say]')?.dataset.say;
      if (n) this.answer(Number(n));
    });
  }

  start(name: string, line: Line, done: () => void = () => {}) {
    this.close();
    this.open = true; this.fresh = this.held = true; this.walkT = 0; this.done = done;
    $('talk-name').textContent = name;
    document.body.classList.add('talking');
    this.show(line);
  }
  private show(line: Line) {
    this.replies = line.replies;
    $('talk-say').textContent = line.say;
    $('talk-replies').replaceChildren(...line.replies.map((r, i) => {
      const b = document.createElement('button'), n = document.createElement('b');
      b.type = 'button'; b.dataset.say = String(i); n.textContent = String(i + 1);
      b.append(n, r.text);
      return b;
    }));
  }
  private answer(i: number) {
    const r = this.replies[i];
    if (!this.open || !r) return;
    const next = r.to?.() ?? null;
    if (next) this.show(next); else this.close();
  }
  close() {
    if (!this.open) return;
    this.open = false;
    document.body.classList.remove('talking');
    const d = this.done;
    this.done = () => {};
    d();
  }
  /** once a frame. moving: the player pushes to walk off */
  update(dt: number, pressed: (code: string) => boolean, moving: boolean, click: boolean) {
    if (!this.open) return;
    if (this.fresh) { this.fresh = false; return; }
    if (!moving) this.held = false;
    this.walkT = moving && !this.held ? this.walkT + dt : 0;
    if (this.walkT > 0.3) { this.close(); return; }
    for (let i = 0; i < this.replies.length; i++) if (pressed(`Digit${i + 1}`) || pressed(`Numpad${i + 1}`)) { this.answer(i); return; }
    if (pressed('Enter') || pressed('NumpadEnter') || pressed('KeyE') || (click && this.replies.length === 1)) this.answer(0);
  }
}
