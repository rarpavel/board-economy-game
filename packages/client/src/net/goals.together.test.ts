import { describe, expect, it } from 'vitest';
import { parseGoals } from './goals.ts';

const body = (group: string) => ({
  goals: [
    { slot: 0, id: 'W01', group: 'game', target: 3, progress: 1, done: false },
    { slot: 1, id: 'W02', group: 'game', target: 1, progress: 0, done: false },
    { slot: 2, id: 'W11', group, target: 1, progress: 0, done: false },
  ],
  canReplace: true,
  resetsAt: '2026-12-28T00:00:00Z',
});

describe('parseGoals: the third goal of the week (retention audit H1)', () => {
  it('keeps the goal of the group the server sends today, `together`', () => {
    const view = parseGoals(body('together'));
    expect(view?.goals).toHaveLength(3);
    expect(view?.goals[2]?.group).toBe('together');
  });

  it('reads the old name `social` as `together`', () => {
    expect(parseGoals(body('social'))?.goals[2]?.group).toBe('together');
  });

  it('still drops an unknown group', () => {
    expect(parseGoals(body('party'))?.goals).toHaveLength(2);
  });
});
