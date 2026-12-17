/**
 * Golden replay -> TS engine shapes (issue #16). Format of the files: tools/README.md "Golden replays".
 *
 * `fromReference` is the one documented mapping from a reference state (golden `state`) to the engine's
 * `MatchState`. The reference does not know some engine fields (config, settings, room-owned values, transient
 * UI data), so both sides are compared through `comparable`, which keeps the fields both have.
 *
 * Reference fields not compared: `bank` (the engine has no bank field; money conservation is an engine invariant
 * test), `finished` and `limit` (duplicates of `status` and `config.limitMin`), auction `step` (always
 * ceil(nominal / 20), derived from config).
 */
import { createRulesetConfig } from '../src/config.ts';
import type { Action } from '../src/types/actions.ts';
import type {
  CellIndex,
  GlobalCardId,
  GlobalModifier,
  RoleId,
  RulesetConfig,
  SeatId,
} from '../src/types/config.ts';
import type {
  CellState,
  Creditor,
  DeckState,
  Interrupt,
  MatchState,
  OfferId,
  RoomSettings,
  SeatState,
  TradeBundle,
  TradeOffer,
  TurnState,
} from '../src/types/state.ts';

// ---- reference JSON shapes (tools/golden-export, reference engine R9-2 + v9 overlay) ----

interface RefBundle {
  cash: number;
  cells: CellIndex[];
  pass: 0 | 1;
}
interface RefSeat {
  cash: number;
  pos: number;
  status: SeatState['status'];
  role: RoleId | null;
  jail: 0 | 1 | 2 | null;
  passes: 0 | 1;
  token: 0 | 1;
  fair: boolean;
  skip: number;
  doubles: 0 | 1 | 2;
  turnsTaken: number;
}
interface RefCell {
  owner: SeatId | null;
  level: 0 | 1 | 2 | 3;
  mort: { principal: number; feePaid: boolean } | null;
  builtAt: number | null;
}
type RefInterrupt =
  | {
      kind: 'auction';
      cell: CellIndex;
      reason: 'declined' | 'timeout' | 'liquidation' | 'cardTrade';
      seller: SeatId | null;
      nominal: number;
      minBid: number;
      maxBid: number | null;
      high: { seat: SeatId; bid: number } | null;
      passed: SeatId[];
      eligible: SeatId[];
      mortgaged: boolean;
      /** Debtor of the liquidation below this auction, or null. */
      liq: SeatId | null;
    }
  | {
      kind: 'debt';
      debtor: SeatId;
      creditor: SeatId | null;
      amount: number;
      cause: 'rent' | 'tax' | 'card' | 'jailFine' | 'redeemFee' | 'globalPay';
      resume: ['post'] | ['move', number];
    }
  | {
      kind: 'liquidation';
      debtor: SeatId;
      creditor: SeatId | null;
      owed: number;
      queue: CellIndex[];
    };

export interface RefState {
  seq: number;
  status: MatchState['status'];
  seats: RefSeat[];
  cells: RefCell[];
  turn: { seat: SeatId; phase: string; rolls: number; pendingExtra: boolean; id: number } | null;
  stack: RefInterrupt[];
  trades: Record<
    string,
    {
      from: SeatId;
      to: SeatId;
      give: RefBundle;
      get: RefBundle;
      version: number;
      openedBeforeLimit: boolean;
    }
  >;
  tradeSeq: number;
  pairTrades: Record<string, number>;
  moves: Record<string, { from: SeatId; to: SeatId; round: number }>;
  globalEvent: { id: GlobalCardId; drawnBy: SeatId | null; expires: number } | null;
  round: number;
  globalTurn: number;
  lastRound: boolean;
  lastRoundEnds: number | null;
  roundStart: boolean;
  emergency: boolean;
  pendingSurrenders: SeatId[];
  deck: { draw: string[]; discard: string[] };
  mini: { draw: GlobalCardId[]; discard: GlobalCardId[] };
  globalsThisRound: GlobalCardId[];
  cardChoice: { seat: SeatId; card: string; disabled: (0 | 1)[] } | null;
  offers: Record<string, [RoleId, RoleId]> | null;
  picks: Record<string, RoleId>;
  eliminated: SeatId[];
  ranking: SeatId[] | null;
  endReason: 'time' | 'lastStanding' | 'noHumans' | null;
}

export interface GoldenHeader {
  format: string;
  id: string;
  configVersion: string;
  players: number;
  limitMin: number;
  tempo: string;
  mode: string;
}

/** A journal action as stored in the file: SYS_START names the config by version instead of carrying it. */
export type JournalAction =
  | Exclude<Action, { type: 'SYS_START' }>
  | (Omit<Extract<Action, { type: 'SYS_START' }>, 'config' | 'settings'> & {
      configVersion: string;
      settings: { matchLimitMin: number };
    });

