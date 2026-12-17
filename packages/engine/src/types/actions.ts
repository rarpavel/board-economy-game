/**
 * Actions (engine-draft v9 §3). Every random result arrives in an action payload (§0, D108, D230, D259); the
 * engine has no RNG. The journal stores these actions; the golden format is the same (tools/README.md).
 *
 * Differences from the §3 listing, all needed by the §4 tables:
 * - ROLL is the glued action the room journals (§3 text): dice plus spare randomness. A client's bare "roll"
 *   request is a protocol message, not an engine action.
 * - SYS_START carries the initial deck and mini-deck order (the deal); later reshuffles come from spare.deckOrder
 *   and SYS_GLOBAL_DRAW.order.
 * - SYS_ROLE_RESOLVE carries `freeOrder`, the random order of free roles for the D104 fallback, next to
 *   `randomPicks` (D259).
 */
import type {
  CardId,
  CellIndex,
  GlobalCardId,
  Money,
  RoleId,
  RulesetConfig,
  SeatId,
} from './config.ts';
import type { OfferId, RoomSettings, TradeBundle } from './state.ts';

export type Die = 1 | 2 | 3 | 4 | 5 | 6;

/** D108, D230: spare randomness glued to ROLL, CARD_CHOOSE and SYS_TIMEOUT. */
export interface Spare {
  /** Exactly 3 dice for "Poputka" (#13). */
  readonly dice: readonly [Die, Die, Die];
  /** Order of all 20 card ids; the engine keeps those in the discard when the draw pile runs out. */
  readonly deckOrder: readonly CardId[];
}

export type TimeoutScope =
  'rolePick' | 'turnStep' | 'jailDecision' | 'awaitBuy' | 'debt' | 'cardChoice';

type PlayerPayload =
  | { readonly type: 'PICK_ROLE'; readonly role: RoleId }
  | { readonly type: 'ROLL'; readonly dice: readonly [Die, Die]; readonly spare: Spare }
  | { readonly type: 'JAIL_PAY' }
  | { readonly type: 'JAIL_USE_PASS' }
  | { readonly type: 'BUY' }
  | { readonly type: 'DECLINE_BUY' }
  /** Absolute amount (F-15). */
  | { readonly type: 'BID'; readonly amount: Money; readonly expectedHigh: Money | null }
  | { readonly type: 'AUCTION_PASS' }
  | { readonly type: 'BUILD'; readonly cell: CellIndex }
  /** D57: all or nothing. */
  | {
      readonly type: 'BUILD_BASKET';
      readonly cells: readonly CellIndex[];
      readonly clientActionId: string;
    }
  | { readonly type: 'SELL_UPGRADE'; readonly cell: CellIndex }
  | { readonly type: 'MORTGAGE'; readonly cell: CellIndex }
  | { readonly type: 'REDEEM'; readonly cell: CellIndex }
  | { readonly type: 'END_TURN' }
  | {
      readonly type: 'TRADE_OFFER';
      readonly to: SeatId;
      readonly give: TradeBundle;
      readonly get: TradeBundle;
    }
  | {
      readonly type: 'TRADE_COUNTER';
      readonly offerId: OfferId;
      readonly expectedVersion: number;
      readonly give: TradeBundle;
      readonly get: TradeBundle;
    }
  | { readonly type: 'TRADE_CANCEL'; readonly offerId: OfferId }
  | { readonly type: 'TRADE_ACCEPT'; readonly offerId: OfferId; readonly expectedVersion: number }
  | { readonly type: 'TRADE_REJECT'; readonly offerId: OfferId }
  /**
   * Paying a jail-fine debt resumes the move (spec §6), which can land on an event cell: the room glues spare
   * randomness for the draw and card #13, like ROLL (D108, D230).
   */
  | { readonly type: 'DEBT_PAY'; readonly spare?: Spare }
  | { readonly type: 'DECLARE_BANKRUPTCY' }
  /** "Zdatysia" (D42, D59, D225, D255). */
  | { readonly type: 'FORFEIT' }
  /** D52; `cell` for #7; spare for #2 "one more card" (D141). */
  | {
      readonly type: 'CARD_CHOOSE';
      readonly option: 0 | 1;
      readonly cell?: CellIndex;
      readonly spare: Spare;
    };

