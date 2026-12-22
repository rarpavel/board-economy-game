/**
 * «Запас», turn budget, auto-end, emergency and tempos (#66; engine-draft §5; D114, D178, D179, D219–D224, D250,
 * D252, D253, D261). Each test drives `RoomTimers` with an injected `now` over a real match.
 */
import { legalOptions, pendingDecisions, type ClientIntent } from '@rollisle/bots';
import type { DomainEvent, MatchState, SeatId } from '@rollisle/engine';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { dealStart, matchSetup, type HostSettings } from './deal.ts';
import { Match, replay } from './match.ts';
import { seededRng } from './rng.test-util.ts';
import { createBot, RoomBots } from './room-bots.ts';
import { RoomTimers, type RoomTiming } from './timers.ts';

const uuid = (n: number): string => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;

/** A match whose only clock is `now`, with the room's timing (#66). */
function harness(
  seats: number,
  seed: number,
  host: HostSettings = {},
  timing: Partial<RoomTiming> = {},
) {
  const rng = seededRng(seed);
  const setup = matchSetup(seats, host);
  const order = Array.from({ length: seats }, (_, i) => `p${i}`);
  const m = Match.start(dealStart(setup, order, rng), rng);
  let now = 1_000_000;
  let n = 0;
  const t = new RoomTimers(setup.settings, now, { ...setup.timing, ...timing });
  t.sync(m.state, now);
  const applied = (events: readonly DomainEvent[]): void => {
    const more = m.advance().flatMap((r) => (r.ok ? r.events : []));
    t.sync(m.state, now, [...events, ...more]);
  };
  const h = {
    m,
    t,
    rng,
    setup,
    get now() {
      return now;
    },
    at(ms: number) {
      now = ms;
      t.sync(m.state, now);
    },
    zapas(seat: SeatId): number {
      return t.zapasLeft().find((z) => z.seat === seat)?.msLeft ?? -1;
    },
    /** Applies one due system action; null when nothing is due. */
    applyDue(): string | null {
      const p = t.due(m.state, now, rng);
      if (p === null) return null;
      const r = m.applySystem(p);
      if (!r.ok) throw new Error(`${p.type} rejected: ${r.code}`);
      applied(r.events);
      return p.type === 'SYS_TIMEOUT' ? `SYS_TIMEOUT:${p.scope}` : p.type;
    },
    /** Jumps to the next wake-up and applies everything due; returns the system actions applied. */
    fire(): string[] {
      const wake = t.nextWake(m.state, now);
      if (wake === null) throw new Error('nothing runs');
      now = Math.max(now, wake);
      t.sync(m.state, now);
      const out: string[] = [];
      for (let a = h.applyDue(); a !== null; a = h.applyDue()) out.push(a);
      return out;
    },
    submit(seat: SeatId, intent: ClientIntent) {
      const r = m.submit(seat, uuid(++n), intent);
      if (r.ok) applied(r.events);
      return r;
    },
    /** Role pick by timeout, then the first turn: returns its seat and when its decision time starts. */
    firstTurn(): { seat: SeatId; start: number } {
      h.fire();
      const turn = m.state.turn;
      if (turn === null) throw new Error('no turn');
      return { seat: turn.seat, start: Math.max(now, t.animationEndsAt) };
    },
  };
  return h;
}

/** The first seed whose first roll (made at once) leads to a state that `pred` accepts. */
function seedAfterRoll(seats: number, pred: (s: MatchState) => boolean): number {
  for (let seed = 1; seed < 500; seed++) {
    const h = harness(seats, seed);
    const { seat } = h.firstTurn();
    if (h.submit(seat, { type: 'ROLL' }).ok && pred(h.m.state)) return seed;
  }
  throw new Error('no seed');
}

const noBranch = (s: MatchState): boolean =>
  s.interrupts.length === 0 && s.cardChoice === null && s.turn?.pendingExtraRoll === false;

