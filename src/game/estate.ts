import type { Vehicle } from '../player/vehicle';
import type { Interiors } from '../world/interiors';
import type { MapPlace } from '../ui/mapIcons';
import type { EstateView } from '../ui/phone';
import { baysOf, bedOf, CARPORT, doorOf, HEAPS, inBay, inPlot, outward, PLANS, propertyPlan, type PlanId, type PropertyWorld, SITES, type Site, type Stage } from '../world/property';
import { px, pz } from '../world/towerKit';
import { read, rs, store, worthOf, type Menu, type Option, type Wallet } from './wallet';

// What Midan owns: land he clears and builds on, houses and flats, businesses, and vehicles. Together with his cash
// they are his net worth. A vehicle he took from somebody is his only once it has stood in a garage of his own.

const KEY = 'seeColombo.estate', DAY = 1440;
/** a day's rent and a day's takings, as a share of the price */
const RENT = 0.04, TAKINGS = 0.07, SELL = 0.9, CREW = 2500;
/** without papers nobody would buy it: all it adds to what he is worth is the scrap */
export const SCRAP = 0.02;
/** as many vehicles as he can keep */
export const MOST = 10;
/** who runs what, and what it costs to take over */
const BUSINESS: Record<string, number> = { l1: 45000, g1: 60000, c1: 75000, z1: 95000, c4: 110000, b1: 140000, g2: 160000, 'shop-super': 300000 };
/** ordinary vehicles that can be ordered by phone */
const DEALER = ['bicycle', 'escooter', 'moto', 'tuktuk', 'hatch', 'car', 'van', 'suv'];

interface Own { /** tenants live there */ let?: boolean; gone?: number; plan?: PlanId; /** hours of work done on it */ done?: number; carport?: boolean }
interface Shop { id: string; name: string; x: number; z: number; price: number }
interface Hooks {
  world: PropertyWorld; interiors: Interiors; wallet: Wallet; menu: Menu;
  vehicles: () => Vehicle[];
  /** his net worth is only spoken of once Episode 1 is over */
  worthShown: () => boolean;
  label: (type: string) => string;
  lead: (x: number, z: number, label: string) => void;
  fade: (text: string, then: () => void) => void;
  /** puts a new one down close to him; false when there is no room */
  deliver: (type: string) => boolean;
  scrap: (v: Vehicle) => void;
  wait: (minutes: number) => void;
  sleep: () => void;
  wanted: () => boolean;
  police: (v: Vehicle) => boolean;
  sound: () => void;
}

export class Estate {
  private s: { own: Record<string, Own>; shops: string[]; due: number } = { own: {}, shops: [], due: 0 };
  private shops: Shop[];
  private inside = new Set<string>();
  private saveT = 0; private lookT = 0;
  private refused: Vehicle | null = null;

  constructor(private h: Hooks, places: { id: string; name: string; x: number; z: number }[]) {
    this.shops = places.filter((p) => BUSINESS[p.id]).map((p) => ({ ...p, price: BUSINESS[p.id] }));
    try { const o = JSON.parse(read(KEY) ?? 'null'); if (o && typeof o.own === 'object' && Array.isArray(o.shops)) this.s = { own: o.own, shops: o.shops, due: Number(o.due) || 0 }; } catch { /* owns nothing */ }
    for (const id of Object.keys(this.s.own)) if (!SITES.some((s) => s.id === id)) delete this.s.own[id];
    this.showAll();
  }
  private save() { store(KEY, JSON.stringify(this.s)); }
  private site(id: string) { return SITES.find((s) => s.id === id)!; }

