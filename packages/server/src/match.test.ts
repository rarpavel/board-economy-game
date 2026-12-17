import { legalOptions, pendingDecisions } from '@rollisle/bots';
import type { MatchState, SeatId } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import { dealStart, matchSetup } from './deal.ts';
import { DEDUP_PER_SEAT, Match, replay } from './match.ts';
import { seededRng } from './rng.test-util.ts';

const uuid = (n: number): string => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;

function newMatch(seats: number, seed: number): Match {
  const rng = seededRng(seed);
  const order = Array.from({ length: seats }, (_, i) => `p${i}`);
  return Match.start(dealStart(matchSetup(seats), order, rng), rng);
}

/** Plays a whole match through `submit` with random legal intents; the room ends it by time after `limit` steps. */
function playOut(m: Match, seed: number, limit = 600): number {
  const rng = seededRng(seed + 1000);
  let id = 0;
  for (let step = 0; step < 20_000; step++) {
    m.advance();
    const s: MatchState = m.state;
    if (s.status === 'finished') return step;
    if (step === limit && !s.lastRound && !s.roundStart && s.status === 'playing') {
      expect(m.applySystem({ type: 'SYS_TIME_LIMIT_REACHED' }).ok).toBe(true);
      continue;
    }
    const p = pendingDecisions(s)[0];
    if (p === undefined) throw new Error(`stuck at seq ${s.seq}`);
    const legal = legalOptions(s, p.seat, p.decision);
    // Mostly the safe default, sometimes anything legal (trades, building, bids).
    const intent = rng.int(3) === 0 ? legal[rng.int(legal.length)] : legal[0];
    if (intent === undefined) throw new Error('no legal option');
    const r = m.submit(p.seat, uuid(++id), intent);
    expect(r).toMatchObject({ ok: true });
  }
  throw new Error('match did not finish');
}

describe('Match: action pipeline (#41)', () => {
  it('start: SYS_START, then two different role offers per seat', () => {
    const m = newMatch(4, 1);
    expect(m.journal.map((e) => e.action.type)).toEqual(['SYS_START', 'SYS_ROLE_OFFERS']);
    const offers = m.state.rolePick?.offers ?? {};
    for (const seat of [0, 1, 2, 3] as SeatId[]) {
      const o = offers[seat];
      expect(o).toBeDefined();
      expect(o?.[0]).not.toBe(o?.[1]);
    }
  });

  it.each([2, 3, 4, 5])(
    '%i seats: a full match; replaying the journal reproduces the state',
    (n) => {
      const m = newMatch(n, n * 7);
      playOut(m, n);
      expect(m.state.status).toBe('finished');
      expect(m.journal.map((e) => e.seq)).toEqual(m.journal.map((_, i) => i + 1));
      expect(replay(m.journal)).toEqual(m.state);
    },
  );

  it('ROLL is journaled glued with 2 dice and spare (3 dice + full deck order)', () => {
    const m = newMatch(2, 3);
    for (const seat of [0, 1] as SeatId[]) {
      const role = m.state.rolePick?.offers[seat]?.[0];
      if (role === undefined) throw new Error('no offer');
      expect(m.submit(seat, uuid(seat + 1), { type: 'PICK_ROLE', role }).ok).toBe(true);
    }
    m.advance();
    const seat = m.state.turn?.seat as SeatId;
    expect(m.submit(seat, uuid(9), { type: 'ROLL' }).ok).toBe(true);
    const roll = m.journal.find((e) => e.action.type === 'ROLL');
    expect(roll?.clientActionId).toBe(uuid(9));
    const a = roll?.action;
    if (a?.type !== 'ROLL') throw new Error('no ROLL');
    expect(a.dice).toHaveLength(2);
    expect(a.spare.dice).toHaveLength(3);
    expect([...a.spare.deckOrder].sort()).toEqual(m.state.config.deck.map((c) => c.id).sort());
    for (const d of [...a.dice, ...a.spare.dice]) expect(d >= 1 && d <= 6).toBe(true);
  });

  it('a repeated client action id returns the first answer and is not applied again', () => {
    const m = newMatch(2, 4);
    const role = m.state.rolePick?.offers[0]?.[0];
    if (role === undefined) throw new Error('no offer');
    const first = m.submit(0, uuid(1), { type: 'PICK_ROLE', role });
    expect(first.ok).toBe(true);
    const length = m.journal.length;
    expect(m.submit(0, uuid(1), { type: 'PICK_ROLE', role })).toBe(first);
    expect(m.journal).toHaveLength(length);
    // A rejection is remembered too; the same id from another seat is a different action.
    const bad = m.submit(1, uuid(2), { type: 'ROLL' });
    expect(bad).toEqual({ ok: false, code: expect.any(String) });
    expect(m.submit(1, uuid(2), { type: 'ROLL' })).toBe(bad);
    expect(m.state.seq).toBe(length);
  });

  it('remembers at most DEDUP_PER_SEAT ids per seat, oldest forgotten first', () => {
    const m = newMatch(2, 5);
    const first = m.submit(0, uuid(1), { type: 'ROLL' });
    const second = m.submit(0, uuid(2), { type: 'ROLL' });
    for (let i = 3; i <= DEDUP_PER_SEAT + 1; i++) m.submit(0, uuid(i), { type: 'ROLL' });
    expect(m.submit(0, uuid(2), { type: 'ROLL' })).toBe(second);
    const again = m.submit(0, uuid(1), { type: 'ROLL' });
    expect(again).not.toBe(first);
    expect(again).toEqual(first);
  });

  it('SYS_TIMEOUT is journaled with dice and spare randomness (D259, D230)', () => {
    const m = newMatch(2, 6);
    for (const seat of [0, 1] as SeatId[]) {
      const role = m.state.rolePick?.offers[seat]?.[0];
      if (role === undefined) throw new Error('no offer');
      m.submit(seat, uuid(seat + 1), { type: 'PICK_ROLE', role });
    }
    m.advance();
    const turnId = m.state.turn?.turnId ?? -1;
    expect(m.applySystem({ type: 'SYS_TIMEOUT', scope: 'turnStep', turnId }).ok).toBe(true);
    const last = m.journal[m.journal.length - 1]?.action;
    if (last?.type !== 'SYS_TIMEOUT') throw new Error('no SYS_TIMEOUT');
    expect(last.dice).toHaveLength(2);
    expect(last.spare?.dice).toHaveLength(3);
    expect(last.spare?.deckOrder).toHaveLength(20);
  });
});