describe('«Запас» pools and tempos (D178, D179, Р4-К3, Р6-К7)', () => {
  it.each([
    // players, host, bank ms, reserve ms, post ms, step s, auction s, debt s, trade s, role pick s
    [4, { limitMin: 40 }, 300_000, 60_000, 12_000, 30, 10, 45, 30, 10],
    [2, { limitMin: 40 }, 600_000, 60_000, 12_000, 30, 10, 45, 30, 10],
    [4, { limitMin: 40, learningPace: true }, 600_000, 120_000, 24_000, 60, 15, 60, 45, 20],
    [4, { limitMin: 40, calmPace: true }, 600_000, 60_000, 24_000, 60, 20, 90, 60, 20],
    [
      4,
      { limitMin: 40, calmPace: true, learningPace: true },
      600_000,
      120_000,
      24_000,
      60,
      20,
      90,
      60,
      20,
    ],
    [4, { learningPace: true }, 300_000, 120_000, 24_000, 60, 15, 60, 45, 20],
    [4, { limitMin: 40, reserveSec: 0, stepSec: 45 }, 300_000, 0, 12_000, 45, 10, 45, 30, 10],
  ] as const)(
    '%i players %j: bank %i, reserve %i, post %i, step %i s',
    (players, host, bank, reserve, post, step, auction, debt, trade, rolePick) => {
      const { settings, timing } = matchSetup(players, host);
      expect(timing).toMatchObject({ bankMs: bank, reserveMs: reserve, postZapasMs: post });
      expect(settings).toMatchObject({
        turnTimerSec: step,
        auctionSec: auction,
        debtTimerSec: debt,
        tradeTtlSec: trade,
        rolePickSec: rolePick,
        reserveSec: reserve / 1000,
      });
      const t = new RoomTimers(settings, 0, timing);
      const h = harness(players, 1, host);
      t.sync(h.m.state, 0);
      expect(t.zapasLeft()).toEqual(
        h.m.state.seats.map((s) => ({ seat: s.seat, msLeft: reserve + bank })),
      );
    },
  );

  it('learning limit 20 min, 25 min on 5 players; the host may change it (D143)', () => {
    expect(matchSetup(4, { learningPace: true }).settings.matchLimitMin).toBe(20);
    expect(matchSetup(5, { learningPace: true }).settings.matchLimitMin).toBe(25);
    expect(matchSetup(4, { learningPace: true, limitMin: 30 }).settings.matchLimitMin).toBe(30);
  });

  it('personal ×2 (D224 hook) doubles the step and the reserve of that seat only', () => {
    const h = harness(2, 3, { limitMin: 40 }, { personalSlow: [0] });
    expect(h.zapas(0)).toBe(120_000 + 600_000);
    expect(h.zapas(1)).toBe(60_000 + 600_000);
  });
});

