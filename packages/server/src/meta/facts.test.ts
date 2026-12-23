/** #111 decision 2: facts of a finished match from its journal. */
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { DomainEvent, GroupId, SeatId } from '@rollisle/engine';
import { reduce } from '@rollisle/engine';
import type { MatchState } from '@rollisle/engine';
import type { JournalEntry } from '../match.ts';
import { dealStart, matchSetup } from '../deal.ts';
import { Match } from '../match.ts';
import { playOut } from '../play-out.test-util.ts';
import { seededRng } from '../rng.test-util.ts';
import { createBot, RoomBots } from '../room-bots.ts';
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

/** A whole match of four medium bots, which build and trade (playOut's picker does neither). */
function botMatch(seed: number): Match {
  const rng = seededRng(seed);
  const m = Match.start(dealStart(matchSetup(4), ['b0', 'b1', 'b2', 'b3'], rng), rng);
  const seats: SeatId[] = [0, 1, 2, 3];
  const bots = new RoomBots(new Map(seats.map((x) => [x, createBot('medium')])), [], 0);
  for (let step = 0; step < 20_000; step++) {
    m.advance();
    if (m.state.status === 'finished') return m;
    if (step === 3_000 && !m.state.lastRound) {
      m.applySystem({ type: 'SYS_TIME_LIMIT_REACHED' });
      continue;
    }
    bots.sync(m.state, step);
    const mv = bots.due(m.state, step, rng);
    if (mv === null) throw new Error(`stuck at seq ${m.state.seq}`);
    m.submit(mv.seat, `00000000-0000-4000-8000-${step.toString(16).padStart(12, '0')}`, mv.intent);
  }
  throw new Error('match did not finish');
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

  it('#113: maxed groups and groups completed by a trade agree with a replay of the match', () => {
    let maxed = 0;
    let traded = 0;
    for (let seed = 1; seed <= 3; seed++) {
      const m = botMatch(seed);
      const f = extractFacts(m.journal, { left: [] });
      const groups = new Map<GroupId, number[]>();
      let s = null as unknown as MatchState;
      const wantMaxed = f.seats.map(() => new Set<GroupId>());
      const wantTraded = f.seats.map(() => new Set<GroupId>());
      for (const e of m.journal) {
        const before = s;
        const r = reduce(s, e.action);
        if (!r.ok) throw new Error(r.error);
        s = r.state;
        if (groups.size === 0)
          s.config.board.forEach((c, i) => {
            if (c.kind === 'property') groups.set(c.group, [...(groups.get(c.group) ?? []), i]);
          });
        const tradeSeats = new Set<number>();
        for (const ev of r.events)
          if (ev.type === 'TRADE_ACCEPTED') tradeSeats.add(ev.payload.from).add(ev.payload.to);
        const owns = (st: MatchState | null, seat: number, cells: readonly number[]): boolean =>
          st !== null && cells.every((i) => st.cells[i]?.owner === seat);
        for (const [g, cells] of groups)
          f.seats.forEach((_, seat) => {
            if (!owns(s, seat, cells)) return;
            if (cells.every((i) => s.cells[i]?.level === 3)) wantMaxed[seat]?.add(g);
            if (tradeSeats.has(seat) && !owns(before, seat, cells)) wantTraded[seat]?.add(g);
          });
      }
      for (const seat of f.seats) {
        expect(seat.maxedGroups).toEqual([...(wantMaxed[seat.seat] ?? [])].sort());
        expect(seat.tradeCompletedGroups).toEqual([...(wantTraded[seat.seat] ?? [])].sort());
        maxed += seat.maxedGroups?.length ?? 0;
        traded += seat.tradeCompletedGroups?.length ?? 0;
      }
    }
    // The medium bots build and trade, so the check is not vacuous.
    expect(maxed).toBeGreaterThan(0);
    expect(traded).toBeGreaterThan(0);
    // Code audit r2 rules L4: three replays of full bot matches take ~2 s alone and ~10 s on a loaded runner.
  }, 30_000);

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
