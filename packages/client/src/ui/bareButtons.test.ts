/**
 * Re-audit r3 u5 M3: the ESLint rule against a bare `<button>` outside src/ui exempts the files in bare-buttons.json,
 * which predate it. Their counts are exact: a file that gains one fails here, and a file that moves one to the kit
 * lowers its number (or leaves the list), so the list only shrinks.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import listed from '../../bare-buttons.json' with { type: 'json' };

const PKG = fileURLToPath(new URL('../..', import.meta.url));
const SRC = join(PKG, 'src');

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return path === join(SRC, 'ui') ? [] : files(path);
    return e.name.endsWith('.tsx') && !e.name.includes('.test.') ? [path] : [];
  });
}

it('bare <button> counts outside src/ui match bare-buttons.json exactly', () => {
  const found: Record<string, number> = {};
  for (const f of files(SRC)) {
    const n = readFileSync(f, 'utf8').match(/<button(?=[\s>])/g)?.length ?? 0;
    if (n > 0) found[relative(PKG, f).split('\\').join('/')] = n;
  }
  expect(found).toEqual(listed);
});