describe('decision time of a turn (D221, D252, D219, D253)', () => {
  it('a 13 s decision costs 1 s of «Запас»', () => {
    const h = harness(2, 2);
    const { seat, start } = h.firstTurn();
    const z0 = h.zapas(seat);
    h.at(start + 13_000);
    expect(h.submit(seat, { type: 'ROLL' }).ok).toBe(true);
    expect(h.zapas(seat)).toBe(z0 - 1_000);
  });

  it('two steps of 8 s in one turn cost 4 s', () => {
    const seed = seedAfterRoll(2, (s) => s.turn?.phase === 'awaitBuy' && noBranch(s));
    const h = harness(2, seed);
    const { seat, start } = h.firstTurn();
    const z0 = h.zapas(seat);
    h.at(start + 8_000);
    expect(h.submit(seat, { type: 'ROLL' }).ok).toBe(true);
    expect(h.m.state.turn?.phase).toBe('awaitBuy');
    h.at(h.t.animationEndsAt + 8_000);
    expect(h.submit(seat, { type: 'BUY' }).ok).toBe(true);
    expect(h.zapas(seat)).toBe(z0 - 4_000);
  });

  it('a step that ran out goes on with «Запас»: no timeout until the turn runs out', () => {
    const h = harness(2, 2);
    const { seat, start } = h.firstTurn();
    const z0 = h.zapas(seat);
    expect(h.t.deadlines()).toEqual([{ scope: 'turnStep', seat, at: start + 30_000 }]);
    h.at(start + 35_000);
    expect(h.t.due(h.m.state, h.now, h.rng)).toBeNull();
    // The ring now shows when the turn really runs out: 12 s free + «Запас» + 12 s.
    const out = start + 12_000 + z0 + 12_000;
    expect(h.t.deadlines()).toEqual([{ scope: 'turnStep', seat, at: out }]);
    h.at(out - 1);
    expect(h.t.due(h.m.state, h.now, h.rng)).toBeNull();
    h.at(out);
    expect(h.t.due(h.m.state, h.now, h.rng)).toMatchObject({ scope: 'turnStep' });
  });

  it('«Запас» at 0 at 50 s into a step leaves 12 s from then (D253)', () => {
    const h = harness(2, 2, {}, { reserveMs: 38_000, bankMs: 0 });
    const { seat, start } = h.firstTurn();
    h.at(start + 50_000);
    expect(h.zapas(seat)).toBe(0);
    h.at(start + 51_000);
    expect(h.t.turnBudgetMsLeft).toBe(11_000);
    h.at(start + 61_999);
    expect(h.t.due(h.m.state, h.now, h.rng)).toBeNull();
    expect(h.fire()[0]).toBe('SYS_TIMEOUT:turnStep');
    expect(h.now).toBe(start + 62_000);
  });

  it('a turn that starts at 0 has 12 s in all; then every step of it times out at once', () => {
    const h = harness(2, 2, {}, { reserveMs: 0, bankMs: 0 });
    const { seat, start } = h.firstTurn();
    expect(h.t.turnBudgetMsLeft).toBe(12_000);
    expect(h.fire()[0]).toBe('SYS_TIMEOUT:turnStep');
    expect(h.now).toBe(start + 12_000);
    const turnId = h.m.state.turn?.turnId;
    for (let i = 0; i < 50 && h.m.state.turn?.turnId === turnId; i++) {
      const s = h.m.state;
      const top = s.interrupts.at(-1);
      const expected = Math.max(h.now, h.t.animationEndsAt);
      const out = h.fire();
      // Auctions and debts keep their own timers (D222); turn steps don't wait past the animation.
      if (top === undefined) {
        expect(out[0]).toMatch(/^SYS_TIMEOUT:(turnStep|awaitBuy|cardChoice|jailDecision)$/);
        expect(h.now).toBe(expected);
      }
    }
    expect(h.m.state.turn?.seat).not.toBe(seat);
  });

  it('the room wakes when the step ends, when «Запас» drops under a minute and at 0 (clients update)', () => {
    const h = harness(2, 2);
    const { start } = h.firstTurn();
    const z0 = h.zapas(h.m.state.turn?.seat as SeatId);
    expect(h.t.nextWake(h.m.state, h.now)).toBe(start + 30_000);
    h.at(start + 30_000);
    expect(h.t.nextWake(h.m.state, h.now)).toBe(start + 12_000 + z0 - 60_000);
    h.at(start + 12_000 + z0 - 60_000);
    expect(h.t.nextWake(h.m.state, h.now)).toBe(start + 12_000 + z0);
    h.at(start + 12_000 + z0);
    expect(h.t.nextWake(h.m.state, h.now)).toBe(start + 12_000 + z0 + 12_000);
  });

  it('a frozen seat (#67 hook) spends nothing and shows no deadline', () => {
    const h = harness(2, 2);
    const { seat, start } = h.firstTurn();
    const z0 = h.zapas(seat);
    h.t.freezeZapas(seat, true);
    h.at(start + 10 * 60_000);
    expect(h.zapas(seat)).toBe(z0);
    expect(h.t.deadlines()).toEqual([]);
    expect(h.t.due(h.m.state, h.now, h.rng)).toBeNull();
    h.t.freezeZapas(seat, false);
    h.at(h.now + 13_000);
    expect(h.zapas(seat)).toBe(z0 - 1_000);
  });

  it('debt never spends «Запас» (D222)', () => {
    const h = harness(2, 8);
    const { seat, start } = h.firstTurn();
    h.at(start + 20_000);
    const z0 = h.zapas(seat);
    const s = h.m.state;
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
    h.t.sync(debt, h.now);
    h.t.sync(debt, h.now + 44_000);
    expect(h.zapas(seat)).toBe(z0);
    expect(h.t.deadlines().map((d) => d.scope)).toEqual(['debt']);
  });

  it('an auction never spends «Запас»', () => {
    const seed = seedAfterRoll(2, (s) => s.turn?.phase === 'awaitBuy' && noBranch(s));
    const h = harness(2, seed);
    const { seat } = h.firstTurn();
    h.submit(seat, { type: 'ROLL' });
    h.at(h.t.animationEndsAt);
    expect(h.submit(seat, { type: 'DECLINE_BUY' }).ok).toBe(true);
    const z0 = h.zapas(seat);
    h.at(h.now + 19_000);
    expect(h.m.state.interrupts.at(-1)?.kind).toBe('auction');
    expect(h.zapas(seat)).toBe(z0);
  });
});

