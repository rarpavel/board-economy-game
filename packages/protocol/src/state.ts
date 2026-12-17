/**
 * Projected match state on the wire: what one viewer (a seat or a spectator) may see (engine-draft v9 §7, D84).
 *
 * The shape follows engine `MatchState` with these differences:
 * - `config` is not repeated in every state; it goes once in `welcome`.
 * - `deck` and `globalMiniDeck` carry pile sizes only, never card order.
 * - `auction.passed` is optional: only the auctioneer gets it.
 * - `lastOfferId` is dropped: it would tell everyone how many offers others opened (§7, ADR 0003 §5).
 * - `trades` holds only offers where the viewer is `from` or `to`; `rolePick` holds only the viewer's own offers
 *   and pick. Those keep the engine shape; filtering them is the projection's job (#31), not the schema's.
 * - `interrupts` keeps the stack shape; whether entries below the top are shown is also decided in #31.
 */
import { z } from 'zod';
import { GlobalModifier, RoomSettings } from './config.ts';
import {
  AsciiId,
  BOARD_SIZE,
  CardId,
  CellIndex,
  CellList,
  DECK_SIZE,
  GlobalCardId,
  Int,
  Money,
  NonNegInt,
  OfferId,
  RoleId,
  SeatId,
  TradeCells,
} from './primitives.ts';

const MAX_SEATS = 5;
/** Own outgoing (debtor: 2) plus incoming from 4 rivals (2 each) is 10; 16 leaves room for config changes. */
export const MAX_VISIBLE_TRADES = 16;
/** Stack of AUCTION, DEBT, LIQUIDATION (§2.2): at most liquidation → its lot auction, plus headroom. */
export const MAX_INTERRUPTS = 4;

/** The engine types `lastRoll` as numbers; the wire still checks 1..6. */
const DieValue = z.int().min(1).max(6);

const SeatList = z.array(SeatId).max(MAX_SEATS);

const SeatState = z.strictObject({
  seat: SeatId,
  playerRef: AsciiId,
  role: RoleId.nullable(),
  cash: Money,
  position: CellIndex,
  status: z.enum(['active', 'surrendered', 'bankrupt']),
  jail: z.strictObject({ turnsServed: z.literal([0, 1, 2]) }).nullable(),
  jailPasses: z.literal([0, 1]),
  upgradeDiscountToken: z.literal([0, 1]),
  fairDiscountThisTurn: z.boolean(),
  turnsTaken: NonNegInt,
  skipTurns: NonNegInt,
  doublesInTurn: z.literal([0, 1, 2]),
  zapasLeftMs: NonNegInt,
});

const CellState = z.strictObject({
  index: CellIndex,
  owner: SeatId.nullable(),
  level: z.literal([0, 1, 2, 3]),
  mortgage: z.strictObject({ principal: Money, feePaid: z.boolean() }).nullable(),
  builtAtGlobalTurn: NonNegInt.nullable(),
});

const ActiveGlobal = z.strictObject({
  cardId: GlobalCardId,
  mod: GlobalModifier,
  drawnBy: SeatId.nullable(),
  expiresAtEndOfRound: NonNegInt,
});

const TurnState = z.strictObject({
  seat: SeatId,
  phase: z.enum(['preRoll', 'awaitBuy', 'postRoll', 'ended']),
  rollsThisTurn: NonNegInt,
  lastRoll: z.tuple([DieValue, DieValue]).nullable(),
  pendingExtraRoll: z.boolean(),
  turnId: NonNegInt,
});

const Creditor = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('bank') }),
  z.strictObject({ kind: z.literal('player'), seat: SeatId }),
]);

const AuctionInterrupt = z.strictObject({
  kind: z.literal('auction'),
  cell: CellIndex,
  reason: z.enum(['declined', 'timeout', 'liquidation', 'cardTrade']),
  seller: SeatId.optional(),
  nominal: Money,
  minBid: Money,
  maxBid: Money.nullable(),
  high: z.strictObject({ seat: SeatId, bid: Money }).nullable(),
  /** Auctioneer only (§7). */
  passed: SeatList.optional(),
  eligible: SeatList,
  mortgaged: z.boolean(),
  proceedsTo: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('bank') }),
    z.strictObject({ kind: z.literal('liquidation'), debtor: SeatId }),
    z.strictObject({ kind: z.literal('seller'), seat: SeatId }),
  ]),
});

