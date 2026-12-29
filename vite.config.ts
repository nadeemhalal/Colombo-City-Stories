import { readFileSync, rmSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { packCity } from './scripts/pack-city.ts';

/** The game loads a packed copy of the map, half the download: made here from public/data/city.json. */
function packedCity(): Plugin {
  const from = resolve(import.meta.dirname, 'public/data/city.json');
  const pack = () => packCity(JSON.parse(readFileSync(from, 'utf8')));
  let made = 0, bytes: Uint8Array | null = null, out = '';
  return {
    name: 'packed-city',
    configResolved(c) { out = resolve(c.root, c.build.outDir); },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url?.split('?')[0].endsWith('/data/city.bin')) return next();
        const t = statSync(from).mtimeMs;
        if (!bytes || t !== made) { bytes = pack(); made = t; }
        res.setHeader('Content-Type', 'application/octet-stream');
        res.end(bytes);
      });
    },
    generateBundle() { this.emitFile({ type: 'asset', fileName: 'data/city.bin', source: pack() }); },
    // nothing reads the big one on the site
    closeBundle() { rmSync(resolve(out, 'data/city.json'), { force: true }); },
  };
}

export default defineConfig({ plugins: [packedCity()] });
