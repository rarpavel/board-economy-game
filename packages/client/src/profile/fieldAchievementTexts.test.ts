/**
 * Spec §25 З910 (D1172): the texts of the board achievements. Apart from fieldAchievements.test.tsx: the documents are
 * read from disk, which jsdom's `import.meta.url` does not allow.
 */
import { ALL_FIELDS_PLAYED, ALL_FIELDS_WON, FIELD_ACHIEVEMENTS } from '@rollisle/skins';
import { describe, expect, it } from 'vitest';
import { readTexts } from '../../../../scripts/texts-doc.mjs';
import { en } from '../i18n/en.ts';
import { createTranslator } from '../i18n/i18n.ts';
import { uk } from '../i18n/uk.ts';
import { skinName } from '../og/og.ts';

describe('texts §4.405', () => {
  it('uk.ts and en.ts carry every meta.ach.F* text of the document', () => {
    const rows = [...readTexts().matchAll(/^\| `(meta\.ach\.F[\w.]+)` \| (.+) \| (.+) \|$/gm)];
    expect(rows).toHaveLength(14);
    for (const [, key = '', ukText, enText] of rows) {
      expect((uk as Record<string, string>)[key], key).toBe(ukText);
      expect((en as Record<string, string | undefined>)[key], key).toBe(enText);
    }
  });

  it('D1172: every board achievement has a name and a condition that names its board', () => {
    for (const [locale, texts] of [
      ['uk', uk],
      ['en', en],
    ] as const) {
      const of = texts as Record<string, string | undefined>;
      const t = createTranslator(locale);
      for (const f of FIELD_ACHIEVEMENTS) {
        expect(of[`meta.ach.${f.id}.name`], f.id).toBeTruthy();
        expect(of[`meta.ach.${f.id}.desc`], f.id).toContain(skinName(t, f.skin));
      }
      for (const id of [ALL_FIELDS_PLAYED, ALL_FIELDS_WON]) {
        expect(of[`meta.ach.${id}.name`], id).toBeTruthy();
        expect(of[`meta.ach.${id}.desc`], id).toBeTruthy();
      }
    }
  });
});
