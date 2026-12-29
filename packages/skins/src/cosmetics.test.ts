/** #112: the cosmetics catalogue is valid and its level rewards match meta-game §3 and texts-v1 §8.3. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { COSMETICS, CosmeticItem, LEVEL_REWARDS, levelRewardsBetween } from './cosmetics.ts';
import { readTexts } from '../../../scripts/texts-doc.mjs';

const doc = (name: string): string =>
  readFileSync(fileURLToPath(new URL(`../../../docs/product/${name}`, import.meta.url)), 'utf8');

/** Rows of a markdown table section: cells without the outer pipes. */
function rows(text: string, heading: string): string[][] {
  const start = text.indexOf(heading);
  if (start < 0) throw new Error(`no section ${heading}`);
  const out: string[][] = [];
  for (const line of text.slice(start).split('\n').slice(1)) {
    if (line.startsWith('#')) break;
    if (!line.startsWith('|') || line.startsWith('| ---') || line.startsWith('| Рівень')) continue;
    out.push(
      line
        .slice(1, -1)
        .split('|')
        .map((c) => c.trim()),
    );
  }
  return out;
}

const unquote = (s: string): string => s.replace(/[«»]/g, '').replace(/\s*★/, '').trim();

describe('cosmetics catalogue', () => {
  it('every item passes the schema; ids and name keys are unique', () => {
    for (const i of COSMETICS) expect(CosmeticItem.safeParse(i).success).toBe(true);
    expect(new Set(COSMETICS.map((i) => i.id)).size).toBe(COSMETICS.length);
    expect(new Set(COSMETICS.map((i) => i.nameKey)).size).toBe(COSMETICS.length);
  });

  it('19 rewarded levels, 20 items (level 30 gives a frame and a title)', () => {
    const levels = new Set(
      LEVEL_REWARDS.map((i) => (i.source.kind === 'level' ? i.source.level : 0)),
    );
    expect([...levels]).toEqual([
      2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30,
    ]);
    expect(LEVEL_REWARDS).toHaveLength(20);
    expect(levelRewardsBetween(1, 11)).toHaveLength(9);
    expect(levelRewardsBetween(10, 11)).toEqual([]);
    expect(levelRewardsBetween(0, 30)).toHaveLength(20);
  });

  it('classes per level match meta-game §3', () => {
    const CLASS: Record<string, CosmeticItem['class']> = {
      'Рамка аватара': 'frame',
      'Колір фішок': 'pawnColor',
      Титул: 'title',
      'Набір фішок (5 шт.)': 'pawnSet',
      'Матеріал кубиків': 'diceMaterial',
    };
    const table = rows(doc('meta-game.md'), '## 3. 19 нагород за рівні');
    for (const [lvl, cls] of table) {
      const n = Number(unquote(lvl ?? ''));
      const items = levelRewardsBetween(n - 1, n);
      if (cls === 'Рамка + титул') expect(items.map((i) => i.class)).toEqual(['frame', 'title']);
      else expect(items.map((i) => i.class)).toEqual([CLASS[cls ?? '']]);
    }
    expect(table).toHaveLength(19);
  });

  it('titles and frames carry the texts-v1 §8.3 names (UK and EN)', () => {
    const table = rows(readTexts(), '### 8.3 Нагороди рівнів');
    expect(table).toHaveLength(10);
    for (const [lvl, , uk, en] of table) {
      const n = Number((lvl ?? '').replace(/\D.*$/, ''));
      const cls = (lvl ?? '').includes('рамка') ? 'frame' : 'title';
      const it = levelRewardsBetween(n - 1, n).find((i) => i.class === cls);
      expect(it?.name, `level ${String(n)} ${cls}`).toEqual({ uk, en });
    }
  });

  it('pawn colours, pawn sets and dice carry the meta-game §3 names, colours renamed by texts-v1 §8', () => {
    const renamed: Record<string, { uk: string; en: string }> = {
      'Морська хвиля': { uk: "М'ята", en: 'Mint' },
      Теракота: { uk: 'Мох', en: 'Moss' },
      Сутінки: { uk: 'Графіт', en: 'Graphite' },
    };
    const table = rows(doc('meta-game.md'), '## 3. 19 нагород за рівні');
    for (const [lvl, cls, uk, en] of table) {
      if (cls === 'Рамка аватара' || cls === 'Титул' || cls === 'Рамка + титул') continue;
      const n = Number(unquote(lvl ?? ''));
      const docUk = unquote((uk ?? '').split(':')[0] ?? '');
      const docEn = unquote((en ?? '').split(':')[0] ?? '');
      const want = renamed[docUk] ?? { uk: docUk, en: docEn };
      expect(levelRewardsBetween(n - 1, n)[0]?.name, `level ${String(n)}`).toEqual(want);
    }
  });
});
