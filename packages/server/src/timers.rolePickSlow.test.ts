/**
 * Scenario audit r3 group 7 M-5 (spec §25 З122): the role pick is one timer for the table, so a seat with personal ×2
 * timers (a screen reader, «План»; D209, D224) doubles it for everyone: 40 s instead of the 20 s of «Навчальний темп»,
 * 20 s instead of 10 s otherwise. The ask comes once the match has started, so a pick already running grows once.
 */
import type { SeatId } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import { dealStart, matchSetup, type HostSettings } from './deal.ts';
import { Match } from './match.ts';
import { seededRng } from './rng.test-util.ts';
import { RoomTimers } from './timers.ts';

const NOW = 1_000_000;

function picking(host: HostSettings = { limitMin: 40 }, slow: readonly SeatId[] = []) {
  const rng = seededRng(3);
  const setup = matchSetup(2, host);
  const m = Match.start(dealStart(setup, ['p0', 'p1'], rng), rng);
  const t = new RoomTimers(setup.settings, NOW, { ...setup.timing, personalSlow: slow });
  t.sync(m.state, NOW);
  expect(m.state.status).toBe('rolePick');
  const pickIn = (): number | undefined => {
    const d = t.deadlines().find((x) => x.scope === 'rolePick');
    return d === undefined ? undefined : d.at - NOW;
  };
  return { t, pickIn };
}

describe('role pick with personal ×2 timers (З122)', () => {
  it('keeps the room’s time when nobody asked for more', () => {
    expect(picking().pickIn()).toBe(10_000);
    expect(picking({ limitMin: 40, learningPace: true }).pickIn()).toBe(20_000);
  });

  it('doubles when a seat starts with personal ×2', () => {
    expect(picking({ limitMin: 40 }, [1]).pickIn()).toBe(20_000);
    expect(picking({ limitMin: 40, learningPace: true }, [1]).pickIn()).toBe(40_000);
  });

  it('a pick already running grows once, when the first seat asks', () => {
    const { t, pickIn } = picking({ limitMin: 40, learningPace: true });
    expect(t.markSlow(0)).toBe(true);
    expect(pickIn()).toBe(40_000);
    expect(t.markSlow(1)).toBe(true);
    expect(pickIn()).toBe(40_000);
  });

  it('doubles in «Спокійний темп» too: the roles are read out once, whatever the tempo', () => {
    const { t, pickIn } = picking({ limitMin: 40, calmPace: true });
    expect(pickIn()).toBe(20_000);
    t.markSlow(1);
    expect(pickIn()).toBe(40_000);
  });
});
