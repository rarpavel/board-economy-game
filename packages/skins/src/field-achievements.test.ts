/** Spec §25 З910 (D1170, D1172): an achievement and its reward for every free board, plus «all boards» played and won. */
import { describe, expect, it } from 'vitest';
import { readTexts } from '../../../scripts/texts-doc.mjs';
import {
  achievementReward,
  ALL_FIELDS_PLAYED,
  ALL_FIELDS_WON,
  BASE_ITEMS,
  COSMETICS,
  FIELD_ACHIEVEMENTS,
  FIELD_REWARDS,
} from './index.ts';

const CLASS_OF: Readonly<Record<string, string>> = { титул: 'title', рамка: 'frame' };

/** `| F01 Name | титул | UK | EN |` rows of «Нагороди за поля». */
function docRewards(): { id: string; class: string | undefined; uk: string; en: string }[] {
  const after = readTexts().split('### Нагороди за поля\n')[1] ?? '';
  const section = after.split(/^#/m)[0] ?? '';
  return [...section.matchAll(/^\| (F\d{2}) [^|]*\| ([^|]+) \| ([^|]+) \| ([^|]+) \|$/gm)].map(
    (m) => ({ id: m[1] ?? '', class: CLASS_OF[m[2] ?? ''], uk: m[3] ?? '', en: m[4] ?? '' }),
  );
}

describe('field achievements (З910)', () => {
  it('D1172: one row for every free board and nothing else, in catalogue order, ids unique', () => {
    const boards = BASE_ITEMS.filter((i) => i.class === 'skin').map((i) => i.id);
    expect(FIELD_ACHIEVEMENTS.map((f) => f.skin)).toEqual(boards);
    const ids = [...FIELD_ACHIEVEMENTS.map((f) => f.id), ALL_FIELDS_PLAYED, ALL_FIELDS_WON];
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(['F01', 'F02', 'F03', 'F04', 'F05', 'F06', 'F91', 'F92']);
  });

  it('D1170: every achievement has the title or frame of the document, and the catalogue holds it', () => {
    const doc = docRewards();
    expect(doc.map((d) => d.id)).toEqual([
      ...FIELD_ACHIEVEMENTS.map((f) => f.id),
      ALL_FIELDS_PLAYED,
      ALL_FIELDS_WON,
    ]);
    expect(FIELD_REWARDS).toHaveLength(doc.length);
    for (const d of doc) {
      const reward = achievementReward(d.id);
      expect(reward, d.id).toMatchObject({ class: d.class, name: { uk: d.uk, en: d.en } });
      expect(FIELD_REWARDS).toContain(reward);
      expect(COSMETICS).toContain(reward);
    }
  });
});
