/**
 * Domain events (engine-draft v9 §0 `Result.events`, §7; spec v9 D84). The reducer emits them in the order things
 * happen inside one action, for the journal, animations and the match log. Every payload is integer-only JSON.
 * Events never carry the deck order or a reshuffle; a drawn card is public once it is drawn. What a viewer may
 * see is decided by `projectEvents` (src/events.ts), the same way `project` reduces the state.
 *
 * Order: an action's events follow the rules as they run (a move, then what the landing costs). Bookkeeping with
 * no animation has no event of its own and is read from the state: lots returned to the bank at the end or on the
 * last bankruptcy, the jail pass returning to the deck or changing hands in a trade, a lasting global expiring, a
 * pending card discarded on FORFEIT, start objects of SYS_START.
 */
import type { CardId, CellIndex, Money, RoleId, SeatId } from './config.ts';
import type { AuctionInterrupt, DebtInterrupt, MatchResult, OfferId } from './state.ts';

/** Why money moved. Debt causes keep the names of `DebtInterrupt['cause']`. */
export type MoneyCause =
  | DebtInterrupt['cause']
  | 'passStart'
  | 'globalReceive'
  | 'purchase'
  | 'auction'
  | 'auctionBonus'
  | 'liquidation'
  | 'mortgageFee'
  | 'build'
  | 'sellUpgrade'
  | 'mortgage'
  | 'redeem'
  | 'trade'
  | 'bankruptcy';

type Ev<T extends string, P> = { readonly type: T; readonly payload: Readonly<P> };

export type DomainEvent =
  // ---- roles and match start ----
  /** Hidden: only `seat` sees its own offer. */
  | Ev<'ROLE_OFFERED', { seat: SeatId; roles: readonly [RoleId, RoleId] }>
  /** Hidden: only `seat` sees what it picked; the others learn the roles on ROLES_RESOLVED. */
  | Ev<'ROLE_PICKED', { seat: SeatId; role: RoleId }>
  | Ev<'ROLES_RESOLVED', { roles: readonly (RoleId | null)[] }>
  // ---- turns and rounds ----
  | Ev<'ROUND_STARTED', { round: number }>
  | Ev<'TURN_STARTED', { seat: SeatId; turnId: number }>
  | Ev<'TURN_SKIPPED', { seat: SeatId }>
  | Ev<'DICE_ROLLED', { seat: SeatId; dice: readonly [number, number] }>
  | Ev<'MOVED', { seat: SeatId; from: CellIndex; to: CellIndex; steps: number }>
  /** The token goes straight to «Затримка» (no MOVED: it is not a walk along the board). */
  | Ev<'JAILED', { seat: SeatId }>
  | Ev<'RELEASED', { seat: SeatId; how: 'double' | 'fine' | 'pay' | 'pass' }>
  // ---- money and property ----
  /** `null` = the bank. */
  | Ev<'MONEY', { from: SeatId | null; to: SeatId | null; amount: Money; cause: MoneyCause }>
  | Ev<'PROPERTY_BOUGHT', { seat: SeatId; cell: CellIndex; price: Money }>
  | Ev<'UPGRADE_BUILT', { seat: SeatId; cell: CellIndex; level: number }>
  | Ev<'UPGRADE_SOLD', { seat: SeatId; cell: CellIndex; level: number }>
  | Ev<'MORTGAGED', { seat: SeatId; cell: CellIndex }>
  | Ev<'REDEEMED', { seat: SeatId; cell: CellIndex }>
  // ---- auctions ----
  | Ev<
      'AUCTION_OPENED',
      {
        cell: CellIndex;
        reason: AuctionInterrupt['reason'];
        minBid: Money;
        maxBid: Money | null;
      }
    >
  | Ev<'BID_PLACED', { seat: SeatId; cell: CellIndex; amount: Money }>
  /** Hidden: the passing seat and the auctioneer see it (§7, like `auction.passed`). */
  | Ev<'AUCTION_PASSED', { seat: SeatId; cell: CellIndex }>
  /** `winner` null = no bids. */
  | Ev<'AUCTION_CLOSED', { cell: CellIndex; winner: SeatId | null; amount: Money }>
  // ---- cards ----
  | Ev<'CARD_DRAWN', { seat: SeatId; card: CardId }>
  /** `option` = the option taken on a choice card, null on a plain card. */
  | Ev<'CARD_RESOLVED', { seat: SeatId; card: CardId; option: 0 | 1 | null }>
  | Ev<'GLOBAL_DRAWN', { card: CardId }>
  // ---- debts, bankruptcy, surrender ----
  | Ev<
      'DEBT_OPENED',
      { debtor: SeatId; creditor: SeatId | null; amount: Money; cause: DebtInterrupt['cause'] }
    >
  | Ev<'DEBT_SETTLED', { debtor: SeatId }>
  | Ev<'LIQUIDATION_STARTED', { debtor: SeatId; creditor: SeatId | null }>
  | Ev<'BANKRUPT', { seat: SeatId; creditor: SeatId | null }>
  | Ev<'SURRENDERED', { seat: SeatId }>
  // ---- trades (hidden from seats that are not a side, except the accepted one) ----
  | Ev<'TRADE_OFFERED', { offerId: OfferId; from: SeatId; to: SeatId }>
  | Ev<'TRADE_COUNTERED', { offerId: OfferId; replaces: OfferId; from: SeatId; to: SeatId }>
  | Ev<'TRADE_REJECTED', { offerId: OfferId; from: SeatId; to: SeatId }>
  | Ev<'TRADE_CANCELLED', { offerId: OfferId; from: SeatId; to: SeatId }>
  | Ev<'TRADE_EXPIRED', { offerId: OfferId; from: SeatId; to: SeatId }>
  /** Closed as a side effect: a cell it names moved in another trade, or a side left the match. */
  | Ev<
      'TRADE_CLOSED',
      { offerId: OfferId; from: SeatId; to: SeatId; reason: 'conflict' | 'seatLeft' }
    >
  /** Public without the offer id: ids count all offers, and only the sides may see that count (§7). */
  | Ev<'TRADE_ACCEPTED', { from: SeatId; to: SeatId }>
  // ---- match clock and end ----
  | Ev<'LAST_ROUND', { endsAfterRound: number }>
  | Ev<'EMERGENCY_TIME', Record<string, never>>
  | Ev<'MATCH_ENDED', { reason: MatchResult['reason'] }>;

export type DomainEventType = DomainEvent['type'];