export type GoldenEntry =
  | { seq: number; action: JournalAction; ok: true; state: RefState }
  | { seq: number; action: JournalAction; ok: false; error: string };

/** Room settings defaults (engine-draft §2); the golden journals store only the limit. */
export function roomSettings(matchLimitMin: number): RoomSettings {
  return {
    turnTimerSec: 30,
    reserveSec: 60,
    matchLimitMin,
    auctionSec: 10,
    rolePickSec: 10,
    tradeTtlSec: 30,
    tradeCooldownSec: 20,
    debtTimerSec: 45,
    matchClockStepCapSec: 12,
    firstAuctionSec: 10,
  };
}

/** Journal action -> engine action: SYS_START gets the config of its version and full room settings. */
export function toEngineAction(a: JournalAction): Action {
  if (a.type !== 'SYS_START') return a;
  if (a.configVersion !== 'core-v9') throw new Error(`unknown config version ${a.configVersion}`);
  const limit = a.settings.matchLimitMin;
  return {
    ...omit(a, ['configVersion', 'settings']),
    config: createRulesetConfig(limit, a.seatOrder.length),
    settings: roomSettings(limit),
  };
}

const bundle = (b: RefBundle): TradeBundle => ({ cash: b.cash, cells: b.cells, jailPass: b.pass });
const creditor = (seat: SeatId | null): Creditor =>
  seat === null ? { kind: 'bank' } : { kind: 'player', seat };
const deck = <T extends string>(d: { draw: T[]; discard: T[] }): DeckState => ({
  drawPile: d.draw,
  discard: d.discard,
});

function interrupt(x: RefInterrupt): Interrupt {
  switch (x.kind) {
    case 'auction':
      return {
        kind: 'auction',
        cell: x.cell,
        reason: x.reason,
        ...(x.seller === null ? {} : { seller: x.seller }),
        nominal: x.nominal,
        minBid: x.minBid,
        maxBid: x.maxBid,
        high: x.high,
        passed: x.passed,
        eligible: x.eligible,
        mortgaged: x.mortgaged,
        proceedsTo:
          x.reason === 'cardTrade' && x.seller !== null
            ? { kind: 'seller', seat: x.seller }
            : x.liq !== null
              ? { kind: 'liquidation', debtor: x.liq }
              : { kind: 'bank' },
      };
    case 'debt':
      return {
        kind: 'debt',
        debtor: x.debtor,
        creditor: creditor(x.creditor),
        amount: x.amount,
        cause: x.cause,
        resume:
          x.resume[0] === 'move' ? { kind: 'move', steps: x.resume[1] } : { kind: 'postRoll' },
      };
    case 'liquidation':
      return {
        kind: 'liquidation',
        debtor: x.debtor,
        creditor: creditor(x.creditor),
        owedRemaining: x.owed,
        queue: x.queue,
      };
  }
}

/**
 * The comparable part of a MatchState: every field the reference also has. Removed: config, settings,
 * seats[].playerRef, seats[].zapasLeftMs (room-owned), turn.lastRoll, trades[].createdSeq / ttlMs /
 * pausedWhileBlocked (room timers).
 */
export type Comparable = Omit<MatchState, 'config' | 'settings' | 'seats' | 'turn' | 'trades'> & {
  seats: Omit<SeatState, 'playerRef' | 'zapasLeftMs'>[];
  turn: Omit<TurnState, 'lastRoll'> | null;
  trades: Record<OfferId, Omit<TradeOffer, 'createdSeq' | 'ttlMs' | 'pausedWhileBlocked'>>;
};

