import type { Vehicle } from '../player/vehicle';
import { km, rs, type Menu, type Option, type Wallet } from './wallet';
import type { Station, Stations } from './stations';

const $ = (id: string) => document.getElementById(id)!;
/** rupees for a litre and for a unit of electricity (made up, like all prices in the game) */
const PETROL = 300, POWER = 80;
/** help at the roadside costs this much on top */
const CALL_OUT = 400;

/** Fuel, batteries and repairs: the gauges, the menu (B while driving) and what happens at a station. */
export class Garage {
  /** filling or mending under way: how much is still to come (as shares), and its price for a whole tank or body */
  private job: { v: Vehicle; what: 'fuel' | 'body'; left: number; price: number; owed: number; at: { x: number; z: number } } | null = null;
  private warned = new WeakMap<Vehicle, number>();

  constructor(private stations: Stations, private wallet: Wallet, private menu: Menu, private lead: (x: number, z: number, label: string) => void, private ding: () => void) {}

  get busy() { return !!this.job; }

  here(v: Vehicle): Station | null {
    if (Math.abs(v.speed) > 1) return null;
    const s = this.stations.near(v.pos.x, v.pos.z, v.reach);
    return s && (s.kind === 'fuel' || v.electric) ? s : null;
  }
  tankPrice(v: Vehicle) { return v.care.tank * (v.electric ? POWER : PETROL); }

  /** what the button is for right now, or nothing */
  prompt(v: Vehicle): string {
    if (this.job || this.menu.open) return '';
    const s = this.here(v);
    if (s) return s.kind === 'charge' ? 'Charge here' : v.care.tank ? (v.electric ? 'Charge and repairs' : 'Fuel and repairs') : 'Repairs';
    return v.dead && Math.abs(v.speed) < 1 ? 'Get help' : '';
  }

  open(v: Vehicle) {
    if (this.job) { this.stop(); return; }
    const s = this.here(v), at = { x: v.pos.x, z: v.pos.z }, money = this.wallet.money, options: Option[] = [];
    const need = 1 - v.fuel, whole = this.tankPrice(v), hurt = 1 - v.health;
    const fuel = `${v.electric ? 'Battery' : 'Fuel'} ${Math.round(v.fuel * 100)}%`, text = `${v.care.tank ? `${fuel} · ` : ''}Condition ${Math.round(v.health * 100)}% · You have ${rs(money)}`;
    const work = (what: 'fuel' | 'body', share: number, price: number) => () => { this.job = { v, what, left: share, price, owed: 0, at }; };
    if (s) {
      if (v.care.tank) {
        const full = need * whole, can = Math.min(need, money / whole), verb = v.electric ? 'Charge' : 'Fill';
        options.push(need < 0.01 ? { label: v.electric ? 'Battery is full' : 'Tank is full' } : can < 0.005 ? { label: `${verb} up`, note: `${rs(full)}: you have no money for it` }
          : can < need ? { label: `${verb} for all you have`, note: `${rs(money)} of ${rs(full)}`, go: work('fuel', can, whole) } : { label: `${verb} it up`, note: rs(full), go: work('fuel', need, whole) });
        if (can > 500 / whole && need > 500 / whole) options.push({ label: `${verb} for Rs 500`, note: `about ${km((500 / whole) * v.care.range)}`, go: work('fuel', 500 / whole, whole) });
      }
      if (s.kind === 'fuel') {
        const cost = hurt * v.care.repair, can = Math.min(hurt, money / v.care.repair);
        options.push(hurt < 0.01 ? { label: 'Nothing to repair' } : can < 0.005 ? { label: 'Repair', note: `${rs(cost)}: you have no money for it` } : { label: can < hurt ? 'Repair what you can afford' : 'Repair everything', note: can < hurt ? `${rs(money)} of ${rs(cost)}` : rs(cost), go: work('body', can, v.care.repair) });
      }
    } else {
      const go = (q: Station | null, label: string) => { if (q) options.push({ label, note: `${q.name}, ${km(Math.hypot(q.x - at.x, q.z - at.z))}`, go: () => this.lead(q.x + q.f.dx * (q.kind === 'fuel' ? 0 : 2.5), q.z + q.f.dz * (q.kind === 'fuel' ? 0 : 2.5), q.name) }); };
      if (v.care.tank) go(this.stations.closest(at.x, at.z, (q) => q.kind === 'fuel' || v.electric), v.electric ? 'Nearest charger' : 'Nearest fuel');
      go(this.stations.closest(at.x, at.z, (q) => q.kind === 'fuel'), 'Nearest repairs');
      if (v.dead || v.fuel < 0.1 || v.health < 0.2) {
        const f = v.care.tank ? Math.max(0, 0.25 - v.fuel) : 0, h = Math.max(0, 0.4 - v.health), cost = CALL_OUT + f * whole + h * v.care.repair;
        options.push(money >= cost ? { label: 'Call roadside help', note: `${rs(cost)}, enough to reach a station`, go: () => {
          if (Math.abs(v.speed) > 1 || !this.wallet.spend(cost)) { this.wallet.toast('Stop first, then call for help.'); return; }
          v.fuel += f; v.mend(h);
          this.wallet.toast('Roadside help got you going again. Find a station soon.');
        } } : { label: 'Call roadside help', note: `${rs(cost)}: too little money` });
      }
    }
    const stuck = !s && v.dead && money < CALL_OUT ? '. You can also get out and take another vehicle' : '';
    this.menu.show(s ? s.name : `Your ${v.type.label}${v.electric ? ' (electric)' : ''}`, text + stuck, options, at);
  }

