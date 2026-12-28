/** Spec §25 З640: the story part of the facts agrees with an independent replay of the journal. */
import { describe, expect, it } from 'vitest';
import { capitalOf, reduce, type MatchState, type SeatId } from '@rollisle/engine';
import { playOut } from '../play-out.test-util.ts';
import { extractFacts } from './facts.ts';

/** The value, or a failed test. */
function must<T>(x: T | null | undefined): T {
  if (x == null) throw new Error('missing value');
  return x;
}

describe('match story facts (З640)', () => {
  it('capital per round starts equal to the first state, has one value per round and ends on the final state', () => {
    const m = playOut(11);
    const f = extractFacts(m.journal, { left: [] });
    const first = reduce(null as unknown as MatchState, must(m.journal[0]).action);
    if (!first.ok) throw new Error(first.error);
    for (const s of f.seats) {
      const story = must(s.story);
      expect(story.capital).toHaveLength(f.rounds + 1);
      expect(story.capital[0]).toBe(capitalOf(first.state, s.seat));
      expect(story.capital.at(-1)).toBe(capitalOf(m.state, s.seat));
      expect(story.capital.every((x) => Number.isInteger(x) && x >= 0)).toBe(true);
    }
    // The engine ranks the seats still in play by this very capital.
    const live = must(m.state.result)
      .ranking.filter((x) => m.state.seats[x]?.status === 'active')
      .map((x) => must(must(f.seats[x]?.story).capital.at(-1)));
    expect(live).toEqual([...live].sort((a, b) => b - a));
  });

  it('the largest rents and the best whole group agree with the MONEY events', () => {
    let groups = 0;
    for (const seed of [11, 14, 21, 31, 44, 57]) {
      const m = playOut(seed);
      const f = extractFacts(m.journal, { left: [] });
      const got = f.seats.map(() => 0);
      const paid = f.seats.map(() => 0);
      const total = f.seats.map(() => 0);
      let s = null as unknown as MatchState;
      for (const e of m.journal) {
        const r = reduce(s, e.action);
        if (!r.ok) throw new Error(r.error);
        for (const ev of r.events) {
          if (ev.type !== 'MONEY' || ev.payload.cause !== 'rent') continue;
          const { from, to, amount } = ev.payload;
          if (from === null || to === null) continue;
          got[to] = Math.max(must(got[to]), amount);
          paid[from] = Math.max(must(paid[from]), amount);
          total[to] = must(total[to]) + amount;
          // The cell the story names is one the receiver owned when the rent was paid.
          expect(s.cells[must(r.state.seats[from]).position]?.owner).toBe(to);
        }
        s = r.state;
      }
      for (const x of f.seats) {
        const story = must(x.story);
        expect(story.rentGot?.amount ?? 0).toBe(got[x.seat]);
        expect(story.rentPaid?.amount ?? 0).toBe(paid[x.seat]);
        if (story.group === null) continue;
        groups++;
        expect(x.groupsCompleted).toContain(story.group.group);
        expect(story.group.rent).toBeLessThanOrEqual(must(total[x.seat]));
        expect(story.group.round).toBeLessThanOrEqual(f.rounds);
      }
    }
    expect(groups).toBeGreaterThan(0);
  });

  it('names the round a seat surrendered', () => {
    const m = playOut(21, 4, 900, undefined, { seat: 3, step: 300 });
    const f = extractFacts(m.journal, { left: [] });
    const out: SeatId = 3;
    expect(f.seats[out]?.story?.outRound).toBeGreaterThan(0);
    expect(f.seats[out]?.story?.capital).toHaveLength(f.rounds + 1);
  });

  it('one action that passes a skipped round still leaves a value for every round', () => {
    const m = playOut(25, 3, 900, undefined, { seat: 2, step: 65 });
    let s = null as unknown as MatchState;
    let jumps = 0;
    for (const e of m.journal) {
      const r = reduce(s, e.action);
      if (!r.ok) throw new Error(r.error);
      if (s !== null && r.state.round > s.round + 1) jumps++;
      s = r.state;
    }
    // The match does have such an action, so the check is not vacuous.
    expect(jumps).toBeGreaterThan(0);
    const f = extractFacts(m.journal, { left: [] });
    for (const x of f.seats) expect(must(x.story).capital).toHaveLength(f.rounds + 1);
  });

  it('a friend who took the seat late has only the rents since then', () => {
    const m = playOut(14);
    const seq = must(m.journal.at(-1)).seq;
    const f = extractFacts(m.journal, { left: [], joined: [{ seat: 2, seq }] });
    const plain = extractFacts(m.journal, { left: [] });
    expect(must(plain.seats[2]?.story).rentPaid).not.toBeNull();
    expect(must(f.seats[2]?.story).rentPaid).toBeNull();
    expect(must(f.seats[2]?.story).capital).toEqual(must(plain.seats[2]?.story).capital);
  });
});
