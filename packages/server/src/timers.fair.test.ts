/**
 * Re-audit r3 UI 3 M2: on «Ярмарок» with nothing to build the turn still ends by itself (D114, D155); the discount
 * alone is no action.
 */
import type { MatchState, SeatId } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import { dealStart, matchSetup } from './deal.ts';
import { Match } from './match.ts';
import { seededRng } from './rng.test-util.ts';
import { RoomTimers } from './timers.ts';

const uuid = (n: number): string => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;

/** The first two-seat match whose first roll ends in a plain post-roll step; the state then and its timers. */
function afterFirstRoll(): { state: MatchState; seat: SeatId; t: RoomTimers; now: number } {
  for (let seed = 1; seed < 500; seed++) {
    const rng = seededRng(seed);
    const setup = matchSetup(2, {});
    const m = Match.start(dealStart(setup, ['p0', 'p1'], rng), rng);
    let now = 1_000_000;
    const t = new RoomTimers(setup.settings, now, setup.timing);
    t.sync(m.state, now);
    now += setup.settings.rolePickSec * 1000;
    t.sync(m.state, now);
    const p = t.due(m.state, now, rng);
    if (p === null) continue;
    const r = m.applySystem(p);
    if (!r.ok) continue;
    t.sync(m.state, now, [...r.events, ...m.advance().flatMap((x) => (x.ok ? x.events : []))]);
    const seat = m.state.turn?.seat;
    if (seat === undefined) continue;
    now = Math.max(now, t.animationEndsAt);
    const roll = m.submit(seat, uuid(1), { type: 'ROLL' });
    if (!roll.ok) continue;
    const s = m.state;
    if (
      s.turn?.phase === 'postRoll' &&
      s.interrupts.length === 0 &&
      s.cardChoice === null &&
      s.turn.pendingExtraRoll === false
    ) {
      return { state: s, seat, t, now };
    }
  }
  throw new Error('no seed');
}

describe('«Ярмарок» without a full group (re-audit r3 UI 3 M2)', () => {
  it('the turn ends 2 s after the own playback (D267), as on any cell with nothing to do', () => {
    const { state, seat, t, now } = afterFirstRoll();
    const fair: MatchState = {
      ...state,
      seats: state.seats.map((x) => (x.seat === seat ? { ...x, fairDiscountThisTurn: true } : x)),
    };
    t.sync(fair, now);
    expect(t.deadlines()).toEqual([
      { scope: 'turnStep', seat, at: Math.max(now, t.autoEndFrom) + 2_000, auto: true },
    ]);
  });
});
