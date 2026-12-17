/** #111 decision 2: facts of a finished match from its journal. */
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { DomainEvent } from '@rollisle/engine';
import { reduce } from '@rollisle/engine';
import type { MatchState } from '@rollisle/engine';
import type { JournalEntry } from '../match.ts';
import { playOut } from '../play-out.test-util.ts';
import { extractFacts } from './facts.ts';

/** Every event of a journal, replayed independently of extractFacts. */
function events(journal: readonly JournalEntry[]): DomainEvent[] {
  let s = null as unknown as MatchState;
  const out: DomainEvent[] = [];
  for (const e of journal) {
    const r = reduce(s, e.action);
    if (!r.ok) throw new Error(r.error);
    out.push(...r.events);
    s = r.state;
  }
  return out;
}

const count = (evs: readonly DomainEvent[], f: (e: DomainEvent) => boolean): number =>
  evs.filter(f).length;

describe('extractFacts (#111)', () => {
  it('counts per seat agree with the domain events of the journal', () => {
    const m = playOut(11);
    const f = extractFacts(m.journal, { left: [] });
    const evs = events(m.journal);
    expect(f.rounds).toBe(m.state.round);
    expect(f.seats.map((s) => s.place).sort()).toEqual([1, 2, 3, 4]);
    for (const s of f.seats) {
      const mine = (e: DomainEvent): boolean => 'seat' in e.payload && e.payload.seat === s.seat;
      expect(s.turnsTotal).toBe(count(evs, (e) => e.type === 'TURN_STARTED' && mine(e)));
      expect(s.propertiesBought).toBe(count(evs, (e) => e.type === 'PROPERTY_BOUGHT' && mine(e)));
      expect(s.levelsBuilt).toBe(count(evs, (e) => e.type === 'UPGRADE_BUILT' && mine(e)));
      expect(s.mortgages).toBe(count(evs, (e) => e.type === 'MORTGAGED' && mine(e)));
      expect(s.auctionsWon).toBe(
        count(evs, (e) => e.type === 'AUCTION_CLOSED' && e.payload.winner === s.seat),
      );
      expect(s.rentReceived).toBe(
        count(
          evs,
          (e) => e.type === 'MONEY' && e.payload.cause === 'rent' && e.payload.to === s.seat,
        ),
      );
      expect(s.declinedAuctionsWon).toBeLessThanOrEqual(s.auctionsWon);
      expect(s.cash).toBe(m.state.seats[s.seat]?.cash);
      expect(s.role).toBe(m.state.seats[s.seat]?.role);
      // Every turn of a seat that always acts holds an action of its own (D263).
      expect(s.turnsActive).toBe(s.turnsTotal);
    }
    const ranking = m.state.result?.ranking ?? [];
    ranking.forEach((seat, i) => expect(f.seats[seat]?.place).toBe(i + 1));
  });

  it('a turn ended by the room timeout with no action of the seat is not active (D263)', () => {
    const m = playOut(12, 4, 400, 0);
    const f = extractFacts(m.journal, { left: [] });
    const s0 = f.seats[0];
    expect(s0?.turnsTotal).toBeGreaterThan(5);
    expect(s0?.turnsActive).toBeLessThan(s0?.turnsTotal ?? 0);
    for (const s of f.seats.slice(1)) expect(s.turnsActive).toBe(s.turnsTotal);
  });

  it('exit kinds: finished, leave, surrender vs leave by the room', () => {
    // Seat 3 surrenders at step 300 (FORFEIT, D255); the rest play on.
    const m = playOut(21, 4, 900, undefined, { seat: 3, step: 300 });
    const out = 3;
    const forfeitEntry = m.journal.find((e) => e.action.type === 'FORFEIT');
    const outSeq = forfeitEntry?.seq;
    expect(outSeq).toBeDefined();
    const status = m.state.seats[out]?.status;
    expect(status).toBe('surrendered');
    const plain = extractFacts(m.journal, { left: [] });
    expect(plain.seats[out]?.exit).toBe(status === 'bankrupt' ? 'bankrupt' : 'surrender');
    expect(plain.seats[out]?.roundsPlayed).toBeLessThanOrEqual(plain.rounds);
    const later = extractFacts(m.journal, { left: [{ seat: out, seq: (outSeq ?? 0) + 1 }] });
    expect(later.seats[out]?.exit).toBe(status === 'bankrupt' ? 'bankruptLeft' : 'surrender');
    const atOnce = extractFacts(m.journal, { left: [{ seat: out, seq: outSeq ?? 0 }] });
    expect(atOnce.seats[out]?.exit).toBe(status === 'bankrupt' ? 'bankrupt' : 'leave');
    const alive = plain.seats.find((s) => m.state.seats[s.seat]?.status === 'active');
    expect(alive?.exit).toBe('finished');
    if (alive === undefined) return;
    const left = extractFacts(m.journal, { left: [{ seat: alive.seat, seq: 10 }] });
    expect(left.seats[alive.seat]?.exit).toBe('leave');
    // Left before the surrender the substitute (or the leave itself) made: a leave, 0 XP (D176).
    const before = extractFacts(m.journal, { left: [{ seat: out, seq: (outSeq ?? 0) - 5 }] });
    expect(before.seats[out]?.exit).toBe('leave');
  });

  it('a friend who took a bot seat late played the rounds from that point (M4)', () => {
    const m = playOut(14);
    const mid = m.journal[Math.floor(m.journal.length / 2)];
    if (mid === undefined) throw new Error('empty journal');
    let s = null as unknown as MatchState;
    let roundThen = 1;
    for (const e of m.journal) {
      const r = reduce(s, e.action);
      if (!r.ok) throw new Error(r.error);
      s = r.state;
      if (e.seq === mid.seq) roundThen = s.round;
    }
    const f = extractFacts(m.journal, { left: [], joined: [{ seat: 2, seq: mid.seq }] });
    expect(roundThen).toBeGreaterThan(1);
    expect(f.seats[2]?.roundsPlayed).toBe(f.rounds - roundThen + 1);
    expect(f.seats[3]?.roundsPlayed).toBe(f.rounds);
  });

  it('throws on a journal that does not end a match', () => {
    const m = playOut(13);
    expect(() => extractFacts(m.journal.slice(0, 20), { left: [] })).toThrow(
      'does not end a match',
    );
  });

  it('property: never throws on finished matches; places are a permutation; active ≤ total turns', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 100, max: 100_000 }),
        fc.integer({ min: 2, max: 5 }),
        (seed, seats) => {
          const m = playOut(seed, seats, 150 + (seed % 300));
          const f = extractFacts(m.journal, { left: [] });
          expect(f.seats.map((s) => s.place).sort()).toEqual(
            Array.from({ length: seats }, (_, i) => i + 1),
          );
          for (const s of f.seats) {
            expect(s.turnsActive).toBeLessThanOrEqual(s.turnsTotal);
            expect(s.roundsPlayed).toBeLessThanOrEqual(f.rounds);
            expect(s.maxFullGroups).toBeLessThanOrEqual(s.groupsCompleted.length);
          }
          // Integer-only JSON (D1), small enough to store.
          expect(JSON.stringify(f)).not.toMatch(/\d\.\d/);
        },
      ),
      { numRuns: 15 },
    );
  });
});
