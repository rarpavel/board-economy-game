/** texts-v1 §4.15 «Ніки гостей» is the source of the noun list (spec #69 §6): a copy change lands there first. */
import { expect, it } from 'vitest';
import { NICK_NOUNS_EN, NICK_NOUNS_UK } from './nick-nouns.ts';
import { readTexts } from '../../../../scripts/texts-doc.mjs';

it('nick-nouns.ts matches texts-v1 §4.15 row by row', () => {
  const doc = readTexts();
  const start = doc.indexOf('### 4.15 Ніки гостей');
  expect(start).toBeGreaterThan(-1);
  const end = doc.indexOf('\n## ', start);
  const rows = [...doc.slice(start, end).matchAll(/^\| (\d+) \| (\S+) \| (\S+) \|$/gm)];
  expect(rows.map((r) => Number(r[1]))).toEqual(rows.map((_, i) => i + 1));
  expect(NICK_NOUNS_UK).toEqual(rows.map((r) => r[2]));
  expect(NICK_NOUNS_EN).toEqual(rows.map((r) => r[3]));
});