  // ---------------------------------------------------------------- how things stand
  /** what it's called: land with a house on it is a house */
  private title(s: Site) { const o = this.s.own[s.id]; return o?.plan ? s.name.replace('Land', o.plan === 'garage' ? 'Garage' : o.plan === 'h4' ? 'Apartments' : 'House') : s.name; }
  private stage(s: Site): Stage {
    const o = this.s.own[s.id];
    if (!o) return 'sale';
    if (s.kind !== 'land') return 'done';
    if (o.plan) { const k = (o.done ?? 0) / PLANS[o.plan].hours; return k >= 1 ? 'done' : k < 0.25 ? 'dug' : k < 0.6 ? 'frame' : 'walls'; }
    return this.cleared(o) ? 'clear' : 'wild';
  }
  private cleared(o: Own) { return (o.gone ?? 0) === (1 << HEAPS.length) - 1; }
  /** somebody could live there */
  private home(s: Site) { const o = this.s.own[s.id]; return !!o && this.stage(s) === 'done' && o.plan !== 'garage'; }
  value(s: Site) { const o = this.s.own[s.id]; return s.price + (o?.plan ? PLANS[o.plan].cost * Math.min(1, (o.done ?? 0) / PLANS[o.plan].hours) : 0) + (o?.carport ? CARPORT.cost : 0) + (o && s.kind === 'land' && this.cleared(o) ? s.price * 0.1 : 0); }
  private rent(s: Site) { return Math.round((this.value(s) * RENT) / 50) * 50; }
  private takings(p: Shop) { return Math.round((p.price * TAKINGS) / 50) * 50; }
  owns(id: string) { return !!this.s.own[id]; }
  runs(id: string) { return this.s.shops.includes(id); }
  carWorth(v: Vehicle) { return Math.round(worthOf(v.type.name) * (0.35 + 0.65 * v.health) * (v.papers ? 1 : SCRAP)); }
  private mine() { return this.h.vehicles().filter((v) => v.mine); }
  get worth() {
    let property = 0, business = 0;
    for (const id in this.s.own) property += this.value(this.site(id));
    for (const p of this.shops) if (this.runs(p.id)) business += p.price;
    const cars = this.mine(), vehicles = cars.reduce((n, v) => n + this.carWorth(v), 0);
    return { property, business, vehicles, cars: cars.length, all: this.h.wallet.money + property + business + vehicles };
  }
  private show(s: Site) {
    const o = this.s.own[s.id];
    this.h.world.show(s, { stage: this.stage(s), gone: o?.gone, plan: o?.plan, carport: o?.carport, shut: !this.home(s) || !!o?.let, signs: !o });
    if (this.home(s) && !this.inside.has(s.id)) { this.inside.add(s.id); this.h.interiors.add(propertyPlan(s, this.value(s))); }
  }
  private showAll() { for (const s of SITES) this.show(s); }
  /** changes whenever the map's signs do */
  get stamp() { return `${Object.keys(this.s.own).map((id) => id + (this.s.own[id].plan ?? ''))}|${this.s.shops}`; }
  /** the map's own signs */
  get places(): MapPlace[] {
    const out: MapPlace[] = SITES.map((s) => ({ x: s.x + s.nx, z: s.z + s.nz, name: this.owns(s.id) ? `Yours: ${this.title(s)}` : `For sale: ${s.name}, ${rs(s.price)}`, kind: this.owns(s.id) ? 'estate' : 'sale', rank: this.owns(s.id) ? 2 : 5 }));
    for (const p of this.shops) if (this.runs(p.id)) out.push({ x: p.x, z: p.z, name: `Yours: ${p.name}`, kind: 'estate', rank: 2 });
    return out;
  }