const DebtInterrupt = z.strictObject({
  kind: z.literal('debt'),
  debtor: SeatId,
  creditor: Creditor,
  amount: Money,
  cause: z.enum(['rent', 'tax', 'card', 'jailFine', 'redeemFee', 'globalPay']),
  resume: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('postRoll') }),
    z.strictObject({ kind: z.literal('move'), steps: Int }),
  ]),
});

const LiquidationInterrupt = z.strictObject({
  kind: z.literal('liquidation'),
  debtor: SeatId,
  creditor: Creditor,
  owedRemaining: Money,
  queue: CellList,
});

const Interrupt = z.discriminatedUnion('kind', [
  AuctionInterrupt,
  DebtInterrupt,
  LiquidationInterrupt,
]);

const StateTradeBundle = z.strictObject({
  cash: Money,
  cells: TradeCells,
  jailPass: z.literal([0, 1]),
});

const TradeOffer = z.strictObject({
  id: OfferId,
  version: NonNegInt,
  openedBeforeLimit: z.boolean(),
  from: SeatId,
  to: SeatId,
  give: StateTradeBundle,
  get: StateTradeBundle,
  createdSeq: NonNegInt,
  ttlMs: NonNegInt,
  pausedWhileBlocked: z.boolean(),
});

/** Pile sizes only (§7: nobody sees deck order). */
const PileSizes = z.strictObject({
  drawPile: z.int().min(0).max(DECK_SIZE),
  discard: z.int().min(0).max(DECK_SIZE),
});

const maxKeys =
  (n: number) =>
  (record: object): boolean =>
    Object.keys(record).length <= n;

export const ProjectedState = z.strictObject({
  seq: NonNegInt,
  settings: RoomSettings,
  status: z.enum(['rolePick', 'playing', 'finished']),
  seats: z.array(SeatState).min(2).max(MAX_SEATS),
  cells: z.array(CellState).length(BOARD_SIZE),
  turn: TurnState.nullable(),
  interrupts: z.array(Interrupt).max(MAX_INTERRUPTS),
  trades: z.record(OfferId, TradeOffer).refine(maxKeys(MAX_VISIBLE_TRADES), 'too many trades'),
  globalEvent: ActiveGlobal.nullable(),
  round: NonNegInt,
  lastRound: z.boolean(),
  lastRoundEnds: NonNegInt.nullable(),
  roundStart: z.boolean(),
  emergency: z.boolean(),
  pendingSurrenders: SeatList,
  deck: PileSizes,
  globalMiniDeck: PileSizes,
  globalsThisRound: z.array(GlobalCardId).max(GlobalCardId.options.length),
  cardChoice: z
    .strictObject({
      seat: SeatId,
      cardId: CardId,
      disabled: z.array(z.literal([0, 1])).max(2),
    })
    .nullable(),
  rolePick: z
    .strictObject({
      offers: z.partialRecord(SeatId, z.tuple([RoleId, RoleId])),
      picks: z.partialRecord(SeatId, RoleId.nullable()),
    })
    .nullable(),
  result: z
    .strictObject({
      reason: z.enum(['time', 'lastStanding', 'noHumans']),
      ranking: SeatList,
    })
    .nullable(),
  globalTurn: NonNegInt,
  /** Key "min-max" of a seat pair (D58). */
  pairTrades: z.record(z.string().regex(/^[0-4]-[0-4]$/), NonNegInt),
  tradeMoves: z.partialRecord(
    CellIndex,
    z.strictObject({ from: SeatId, to: SeatId, round: NonNegInt }),
  ),
  eliminated: SeatList,
});
export type ProjectedState = z.infer<typeof ProjectedState>;
