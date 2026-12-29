// Packs public/data/city.json into the much smaller file the game loads (read by src/world/cityFile.ts). Runs by
// itself with every build and in the dev server (see vite.config.ts), so the two never drift apart.
//
// Coordinates are whole numbers of decimetres, each kept as the step from the point before it. Low and high bytes of
// the steps go in separate runs, x apart from z: the server's gzip shrinks that far better than text.
import type { CityData, Flat } from '../src/types';

export function packCity(city: CityData): Uint8Array {
  const streams: Uint8Array[] = [];
  const dm = (v: number) => {
    const n = Math.round(v * 10);
    if (n / 10 !== v) throw new Error(`pack-city: ${v} is not a whole number of decimetres`);
    return n;
  };
  /** whole numbers up to 32767 either way, small ones best; larger ones follow in a list of their own */
  const ints = (a: number[]) => {
    const lo = new Uint8Array(a.length), hi: number[] = [], big: number[] = [];
    a.forEach((v, i) => {
      const z = v < 0 ? -2 * v - 1 : 2 * v;
      if (z < 192) lo[i] = z;
      else if (z < 192 + 63 * 256) { lo[i] = 192 + ((z - 192) >> 8); hi.push((z - 192) & 255); }
      else { lo[i] = 255; big.push(v); }
    });
    streams.push(lo, Uint8Array.from(hi), new Uint8Array(Int32Array.from(big).buffer));
  };
  const flats = (l: Flat[]) => {
    const n: number[] = [], x: number[] = [], z: number[] = [];
    let sx = 0, sz = 0;
    for (const p of l) {
      if (p.length % 2) throw new Error('pack-city: half a point');
      n.push(p.length / 2);
      let px = sx, pz = sz;
      for (let i = 0; i < p.length; i += 2) {
        const qx = dm(p[i]), qz = dm(p[i + 1]);
        x.push(qx - px); z.push(qz - pz);
        px = qx; pz = qz;
        if (!i) { sx = qx; sz = qz; }
      }
    }
    ints(n); ints(x); ints(z);
  };
  const { roads, buildings, trees, areas, coast, water, land, rails, ...rest } = city;
  const known = (o: object, keys: string) => { for (const k of Object.keys(o)) if (!keys.split(' ').includes(k)) throw new Error(`pack-city: unknown field ${k}`); };

  flats(roads.map((r) => r.p));
  ints(roads.map((r) => (known(r, 'p t w n o'), r.t)));
  const widths = [...new Set(roads.map((r) => r.w))];
  ints(roads.map((r) => widths.indexOf(r.w)));
  ints(roads.map((r) => r.o ?? 0));

  flats(buildings.map((b) => b.p));
  ints(buildings.map((b) => (known(b, 'p h s n holes open'), dm(b.h))));
  ints(buildings.map((b) => b.s));

  flats(areas.map((a) => (known(a, 'k p holes'), a.p)));
  ints(areas.map((a) => a.k));
  for (const l of [coast, water, land, rails]) flats(l);

  const t: number[][] = [[], [], [], []];
  for (let i = 0; i < trees.length; i++) t[i % 4].push(dm(trees[i]) - (i % 4 < 2 && i > 3 ? dm(trees[i - 4]) : 0));
  t.forEach(ints);

  // what only some have: which one, what
  const some = <T, V>(l: T[], get: (o: T) => V | undefined) => l.flatMap((o, i) => (get(o) === undefined ? [] : [[i, get(o)]]));
  const names: string[] = [], no = new Map<string, number>();
  const name = (o: { n?: string }) => { if (o.n === undefined) return undefined; if (!no.has(o.n)) no.set(o.n, names.push(o.n) - 1); return no.get(o.n); };
  const head = new TextEncoder().encode(JSON.stringify({
    rest, names, widths,
    roadNames: some(roads, name), buildingNames: some(buildings, name),
    holes: some(buildings, (b) => b.holes), open: some(buildings, (b) => b.open), areaHoles: some(areas, (a) => a.holes),
    sizes: streams.map((s) => s.length),
  }));
  const out = new Uint8Array(4 + head.length + streams.reduce((n, s) => n + s.length, 0));
  new DataView(out.buffer).setUint32(0, head.length, true);
  out.set(head, 4);
  let at = 4 + head.length;
  for (const s of streams) { out.set(s, at); at += s.length; }
  return out;
}