  // ---------------------------------------------------------------- what he can do where he stands
  cue(x: number, z: number, where: string | null, byVehicle: boolean): { text: string; go: () => void } | null {
    if (this.h.menu.open) return null;
    if (where) {
      const s = SITES.find((q) => q.name === where);
      if (!s || !this.home(s)) return null;
      const b = bedOf(s);
      return Math.hypot(b.x - x, b.z - z) < 1.9 ? { text: 'Sleep until morning', go: () => this.h.sleep() } : null;
    }
    if (byVehicle) return null;
    const here = { x, z };
    for (const s of SITES) {
      if (Math.abs(s.x - x) > 30 || Math.abs(s.z - z) > 30) continue;
      const o = this.s.own[s.id];
      if (s.kind !== 'land') { if (Math.hypot(s.x + s.nx * 1.9 - x, s.z + s.nz * 1.9 - z) < 2) return { text: o ? `Your ${s.kind}` : `${s.kind === 'flat' ? 'Flat' : 'House'} for sale: ${rs(s.price)}`, go: () => this.open(s, here) }; continue; }
      if (!inPlot(s, x, z, 2.2)) continue;
      if (o && !o.plan && !this.cleared(o)) {
        const f = outward(s), i = HEAPS.findIndex(([u, d], n) => !((o.gone ?? 0) & (1 << n)) && Math.hypot(px(f, u, d) - x, pz(f, u, d) - z) < 2.4);
        if (i >= 0) return { text: HEAPS[i][2] === 'scrub' ? 'Cut down the bush' : 'Carry away the rubbish', go: () => this.carry(s, i) };
      }
      if (this.home(s)) { const d = doorOf(s); if (Math.hypot(d.x + s.nx * 2 - x, d.z + s.nz * 2 - z) > 2) continue; }
      return { text: o ? (o.plan === 'garage' ? 'Your garage' : this.home(s) ? 'Your house' : 'Your land') : `Land for sale: ${rs(s.price)}`, go: () => this.open(s, here) };
    }
    const p = this.shops.find((q) => Math.hypot(q.x - x, q.z - z) < 2.2);
    return p ? { text: this.runs(p.id) ? 'Your business' : `Buy this business: ${rs(p.price)}`, go: () => this.trade(p, here) } : null;
  }
  private carry(s: Site, i: number) {
    const o = this.s.own[s.id];
    o.gone = (o.gone ?? 0) | (1 << i);
    this.h.wait(15); this.h.sound(); this.show(s); this.save();
    const left = HEAPS.filter((_, n) => !(o.gone! & (1 << n))).length;
    this.h.wallet.toast(left ? `${left} more to clear.` : 'The land is clear. Now you can build on it.', left ? 3 : 7);
  }
  private pay(n: number) { if (this.h.wallet.spend(n)) return true; this.h.wallet.toast(`That costs ${rs(n)}. You have ${rs(this.h.wallet.money)}.`); return false; }
  private price(n: number, what = '') { return this.h.wallet.money >= n ? `${rs(n)}${what}` : `${rs(n)}: too little money`; }

