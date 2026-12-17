import type { DomainEvent, MatchState, SeatId } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import { dealStart, matchSetup, type HostSettings } from './deal.ts';
import { Match, replay } from './match.ts';
import { seededRng } from './rng.test-util.ts';
import { RoomTimers } from './timers.ts';

const uuid = (n: number): string => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;

/** A match whose only clock is `now`; `fire` jumps to the next deadline and applies what fell due. */
function harness(seats: number, seed: number, host: HostSettings = {}) {
  const rng = seededRng(seed);
  const setup = matchSetup(seats, host);
  const order = Array.from({ length: seats }, (_, i) => `p${i}`);
  const m = Match.start(dealStart(setup, order, rng), rng);
  let now = 1_000_000;
  const t = new RoomTimers(setup.settings, now);
  t.sync(m.state, now);
  const applied = (events: readonly DomainEvent[]): void => {
    const more = m.advance().flatMap((r) => (r.ok ? r.events : []));
    t.sync(m.state, now, [...events, ...more]);
  };
  return {
    m,
    t,
    get now() {
      return now;
    },
    at(ms: number) {
      now = ms;
      t.sync(m.state, now);
    },
    /** Jumps to the next wake-up and applies everything due; returns the system actions applied. */
    fire(): string[] {
      const wake = t.nextWake(m.state, now);
      if (wake === null) throw new Error('nothing runs');
      now = Math.max(now, wake);
      t.sync(m.state, now);
      const out: string[] = [];
      for (let p = t.due(m.state, now, rng); p !== null; p = t.due(m.state, now, rng)) {
        const r = m.applySystem(p);
        if (!r.ok) throw new Error(`${p.type} rejected: ${r.code}`);
        out.push(p.type === 'SYS_TIMEOUT' ? `SYS_TIMEOUT:${p.scope}` : p.type);
        applied(r.events);
      }
      return out;
    },
    submit(seat: SeatId, n: number, intent: Parameters<Match['submit']>[2]) {
      const r = m.submit(seat, uuid(n), intent);
      if (r.ok) applied(r.events);
      return r;
    },
  };
}

function untilState(h: ReturnType<typeof harness>, pred: (s: MatchState) => boolean): void {
  for (let i = 0; i < 2000; i++) {
    if (pred(h.m.state)) return;
    h.fire();
  }
  throw new Error('state not reached');
}

