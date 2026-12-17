/**
 * Fuzz driver (#32): plays a whole match from a seed with random player and system actions, mostly legal, some
 * not. The PRNG is a seeded mulberry32 so a seed reproduces the match exactly; the engine itself never sees it.
 */
import { createRulesetConfig } from '../src/config.ts';
import { reduceTraced } from '../src/reduce.ts';
import type { Action, Die, Spare } from '../src/types/actions.ts';
import type { CellIndex, GlobalCardId, GroupId, RoleId, SeatId } from '../src/types/config.ts';
import type { Result } from '../src/types/result.ts';
import type { MatchState, RoomSettings, TradeBundle } from '../src/types/state.ts';

export class Rng {
  private a: number;
  constructor(seed: number) {
    this.a = seed >>> 0;
  }
  next(): number {
    this.a = (this.a + 0x6d2b79f5) >>> 0;
    let t = this.a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(n: number): number {
    return Math.floor(this.next() * n);
  }
  chance(p: number): boolean {
    return this.next() < p;
  }
  pick<T>(xs: readonly T[]): T {
    const x = xs[this.int(xs.length)];
    if (x === undefined) throw new Error('pick from an empty list');
    return x;
  }
  shuffle<T>(xs: readonly T[]): T[] {
    const out = [...xs];
    for (let i = out.length - 1; i > 0; i--) {
      const j = this.int(i + 1);
      [out[i], out[j]] = [out[j] as T, out[i] as T];
    }
    return out;
  }
}

const ROLES: RoleId[] = ['builder', 'negotiator', 'auctioneer', 'logist', 'financier', 'traveler'];
const LIMITS = [15, 20, 25, 40, 60, 90];
const CARDS = [
  ...Array.from({ length: 14 }, (_, i) => String(i + 1)),
  'G1',
  'G2',
  'G3',
  'G4',
  'G5',
  'G6',
];
const MINI: GlobalCardId[] = ['G1', 'G2', 'G3', 'G4', 'G5', 'G6'];

function settings(limit: number): RoomSettings {
  return {
    turnTimerSec: 30,
    reserveSec: 60,
    matchLimitMin: limit,
    auctionSec: 10,
    rolePickSec: 10,
    tradeTtlSec: 30,
    tradeCooldownSec: 20,
    debtTimerSec: 45,
    matchClockStepCapSec: 12,
    firstAuctionSec: 10,
  };
}

export interface Step {
  readonly prev: MatchState | null;
  readonly action: Action;
  readonly result: Result;
  readonly bankPaidOut: number;
}

export interface MatchRun {
  readonly accepted: Action[];
  readonly final: MatchState;
  readonly steps: number;
  readonly rejected: number;
}

type Payload = Action extends infer A ? (A extends Action ? Omit<A, 'seq' | 'by'> : never) : never;

export function playMatch(seed: number, maxActions: number, onStep: (s: Step) => void): MatchRun {
  const rng = new Rng(seed);
  let seq = 0;
  let state: MatchState | null = null;
  const accepted: Action[] = [];
  let rejected = 0;
  let steps = 0;

  const die = (): Die => (rng.int(6) + 1) as Die;
  const spare = (): Spare => ({ dice: [die(), die(), die()], deckOrder: rng.shuffle(CARDS) });
  const sys = (p: Payload): Action => ({ seq: seq + 1, by: 'system', ...p }) as Action;
  const act = (by: SeatId, p: Payload): Action => ({ seq: seq + 1, by, ...p }) as Action;

  const apply = (a: Action): boolean => {
    steps += 1;
    const { result, bankPaidOut } = reduceTraced(state as MatchState, a);
    onStep({ prev: state, action: a, result, bankPaidOut });
    if (result.ok) {
      seq = a.seq;
      state = result.state;
      accepted.push(a);
      return true;
    }
    rejected += 1;
    return false;
  };

  // ---- start ----
  const n = 2 + rng.int(4);
  const limit = rng.pick(LIMITS);
  const config = createRulesetConfig(limit, n);
  let startObjects: Partial<Record<SeatId, CellIndex>> | undefined;
  if (n === 5) {
    const groups = rng.shuffle(['A', 'B', 'C', 'D', 'E', 'F'] as GroupId[]).slice(0, 5);
    startObjects = {};
    groups.forEach((g, i) => {
      const cells = config.board
        .map((d, c) => (d.kind === 'property' && d.group === g ? c : -1))
        .filter((c) => c >= 0);
      (startObjects as Record<number, number>)[i] = rng.pick(cells);
    });
  }
  apply(
    sys({
      type: 'SYS_START',
      config,
      settings: settings(limit),
      seatOrder: Array.from({ length: n }, (_, i) => `seat${i}`),
      deckOrder: rng.shuffle(CARDS),
      globalMiniOrder: rng.shuffle(MINI),
      ...(startObjects ? { startObjects } : {}),
    }),
  );

  // ---- roles ----
  const solo = rng.chance(0.05);
  const offers: Partial<Record<SeatId, [RoleId, RoleId]>> = {};
  if (!solo) {
    for (let i = 0; i < n; i++) {
      const [a, b] = rng.shuffle(ROLES);
      offers[i as SeatId] = [a as RoleId, b as RoleId];
    }
    apply(sys({ type: 'SYS_ROLE_OFFERS', offers }));
    for (let i = 0; i < n; i++) {
      if (rng.chance(0.6)) {
        const o = offers[i as SeatId] as [RoleId, RoleId];
        apply(
          act(i as SeatId, {
            type: 'PICK_ROLE',
            role: rng.chance(0.9) ? rng.pick(o) : rng.pick(ROLES),
          }),
        );
      }
    }
  }
  const randomPicks: Partial<Record<SeatId, RoleId>> = {};
  for (let i = 0; i < n; i++) {
    const o = offers[i as SeatId];
    randomPicks[i as SeatId] = o ? rng.pick(o) : rng.pick(ROLES);
  }
  apply(sys({ type: 'SYS_ROLE_RESOLVE', randomPicks, freeOrder: rng.shuffle(ROLES) }));

  // ---- play ----
  const limitAt = 200 + rng.int(limit * 60);
  for (let loops = 0; loops < maxActions * 4; loops++) {
    if (state === null || (state as MatchState).status === 'finished' || steps >= maxActions) break;
    const s: MatchState = state;
    if (steps >= limitAt && !s.lastRound && !s.roundStart) {
      apply(sys({ type: 'SYS_TIME_LIMIT_REACHED' }));
      continue;
    }
    if (rng.chance(0.0001)) apply(sys({ type: 'SYS_NO_HUMANS' }));
    else if (rng.chance(0.001)) apply(sys({ type: 'SYS_EMERGENCY_TIME' }));
    else if (rng.chance(0.0005)) apply(act(rng.int(n) as SeatId, { type: 'FORFEIT' }));
    else if (rng.chance(0.2)) side(s);
    else main(s);
  }
  if (state === null) throw new Error('match did not start');
  return { accepted, final: state, steps, rejected };

  // ---- helpers (hoisted) ----
  function seats(s: MatchState): SeatId[] {
    return s.seats.map((p) => p.seat);
  }
  function owned(s: MatchState, i: SeatId): CellIndex[] {
    return s.cells.filter((c) => c.owner === i).map((c) => c.index);
  }
  function randomCell(s: MatchState, i: SeatId): CellIndex {
    const mine = owned(s, i);
    return mine.length > 0 && rng.chance(0.9) ? rng.pick(mine) : rng.int(32);
  }
  function bundle(s: MatchState, i: SeatId): TradeBundle {
    const p = s.seats[i];
    const cash = p && rng.chance(0.6) ? rng.int(Math.max(1, Math.min(p.cash, 400))) : 0;
    const mine = owned(s, i);
    const cells = mine.length > 0 && rng.chance(0.6) ? [rng.pick(mine)] : [];
    return { cash, cells, jailPass: p?.jailPasses === 1 && rng.chance(0.3) ? 1 : 0 };
  }

  /** Property management, trades and probes by any seat. */
  function side(s: MatchState): void {
    const i = rng.pick(seats(s));
    const r = rng.int(12);
    const offerIds = Object.keys(s.trades).map(Number);
    switch (r) {
      case 0:
        apply(act(i, { type: 'BUILD', cell: randomCell(s, i) }));
        return;
      case 1: {
        const mine = owned(s, i);
        const cells = rng.shuffle(mine).slice(0, 1 + rng.int(3));
        apply(act(i, { type: 'BUILD_BASKET', cells, clientActionId: `b${seq}` }));
        return;
      }
      case 2:
        apply(act(i, { type: 'SELL_UPGRADE', cell: randomCell(s, i) }));
        return;
      case 3:
        apply(act(i, { type: 'MORTGAGE', cell: randomCell(s, i) }));
        return;
      case 4:
        apply(act(i, { type: 'REDEEM', cell: randomCell(s, i) }));
        return;
      case 5:
      case 6: {
        const to = rng.pick(
          seats(s)
            .filter((j) => j !== i)
            .concat(i),
        );
        apply(act(i, { type: 'TRADE_OFFER', to, give: bundle(s, i), get: bundle(s, to) }));
        return;
      }
      case 7:
      case 8: {
        if (offerIds.length === 0) return;
        const id = rng.pick(offerIds);
        const o = s.trades[id];
        if (o === undefined) return;
        const k = rng.int(5);
        const by = rng.chance(0.9) ? (k === 3 ? o.from : o.to) : i;
        const version = rng.chance(0.9) ? o.version : o.version + 1;
        if (k === 0 || k === 4)
          apply(act(by, { type: 'TRADE_ACCEPT', offerId: id, expectedVersion: version }));
        else if (k === 1) apply(act(by, { type: 'TRADE_REJECT', offerId: id }));
        else if (k === 2) {
          apply(
            act(by, {
              type: 'TRADE_COUNTER',
              offerId: id,
              expectedVersion: version,
              give: bundle(s, by),
              get: bundle(s, o.from),
            }),
          );
        } else apply(act(by, { type: 'TRADE_CANCEL', offerId: id }));
        return;
      }
      case 9:
        if (offerIds.length > 0)
          apply(sys({ type: 'SYS_TRADE_EXPIRE', offerId: rng.pick(offerIds) }));
        return;
      case 10:
        apply(act(i, { type: 'JAIL_PAY' }));
        return;
      default:
        // Out-of-turn or out-of-phase probes: must be rejected without changing anything.
        apply(
          act(
            i,
            rng.pick<Payload>([
              { type: 'END_TURN' },
              { type: 'BUY' },
              { type: 'DEBT_PAY' },
              { type: 'AUCTION_PASS' },
            ]),
          ),
        );
    }
  }

  /** The action that moves the match forward. */
  function main(s: MatchState): void {
    if (s.roundStart) {
      const m = s.globalMiniDeck;
      apply(
        sys({
          type: 'SYS_GLOBAL_DRAW',
          ...(m.drawPile.length === 0
            ? { order: rng.shuffle(m.discard as readonly GlobalCardId[]) }
            : {}),
        }),
      );
      return;
    }
    const top = s.interrupts[s.interrupts.length - 1];
    const turnId = s.turn?.turnId ?? 0;
    if (top?.kind === 'auction') {
      if (rng.chance(0.03)) {
        apply(sys({ type: 'SYS_AUCTION_CLOSE' }));
        return;
      }
      const hs = top.high?.seat ?? null;
      const open = top.eligible.filter((j) => !top.passed.includes(j) && j !== hs);
      if (open.length === 0) {
        apply(sys({ type: 'SYS_AUCTION_CLOSE' }));
        return;
      }
      const j = rng.pick(open);
      const step = Math.ceil(top.nominal / 20);
      const lo = top.high ? top.high.bid + step : top.minBid;
      // Some bidders spend nearly all their cash, which later drives debts and bankruptcies.
      const cash = s.seats[j]?.cash ?? 0;
      let amount = rng.chance(0.25)
        ? Math.max(lo, cash - rng.int(60))
        : lo + (rng.chance(0.5) ? 0 : rng.int(3) * step);
      if (top.maxBid !== null) amount = rng.chance(0.2) ? top.maxBid : Math.min(amount, top.maxBid);
      if (rng.chance(0.4)) apply(act(j, { type: 'AUCTION_PASS' }));
      else apply(act(j, { type: 'BID', amount, expectedHigh: top.high?.bid ?? null }));
      return;
    }
    if (top?.kind === 'debt') {
      const d = top.debtor;
      const r = rng.int(10);
      if (r < 3) apply(act(d, { type: 'DEBT_PAY', spare: spare() }));
      else if (r < 5) apply(act(d, { type: 'SELL_UPGRADE', cell: randomCell(s, d) }));
      else if (r < 7) apply(act(d, { type: 'MORTGAGE', cell: randomCell(s, d) }));
      else if (r < 8) apply(act(d, { type: 'DECLARE_BANKRUPTCY' }));
      else apply(sys({ type: 'SYS_TIMEOUT', scope: 'debt', turnId, spare: spare() }));
      return;
    }
    const t = s.turn;
    if (t === null) return;
    if (s.cardChoice !== null) {
      const cc = s.cardChoice;
      if (rng.chance(0.2)) apply(sys({ type: 'SYS_TIMEOUT', scope: 'cardChoice', turnId }));
      else {
        const option = rng.int(2) as 0 | 1;
        const cell = randomCell(s, cc.seat);
        apply(act(cc.seat, { type: 'CARD_CHOOSE', option, cell, spare: spare() }));
      }
      return;
    }
    const i = t.seat;
    const roll = (): void => {
      if (rng.chance(0.1)) {
        apply(
          sys({
            type: 'SYS_TIMEOUT',
            scope: 'turnStep',
            turnId,
            dice: [die(), die()],
            spare: spare(),
          }),
        );
      } else apply(act(i, { type: 'ROLL', dice: [die(), die()], spare: spare() }));
    };
    switch (t.phase) {
      case 'preRoll': {
        const p = s.seats[i];
        if (p?.jail && rng.chance(0.3)) {
          apply(
            act(i, { type: p.jailPasses === 1 && rng.chance(0.5) ? 'JAIL_USE_PASS' : 'JAIL_PAY' }),
          );
          return;
        }
        roll();
        return;
      }
      case 'awaitBuy': {
        const r = rng.int(10);
        if (r < 5) apply(act(i, { type: 'BUY' }));
        else if (r < 8) apply(act(i, { type: 'DECLINE_BUY' }));
        else apply(sys({ type: 'SYS_TIMEOUT', scope: 'awaitBuy', turnId }));
        return;
      }
      case 'postRoll':
        if (t.pendingExtraRoll) roll();
        else if (rng.chance(0.1)) apply(sys({ type: 'SYS_TIMEOUT', scope: 'turnStep', turnId }));
        else apply(act(i, { type: 'END_TURN' }));
        return;
      case 'ended':
        return;
    }
  }
}
