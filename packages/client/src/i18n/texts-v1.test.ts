/**
 * The catalogue matches docs/product/texts-v1.md: every key it shares with texts-v1 has the same UK and EN text, so a
 * copy change lands in the document first (texts-v1 §9 owners) and this test points at the catalogue line to update.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { en } from './en.ts';
import { uk } from './uk.ts';

const DOC = fileURLToPath(new URL('../../../../docs/product/texts-v1.md', import.meta.url));

interface DocRow {
  readonly uk: string;
  readonly en: string;
}

/** Rows `| \`key\` | UK | EN |` and toast rows `| \`key\` | when | UK | EN | others UK | others EN |`. */
function docRows(): Map<string, DocRow> {
  const rows = new Map<string, DocRow>();
  const clean = (s: string): string => s.replace(/\s*✎ v[\d.]+\s*$/, '').trim();
  for (const line of readFileSync(DOC, 'utf8').split('\n')) {
    const m = /^\| `([a-z][\w.]*)`(?: ✎ v[\d.]+)? \|(.*)\|\s*$/.exec(line);
    if (m === null) continue;
    const key = m[1] ?? '';
    const cells = (m[2] ?? '').split(' | ').map(clean);
    if (!key.startsWith('ui.')) continue;
    if (key.startsWith('ui.toast.')) {
      rows.set(key, { uk: cells[1] ?? '', en: cells[2] ?? '' });
      if (cells[3] !== undefined && cells[3] !== '—') {
        rows.set(`${key}.others`, { uk: cells[3], en: cells[4] ?? '' });
      }
    } else {
      rows.set(key, { uk: cells[0] ?? '', en: cells[1] ?? '' });
    }
  }
  return rows;
}

describe('catalogue vs texts-v1', () => {
  const rows = docRows();

  it('reads the texts-v1 ui.* rows', () => {
    expect(rows.size).toBeGreaterThan(30);
  });

  it('UK and EN strings equal texts-v1', () => {
    const mismatches: string[] = [];
    for (const [key, row] of rows) {
      const u = (uk as Record<string, string>)[key];
      if (u === undefined) continue;
      if (u !== row.uk) mismatches.push(`${key} uk: "${u}" ≠ "${row.uk}"`);
      const e = (en as Record<string, string | undefined>)[key];
      if (e !== row.en) mismatches.push(`${key} en: "${e ?? '(missing)'}" ≠ "${row.en}"`);
    }
    expect(mismatches).toEqual([]);
  });

  it('every ui.banner, ui.chip, ui.toast and ui.tempo key of texts-v1 is in the catalogue', () => {
    const missing = [...rows.keys()].filter((k) => !(k in uk));
    expect(missing).toEqual([]);
  });
});