  open(s: Site, at: { x: number; z: number }) {
    const { menu, wallet } = this.h, o = this.s.own[s.id], list: Option[] = [];
    if (!o) {
      menu.show(s.name, `${s.about}${s.kind === 'land' ? '' : ` Rent: ${rs(this.rent(s))} a day.`} You have ${rs(wallet.money)}.`, [{ label: 'Buy it', note: this.price(s.price), go: () => {
        if (!this.pay(s.price)) return;
        this.s.own[s.id] = {}; this.show(s); this.save(); this.h.sound();
        wallet.toast(s.kind === 'land' ? 'The land is yours. Clear it by hand, or pay a crew to do it.' : `${s.name} is yours. The door is open.`, 7);
      } }], at);
      return;
    }
    let text = `Worth ${rs(this.value(s))}.`;
    const sell: Option = { label: 'Sell it', note: rs(this.value(s) * SELL), go: () => menu.show(`Sell ${this.title(s)}?`, 'Everything on it goes with it.', [{ label: `Yes, sell for ${rs(this.value(s) * SELL)}`, go: () => this.sell(s) }], at) };
    if (s.kind === 'land' && !o.plan) {
      if (!this.cleared(o)) { text += ' It has to be cleared before you can build.'; list.push({ label: 'Pay a crew to clear it', note: this.price(CREW), go: () => { if (!this.pay(CREW)) return; this.h.fade('A crew clears the land.', () => { o.gone = (1 << HEAPS.length) - 1; this.h.wait(180); this.show(s); this.save(); wallet.toast('The land is clear. Now you can build on it.', 6); }); } }, { label: 'Clear it yourself', note: 'walk up to each heap', go: () => {} }); }
      else for (const id of Object.keys(PLANS) as PlanId[]) { const p = PLANS[id]; list.push({ label: p.name, note: `${this.price(p.cost)} · ${p.hours} hours`, go: () => { if (!this.pay(p.cost)) return; o.plan = id; o.done = 0; this.show(s); this.save(); this.h.sound(); wallet.toast(`The builders start at once. Ready in ${p.hours} hours of game time.`, 6); } }); }
    } else if (o.plan && this.stage(s) !== 'done') {
      const p = PLANS[o.plan];
      text = `${p.name}. ${Math.floor(((o.done ?? 0) / p.hours) * 100)}% built, ${Math.ceil(p.hours - (o.done ?? 0))} hours to go. Sleeping passes the time.`;
    } else if (o.plan === 'garage') {
      text += ' Vehicles you leave in here are yours, even the ones you took.';
      list.push(...this.workshop(s));
    } else {
      list.push(o.let ? { label: 'Move in yourself', note: 'the tenants leave', go: () => { o.let = false; this.show(s); this.save(); wallet.toast('It’s yours to live in again.'); } }
        : { label: 'Let it to tenants', note: `${rs(this.rent(s))} a day`, go: () => { o.let = true; this.show(s); this.save(); wallet.toast(`Let. ${rs(this.rent(s))} comes in for every day you play.`, 6); } });
      if (o.plan && !o.carport) list.push({ label: CARPORT.name, note: this.price(CARPORT.cost), go: () => { if (!this.pay(CARPORT.cost)) return; this.h.fade('The builders put up a garage.', () => { o.carport = true; this.h.wait(300); this.show(s); this.save(); wallet.toast('A vehicle you leave in there is yours, even one you took.', 7); }); } });
      if (o.carport) list.push(...this.workshop(s));
      if (o.let) text += ` Let to tenants for ${rs(this.rent(s))} a day.`;
    }
    menu.show(this.title(s), text, [...list, sell], at);
  }
  /** what stands in the garage is looked after for half the price of a filling station */
  private workshop(s: Site): Option[] {
    const o = this.s.own[s.id], b = baysOf(o.plan, !!o.carport)!, cars = this.h.vehicles().filter((v) => v.mine && inBay(s, b, v.pos.x, v.pos.z));
    const cost = Math.round(cars.reduce((n, v) => n + (1 - v.health) * v.care.repair * 0.5 + (v.care.tank ? (1 - v.fuel) * 400 : 0), 0));
    return cars.length ? [cost > 5 ? { label: 'Repair and fill up what’s inside', note: this.price(cost), go: () => { if (!this.pay(cost)) return; for (const v of cars) v.renew(); this.h.sound(); this.h.wallet.toast('Good as new.'); } } : { label: 'Everything inside is in order' }] : [{ label: 'No vehicle of yours inside' }];
  }
  private sell(s: Site) {
    const n = Math.round(this.value(s) * SELL);
    delete this.s.own[s.id];
    this.h.wallet.gift(n); this.show(s); this.save();
    if (this.inside.delete(s.id)) this.h.interiors.remove(s.name);
    this.h.wallet.toast(`Sold for ${rs(n)}.`);
  }
  private trade(p: Shop, at: { x: number; z: number }) {
    const { menu, wallet } = this.h;
    if (!this.runs(p.id)) { menu.show(p.name, `It makes about ${rs(this.takings(p))} a day, and you eat, train or dress there for free. You have ${rs(wallet.money)}.`, [{ label: 'Buy the business', note: this.price(p.price), go: () => { if (!this.pay(p.price)) return; this.s.shops.push(p.id); this.save(); this.h.sound(); wallet.toast(`${p.name} is yours. The takings come in for every day you play.`, 7); } }], at); return; }
    menu.show(p.name, `Yours. It makes about ${rs(this.takings(p))} a day.`, [{ label: 'Sell it', note: rs(p.price * SELL), go: () => menu.show(`Sell ${p.name}?`, '', [{ label: `Yes, sell for ${rs(p.price * SELL)}`, go: () => { this.s.shops = this.s.shops.filter((q) => q !== p.id); wallet.gift(p.price * SELL); this.save(); wallet.toast(`Sold for ${rs(p.price * SELL)}.`); } }], at) }], at);
  }