/** Reference state -> the comparable MatchState. `config` resolves global modifiers of the active global event. */
export function fromReference(s: RefState, config: RulesetConfig): Comparable {
  const seats = s.seats.map((p, i) => ({
    seat: i as SeatId,
    role: p.role,
    cash: p.cash,
    position: p.pos,
    status: p.status,
    jail: p.jail === null ? null : { turnsServed: p.jail },
    jailPasses: p.passes,
    upgradeDiscountToken: p.token,
    fairDiscountThisTurn: p.fair,
    turnsTaken: p.turnsTaken,
    skipTurns: p.skip,
    doublesInTurn: p.doubles,
  }));
  const cells: CellState[] = s.cells.map((c, index) => ({
    index,
    owner: c.owner,
    level: c.level,
    mortgage: c.mort,
    builtAtGlobalTurn: c.builtAt,
  }));
  const trades: Comparable['trades'] = {};
  for (const [id, o] of Object.entries(s.trades)) {
    trades[Number(id)] = {
      id: Number(id),
      version: o.version,
      openedBeforeLimit: o.openedBeforeLimit,
      from: o.from,
      to: o.to,
      give: bundle(o.give),
      get: bundle(o.get),
    };
  }
  const ge = s.globalEvent;
  const geCard = ge === null ? undefined : config.deck.find((c) => c.id === ge.id);
  return {
    seq: s.seq,
    status: s.status,
    seats,
    cells,
    // The reference marks a pending card choice with phase 'cardChoice'; the engine keeps 'postRoll' and cardChoice.
    turn:
      s.turn === null
        ? null
        : {
            seat: s.turn.seat,
            phase: (s.turn.phase === 'cardChoice'
              ? 'postRoll'
              : s.turn.phase) as TurnState['phase'],
            rollsThisTurn: s.turn.rolls,
            pendingExtraRoll: s.turn.pendingExtra,
            turnId: s.turn.id,
          },
    interrupts: s.stack.map(interrupt),
    trades,
    globalEvent:
      ge === null
        ? null
        : {
            cardId: ge.id,
            mod:
              geCard?.effect.type === 'globalLasting'
                ? geCard.effect.mod
                : { kind: 'propertyRentMult', multBp: 10000 },
            drawnBy: ge.drawnBy,
            expiresAtEndOfRound: ge.expires,
          },
    round: s.round,
    lastRound: s.lastRound,
    lastRoundEnds: s.lastRoundEnds,
    roundStart: s.roundStart,
    emergency: s.emergency,
    pendingSurrenders: s.pendingSurrenders,
    deck: deck(s.deck),
    globalMiniDeck: deck(s.mini),
    globalsThisRound: s.globalsThisRound,
    cardChoice:
      s.cardChoice === null
        ? null
        : { seat: s.cardChoice.seat, cardId: s.cardChoice.card, disabled: s.cardChoice.disabled },
    rolePick: s.status === 'rolePick' ? { offers: s.offers ?? {}, picks: s.picks } : null,
    result:
      s.status === 'finished' && s.endReason !== null && s.ranking !== null
        ? { reason: s.endReason, ranking: s.ranking }
        : null,
    globalTurn: s.globalTurn,
    lastOfferId: s.tradeSeq,
    pairTrades: s.pairTrades,
    tradeMoves: Object.fromEntries(Object.entries(s.moves).map(([c, m]) => [Number(c), m])),
    eliminated: s.eliminated,
  };
}

function lastingMod(card: RulesetConfig['deck'][number] | undefined, id: string): GlobalModifier {
  if (card?.effect.type !== 'globalLasting')
    throw new Error(`global event ${id} is not a lasting card`);
  return card.effect.mod;
}

/** Seats that have not picked are absent on the reference side; drop null picks so both sides agree. */
function normalizeRolePick(r: MatchState['rolePick']): MatchState['rolePick'] {
  if (r === null) return null;
  return {
    offers: r.offers,
    picks: Object.fromEntries(
      Object.entries(r.picks).filter(([, v]) => v !== null && v !== undefined),
    ),
  };
}

/** The engine's state reduced to the same fields as `fromReference`. */
export function comparable(state: MatchState): Comparable {
  const trades: Comparable['trades'] = {};
  for (const o of Object.values(state.trades))
    trades[o.id] = omit(o, ['createdSeq', 'ttlMs', 'pausedWhileBlocked']);
  return {
    ...omit(state, ['config', 'settings', 'seats', 'turn', 'trades']),
    seats: state.seats.map((p) => omit(p, ['playerRef', 'zapasLeftMs'])),
    turn: state.turn === null ? null : omit(state.turn, ['lastRoll']),
    rolePick: normalizeRolePick(state.rolePick),
    trades,
  };
}

function omit<T extends object, K extends keyof T>(value: T, keys: readonly K[]): Omit<T, K> {
  const drop = new Set<PropertyKey>(keys);
  return Object.fromEntries(Object.entries(value).filter(([k]) => !drop.has(k))) as Omit<T, K>;
}

/** Minimal structural diff: paths where the two values differ, deepest first-found, at most `limit`. */
export function diffPaths(
  expected: unknown,
  actual: unknown,
  limit = 8,
  path = '$',
  out: string[] = [],
): string[] {
  if (out.length >= limit) return out;
  if (Object.is(expected, actual)) return out;
  const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
  if (isObj(expected) && isObj(actual) && Array.isArray(expected) === Array.isArray(actual)) {
    const keys = new Set([...Object.keys(expected), ...Object.keys(actual)]);
    for (const k of [...keys].sort()) diffPaths(expected[k], actual[k], limit, `${path}.${k}`, out);
    return out;
  }
  out.push(`${path}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  return out;
}
