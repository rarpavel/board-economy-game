/** #113: the 30 achievement rewards match texts-v1 §8.1 (23 titles) and §8.2 (7 frames). */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ACHIEVEMENT_REWARDS, achievementReward, COSMETICS } from './cosmetics.ts';

const TEXTS = readFileSync(
  fileURLToPath(new URL('../../../docs/product/texts-v1.md', import.meta.url)),
  'utf8',
);

/** `| G01 Name | ... | UK | EN |` rows of one section: id → last two cells. */
function section(heading: string): Map<string, { uk: string; en: string }> {
  const out = new Map<string, { uk: string; en: string }>();
  const start = TEXTS.indexOf(heading);
  if (start < 0) throw new Error(`no section ${heading}`);
  for (const line of TEXTS.slice(start).split('\n').slice(1)) {
    if (line.startsWith('#')) break;
    const m = /^\| ([GSC]\d{2}) [^|]*\|(.*)\|\s*$/.exec(line);
    if (m === null) continue;
    const cells = (m[2] ?? '').split('|').map((c) =>
      c
        .replace(/✎/g, '')
        .replace(/\s*\(було [^)]*\)/, '')
        .trim(),
    );
    out.set(m[1] ?? '', { uk: cells.at(-2) ?? '', en: cells.at(-1) ?? '' });
  }
  return out;
}

describe('achievement rewards', () => {
  it('30 achievements: 23 titles and 7 frames, one reward each, ids unique in the catalogue', () => {
    expect(ACHIEVEMENT_REWARDS).toHaveLength(30);
    expect(ACHIEVEMENT_REWARDS.filter((i) => i.class === 'title')).toHaveLength(23);
    expect(ACHIEVEMENT_REWARDS.filter((i) => i.class === 'frame')).toHaveLength(7);
    expect(new Set(COSMETICS.map((i) => i.id)).size).toBe(COSMETICS.length);
  });

  it('titles carry the texts-v1 §8.1 names and frames the §8.2 names', () => {
    const titles = section('### 8.1 23 титули досягнень');
    const frames = section('### 8.2 7 рамок досягнень');
    expect(titles.size).toBe(23);
    expect(frames.size).toBe(7);
    for (const [id, name] of titles) {
      expect(achievementReward(id)?.class, id).toBe('title');
      expect(achievementReward(id)?.name, id).toEqual(name);
    }
    for (const [id, name] of frames) {
      expect(achievementReward(id)?.class, id).toBe('frame');
      expect(achievementReward(id)?.name, id).toEqual(name);
    }
  });
});