  // ---------------------------------------------------------------- vehicles
  /** room for another one of his own */
  room() { if (this.mine().length < MOST) return true; this.h.wallet.toast(`You can keep ${MOST} vehicles. Sell or give one up first.`, 5); return false; }
  private garaged(v: Vehicle) { return SITES.some((s) => { const o = this.s.own[s.id], b = o && this.stage(s) === 'done' ? baysOf(o.plan, !!o.carport) : null; return !!b && inBay(s, b, v.pos.x, v.pos.z); }); }
  /** a vehicle of somebody else that stands in his garage, once he has left it there */
  private claim(driving: Vehicle | null) {
    if (driving && !driving.mine && driving.taken && this.garaged(driving) && Math.abs(driving.speed) < 1) this.h.wallet.panel('Your garage', this.h.wanted() ? 'Lose the police first, then it can be yours' : 'Get out, and it’s yours');
    if (this.refused && (this.refused === driving || !this.garaged(this.refused))) this.refused = null;
    for (const v of this.h.vehicles()) {
      if (v === driving || v.mine || !v.taken || v.manned || v.shown || v.lent || v.dead || v === this.refused || !this.garaged(v)) continue;
      if (this.h.wanted()) continue;
      if (this.h.police(v)) { this.refused = v; this.h.wallet.toast('Everybody can see whose that is. It will never be yours.', 6); continue; }
      if (!this.room()) { this.refused = v; continue; }
      v.mine = true; this.h.sound();
      this.h.wallet.toast(`The ${v.type.label} is yours now. Without papers it counts for only ${rs(this.carWorth(v))}.`, 7);
    }
  }
  buy(type: string) {
    if (!this.room() || !this.pay(worthOf(type))) return false;
    if (this.h.deliver(type)) { this.h.wallet.toast(`Your ${this.h.label(type)} is here.`); return true; }
    this.h.wallet.gift(worthOf(type)); this.h.wallet.toast('There’s no room for it here. Go out to a street and try again.', 5);
    return false;
  }

  /** lived: minutes of the game's time that were played; passed: slept through and skipped as well */
  update(dt: number, lived: number, passed: number, x: number, z: number, night: number, driving: Vehicle | null, onFoot: boolean) {
    this.h.world.update(dt, night, x, z, onFoot);
    for (const id in this.s.own) {
      const o = this.s.own[id];
      if (!o.plan) continue;
      const s = this.site(id), all = PLANS[o.plan].hours;
      if ((o.done ?? 0) >= all) continue;
      // (nobody builds a wall round him while he stands there)
      const was = this.stage(s), next = Math.min(all, (o.done ?? 0) + passed / 60), held = inPlot(s, x, z, 1);
      const before = o.done ?? 0; o.done = next;
      if (this.stage(s) !== was) { if (held) { o.done = before; if (this.lookT <= 0) this.h.wallet.toast('Step back from the land, so that the builders can go on.', 3); } else { this.show(s); this.save(); if (next >= all) { this.h.sound(); this.h.wallet.toast(`${PLANS[o.plan].name} in ${s.name.replace('Land, ', '')} is finished.`, 8); } } }
    }
    const day = this.income();
    if (day) this.s.due += (day * lived) / DAY;
    // paid out twice a day, in round sums
    if (this.s.due >= Math.max(500, day / 2)) { const n = Math.floor(this.s.due / 10) * 10; this.s.due -= n; this.h.wallet.earn(n); this.h.wallet.toast(`Rent and takings: ${rs(n)}.`, 5); this.save(); }
    if ((this.lookT -= dt) <= 0) this.lookT = 3;
    this.claim(driving);
    if ((this.saveT += dt) > 5) { this.saveT = 0; if (Object.keys(this.s.own).length || this.s.shops.length) this.save(); }
  }
  /** what comes in each day */
  private income() { let n = 0; for (const id in this.s.own) if (this.s.own[id].let) n += this.rent(this.site(id)); for (const p of this.shops) if (this.runs(p.id)) n += this.takings(p); return n; }

