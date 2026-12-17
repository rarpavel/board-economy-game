/**
 * #96 decision 7: the 20 glossary terms come from docs/product/texts-v1.md §2 (D64). The term is the first cell up to
 * its skin notes; the EN cell is «term — definition», shown with the definition's first letter capitalised.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { en } from './en.ts';
import { uk } from './uk.ts';

const DOC = fileURLToPath(new URL('../../../../docs/product/texts-v1.md', import.meta.url));

function glossaryRows(): { n: number; uk: [string, string]; en: [string, string] }[] {
  const lines = readFileSync(DOC, 'utf8').split('\n');
  const start = lines.findIndex((l) => l.startsWith('## 2. '));
  const end = lines.findIndex((l, i) => i > start && l.startsWith('## 3. '));
  const out: { n: number; uk: [string, string]; en: [string, string] }[] = [];
  for (const line of lines.slice(start, end)) {
    const m = /^\| (\d+) \| (.*) \|\s*$/.exec(line);
    if (m === null) continue;
    const cells = (m[2] ?? '').split(' | ');
    const term = (cells[0] ?? '').split(/ \(`| · /)[0]?.trim() ?? '';
    const text = (cells[1] ?? '').replace(/\s*✎ v[\d.]+\s*$/, '').trim();
    const [enTerm = '', enText = ''] = (cells[2] ?? '').split(' — ');
    const capital = enText.charAt(0).toUpperCase() + enText.slice(1);
    out.push({ n: Number(m[1]), uk: [term, text], en: [enTerm.trim(), capital.trim()] });
  }
  return out;
}

describe('glossary vs texts-v1 §2', () => {
  const rows = glossaryRows();
  const ukCat = uk as Record<string, string>;
  const enCat = en as Record<string, string | undefined>;

  it('has 20 terms', () => {
    expect(rows.map((r) => r.n)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  });

  it('catalogue terms and definitions equal the document', () => {
    for (const r of rows) {
      expect([ukCat[`gloss.${r.n}.term`], ukCat[`gloss.${r.n}.text`]]).toEqual(r.uk);
      expect([enCat[`gloss.${r.n}.term`], enCat[`gloss.${r.n}.text`]]).toEqual(r.en);
    }
  });
});
