/**
 * Personal ×2 timers asked for during the match (D209, D224; spec 106 decision 6): the step timer and the reserve
 * of that seat double, the bank does not, the flag is sticky and survives a restore.
 */
import type { SeatId } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import { dealStart, matchSetup, type HostSettings } from './deal.ts';
import { Match } from './match.ts';
import { roomSnapshot, RoomSnapshot } from './room-snapshot.ts';
import { seededRng } from './rng.test-util.ts';
import { RoomTimers } from './timers.ts';

function table(host: HostSettings = { limitMin: 40 }) {
  const rng = seededRng(3);
  const setup = matchSetup(2, host);
  const m = Match.start(dealStart(setup, ['p0', 'p1'], rng), rng);
  const now = 1_000_000;
  const t = new RoomTimers(setup.settings, now, setup.timing);
  t.sync(m.state, now);
  const zapas = (seat: SeatId): number => t.zapasLeft().find((z) => z.seat === seat)?.msLeft ?? -1;
  return { m, t, setup, now, zapas };
}

describe('a11yTempo: personal ×2 during the match', () => {
  it('doubles the reserve of that seat once; the bank and the other seat stay', () => {
    const { t, zapas } = table();
    expect(zapas(0)).toBe(60_000 + 600_000);
    expect(t.markSlow(0)).toBe(true);
    expect(zapas(0)).toBe(120_000 + 600_000);
    expect(zapas(1)).toBe(60_000 + 600_000);
    expect(t.personalSlow(0)).toBe(true);
    expect(t.personalSlow(1)).toBe(false);
    // Sticky: asking again changes nothing.
    expect(t.markSlow(0)).toBe(false);
    expect(zapas(0)).toBe(120_000 + 600_000);
  });

  it('before the pools are dealt the seat simply starts with a double reserve', () => {
    const rng = seededRng(3);
    const setup = matchSetup(2, { limitMin: 40 });
    const m = Match.start(dealStart(setup, ['p0', 'p1'], rng), rng);
    const t = new RoomTimers(setup.settings, 0, setup.timing);
    expect(t.markSlow(1)).toBe(true);
    t.sync(m.state, 0);
    expect(t.zapasLeft().map((z) => z.msLeft)).toEqual([660_000, 720_000]);
  });

  it('survives a restore from the room snapshot without doubling again', () => {
    const { m, t, setup, now } = table();
    t.markSlow(1);
    const snap = RoomSnapshot.parse(JSON.parse(JSON.stringify(roomSnapshot(t.snapshot()))));
    expect(snap.slow).toEqual([1]);
    const back = RoomTimers.restore(setup.settings, now, snap, setup.timing);
    back.sync(m.state, now);
    expect(back.personalSlow(1)).toBe(true);
    expect(back.markSlow(1)).toBe(false);
    expect(back.zapasLeft().map((z) => z.msLeft)).toEqual([660_000, 720_000]);
  });

  it('an older snapshot without the field restores with nobody slow', () => {
    const snap = RoomSnapshot.parse({ v: 1, clockMs: 0 });
    expect(snap.slow).toEqual([]);
  });

  it('a slow tempo is not multiplied again (D224): the larger value, never ×4', () => {
    // «Спокійний»: the step is already ×2, the reserve is not.
    const calm = table({ limitMin: 40, calmPace: true });
    const plain = table({ limitMin: 40 });
    expect(calm.setup.timing.slowStepMs).toBe(calm.setup.settings.turnTimerSec * 1000);
    expect(calm.setup.timing.slowStepMs).toBe(plain.setup.timing.slowStepMs);
    const before = calm.zapas(0);
    calm.t.markSlow(0);
    expect(calm.zapas(0) - before).toBe(calm.setup.timing.reserveMs);
    // «Навчальний»: step 60 s and reserve 120 s are already twice the defaults: nothing grows.
    const learning = table({ limitMin: 40, learningPace: true });
    expect(learning.setup.timing.slowStepMs).toBe(learning.setup.settings.turnTimerSec * 1000);
    expect(learning.setup.timing.slowReserveMs).toBe(learning.setup.timing.reserveMs);
    const was = learning.zapas(0);
    learning.t.markSlow(0);
    expect(learning.zapas(0)).toBe(was);
  });

  it('the next step timer of the seat is doubled (the first turn after the role pick)', () => {
    const firstStep = (
      slowSeats: readonly SeatId[],
      host: HostSettings = { limitMin: 40 },
    ): { seat: SeatId; ms: number } => {
      const { m, t, now } = table(host);
      for (const seat of slowSeats) t.markSlow(seat);
      const rng = seededRng(9);
      let at = now;
      // The role pick ends by its timeout; then the first turn's step timer runs.
      for (let i = 0; i < 20 && m.state.turn === null; i++) {
        at = Math.max(at, t.nextWake(m.state, at) ?? at);
        t.sync(m.state, at);
        const p = t.due(m.state, at, rng);
        if (p === null) continue;
        const r = m.applySystem(p);
        if (!r.ok) throw new Error(`${p.type} rejected: ${r.code}`);
        const more = m.advance().flatMap((x) => (x.ok ? x.events : []));
        t.sync(m.state, at, [...r.events, ...more]);
      }
      const turn = m.state.turn;
      if (turn === null) throw new Error('no turn');
      at = Math.max(at, t.animationEndsAt);
      t.sync(m.state, at);
      const d = t.deadlines().find((x) => x.seat === turn.seat);
      if (d === undefined) throw new Error('no step timer');
      return { seat: turn.seat, ms: d.at - at };
    };
    const plain = firstStep([]);
    const other = firstStep([plain.seat === 0 ? 1 : 0]);
    const slow = firstStep([plain.seat]);
    expect(other).toEqual(plain);
    expect(slow.seat).toBe(plain.seat);
    expect(slow.ms).toBe(plain.ms * 2);
    // In «Спокійний темп» the step is already ×2: a slow seat keeps it (no ×4).
    const calm = firstStep([], { limitMin: 40, calmPace: true });
    expect(calm.ms).toBe(plain.ms * 2);
    expect(firstStep([calm.seat], { limitMin: 40, calmPace: true }).ms).toBe(calm.ms);
  });
});