  private stop() {
    const j = this.job;
    if (!j) return;
    this.job = null;
    if (j.owed > 0) this.wallet.spend(Math.min(this.wallet.money, Math.round(j.owed)));
  }

  update(dt: number, v: Vehicle | null) {
    const j = this.job;
    if (j) {
      if (v !== j.v || Math.abs(v.speed) > 1 || Math.hypot(v.pos.x - j.at.x, v.pos.z - j.at.z) > 2) this.stop();
      else {
        const step = Math.min(j.left, dt * (j.what === 'body' ? 0.2 : v.electric ? 0.11 : 0.22));
        j.left -= step; j.owed += step * j.price;
        if (j.what === 'fuel') v.fuel = Math.min(1, v.fuel + step); else v.mend(step);
        const has = j.what === 'fuel' ? v.fuel : v.health;
        this.wallet.panel(j.what === 'body' ? 'Repairing' : v.electric ? 'Charging' : 'Filling up', `${Math.round(has * 100)}% · ${rs(j.owed)} · drive off to stop`);
        if (j.left <= 1e-5) {
          if (has > 0.995) { if (j.what === 'fuel') v.fuel = 1; else v.mend(1); }
          this.stop(); this.ding();
          this.wallet.toast(j.what === 'body' ? 'Repairs done.' : v.electric ? 'Charged.' : 'Filled up. Drive safely!');
        }
      }
    }
    $('gauges').classList.toggle('show', !!v);
    if (!v) return;
    const gauge = (id: string, share: number, on = true) => {
      const el = $(id), i = el.querySelector('i')!.firstElementChild as HTMLElement;
      el.style.display = on ? '' : 'none';
      i.style.transform = `scaleX(${Math.max(0, share).toFixed(3)})`;
      i.style.background = share < 0.15 ? '#e5533d' : share < 0.35 ? '#f2b33d' : id === 'g-fuel' && v.electric ? '#04ecce' : '#e9ecef';
    };
    gauge('g-fuel', v.fuel, v.care.tank > 0); gauge('g-body', v.health);
    const name = v.electric ? 'Battery' : 'Fuel', b = $('g-fuel').querySelector('b')!;
    if (b.textContent !== name) b.textContent = name;
    // said once each
    const level = v.health <= 0 ? 4 : v.fuel <= 0 ? 3 : v.health < 0.3 ? 2 : v.fuel < 0.15 ? 1 : 0, was = this.warned.get(v) ?? 0;
    if (level > was) {
      const how = document.body.classList.contains('touch') ? 'Tap Fuel' : 'Press B';
      this.wallet.toast(level === 4 ? `The ${v.type.label} has broken down. ${how} for help, or get out and take another.` : level === 3 ? `${v.electric ? 'The battery is flat' : 'Out of fuel'}. ${how} for help, or get out and take another.`
        : level === 2 ? `The ${v.type.label} is badly damaged. ${how} to find repairs.` : `${v.electric ? 'Battery' : 'Fuel'} is low. ${how} to find a station.`, 6);
    }
    if (level !== was) this.warned.set(v, level);
  }
}