describe('auto-end after the roll (D114, D155)', () => {
  it('nothing to build or redeem: the turn ends 2 s after the own playback (D267), silently and without «Запас»', () => {
    const seed = seedAfterRoll(
      2,
      (s) =>
        s.turn?.phase === 'postRoll' &&
        noBranch(s) &&
        s.seats[s.turn.seat]?.fairDiscountThisTurn === false,
    );
    const h = harness(2, seed);
    const { seat } = h.firstTurn();
    const z0 = h.zapas(seat);
    h.submit(seat, { type: 'ROLL' });
    // D267: from the own client's playback (roll 3 s), not the D236 window (roll 4 s).
    const end = h.t.autoEndFrom + 2_000;
    expect(end).toBeLessThan(h.t.animationEndsAt + 2_000);
    expect(h.t.deadlines()).toEqual([{ scope: 'turnStep', seat, at: end, auto: true }]);
    h.at(end - 1);
    expect(h.t.due(h.m.state, h.now, h.rng)).toBeNull();
    h.at(end);
    expect(h.t.due(h.m.state, h.now, h.rng)).toMatchObject({
      type: 'SYS_TIMEOUT',
      scope: 'turnStep',
    });
    expect(h.t.lastDueSilent).toBe(true);
    expect(h.zapas(seat)).toBe(z0);
  });
});

describe('emergency limit and «Без таймерів» (D220, D250, Р6-К5)', () => {
  it('at 2.5 × limit of real time every pool is 0 and the turn budget is 12 s, also in «Спокійний темп»', () => {
    const h = harness(2, 11, { limitMin: 15, calmPace: true });
    expect(h.t.turnBudgetMs).toBe(24_000);
    const limit = 2.5 * 15 * 60_000;
    for (let i = 0; i < 5_000 && !h.m.state.emergency; i++) {
      expect(h.t.realTimeMs).toBeLessThan(limit);
      h.fire();
    }
    expect(h.m.state.emergency).toBe(true);
    expect(h.t.realTimeMs).toBeGreaterThanOrEqual(limit);
    expect(h.t.zapasLeft().every((z) => z.msLeft === 0)).toBe(true);
    expect(h.t.turnBudgetMs).toBe(12_000);
    const turnId = h.m.state.turn?.turnId;
    for (let i = 0; i < 200 && h.m.state.turn?.turnId === turnId; i++) h.fire();
    // A new turn starts with «Запас» = 0: 12 s for the whole turn.
    expect(h.t.turnBudgetMsLeft).toBe(12_000);
    expect(replay(h.m.journal)).toEqual(h.m.state);
  });

  it('the emergency limit also cuts a running 24 s budget to 12 s (D250)', () => {
    const h = harness(2, 2, { calmPace: true }, { reserveMs: 0, bankMs: 0 });
    const { start } = h.firstTurn();
    expect(h.t.turnBudgetMsLeft).toBe(24_000);
    h.at(start + 2_000);
    h.t.sync({ ...h.m.state, emergency: true }, h.now);
    expect(h.t.turnBudgetMsLeft).toBe(12_000);
  });

  it('«Без таймерів»: no turn step runs out, no «Запас», never the emergency', () => {
    const h = harness(2, 2, { noTimers: true, limitMin: 15 });
    const { start } = h.firstTurn();
    expect(h.t.deadlines()).toEqual([]);
    expect(h.t.zapasLeft()).toEqual([]);
    h.at(start + 10 * 60 * 60_000);
    expect(h.t.due(h.m.state, h.now, h.rng)).toBeNull();
    expect(h.m.state.emergency).toBe(false);
  });
});

describe('invariants', () => {
  it('«Запас» never grows or goes below 0, and the clock never runs faster than real time', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 1_000 }),
        fc.array(fc.integer({ min: 0, max: 60_000 }), { minLength: 10, maxLength: 60 }),
        (seed, delays) => {
          const h = harness(2, seed, { limitMin: 15 }, { reserveMs: 20_000, bankMs: 30_000 });
          h.fire();
          let prev = h.t.zapasLeft().map((z) => z.msLeft);
          const initial = [...prev];
          for (const delay of delays) {
            const s = h.m.state;
            if (s.status === 'finished') break;
            const t = s.turn;
            const p = pendingDecisions(s).find(
              (x) =>
                x.seat === t?.seat &&
                (x.decision.kind === 'turn' || x.decision.kind === 'cardChoice'),
            );
            const target = Math.max(h.now, h.t.animationEndsAt) + delay;
            const wake = h.t.nextWake(s, h.now);
            if (p === undefined || (wake !== null && wake <= target)) h.fire();
            else {
              h.at(target);
              const intent = legalOptions(h.m.state, p.seat, p.decision)[0];
              if (intent !== undefined) h.submit(p.seat, intent);
            }
            const z = h.t.zapasLeft().map((x) => x.msLeft);
            z.forEach((ms, i) => {
              expect(ms).toBeGreaterThanOrEqual(0);
              expect(ms).toBeLessThanOrEqual(prev[i] ?? 0);
              expect(ms).toBeLessThanOrEqual(initial[i] ?? 0);
            });
            prev = z;
            expect(h.t.clockMs).toBeLessThanOrEqual(h.t.realTimeMs);
          }
        },
      ),
      { seed: 66, numRuns: 25 },
    );
  });
});