  // ---------------------------------------------------------------- the app on his phone
  view(): EstateView {
    const w = this.worth, show = (x: number, z: number, name: string): [string, () => void] => ['Show the way', () => this.h.lead(x, z, name)], day = this.income();
    const state = (s: Site) => { const o = this.s.own[s.id]; return !o.plan ? (s.kind === 'land' ? (this.cleared(o) ? 'Cleared, ready to build' : 'Has to be cleared') : o.let ? `Let: ${rs(this.rent(s))} a day` : 'Yours to live in') : this.stage(s) !== 'done' ? `Building: ${Math.floor(((o.done ?? 0) / PLANS[o.plan].hours) * 100)}%` : `${PLANS[o.plan].name}${o.let ? `, let: ${rs(this.rent(s))} a day` : ''}`; };
    const door = (s: Site) => { const d = this.home(s) ? doorOf(s) : s; return show(d.x + s.nx * 2, d.z + s.nz * 2, this.title(s)); };
    return {
      total: this.h.worthShown() ? rs(w.all) : '', day: day ? `${rs(day)} comes in for every day you play` : 'Let a house or buy a business, and money comes in every day',
      parts: [['Cash', rs(this.h.wallet.money)], ['Land and houses', rs(w.property)], ['Businesses', rs(w.business)], [`Vehicles (${w.cars})`, rs(w.vehicles)]],
      groups: [
        { title: 'Yours', none: 'Nothing yet. Start with a piece of land.', rows: [
          ...SITES.filter((s) => this.owns(s.id)).map((s) => ({ name: this.title(s), note: `${state(s)} · worth ${rs(this.value(s))}`, does: [door(s)] })),
          ...this.shops.filter((p) => this.runs(p.id)).map((p) => ({ name: p.name, note: `${rs(this.takings(p))} a day · worth ${rs(p.price)}`, does: [show(p.x, p.z, p.name)] })),
          ...this.mine().map((v) => ({ name: v.type.label[0].toUpperCase() + v.type.label.slice(1), note: `Worth ${rs(this.carWorth(v))}${v.papers ? '' : ' · stolen, no papers, can’t be sold'}`, does: [show(v.pos.x, v.pos.z, `Your ${v.type.label}`), ...(v.papers ? [[`Sell for ${rs(this.carWorth(v) * 0.6)}`, () => { if (!this.mine().includes(v)) return; const n = Math.round(this.carWorth(v) * 0.6); this.h.scrap(v); if (this.h.vehicles().includes(v)) { this.h.wallet.toast('Get out of it first.'); return; } this.h.wallet.gift(n); this.h.wallet.toast(`Sold for ${rs(n)}.`); }] as [string, () => void]] : [['Give it up', () => { v.mine = false; this.refused = v; }] as [string, () => void]])] })),
        ] },
        { title: 'Land for sale', none: 'All of it is yours.', rows: SITES.filter((s) => s.kind === 'land' && !this.owns(s.id)).map((s) => ({ name: s.name, note: rs(s.price), does: [door(s)] })) },
        { title: 'Houses and flats for sale', none: 'All of them are yours.', rows: SITES.filter((s) => s.kind !== 'land' && !this.owns(s.id)).sort((a, b) => a.price - b.price).map((s) => ({ name: s.name, note: `${rs(s.price)} · rent ${rs(this.rent(s))} a day`, about: s.about, does: [door(s)] })) },
        { title: 'Businesses for sale', none: 'All of them are yours.', rows: this.shops.filter((p) => !this.runs(p.id)).sort((a, b) => a.price - b.price).map((p) => ({ name: p.name, note: `${rs(p.price)} · makes ${rs(this.takings(p))} a day`, does: [show(p.x, p.z, p.name)] })) },
        { title: 'Vehicles', none: '', rows: DEALER.map((t) => { const n = this.h.label(t); return { name: n[0].toUpperCase() + n.slice(1), note: `${rs(worthOf(t))}, brought to where you are`, does: this.h.wallet.money >= worthOf(t) ? [['Buy', () => this.buy(t)] as [string, () => void]] : [] }; }) },
      ],
    };
  }
}
