import { expect, it } from 'vitest';
import { parseAchievements } from './achievements.ts';

const row = (id: string) => ({ id, count: 0, target: 1, unlockedAt: null });

it('З960: ids sent apart join the fields in order; an id without a text is left out', () => {
  const body = { achievements: ['G01', 'F05', 'F91'].map(row), more: ['F06', 'F77'].map(row) };
  expect(parseAchievements(body)?.map((a) => a.id)).toEqual(['G01', 'F05', 'F06', 'F91']);
});

it('an older server sends no «more»', () => {
  expect(parseAchievements({ achievements: [row('G01')] })?.map((a) => a.id)).toEqual(['G01']);
  expect(parseAchievements(null)).toBeNull();
});
