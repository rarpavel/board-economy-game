/**
 * Scenario audit group 3 H3: `RoomTimers.zapasRun` names the seat whose «Запас» runs and when it starts, and is null
 * whenever no «Запас» is being spent.
 */
import { describe, expect, it } from 'vitest';
import { dealStart, matchSetup } from './deal.ts';
import { Match } from './match.ts';
import { seededRng } from './rng.test-util.ts';
import { RoomTimers, type RoomTiming } from './timers.ts';

function firstTurn(timing: Partial<RoomTiming> = {}) {
  const rng = seededRng(2);
  const setup = matchSetup(2, {});
  const m = Match.start(dealStart(setup, ['p0', 'p1'], rng), rng);
  let now = 1_000_000;
  const t = new RoomTimers(setup.settings, now, { ...setup.timing, ...timing });
  t.sync(m.state, now);
  // Role pick by timeout, then the first turn.
  for (;;) {
    const wake = t.nextWake(m.state, now);
    if (wake === null) throw new Error('nothing runs');
    now = Math.max(now, wake);
    t.sync(m.state, now);
    for (let p = t.due(m.state, now, rng); p !== null; p = t.due(m.state, now, rng)) {
      const r = m.applySystem(p);
      if (!r.ok) throw new Error(`${p.type} rejected: ${r.code}`);
      t.sync(m.state, now, [...r.events, ...m.advance().flatMap((x) => (x.ok ? x.events : []))]);
    }
    if (m.state.turn !== null) break;
  }
  const seat = m.state.turn?.seat ?? -1;
  const start = Math.max(now, t.animationEndsAt);
  const at = (ms: number): void => t.sync(m.state, ms);
  return { t, seat, start, at };
}

describe('zapasRun (scenario audit group 3 H3)', () => {
  it('names the deciding seat; «Запас» starts after the 12 s of free time', () => {
    const { t, seat, start, at } = firstTurn();
    at(start);
    const pool = t.zapasLeft().find((z) => z.seat === seat)?.msLeft ?? -1;
    expect(t.zapasRun(start)).toEqual({ seat, inMs: 12_000 });
    // 8 s into «Запас»: the pool sent with `timers` already lost them, and it keeps running from now.
    at(start + 20_000);
    expect(t.zapasLeft().find((z) => z.seat === seat)?.msLeft).toBe(pool - 8_000);
    expect(t.zapasRun(start + 20_000)).toEqual({ seat, inMs: 0 });
  });

  it('is null for a frozen seat (#67 substitute)', () => {
    const { t, seat, start, at } = firstTurn();
    t.freezeZapas(seat, true);
    at(start + 1_000);
    expect(t.zapasRun(start + 1_000)).toBeNull();
  });

  it('is null in the turn budget after «Запас» ran out (D253)', () => {
    const { t, start, at } = firstTurn({ reserveMs: 38_000, bankMs: 0 });
    at(start + 51_000);
    expect(t.turnBudgetMsLeft).not.toBeNull();
    expect(t.zapasRun(start + 51_000)).toBeNull();
  });

  it('is null without room timers', () => {
    const { t, start, at } = firstTurn({ noTimers: true });
    at(start + 1_000);
    expect(t.zapasRun(start + 1_000)).toBeNull();
  });
});
