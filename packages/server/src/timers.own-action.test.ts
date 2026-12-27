/**
 * D267 ✎ (re-audit r5 UI 3 M1): the auto-end window of the turn's own player starts at its answer, not after the
 * start-of-turn event, hint and earlier windows chained before it. D267 ✎ З448: dice alone (no move) play 900 ms.
 */
import type { DomainEvent } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import { dealStart, matchSetup } from './deal.ts';
import { Match } from './match.ts';
import { seededRng } from './rng.test-util.ts';
import { RoomTimers } from './timers.ts';

const ev = (type: string): DomainEvent => ({ type }) as unknown as DomainEvent;

function setup(): { t: RoomTimers; m: Match; now: number } {
  const rng = seededRng(5);
  const s = matchSetup(2, {});
  const m = Match.start(dealStart(s, ['p0', 'p1'], rng), rng);
  const now = 1_000_000;
  return { t: new RoomTimers(s.settings, now, s.timing), m, now };
}

describe('auto-end window after the own answer (D267 ✎)', () => {
  it('a roll right after a turn start with a hint: the window is the roll only', () => {
    const { t, m, now } = setup();
    t.sync(m.state, now, [ev('TURN_STARTED')], 5_000);
    t.sync(m.state, now + 500, [ev('DICE_ROLLED')], 0, true);
    expect(t.autoEndFrom).toBe(now + 500 + 900);
  });

  it('a purchase with nothing to play: the window ends at the purchase', () => {
    const { t, m, now } = setup();
    t.sync(m.state, now, [ev('TURN_STARTED'), ev('DICE_ROLLED')], 5_000);
    t.sync(m.state, now + 1_000, [], 0, true);
    expect(t.autoEndFrom).toBe(now + 1_000);
  });

  it('a hint sent by the answer itself still gets its time', () => {
    const { t, m, now } = setup();
    t.sync(m.state, now, [ev('TURN_STARTED')], 5_000);
    t.sync(m.state, now + 1_000, [ev('DICE_ROLLED'), ev('CARD_DRAWN')], 5_000, true);
    expect(t.autoEndFrom).toBe(now + 1_000 + 900 + 3_000 + 5_000);
  });

  it('without an own answer the windows chain as before (D265)', () => {
    const { t, m, now } = setup();
    t.sync(m.state, now, [ev('TURN_STARTED')], 5_000);
    t.sync(m.state, now + 500, [ev('DICE_ROLLED')]);
    // The dice (900 ms from the bots' window, now + 5 700) end before the turn start's own window (2 s + the hint).
    expect(t.autoEndFrom).toBe(now + 2_000 + 5_000);
  });
});
