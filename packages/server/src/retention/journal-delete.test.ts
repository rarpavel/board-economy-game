/**
 * #122 decision 4: the journal is append-only (the #62 trigger rejects UPDATE) and only the retention runner deletes
 * from it. No server code outside `src/retention/` may delete journal rows; tests may, to set up broken data.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(import.meta.dirname, '..');
const ROOTS = [SRC, join(SRC, '..', 'scripts')];
const DELETES_JOURNAL = [
  /\.delete\(\s*journal\b/,
  /delete\s+from\s+"?journal"?\b/i,
  /truncate\b[^;`]*\bjournal\b/i,
];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.ts$/.test(name) && !/\.test(-util)?\.ts$/.test(name) ? [path] : [];
  });
}

describe('journal deletes', () => {
  it('happen only in src/retention/', () => {
    const offenders = ROOTS.flatMap(files).filter((path) => {
      if (relative(SRC, path).startsWith(`retention${sep}`)) return false;
      const text = readFileSync(path, 'utf8');
      return DELETES_JOURNAL.some((re) => re.test(text));
    });
    expect(offenders).toEqual([]);
  });

  it('the check sees the runner itself', () => {
    const text = readFileSync(join(SRC, 'retention', 'rules.ts'), 'utf8');
    expect(DELETES_JOURNAL.some((re) => re.test(text))).toBe(true);
  });
});
