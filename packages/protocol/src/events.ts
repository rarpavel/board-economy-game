/**
 * Typed domain events after the viewer projection (#151; engine-draft v9 §0, §7; spec v9 D84). Mirrors the engine
 * `DomainEvent` union (drift test in events.test.ts). The `events` wire message keeps the generic `WireEvent`, so a
 * client built before a new event kind still reads the message and skips the kind it does not know. Payloads are
 * strict: adding or changing a field of an existing kind bumps PROTOCOL_VERSION.
 *
 * Server duties (room, not wired yet): send only `projectEvents(...)` output, check each event with
 * `ProjectedEvent`, and split an action's events into several `events` messages with the same `seq` when they pass
 * MAX_EVENTS_PER_MESSAGE (a late bankruptcy sells every upgrade level: two events per level).
 */
import { z } from 'zod';
import { Amount, CardId, CellIndex, NonNegInt, OfferId, RoleId, SeatId } from './primitives.ts';

const Ev = <T extends string, P extends z.ZodRawShape>(type: T, payload: P) =>
  z.strictObject({ type: z.literal(type), payload: z.strictObject(payload) });

const Who = SeatId.nullable();
const DebtCause = z.enum(['rent', 'tax', 'card', 'jailFine', 'redeemFee', 'globalPay']);
const MoneyCause = z.enum([
  ...DebtCause.options,
  'passStart',
  'globalReceive',
  'purchase',
  'auction',
  'auctionBonus',
  'liquidation',
  'mortgageFee',
  'build',
  'sellUpgrade',
  'mortgage',
  'redeem',
  'trade',
  'bankruptcy',
]);
const Trade = { offerId: OfferId, from: SeatId, to: SeatId };

export const ProjectedEvent = z.discriminatedUnion('type', [
  Ev('ROLE_OFFERED', { seat: SeatId, roles: z.tuple([RoleId, RoleId]) }),
  Ev('ROLE_PICKED', { seat: SeatId, role: RoleId }),
  Ev('ROLES_RESOLVED', { roles: z.array(RoleId.nullable()).max(5) }),
  Ev('ROUND_STARTED', { round: NonNegInt }),
  Ev('TURN_STARTED', { seat: SeatId, turnId: NonNegInt }),
  Ev('TURN_SKIPPED', { seat: SeatId }),
  Ev('DICE_ROLLED', {
    seat: SeatId,
    dice: z.tuple([z.int().min(1).max(6), z.int().min(1).max(6)]),
  }),
  Ev('MOVED', { seat: SeatId, from: CellIndex, to: CellIndex, steps: NonNegInt }),
  Ev('JAILED', { seat: SeatId }),
  Ev('RELEASED', { seat: SeatId, how: z.enum(['double', 'fine', 'pay', 'pass']) }),
  Ev('MONEY', { from: Who, to: Who, amount: Amount, cause: MoneyCause }),
  Ev('PROPERTY_BOUGHT', { seat: SeatId, cell: CellIndex, price: Amount }),
  Ev('UPGRADE_BUILT', { seat: SeatId, cell: CellIndex, level: z.int().min(0).max(3) }),
  Ev('UPGRADE_SOLD', { seat: SeatId, cell: CellIndex, level: z.int().min(0).max(3) }),
  Ev('MORTGAGED', { seat: SeatId, cell: CellIndex }),
  Ev('REDEEMED', { seat: SeatId, cell: CellIndex }),
  Ev('AUCTION_OPENED', {
    cell: CellIndex,
    reason: z.enum(['declined', 'timeout', 'liquidation', 'cardTrade']),
    minBid: Amount,
    maxBid: Amount.nullable(),
  }),
  Ev('BID_PLACED', { seat: SeatId, cell: CellIndex, amount: Amount }),
  Ev('AUCTION_PASSED', { seat: SeatId, cell: CellIndex }),
  Ev('AUCTION_CLOSED', { cell: CellIndex, winner: Who, amount: Amount }),
  Ev('CARD_DRAWN', { seat: SeatId, card: CardId }),
  Ev('CARD_RESOLVED', { seat: SeatId, card: CardId, option: z.literal([0, 1]).nullable() }),
  Ev('GLOBAL_DRAWN', { card: CardId }),
  Ev('DEBT_OPENED', { debtor: SeatId, creditor: Who, amount: Amount, cause: DebtCause }),
  Ev('DEBT_SETTLED', { debtor: SeatId }),
  Ev('LIQUIDATION_STARTED', { debtor: SeatId, creditor: Who }),
  Ev('BANKRUPT', { seat: SeatId, creditor: Who }),
  Ev('SURRENDERED', { seat: SeatId }),
  Ev('TRADE_OFFERED', Trade),
  Ev('TRADE_COUNTERED', { ...Trade, replaces: OfferId }),
  Ev('TRADE_REJECTED', Trade),
  Ev('TRADE_CANCELLED', Trade),
  Ev('TRADE_EXPIRED', Trade),
  Ev('TRADE_CLOSED', { ...Trade, reason: z.enum(['conflict', 'seatLeft']) }),
  Ev('TRADE_ACCEPTED', { from: SeatId, to: SeatId }),
  Ev('LAST_ROUND', { endsAfterRound: NonNegInt }),
  Ev('EMERGENCY_TIME', {}),
  Ev('MATCH_ENDED', { reason: z.enum(['time', 'lastStanding', 'noHumans']) }),
]);
export type ProjectedEvent = z.infer<typeof ProjectedEvent>;
