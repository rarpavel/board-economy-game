/**
 * Client → room messages (ADR 0003 §1–2, spec §16 D18, D57, D83).
 *
 * A client sends player intents only. The room fills in what the client must not choose: `seq` and `by` (from
 * the seat of the socket), dice and spare randomness for ROLL and CARD_CHOOSE (D108, D230), and the
 * BUILD_BASKET `clientActionId` (copied from the envelope). `SYS_*` actions are not in the union, so a client
 * can never send one. Every object is strict: unknown keys reject the message.
 */
import { z } from 'zod';
import {
  Amount,
  CellIndex,
  CellList,
  ClientActionId,
  MatchId,
  NonNegInt,
  OfferId,
  RoleId,
  SeatId,
  TradeCells,
} from './primitives.ts';

export const TradeBundle = z.strictObject({
  cash: Amount,
  cells: TradeCells,
  jailPass: z.literal([0, 1]),
});

export const ClientIntent = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('PICK_ROLE'), role: RoleId }),
  z.strictObject({ type: z.literal('ROLL') }),
  z.strictObject({ type: z.literal('JAIL_PAY') }),
  z.strictObject({ type: z.literal('JAIL_USE_PASS') }),
  z.strictObject({ type: z.literal('BUY') }),
  z.strictObject({ type: z.literal('DECLINE_BUY') }),
  z.strictObject({ type: z.literal('BID'), amount: Amount, expectedHigh: Amount.nullable() }),
  z.strictObject({ type: z.literal('AUCTION_PASS') }),
  z.strictObject({ type: z.literal('BUILD'), cell: CellIndex }),
  z.strictObject({ type: z.literal('BUILD_BASKET'), cells: CellList.min(1) }),
  z.strictObject({ type: z.literal('SELL_UPGRADE'), cell: CellIndex }),
  z.strictObject({ type: z.literal('MORTGAGE'), cell: CellIndex }),
  z.strictObject({ type: z.literal('REDEEM'), cell: CellIndex }),
  z.strictObject({ type: z.literal('END_TURN') }),
  z.strictObject({
    type: z.literal('TRADE_OFFER'),
    to: SeatId,
    give: TradeBundle,
    get: TradeBundle,
  }),
  z.strictObject({
    type: z.literal('TRADE_COUNTER'),
    offerId: OfferId,
    expectedVersion: NonNegInt,
    give: TradeBundle,
    get: TradeBundle,
  }),
  z.strictObject({ type: z.literal('TRADE_CANCEL'), offerId: OfferId }),
  z.strictObject({ type: z.literal('TRADE_ACCEPT'), offerId: OfferId, expectedVersion: NonNegInt }),
  z.strictObject({ type: z.literal('TRADE_REJECT'), offerId: OfferId }),
  z.strictObject({ type: z.literal('DEBT_PAY') }),
  z.strictObject({ type: z.literal('DECLARE_BANKRUPTCY') }),
  z.strictObject({ type: z.literal('FORFEIT') }),
  z.strictObject({
    type: z.literal('CARD_CHOOSE'),
    option: z.literal([0, 1]),
    cell: CellIndex.optional(),
  }),
]);
export type ClientIntent = z.infer<typeof ClientIntent>;

/** Colyseus message type of the action envelope. */
export const ACTION_MESSAGE = 'action';

/** ADR 0003 §2: the room dedups by `clientActionId` per seat. */
export const ActionEnvelope = z.strictObject({
  clientActionId: ClientActionId,
  seatId: SeatId,
  action: ClientIntent,
});
export type ActionEnvelope = z.infer<typeof ActionEnvelope>;

/** Colyseus message type of seat commands (#67, #68). */
export const SEAT_MESSAGE = 'seat';

/**
 * A member's word about its own seat, not a game action (#67, #68):
 * - `imBack` = «Я тут», the substitute hands the seat back at once (spec 67 rule 4);
 * - `presence` = the tab went to the background or came back (`visibilitychange`); in a match without other people
 *   the background pauses it (spec 68 rule 3, Р6-К4, D194); rooms with other people ignore it;
 * - `continue` = the answer to «Продовжити?» in «Без таймерів» (spec 68 rule 2): the idle count starts again and a
 *   match paused for inactivity goes on.
 */
export const SeatCommand = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('imBack') }),
  z.strictObject({ type: z.literal('presence'), state: z.enum(['background', 'foreground']) }),
  z.strictObject({ type: z.literal('continue') }),
]);
export type SeatCommand = z.infer<typeof SeatCommand>;

/**
 * Join options (`joinById(matchId, options)`, ADR 0006). The room refuses a `protocolVersion` other than
 * `PROTOCOL_VERSION`, and the client asks to update between matches (ADR 0003 §6, D164).
 */
export const JoinOptions = z.strictObject({
  /** Compared with `PROTOCOL_VERSION` by the room, so a mismatch is told apart from a malformed message. */
  protocolVersion: z.int().min(1),
  matchId: MatchId,
  /** Our seat token for rejoin (ADR 0006 §2); absent on the first join. */
  seatToken: z
    .string()
    .regex(/^[\x21-\x7e]+$/)
    .max(128)
    .optional(),
});
export type JoinOptions = z.infer<typeof JoinOptions>;
