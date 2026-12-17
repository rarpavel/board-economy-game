/**
 * Match state types (engine-draft v9 §2, §2.1–2.4). "Server" fields are hidden from clients by the projection
 * (§7, AGENTS.md); the engine itself sees everything.
 */
import type {
  CardId,
  CellIndex,
  GlobalCardId,
  GlobalModifier,
  Money,
  RoleId,
  RulesetConfig,
  SeatId,
} from './config.ts';

/** Offer ids are assigned by the engine in creation order, from 1. */
export type OfferId = number;

export interface RoomSettings {
  /** 30. */
  readonly turnTimerSec: number;
  /** 60. */
  readonly reserveSec: number;
  /** 40; bounds 15–90, short mode 20, "Navchalnyi temp" 20 (D51, Р4-К3). */
  readonly matchLimitMin: number;
  readonly auctionSec: number;
  readonly rolePickSec: number;
  readonly tradeTtlSec: number;
  readonly tradeCooldownSec: number;
  readonly debtTimerSec: number;
  /** 12 (К8, D45); the room counts it. */
  readonly matchClockStepCapSec: number;
  readonly firstAuctionSec: number;
}

export interface SeatState {
  readonly seat: SeatId;
  /** Account or bot id; the room swaps controllers, the engine does not know. */
  readonly playerRef: string;
  readonly role: RoleId | null;
  readonly cash: Money;
  readonly position: CellIndex;
  /** D255: 'surrendered' is fixed at FORFEIT; not active for bids, trades, D56, D228, G3/G6. */
  readonly status: 'active' | 'surrendered' | 'bankrupt';
  /** null = not held. */
  readonly jail: { readonly turnsServed: 0 | 1 | 2 } | null;
  readonly jailPasses: 0 | 1;
  /** Card #8 "Susidska toloka". */
  readonly upgradeDiscountToken: 0 | 1;
  /** Standing on "Yarmarok"; burns at END_TURN (Р4-К8). */
  readonly fairDiscountThisTurn: boolean;
  /** D56. */
  readonly turnsTaken: number;
  /** D197: cards #12 and #5; two skips add up. */
  readonly skipTurns: number;
  readonly doublesInTurn: 0 | 1 | 2;
  /** D261: "Zapas" = reserve + bank, one pool. The room spends it; the engine only stores it for snapshots. */
  readonly zapasLeftMs: number;
}

export interface MortgageState {
  /** Amount actually received under the mortgage (F-19). */
  readonly principal: Money;
  /** D103: the receiver already paid the 10% fee (also the financier). */
  readonly feePaid: boolean;
}

export interface CellState {
  readonly index: CellIndex;
  readonly owner: SeatId | null;
  /** Property only. */
  readonly level: 0 | 1 | 2 | 3;
  readonly mortgage: MortgageState | null;
  /** D56, D112: next level when globalTurn − builtAtGlobalTurn ≥ active seats. */
  readonly builtAtGlobalTurn: number | null;
}

export interface ActiveGlobal {
  readonly cardId: GlobalCardId;
  readonly mod: GlobalModifier;
  /** D109: null for the mini-deck every 6 rounds. */
  readonly drawnBy: SeatId | null;
  /** Until the end of the round after the draw (D8). */
  readonly expiresAtEndOfRound: number;
}

export interface DeckState {
  readonly drawPile: readonly CardId[];
  /** Jail passes in hand are in neither array (edge #24). */
  readonly discard: readonly CardId[];
}

// ---- §2.1 Turn ----

export type TurnPhase = 'preRoll' | 'awaitBuy' | 'postRoll' | 'ended';

export interface TurnState {
  readonly seat: SeatId;
  readonly phase: TurnPhase;
  readonly rollsThisTurn: number;
  readonly lastRoll: readonly [number, number] | null;
  /** A double was rolled and the turn was not interrupted. */
  readonly pendingExtraRoll: boolean;
  /** Monotonic; room deadlines bind to it; equals globalTurn (D56). */
  readonly turnId: number;
}

// ---- §2.2 Interrupts (stack, top = last) ----

export type Creditor =
  { readonly kind: 'bank' } | { readonly kind: 'player'; readonly seat: SeatId };

export interface AuctionInterrupt {
  readonly kind: 'auction';
  readonly cell: CellIndex;
  readonly reason: 'declined' | 'timeout' | 'liquidation' | 'cardTrade';
  /** cardTrade only; the seller does not bid. */
  readonly seller?: SeatId;
  readonly nominal: Money;
  readonly minBid: Money;
  /** D198: cardTrade = floor(1.49 × nominal), otherwise null. */
  readonly maxBid: Money | null;
  readonly high: { readonly seat: SeatId; readonly bid: Money } | null;
  /** Server field; the auctioneer sees it. */
  readonly passed: readonly SeatId[];
  readonly eligible: readonly SeatId[];
  readonly mortgaged: boolean;
  readonly proceedsTo:
    | { readonly kind: 'bank' }
    | { readonly kind: 'liquidation'; readonly debtor: SeatId }
    | { readonly kind: 'seller'; readonly seat: SeatId };
}

