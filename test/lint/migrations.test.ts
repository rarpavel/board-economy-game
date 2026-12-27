// Tech-lead re-audit r2 L2: drizzle applies a migration only when its `when` is later than the last one applied. If
// a merge conflict in _journal.json left a smaller `when`, production would skip it without a word while a fresh CI
// database applies it. The journal stays in order: index, tag number and time all grow, and every file is listed.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const DIR = fileURLToPath(new URL('../../packages/server/migrations', import.meta.url));

interface Entry {
  readonly idx: number;
  readonly when: number;
  readonly tag: string;
}

const journal = JSON.parse(readFileSync(`${DIR}/meta/_journal.json`, 'utf8')) as {
  readonly entries: readonly Entry[];
};
const entries = journal.entries;

describe('migration journal', () => {
  it('has entries', () => {
    expect(entries.length).toBeGreaterThan(0);
  });

  it('numbers them 0, 1, 2… with the tag number matching the index', () => {
    entries.forEach((e, i) => {
      expect(e.idx, e.tag).toBe(i);
      expect(e.tag.slice(0, 4), e.tag).toBe(String(i).padStart(4, '0'));
    });
  });

  it('gives each a later time than the one before', () => {
    const late = entries.filter((e, i) => i > 0 && e.when <= (entries[i - 1]?.when ?? 0));
    expect(late.map((e) => e.tag)).toEqual([]);
  });

  it('lists every .sql file, and only those', () => {
    const files = readdirSync(DIR)
      .filter((f) => f.endsWith('.sql'))
      .map((f) => f.slice(0, -4))
      .sort();
    expect(entries.map((e) => e.tag)).toEqual(files);
  });
});
