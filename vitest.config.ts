import { defineConfig } from 'vitest/config';

// The checks run without the city or the 3D view: only the rules of the game, on the page's own HTML.
export default defineConfig({ test: { environment: 'happy-dom', include: ['tests/**/*.test.ts'], setupFiles: ['tests/setup.ts'], restoreMocks: true, fsModuleCache: false } });
