/**
 * Ledger of 16 concepts and the `hint` message (#96 decisions 1–4; spec §13 D16, D61–D63, D117, D154, D245;
 * texts-v1 §3). The room decides when a hint is due and sends it to that seat only; the client renders the text
 * `hint.Lxx` of texts-v1 with these params. L01, L02 and L09 belong on their decision card (D61): the client shows
 * the text on the card instead of a line, and the room adds no hint budget for them.
 */
import { z } from 'zod';
import { Amount, CellIndex, SeatId } from './primitives.ts';

export const LEDGER_CONCEPTS = [
  'L01',
  'L02',
  'L03',
  'L04',
  'L05',
  'L06',
  'L07',
  'L08',
  'L09',
  'L10',
  'L11',
  'L12',
  'L13',
  'L14',
  'L15',
  'L16',
] as const;
export const LedgerConcept = z.enum(LEDGER_CONCEPTS);
export type LedgerConcept = z.infer<typeof LedgerConcept>;

/** Shown on the decision card itself (D61), not as a line after the action. */
export const ON_CARD_CONCEPTS: readonly LedgerConcept[] = ['L01', 'L02', 'L09'];

/** The D154 hint budget added to that seat's next decision timer, ms. */
export const HINT_BUDGET_MS = 5_000;

/**
 * L04 «Запропонувати» (D245): a filled trade draft. `cash` = the wanted property for `amount` (a human's nominal, or
 * the least this bot accepts, never above the price ceiling); `swap` = property for property, `give` being the
 * player's cheapest property without levels that the bot accepts. No viable target → no button (null).
 */
export const OfferButton = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('cash'), target: SeatId, cell: CellIndex, amount: Amount }),
  z.strictObject({ kind: z.literal('swap'), target: SeatId, cell: CellIndex, give: CellIndex }),
]);
export type OfferButton = z.infer<typeof OfferButton>;

const none = z.strictObject({});

const hint = <C extends LedgerConcept, P extends z.ZodType>(concept: C, params: P) =>
  z.strictObject({ type: z.literal('hint'), concept: z.literal(concept), params });

export const HintMessage = z.discriminatedUnion('concept', [
  hint('L01', none),
  hint('L02', none),
  /** Rent paid or received: the text differs for the payer and the receiver. */
  hint('L03', z.strictObject({ side: z.enum(['payer', 'receiver']) })),
  hint('L04', z.strictObject({ button: OfferButton.nullable() })),
  hint('L05', none),
  /** «Будувати»: the basket with one level on `cell`, the cheapest buildable cell of the new group. */
  hint('L06', z.strictObject({ button: z.strictObject({ cell: CellIndex }).nullable() })),
  /** Turns until the next level is allowed (D56). */
  hint('L07', z.strictObject({ n: z.int().min(1).max(99) })),
  /** «Моє майно» with `cell` highlighted; `amount` = 50% of its nominal. */
  hint('L08', z.strictObject({ cell: CellIndex, amount: Amount })),
  hint('L09', none),
  hint('L10', none),
  /** «Будувати» with the fair discount: the basket with one level on `cell`. */
  hint('L11', z.strictObject({ button: z.strictObject({ cell: CellIndex }).nullable() })),
  hint('L12', none),
  hint('L13', none),
  /**
   * The seat's own role took effect (texts-v1 §3 «L14 за роллю»): the role and its `amount`; the negotiator's
   * template has none; `redeem` = the financier's first bonus came from a redemption.
   */
  hint(
    'L14',
    z.discriminatedUnion('role', [
      z.strictObject({ role: z.literal('builder'), amount: Amount }),
      z.strictObject({ role: z.literal('negotiator') }),
      z.strictObject({ role: z.literal('auctioneer'), amount: Amount }),
      z.strictObject({ role: z.literal('logist'), amount: Amount }),
      z.strictObject({ role: z.literal('financier'), amount: Amount, redeem: z.boolean() }),
      z.strictObject({ role: z.literal('traveler'), amount: Amount }),
    ]),
  ),
  hint('L15', none),
  hint('L16', none),
]);
export type HintMessage = z.infer<typeof HintMessage>;
