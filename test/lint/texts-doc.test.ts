// The game's copy is texts-v1.md and then docs/product/texts/*.md (scripts/texts-doc.mjs): the checks read them all.
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { readTexts, textsFiles } from '../../scripts/texts-doc.mjs';

it('reads texts-v1.md first and every new file after it, README aside', () => {
  const files = textsFiles();
  expect(files[0]).toBe('docs/product/texts-v1.md');
  expect(files).not.toContain('docs/product/texts/README.md');
  const all = readTexts();
  for (const rel of files)
    expect(all).toContain(readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8').trim());
});
