/**
 * Wire primitives. AGENTS.md: no floats on the wire, so every number is `z.int()` (a safe integer).
 * Bounds here are wire bounds (frame size, D83); game rules stay in the engine and answer with a reject code.
 */
import { z } from 'zod';

/** Board size (spec §2): cells 0..31. */
export const BOARD_SIZE = 32;
/** Wire bound for free-form ids (playerRef, matchId). */
export const MAX_ID_LENGTH = 64;

export const Int = z.int();
export const NonNegInt = z.int().min(0);
/** Money in state: integer (AGENTS.md, D1). */
export const Money = z.int();
/** Money a client sends: integer, not negative. */
export const Amount = z.int().min(0);
export const BasisPoints = z.int();

export const SeatId = z.literal([0, 1, 2, 3, 4]);
export const CellIndex = z
  .int()
  .min(0)
  .max(BOARD_SIZE - 1);
export const OfferId = z.int().min(1);
export const GroupId = z.enum(['A', 'B', 'C', 'D', 'E', 'F']);
export const RoleId = z.enum([
  'builder',
  'negotiator',
  'auctioneer',
  'logist',
  'financier',
  'traveler',
]);
export const GlobalCardId = z.enum(['G1', 'G2', 'G3', 'G4', 'G5', 'G6']);
/** Cards in the deck: 14 personal + 6 global (deck v5). */
export const DECK_SIZE = 20;
/** Personal '1'..'14' and global 'G1'..'G6' (deck v5). The engine types it as `string`. */
export const CardId = z.string().regex(/^(?:[1-9]|1[0-4]|G[1-6])$/);

/** Client action id (D18, D57, ADR 0003): a UUID. */
export const ClientActionId = z.uuid();
/** Printable ASCII, so a length bound is also a byte bound for the frame limit (D83). */
export const AsciiId = z
  .string()
  .regex(/^[\x21-\x7e]*$/)
  .max(MAX_ID_LENGTH);
export const MatchId = AsciiId.min(1);

/** Cells of one request or one trade side: unique and at most the whole board. */
export const CellList = z
  .array(CellIndex)
  .max(BOARD_SIZE)
  .refine((cells) => new Set(cells).size === cells.length, 'cells must be unique');

/**
 * Cells per trade side on the wire. The rule is 1 (Р5-К2, engine-draft §6 inv. 10) and the engine answers a
 * larger offer with TRADE_LIMIT; the wire allows a little more so that reject code still reaches the client.
 */
export const MAX_TRADE_CELLS_PER_SIDE = 3;

export const TradeCells = CellList.max(MAX_TRADE_CELLS_PER_SIDE);
