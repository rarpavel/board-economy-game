/** Spec §25 З901 (D1161): which character each expert bot of a match gets. */
import { describe, expect, it } from 'vitest';
import { BOT_STYLES } from './config.ts';
import { dealStyles } from './styles.ts';

const IDS = Array.from({ length: 60 }, (_, i) => `0b6f1c1e-0000-4000-8000-0000000000${i + 10}`);

describe('dealStyles', () => {
  it('three bots get three different characters, a fourth repeats one', () => {
    for (const id of IDS) {
      expect(new Set(dealStyles(id, [1, 2, 3]).values()).size).toBe(3);
      expect(dealStyles(id, [0, 1, 2, 3]).size).toBe(4);
    }
  });

  it('the same match deals the same, so a restart changes nothing', () => {
    for (const id of IDS) expect(dealStyles(id, [1, 3])).toEqual(dealStyles(id, [1, 3]));
  });

  it('matches differ: a seat meets every character', () => {
    expect(new Set(IDS.map((id) => dealStyles(id, [1]).get(1)))).toEqual(new Set(BOT_STYLES));
  });

  it('no bots, no characters', () => {
    expect(dealStyles('m', []).size).toBe(0);
  });
});