/** What to do after the debt is paid. */
export type ResumeToken =
  { readonly kind: 'postRoll' } | { readonly kind: 'move'; readonly steps: number };

export interface DebtInterrupt {
  readonly kind: 'debt';
  readonly debtor: SeatId;
  readonly creditor: Creditor;
  readonly amount: Money;
  readonly cause: 'rent' | 'tax' | 'card' | 'jailFine' | 'redeemFee' | 'globalPay';
  readonly resume: ResumeToken;
}

export interface LiquidationInterrupt {
  readonly kind: 'liquidation';
  readonly debtor: SeatId;
  readonly creditor: Creditor;
  readonly owedRemaining: Money;
  /** Lots go to auction in cell index order (F-38). */
  readonly queue: readonly CellIndex[];
}

export type Interrupt = AuctionInterrupt | DebtInterrupt | LiquidationInterrupt;

// ---- §2.3 Trades ----

export interface TradeBundle {
  readonly cash: Money;
  /** At most one cell per side (Р5-К2); no upgrades in its group. */
  readonly cells: readonly CellIndex[];
  readonly jailPass: 0 | 1;
}

export interface TradeOffer {
  readonly id: OfferId;
  /** D43, D261: bumped by the action that changed an item. */
  readonly version: number;
  /** D229, D261. */
  readonly openedBeforeLimit: boolean;
  readonly from: SeatId;
  readonly to: SeatId;
  readonly give: TradeBundle;
  readonly get: TradeBundle;
  readonly createdSeq: number;
  /** 30 000, or 60 000 for the negotiator. The room runs the timer. */
  readonly ttlMs: number;
  readonly pausedWhileBlocked: boolean;
}

/** Last transfer of a cell by trade, for the reverse lock of 3 rounds (К2, D238). Not listed in §2; needed by §4.6. */
export interface TradeMove {
  readonly from: SeatId;
  readonly to: SeatId;
  readonly round: number;
}

// ---- §2.4 Role pick ----

export interface RolePickState {
  /** Server field: each seat sees its own. */
  readonly offers: Readonly<Partial<Record<SeatId, readonly [RoleId, RoleId]>>>;
  /** Server field until SYS_ROLE_RESOLVE. */
  readonly picks: Readonly<Partial<Record<SeatId, RoleId | null>>>;
}

export interface MatchResult {
  readonly reason: 'time' | 'lastStanding' | 'noHumans';
  /** Best first: capital desc, cash desc, seat index desc (edge #20); eliminated seats after, later = higher (D238). */
  readonly ranking: readonly SeatId[];
}

export interface CardChoiceState {
  readonly seat: SeatId;
  readonly cardId: CardId;
  /** D258: computed when the card is drawn and kept. */
  readonly disabled: readonly (0 | 1)[];
}

export interface MatchState {
  /** seq of the last applied action. */
  readonly seq: number;
  readonly config: RulesetConfig;
  readonly settings: RoomSettings;
  readonly status: 'rolePick' | 'playing' | 'finished';
  /** Turn order; index = seat. */
  readonly seats: readonly SeatState[];
  /** 32 cells. */
  readonly cells: readonly CellState[];
  readonly turn: TurnState | null;
  /** Stack, top is last: AUCTION, DEBT, LIQUIDATION. */
  readonly interrupts: readonly Interrupt[];
  /** Server field: each seat sees only its own (R6). */
  readonly trades: Readonly<Record<OfferId, TradeOffer>>;
  readonly globalEvent: ActiveGlobal | null;
  /** From 1; ++ when the turn passes from the last seat to the first. */
  readonly round: number;
  readonly lastRound: boolean;
  /** D193: round after which the match ends; null before the limit. */
  readonly lastRoundEnds: number | null;
  /** D233: mini-deck reveal before the first turn of a round. */
  readonly roundStart: boolean;
  /** D261: set by SYS_EMERGENCY_TIME, survives a server restore. */
  readonly emergency: boolean;
  /** D225: deferred surrenders; their lots go to auction when the interrupt stack is empty. */
  readonly pendingSurrenders: readonly SeatId[];
  /** Server field. */
  readonly deck: DeckState;
  /** Server field (Р4-К8, D160, D195). */
  readonly globalMiniDeck: DeckState;
  /** D145: globals already triggered this round (D110). */
  readonly globalsThisRound: readonly GlobalCardId[];
  readonly cardChoice: CardChoiceState | null;
  readonly rolePick: RolePickState | null;
  readonly result: MatchResult | null;
  // Fields below are not listed in §2 but are required by the transition tables (§4).
  /** Turns started since the match began, skipped turns included (D56, D112); next turnId. */
  readonly globalTurn: number;
  /** Last id given to an offer. */
  readonly lastOfferId: OfferId;
  /** Completed trades per seat pair "min-max" (D58). */
  readonly pairTrades: Readonly<Record<string, number>>;
  /** Last trade transfer per cell (reverse lock, §4.6). */
  readonly tradeMoves: Readonly<Partial<Record<CellIndex, TradeMove>>>;
  /** Seats in the order they left the match (D238 ranking, D255). */
  readonly eliminated: readonly SeatId[];
}
