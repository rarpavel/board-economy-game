/**
 * RoomSnapshot (spec #63 decision 4): what the room needs to resume a match that the engine does not hold, stored
 * in `snapshots.room` next to the engine state. Versioned; a later task adds its fields with a default so older
 * snapshots still load (#66 «Запас», #67 disconnect budgets and substitutes, #68 pause totals). Absolute deadlines
 * are not stored: after a restart decision timers start with their full duration (D81).
 */
import { z } from 'zod';
import type { TimersSnapshot } from './timers.ts';

export const ROOM_SNAPSHOT_VERSION = 1;

const NonNegInt = z.int().nonnegative();

export const RoomSnapshot = z.object({
  v: z.literal(ROOM_SNAPSHOT_VERSION),
  clockMs: NonNegInt,
  auctionsSeen: NonNegInt.default(0),
  trades: z.array(z.tuple([NonNegInt, NonNegInt])).default([]),
  turnCharge: z.object({ turnId: z.int(), ms: NonNegInt }).default({ turnId: -1, ms: 0 }),
  /** #66 «Запас» per seat, ms; [] in older snapshots = dealt again. */
  zapas: z.array(NonNegInt).max(5).default([]),
  turnZapas: z
    .object({
      turnId: z.int(),
      seat: z.int().min(0).max(4),
      freeLeft: NonNegInt,
      budgetLeft: NonNegInt.nullable(),
    })
    .nullable()
    .default(null),
  realMs: NonNegInt.default(0),
  emergencySeen: z.boolean().default(false),
});
export type RoomSnapshot = z.infer<typeof RoomSnapshot>;

export function roomSnapshot(timers: TimersSnapshot): RoomSnapshot {
  return {
    v: ROOM_SNAPSHOT_VERSION,
    clockMs: timers.clockMs,
    auctionsSeen: timers.auctionsSeen,
    trades: timers.trades.map(([id, ms]) => [id, ms]),
    turnCharge: { ...timers.turnCharge },
    zapas: [...(timers.zapas ?? [])],
    turnZapas:
      timers.turnZapas === undefined || timers.turnZapas === null ? null : { ...timers.turnZapas },
    realMs: timers.realMs ?? 0,
    emergencySeen: timers.emergencySeen ?? false,
  };
}
