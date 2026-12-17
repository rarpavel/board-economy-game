/** «Запас» survives a restart (#66 debt from #63/#64): RoomSnapshot carries pools, the running turn and real time. */
import { describe, expect, it } from 'vitest';
import { dealStart, matchSetup } from './deal.ts';
import { Match } from './match.ts';
import { seededRng } from './rng.test-util.ts';
import { RoomSnapshot, roomSnapshot, ROOM_SNAPSHOT_VERSION } from './room-snapshot.ts';
import { RoomTimers } from './timers.ts';

describe('RoomSnapshot «Запас» (#66)', () => {
  it('a restored room keeps every seat’s «Запас», the running turn and the real time', () => {
    const rng = seededRng(7);
    const setup = matchSetup(3, {});
    const m = Match.start(dealStart(setup, ['p0', 'p1', 'p2'], rng), rng);
    let now = 1_000_000;
    const t = new RoomTimers(setup.settings, now, setup.timing);
    t.sync(m.state, now);
    // Role pick by timeout, then let the first turn burn into «Запас».
    for (let i = 0; i < 6 && m.state.turn === null; i++) {
      const wake = t.nextWake(m.state, now);
      if (wake === null) break;
      now = wake;
      t.sync(m.state, now);
      for (let p = t.due(m.state, now, rng); p !== null; p = t.due(m.state, now, rng)) {
        const r = m.applySystem(p);
        if (!r.ok) throw new Error(r.code);
        t.sync(m.state, now, r.events);
      }
    }
    expect(m.state.turn).not.toBeNull();
    now = Math.max(now, t.animationEndsAt) + 40_000;
    t.sync(m.state, now);
    const before = t.zapasLeft();
    expect(before.some((z) => z.msLeft < setup.timing.reserveMs + setup.timing.bankMs)).toBe(true);

    const stored = RoomSnapshot.parse(JSON.parse(JSON.stringify(roomSnapshot(t.snapshot()))));
    const later = now + 3_600_000;
    const r = RoomTimers.restore(setup.settings, later, stored, setup.timing);
    r.restartDecisions(later);
    r.sync(m.state, later);
    expect(r.zapasLeft()).toEqual(before);
    expect(r.realTimeMs).toBe(t.realTimeMs);
    expect(r.turnBudgetMsLeft).toBe(t.turnBudgetMsLeft);
  });

  it('an older snapshot without «Запас» still loads, and the pools are dealt again', () => {
    const old = RoomSnapshot.parse({ v: ROOM_SNAPSHOT_VERSION, clockMs: 5 });
    expect(old.zapas).toEqual([]);
    expect(old.turnZapas).toBeNull();
    expect(old.realMs).toBe(0);
    const rng = seededRng(1);
    const setup = matchSetup(2, {});
    const m = Match.start(dealStart(setup, ['p0', 'p1'], rng), rng);
    const r = RoomTimers.restore(setup.settings, 0, old, setup.timing);
    r.sync(m.state, 0);
    expect(r.zapasLeft().map((z) => z.msLeft)).toEqual([
      setup.timing.reserveMs + setup.timing.bankMs,
      setup.timing.reserveMs + setup.timing.bankMs,
    ]);
  });
});
