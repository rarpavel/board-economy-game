/** Room timers in a match with one person (#68): the «Без таймерів» clock and the solo pause (`stand`). */
import type { SeatId } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import { dealStart, matchSetup, type HostSettings } from './deal.ts';
import { Match } from './match.ts';
import { seededRng } from './rng.test-util.ts';
import { RoomTimers } from './timers.ts';

/** The first turn of a two-seat match, past its animation window. */
function firstTurn(host: HostSettings) {
  const rng = seededRng(3);
  const setup = matchSetup(2, host);
  const m = Match.start(dealStart(setup, ['p0', 'p1'], rng), rng);
  let now = 1_000_000;
  const t = new RoomTimers(setup.settings, now, setup.timing);
  t.sync(m.state, now);
  now += setup.settings.rolePickSec * 1000;
  t.sync(m.state, now);
  const p = t.due(m.state, now, rng);
  if (p === null) throw new Error('no role pick');
  const r = m.applySystem(p);
  if (!r.ok) throw new Error(r.code);
  const more = m.advance().flatMap((x) => (x.ok ? x.events : []));
  t.sync(m.state, now, [...r.events, ...more]);
  const seat = m.state.turn?.seat;
  if (seat === undefined) throw new Error('no turn');
  now = Math.max(now, t.animationEndsAt);
  t.sync(m.state, now);
  return { m, t, seat, now, rng };
}

describe('«Без таймерів» clock (#68 rule 2, Р6-К5)', () => {
  it('time waiting only for the person adds nothing to the clock', () => {
    const { m, t, seat, now } = firstTurn({ noTimers: true });
    t.setPeople([seat]);
    const before = t.clockMs;
    t.sync(m.state, now + 60_000);
    expect(t.clockMs).toBe(before);
  });

  it('a bot seat (or timers on) keeps the 12 s of decision time per turn', () => {
    const a = firstTurn({ noTimers: true });
    a.t.setPeople([(1 - a.seat) as SeatId]);
    const before = a.t.clockMs;
    a.t.sync(a.m.state, a.now + 60_000);
    expect(a.t.clockMs).toBe(before + 12_000);

    const b = firstTurn({});
    b.t.setPeople([b.seat]);
    const was = b.t.clockMs;
    b.t.sync(b.m.state, b.now + 5_000);
    expect(b.t.clockMs).toBe(was + 5_000);
  });
});

describe('solo pause: stand (#68 rule 3)', () => {
  it('while the match stands nothing is charged or due; then the step starts in full', () => {
    const { m, t, now, rng } = firstTurn({});
    const clock = t.clockMs;
    const zapas = t.zapasLeft();
    const real = t.realTimeMs;
    t.stand(true, now);
    expect(t.deadlines()).toEqual([]);
    expect(t.nextWake(m.state, now)).toBeNull();
    t.sync(m.state, now + 3_600_000);
    expect(t.due(m.state, now + 3_600_000, rng)).toBeNull();
    expect(t.clockMs).toBe(clock);
    expect(t.zapasLeft()).toEqual(zapas);
    expect(t.realTimeMs).toBe(real);

    const later = now + 3_600_000;
    t.stand(false, later);
    t.sync(m.state, later);
    const step = t.deadlines().find((d) => d.scope === 'turnStep');
    expect(step?.at).toBe(later + m.state.settings.turnTimerSec * 1000);
  });
});

describe('«Без таймерів» role pick (round-4 audit u4 M4, Р6-К5)', () => {
  function rolePick(host: HostSettings) {
    const rng = seededRng(3);
    const setup = matchSetup(2, host);
    const m = Match.start(dealStart(setup, ['p0', 'p1'], rng), rng);
    const now = 1_000_000;
    const t = new RoomTimers(setup.settings, now, setup.timing);
    return { m, t, now, setup };
  }
  const roleTimer = (t: RoomTimers): boolean => t.deadlines().some((d) => d.scope === 'rolePick');

  it('has no timer while the person picks; a bot left to pick after them keeps it', () => {
    const { m, t, now } = rolePick({ noTimers: true });
    expect(m.state.status).toBe('rolePick');
    t.setPeople([0]);
    t.sync(m.state, now);
    expect(roleTimer(t)).toBe(false);
    expect(t.due(m.state, now + 10 * 60_000, seededRng(1))).toBeNull();
    // A solo match that ended by its pauses waits for nobody: the timer runs again (match-room solo.end).
    t.setPeople([]);
    t.sync(m.state, now + 10 * 60_000);
    expect(roleTimer(t)).toBe(true);
    // Two people (a friend called in): no solo prompt moves the pick on, so it keeps its timer.
    t.setPeople([0, 1]);
    t.sync(m.state, now + 10 * 60_000 + 500);
    expect(roleTimer(t)).toBe(true);
    // The person picked, seat 1 (a bot) has not: the pick keeps its timer.
    t.setPeople([0]);
    const role = m.state.rolePick?.offers[0]?.[0];
    if (role === undefined) throw new Error('no offer');
    expect(m.submit(0, 'pick-0', { type: 'PICK_ROLE', role }).ok).toBe(true);
    t.sync(m.state, now + 10 * 60_000 + 1000);
    expect(roleTimer(t)).toBe(true);
  });

  it('keeps the timer with timers on', () => {
    const { m, t, now } = rolePick({});
    t.setPeople([0, 1]);
    t.sync(m.state, now);
    expect(roleTimer(t)).toBe(true);
  });
});
