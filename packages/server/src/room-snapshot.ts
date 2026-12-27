/**
 * RoomSnapshot (spec #63 decision 4): what the room needs to resume a match that the engine does not hold, stored
 * in `snapshots.room` next to the engine state. Versioned; a later task adds its fields with a default so older
 * snapshots still load (#66 «Запас», #67 disconnect budgets and substitutes, #68 pause totals). Absolute deadlines
 * are not stored: after a restart decision timers start with their full duration (D81).
 */
import { z } from 'zod';
import type { SoloPauseSnapshot } from './solo-pause.ts';
import type { SeatPresenceSnapshot } from './substitutes.ts';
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
  /** #67: disconnect budgets, idle turns, turn counters and substitutes of the human seats. */
  presence: z
    .array(
      z.object({
        seat: NonNegInt,
        budgetMs: NonNegInt,
        idleTurns: NonNegInt,
        turnsTotal: NonNegInt,
        turnsSubstituted: NonNegInt,
        substituted: z.enum(['disconnect', 'inactive']).nullable(),
      }),
    )
    .default([]),
  /** #68 «Пауза в соло»: finished pauses, ms, and the start of a running one (room time, ms). */
  pauseMsTotal: NonNegInt.default(0),
  pauseStartedAt: NonNegInt.nullable().default(null),
  /** #99 D65: «Покликати друга» seats and the turn ids of their doubled turns so far. */
  friendTurns: z
    .array(z.tuple([z.int().min(0).max(4), z.array(z.int()).max(2)]))
    .max(5)
    .default([]),
  /** #106 D209: seats with personal ×2 timers asked for during the match. */
  slow: z.array(z.int().min(0).max(4)).max(5).default([]),
  /** Spec §25 З101: «Без таймерів» ended when a friend was called in. */
  timersOn: z.boolean().default(false),
  /** Spec §25 З425: seats left with «Вийти» and the state seq they left at; [] in older snapshots. */
  left: z
    .array(z.tuple([z.int().min(0).max(4), NonNegInt]))
    .max(5)
    .default([]),
});
export type RoomSnapshot = z.infer<typeof RoomSnapshot>;

export function roomSnapshot(
  timers: TimersSnapshot,
  presence: readonly SeatPresenceSnapshot[] = [],
  solo: SoloPauseSnapshot | null = null,
  left: readonly (readonly [number, number])[] = [],
): RoomSnapshot {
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
    presence: presence.map((p) => ({ ...p })),
    pauseMsTotal: solo?.pauseMsTotal ?? 0,
    pauseStartedAt: solo?.pauseStartedAt ?? null,
    friendTurns: (timers.friendTurns ?? []).map(([seat, ids]) => [seat, [...ids]]),
    slow: [...(timers.slow ?? [])],
    timersOn: timers.timersOn ?? false,
    left: left.map(([seat, seq]) => [seat, seq]),
  };
}