describe('RoomTimers (engine-draft §5, D122)', () => {
  it("role pick: 10 s, then a random one of each seat's two offers", () => {
    const h = harness(3, 1);
    const t0 = h.now;
    expect(h.t.deadlines()).toEqual([{ scope: 'rolePick', seat: null, at: t0 + 10_000 }]);
    h.at(t0 + 9_999);
    expect(h.t.due(h.m.state, h.now, seededRng(0))).toBeNull();
    expect(h.fire()).toEqual(['SYS_ROLE_RESOLVE']);
    expect(h.now).toBe(t0 + 10_000);
    const resolve = h.m.journal.find((e) => e.action.type === 'SYS_ROLE_RESOLVE')?.action;
    if (resolve?.type !== 'SYS_ROLE_RESOLVE') throw new Error('no resolve');
    for (const seat of [0, 1, 2] as SeatId[]) {
      expect(resolve.randomPicks[seat]).toBeOneOf([
        ...(h.m.state.rolePick?.offers[seat] ?? []),
        expect.any(String),
      ]);
    }
    expect(h.m.state.status).toBe('playing');
  });

  it('turn step: 30 s after the forced animation, then SYS_TIMEOUT rolls; the clock takes 12 s of the wait', () => {
    const h = harness(2, 2);
    h.fire();
    const turn = h.m.state.turn;
    if (turn === null) throw new Error('no turn');
    const [d] = h.t.deadlines();
    // TURN_STARTED: end of turn 1 s + camera 1 s (D236), then the 30 s step.
    expect(d).toEqual({ scope: 'turnStep', seat: turn.seat, at: h.now + 2_000 + 30_000 });
    const clock0 = h.t.clockMs;
    expect(h.fire()).toEqual(['SYS_TIMEOUT:turnStep']);
    expect(h.m.state.turn?.rollsThisTurn).toBe(1);
    // 2 s of animation count fully, of the 30 s wait only 12 s (К8, D45).
    expect(h.t.clockMs - clock0).toBe(2_000 + 12_000);
  });

  it('step length and calm pace follow the host settings (D122, Р6-К5)', () => {
    const h = harness(2, 4, { stepSec: 45, calmPace: true });
    expect(h.t.deadlines()[0]?.at).toBe(h.now + 20_000);
    h.fire();
    expect(h.t.deadlines()[0]?.at).toBe(h.now + 2_000 + 90_000);
  });

  it('auction: first one 20 s, a bid keeps ≥ 3 s, capped at base + 10 s, then SYS_AUCTION_CLOSE', () => {
    const h = harness(2, 5);
    untilState(h, (s) => s.turn?.phase === 'awaitBuy');
    const seat = h.m.state.turn?.seat as SeatId;
    expect(h.t.deadlines()[0]?.scope).toBe('awaitBuy');
    expect(h.submit(seat, 1, { type: 'DECLINE_BUY' }).ok).toBe(true);
    const t0 = h.now;
    // The step timer stands during the auction.
    expect(h.t.deadlines()).toEqual([{ scope: 'auction', seat: null, at: t0 + 20_000 }]);
    const au = h.m.state.interrupts.at(-1);
    if (au?.kind !== 'auction') throw new Error('no auction');
    let bid = au.minBid;
    let n = 2;
    for (const [ms, at] of [
      [15_000, 20_000],
      [19_000, 22_000],
      [21_500, 24_500],
      [28_000, 30_000],
    ] as const) {
      h.at(t0 + ms);
      const high = h.m.state.interrupts.at(-1);
      const highSeat = high?.kind === 'auction' ? (high.high?.seat ?? null) : null;
      const bidder = au.eligible.find((x) => x !== highSeat) as SeatId;
      const expectedHigh = high?.kind === 'auction' ? (high.high?.bid ?? null) : null;
      expect(h.submit(bidder, n++, { type: 'BID', amount: bid, expectedHigh }).ok).toBe(true);
      bid += 20;
      expect(h.t.deadlines()[0]?.at).toBe(t0 + at);
    }
    expect(h.fire()).toContain('SYS_AUCTION_CLOSE');
    expect(h.now).toBe(t0 + 30_000);
  });

  it('a match of timeouts only: every step defaults, the clock ends it, the journal replays', () => {
    const h = harness(2, 6, { limitMin: 15 });
    const seen = new Set<string>();
    for (let i = 0; i < 20_000 && h.m.state.status !== 'finished'; i++)
      for (const a of h.fire()) seen.add(a);
    expect(h.m.state.status).toBe('finished');
    expect(h.m.state.result?.reason).toBe('time');
    expect(seen).toContain('SYS_TIMEOUT:turnStep');
    expect(seen).toContain('SYS_TIMEOUT:awaitBuy');
    expect(seen).toContain('SYS_TIMEOUT:jailDecision');
    expect(seen).toContain('SYS_TIMEOUT:cardChoice');
    expect(seen).toContain('SYS_TIME_LIMIT_REACHED');
    expect(h.t.clockMs).toBeGreaterThanOrEqual(15 * 60_000);
    expect(replay(h.m.journal)).toEqual(h.m.state);
  });

  it('trade offer: expires after its TTL with SYS_TRADE_EXPIRE', () => {
    const h = harness(2, 7);
    // Wait until both seats own a cell, then offer a fair swap of one cell for cash at its nominal.
    untilState(
      h,
      (s) =>
        s.turn?.phase === 'preRoll' &&
        s.interrupts.length === 0 &&
        s.cells.some((c) => c.owner === s.turn?.seat) &&
        s.cells.some((c) => c.owner !== null && c.owner !== s.turn?.seat),
    );
    const s = h.m.state;
    const seat = s.turn?.seat as SeatId;
    const theirs = s.cells.find((c) => c.owner !== null && c.owner !== seat);
    if (theirs === undefined || theirs.owner === null) throw new Error('no cell');
    const d = s.config.board[theirs.index];
    const price = d?.kind === 'property' ? s.config.groups[d.group].price : s.config.infra.price;
    const none = { cash: 0, cells: [], jailPass: 0 as const };
    const r = h.submit(seat, 1, {
      type: 'TRADE_OFFER',
      to: theirs.owner,
      give: { ...none, cash: price },
      get: { ...none, cells: [theirs.index] },
    });
    expect(r).toMatchObject({ ok: true });
    const t0 = h.now;
    h.at(t0 + 29_999);
    expect(h.t.due(h.m.state, h.now, seededRng(0))).toBeNull();
    // The turn step (32 s) falls due after the trade (30 s).
    expect(h.fire()).toEqual(['SYS_TRADE_EXPIRE']);
    expect(h.now).toBe(t0 + 30_000);
    expect(Object.keys(h.m.state.trades)).toHaveLength(0);
  });

  it('debt: 45 s, then SYS_TIMEOUT debt; the turn step stands meanwhile and resumes with its time left', () => {
    const h = harness(2, 8);
    h.fire();
    const s = h.m.state;
    const seat = s.turn?.seat as SeatId;
    const stepAt = h.t.deadlines()[0]?.at ?? 0;
    const t0 = stepAt - 20_000;
    h.at(t0);
    // A debt on the stack (state built by hand: the timers only read it).
    const debt: MatchState = {
      ...s,
      interrupts: [
        {
          kind: 'debt',
          debtor: seat,
          creditor: { kind: 'bank' },
          amount: 100,
          cause: 'tax',
          resume: { kind: 'postRoll' },
        },
      ],
    };
    h.t.sync(debt, t0);
    expect(h.t.deadlines()).toEqual([{ scope: 'debt', seat, at: t0 + 45_000 }]);
    expect(h.t.due(debt, t0 + 44_999, seededRng(0))).toBeNull();
    h.t.sync(debt, t0 + 45_000);
    expect(h.t.due(debt, t0 + 45_000, seededRng(0))).toEqual({
      type: 'SYS_TIMEOUT',
      scope: 'debt',
      turnId: s.turn?.turnId,
    });
    // Debt settled 50 s later: the step comes back with the 20 s it had left.
    h.t.sync(s, t0 + 50_000);
    expect(h.t.deadlines()).toEqual([{ scope: 'turnStep', seat, at: t0 + 70_000 }]);
  });

  it('an auction covered by a debt stands and resumes with its time left', () => {
    const h = harness(2, 5);
    untilState(h, (s) => s.turn?.phase === 'awaitBuy');
    const seat = h.m.state.turn?.seat as SeatId;
    h.submit(seat, 1, { type: 'DECLINE_BUY' });
    const t0 = h.now;
    const auction = h.m.state;
    const covered: MatchState = {
      ...auction,
      interrupts: [
        ...auction.interrupts,
        {
          kind: 'debt',
          debtor: seat,
          creditor: { kind: 'bank' },
          amount: 10,
          cause: 'tax',
          resume: { kind: 'postRoll' },
        },
      ],
    };
    h.t.sync(covered, t0 + 5_000);
    expect(h.t.deadlines().map((d) => d.scope)).toEqual(['debt']);
    h.t.sync(auction, t0 + 60_000);
    // The first auction had 20 s; 5 s ran before the debt.
    expect(h.t.deadlines()).toEqual([{ scope: 'auction', seat: null, at: t0 + 75_000 }]);
  });
});