type SystemPayload =
  | {
      readonly type: 'SYS_START';
      readonly config: RulesetConfig;
      readonly settings: RoomSettings;
      /** playerRef per seat, in turn order; 2–5. */
      readonly seatOrder: readonly string[];
      /** 20 card ids, top first. */
      readonly deckOrder: readonly CardId[];
      /** G1–G6, top first. */
      readonly globalMiniOrder: readonly GlobalCardId[];
      /** 5 players: one property per seat from 5 different groups (К4, D53). */
      readonly startObjects?: Readonly<Partial<Record<SeatId, CellIndex>>>;
    }
  | {
      readonly type: 'SYS_ROLE_OFFERS';
      readonly offers: Readonly<Partial<Record<SeatId, readonly [RoleId, RoleId]>>>;
    }
  | {
      readonly type: 'SYS_ROLE_RESOLVE';
      /** D259: role of each seat that did not pick (one of its two offers). */
      readonly randomPicks: Readonly<Partial<Record<SeatId, RoleId>>>;
      /** D104: random order of roles for "a random free role". */
      readonly freeOrder: readonly RoleId[];
    }
  /** D259: the engine takes the card from the mini-deck state; `order` permutes the discard when needed. */
  | { readonly type: 'SYS_GLOBAL_DRAW'; readonly order?: readonly GlobalCardId[] }
  /** Listed in §3; dice and reshuffles are glued into ROLL/CARD_CHOOSE/SYS_TIMEOUT, so journals never contain it. */
  | {
      readonly type: 'SYS_SHUFFLE';
      readonly pile: 'deck' | 'globalMini';
      readonly order: readonly CardId[];
    }
  /** Listed in §3; the room glues dice into ROLL, so journals never contain it. */
  | { readonly type: 'SYS_DICE'; readonly d1: Die; readonly d2: Die }
  /** D259: dice and spare when the default is ROLL (turnStep, jailDecision). */
  | {
      readonly type: 'SYS_TIMEOUT';
      readonly scope: TimeoutScope;
      readonly turnId: number;
      readonly dice?: readonly [Die, Die];
      readonly spare?: Spare;
    }
  | { readonly type: 'SYS_AUCTION_CLOSE' }
  | { readonly type: 'SYS_TRADE_EXPIRE'; readonly offerId: OfferId }
  | { readonly type: 'SYS_TIME_LIMIT_REACHED' }
  /** D157. */
  | { readonly type: 'SYS_NO_HUMANS' }
  /** D220, D261: emergency = true, zapasLeftMs of all = 0. */
  | { readonly type: 'SYS_EMERGENCY_TIME' };

export type PlayerAction = { readonly seq: number; readonly by: SeatId } & PlayerPayload;
export type SystemAction = { readonly seq: number; readonly by: 'system' } & SystemPayload;
export type Action = PlayerAction | SystemAction;
export type ActionType = Action['type'];

export const PLAYER_ACTION_TYPES = [
  'PICK_ROLE',
  'ROLL',
  'JAIL_PAY',
  'JAIL_USE_PASS',
  'BUY',
  'DECLINE_BUY',
  'BID',
  'AUCTION_PASS',
  'BUILD',
  'BUILD_BASKET',
  'SELL_UPGRADE',
  'MORTGAGE',
  'REDEEM',
  'END_TURN',
  'TRADE_OFFER',
  'TRADE_COUNTER',
  'TRADE_CANCEL',
  'TRADE_ACCEPT',
  'TRADE_REJECT',
  'DEBT_PAY',
  'DECLARE_BANKRUPTCY',
  'FORFEIT',
  'CARD_CHOOSE',
] as const satisfies readonly PlayerAction['type'][];

export const SYSTEM_ACTION_TYPES = [
  'SYS_START',
  'SYS_ROLE_OFFERS',
  'SYS_ROLE_RESOLVE',
  'SYS_GLOBAL_DRAW',
  'SYS_SHUFFLE',
  'SYS_DICE',
  'SYS_TIMEOUT',
  'SYS_AUCTION_CLOSE',
  'SYS_TRADE_EXPIRE',
  'SYS_TIME_LIMIT_REACHED',
  'SYS_NO_HUMANS',
  'SYS_EMERGENCY_TIME',
] as const satisfies readonly SystemAction['type'][];
