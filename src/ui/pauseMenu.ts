type Page = 'main' | 'over' | 'settings' | 'controls' | 'feedback' | 'about';
const $ = (id: string) => document.getElementById(id)!;

/** What Esc brings up: Resume, Start over (which asks first), Settings, Controls, Feedback and About, each on a page of its own. */
export class PauseMenu {
  onResume = () => {};
  onStartOver = () => {};
  private page: Page = 'main';
  private root = $('start');

  constructor() {
    // the same guide as on the H key
    for (const c of $('help').querySelectorAll('.cols')) $('controls').append(c.cloneNode(true));
    this.root.addEventListener('click', (e) => {
      const to = (e.target as HTMLElement).closest<HTMLElement>('[data-go]')?.dataset.go;
      if (to === 'resume') this.onResume();
      else if (to === 'forget') this.onStartOver();
      else if (to) this.go(to as Page);
    });
    this.root.addEventListener('keydown', (e) => {
      if (e.code === 'Escape') return;
      // what is pressed in here is not for the game: Enter on Resume must not also open a car door
      e.stopPropagation();
      // (in the feedback box the letters and arrows are for writing)
      if (e.target instanceof HTMLTextAreaElement) return;
      const d = e.code === 'ArrowDown' || e.code === 'KeyS' ? 1 : e.code === 'ArrowUp' || e.code === 'KeyW' ? -1 : 0;
      if (!d) return;
      const all = [...this.root.querySelectorAll<HTMLElement>('.page:not([hidden]) :is(button, input, textarea)')].filter((b) => b.offsetParent);
      e.preventDefault();
      if (this.page === 'controls' || this.page === 'about') { this.root.querySelector('.panel')!.scrollBy({ top: d * 90 }); return; }
      all[(all.indexOf(document.activeElement as HTMLElement) + d + all.length) % all.length]?.focus();
    });
  }

  show(on: boolean) { this.root.classList.toggle('show', on); if (on) this.go('main'); else (document.activeElement as HTMLElement | null)?.blur(); }
  /** Esc: a page back; false on the first page, where it goes on with the game */
  back() { if (this.page === 'main') return false; this.go('main'); return true; }

  private go(page: Page) {
    const from = this.page;
    this.page = page;
    for (const p of this.root.querySelectorAll<HTMLElement>('.page')) p.hidden = p.dataset.page !== page;
    this.root.querySelector('.panel')!.classList.toggle('wide', page === 'controls' || page === 'about');
    this.root.querySelector('.panel')!.scrollTop = 0;
    // the keyboard starts at the harmless one, and coming back at the one he came from
    const first = page === 'main' && from !== 'main' ? this.root.querySelector<HTMLElement>(`[data-page="main"] [data-go="${from}"]`) : this.root.querySelector<HTMLElement>('.page:not([hidden]) [data-go]');
    first?.focus({ preventScroll: true });
  }
}
