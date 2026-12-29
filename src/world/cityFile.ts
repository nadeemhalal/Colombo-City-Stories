import type { Area, Building, CityData, Flat, Road } from '../types';

/** Reads the packed map, exactly as it was in public/data/city.json. Written by scripts/pack-city.ts. */
export function unpackCity(buf: ArrayBuffer): CityData {
  const bytes = new Uint8Array(buf), n = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + n)));
  let at = 4 + n, k = 0;
  const next = () => { const s = bytes.subarray(at, at + head.sizes[k]); at += head.sizes[k++]; return s; };
  const ints = () => {
    const lo = next(), hi = next(), raw = next(), big = new Int32Array(raw.slice().buffer), out = new Int32Array(lo.length);
    for (let i = 0, h = 0, b = 0; i < out.length; i++) {
      const c = lo[i];
      if (c === 255) { out[i] = big[b++]; continue; }
      const z = c < 192 ? c : 192 + ((c - 192) << 8) + hi[h++];
      out[i] = z & 1 ? -(z + 1) / 2 : z / 2;
    }
    return out;
  };
  const flats = () => {
    const count = ints(), dx = ints(), dz = ints(), out: Flat[] = [];
    let sx = 0, sz = 0, j = 0;
    for (const c of count) {
      const p: Flat = [];
      let x = sx, z = sz;
      for (let i = 0; i < c; i++, j++) {
        x += dx[j]; z += dz[j];
        p.push(x / 10, z / 10);
        if (!i) { sx = x; sz = z; }
      }
      out.push(p);
    }
    return out;
  };

  const rp = flats(), rt = ints(), rw = ints(), ro = ints();
  const roads = rp.map((p, i) => { const r: Road = { t: rt[i], w: head.widths[rw[i]], p }; if (ro[i]) r.o = ro[i] as 1 | -1; return r; });
  const bp = flats(), bh = ints(), bs = ints();
  const buildings = bp.map((p, i): Building => ({ p, h: bh[i] / 10, s: bs[i] }));
  const ap = flats(), ak = ints(), areas = ap.map((p, i): Area => ({ k: ak[i], p }));
  const coast = flats(), water = flats(), land = flats(), rails = flats();
  const t = [ints(), ints(), ints(), ints()], trees: Flat = [];
  for (let i = 0, x = 0, z = 0; i < t[0].length; i++) { x += t[0][i]; z += t[1][i]; trees.push(x / 10, z / 10, t[2][i] / 10, t[3][i] / 10); }

  for (const [i, q] of head.roadNames) roads[i].n = head.names[q];
  for (const [i, q] of head.buildingNames) buildings[i].n = head.names[q];
  for (const [i, h] of head.holes) buildings[i].holes = h;
  for (const [i, o] of head.open) buildings[i].open = o;
  for (const [i, h] of head.areaHoles) areas[i].holes = h;
  return { ...head.rest, roads, rails, buildings, areas, coast, water, land, trees };
}
