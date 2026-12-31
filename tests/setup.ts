import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach } from 'vitest';

// the real page, without its scripts: a renamed or missing part of the screen fails here too
const html = readFileSync(resolve(import.meta.dirname, '../index.html'), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
const body = /<body[^>]*>([\s\S]*)<\/body>/.exec(html)![1];

beforeEach(() => { localStorage.clear(); document.body.className = ''; document.body.innerHTML = body; });
