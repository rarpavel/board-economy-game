/**
 * Read-side check of a stored journal row (spec #62): the room trusts only what parses. Not a room message, so the
 * schema lives here and not in protocol. The action body is checked for its envelope (type, seq, by); its rules
 * are checked again by the engine when it is replayed.
 */
import { PLAYER_ACTION_TYPES, SYSTEM_ACTION_TYPES } from '@rollisle/engine';
import type { Action, SeatId } from '@rollisle/engine';
import { z } from 'zod';
import type { JournalEntry } from '../match.ts';

const Seat = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal(4)]);

const StoredAction = z.looseObject({
  type: z.enum([...PLAYER_ACTION_TYPES, ...SYSTEM_ACTION_TYPES]),
  seq: z.int().positive(),
  by: z.union([Seat, z.literal('system')]),
});

export const JournalRow = z.object({
  seq: z.int().positive(),
  actor: Seat.nullable(),
  clientActionId: z.uuid().nullable(),
  action: StoredAction,
});

/** A stored row as the journal entry the room replays; throws on a row that does not parse or disagrees. */
export function toJournalEntry(row: unknown): JournalEntry {
  const r = JournalRow.parse(row);
  const actor: SeatId | 'system' = r.actor ?? 'system';
  if (r.action.seq !== r.seq) throw new Error(`journal seq ${r.seq}: action seq ${r.action.seq}`);
  if (r.action.by !== actor) throw new Error(`journal seq ${r.seq}: actor differs from action.by`);
  return {
    seq: r.seq,
    actor,
    ...(r.clientActionId === null ? {} : { clientActionId: r.clientActionId }),
    action: r.action as unknown as Action,
  };
}

/** D1: game JSON holds integers only. Throws on a float, NaN or Infinity anywhere in `value`. */
export function assertIntegerJson(value: unknown, path = '$'): void {
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) throw new Error(`non-integer number at ${path}`);
  } else if (Array.isArray(value)) {
    value.forEach((v, i) => assertIntegerJson(v, `${path}[${i}]`));
  } else if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) assertIntegerJson(v, `${path}.${k}`);
  }
}