describe('a room with bots and one slow player (#66)', () => {
  it('the slow seat spends its «Запас», then each of its turns takes at most 12 s of decisions', () => {
    const h = harness(4, 21, { limitMin: 15 });
    const slow = 0 as SeatId;
    const think = 40_000;
    const bots = new RoomBots(
      new Map(([1, 2, 3] as SeatId[]).map((s) => [s, createBot('easy')])),
      [slow],
      2_000,
    );
    const humanAt = new Map<string, number>();
    const syncHuman = (): void => {
      const s = h.m.state;
      const keys = new Set<string>();
      for (const p of pendingDecisions(s).filter((x) => x.seat === slow)) {
        const key = `${s.turn?.turnId ?? -1}:${JSON.stringify(p.decision)}`;
        keys.add(key);
        if (!humanAt.has(key)) humanAt.set(key, Math.max(h.now, h.t.animationEndsAt) + think);
      }
      for (const k of [...humanAt.keys()]) if (!keys.has(k)) humanAt.delete(k);
    };
    /** Decision time of the slow seat's turns, outside animations and interrupts, by turn id. */
    const decided = new Map<number, number>();
    const emptyAtStart = new Set<number>();
    let lastTurn = -1;
    const deciding = (s: MatchState): boolean =>
      s.status === 'playing' &&
      !s.roundStart &&
      s.interrupts.length === 0 &&
      s.turn?.seat === slow &&
      pendingDecisions(s).some(
        (p) => p.seat === slow && (p.decision.kind === 'turn' || p.decision.kind === 'cardChoice'),
      );
    syncHuman();
    for (let step = 0; step < 200_000 && h.m.state.status !== 'finished'; step++) {
      const s = h.m.state;
      if (s.turn !== null && s.turn.turnId !== lastTurn) {
        lastTurn = s.turn.turnId;
        if (s.turn.seat === slow && h.zapas(slow) === 0) emptyAtStart.add(lastTurn);
      }
      const wake = Math.min(
        h.t.nextWake(s, h.now) ?? Infinity,
        bots.nextWake() ?? Infinity,
        ...humanAt.values(),
      );
      if (!Number.isFinite(wake)) throw new Error('stuck');
      const next = Math.max(h.now, wake);
      if (deciding(s) && s.turn !== null) {
        const from = Math.max(h.now, h.t.animationEndsAt);
        decided.set(s.turn.turnId, (decided.get(s.turn.turnId) ?? 0) + Math.max(0, next - from));
      }
      h.at(next);
      bots.sync(h.m.state, h.now, h.t.animationEndsAt);
      if (h.applyDue() === null) {
        const move = bots.due(h.m.state, h.now, h.rng);
        if (move !== null) h.submit(move.seat, move.intent);
        else {
          const key = [...humanAt].find(([, at]) => at <= h.now)?.[0];
          const p = pendingDecisions(h.m.state).find((x) => x.seat === slow);
          if (key !== undefined && p !== undefined) {
            humanAt.delete(key);
            const intent = legalOptions(h.m.state, slow, p.decision)[0];
            if (intent !== undefined) h.submit(slow, intent);
          }
        }
      }
      bots.sync(h.m.state, h.now, h.t.animationEndsAt);
      syncHuman();
    }
    expect(h.m.state.status).toBe('finished');
    expect(h.zapas(slow)).toBe(0);
    expect(emptyAtStart.size).toBeGreaterThan(0);
    for (const turnId of emptyAtStart) expect(decided.get(turnId) ?? 0).toBeLessThanOrEqual(12_000);
    expect(replay(h.m.journal)).toEqual(h.m.state);
  });
});
