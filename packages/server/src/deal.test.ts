import { reduce } from '@rollisle/engine';
import type { MatchState } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import { dealStart, defaultLimitMin, matchSetup } from './deal.ts';
import { seededRng } from './rng.test-util.ts';

describe('deal (D122, К4)', () => {
  it('default limit: 40 min, 25 on 5 players', () => {
    expect([2, 3, 4, 5].map(defaultLimitMin)).toEqual([40, 40, 40, 25]);
    expect(matchSetup(5).settings.matchLimitMin).toBe(25);
  });

  it.each([2, 3, 4, 5])('SYS_START for %i seats is accepted by the engine', (n) => {
    const setup = matchSetup(n);
    const seatOrder = Array.from({ length: n }, (_, i) => `p${i}`);
    const start = dealStart(setup, seatOrder, seededRng(n));
    expect([...start.deckOrder].sort()).toEqual(setup.config.deck.map((c) => c.id).sort());
    expect([...start.globalMiniOrder].sort()).toEqual([...setup.config.globalMiniDeck].sort());
    const r = reduce(null as unknown as MatchState, { ...start, seq: 1, by: 'system' });
    expect(r.ok).toBe(true);
    if (n === 5) {
      const objects = Object.values(start.startObjects ?? {});
      expect(objects).toHaveLength(5);
      const groups = objects.map((c) => {
        const d = setup.config.board[c];
        return d?.kind === 'property' ? d.group : null;
      });
      expect(new Set(groups).size).toBe(5);
    } else {
      expect(start.startObjects).toBeUndefined();
    }
  });
});
