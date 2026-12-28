/**
 * #120 decisions 4–5 (D77, meta-game §7): which push may go now. Pure: the caller gives the user's zone and whether
 * the day's limit of this kind is used up. Quiet hours 22:00–09:00 local drop the urgent kinds (the inbox still shows
 * them) and hold the weekly summary until 09:00.
 * Limits (spec §25 З560): friends' invites and rematches up to `URGENT_PER_DAY` a local day, whatever else went that
 * day; the weekly summary only on a day without any other push.
 */
import type { PushKind } from '../db/schema.ts';
import { localHour, nextLocalHour } from '../accounts/time-zone.ts';

export const QUIET_FROM_HOUR = 22;
export const QUIET_TO_HOUR = 9;

/** Kinds sent at once or never: a friend's room invite and a friend's rematch offer. */
export const URGENT_KINDS: ReadonlySet<PushKind> = new Set(['friendInvite', 'rematch']);

/** A friend waits in a room now, so one invite must not silence the next; the cap stops a flood (spec §25 З560). */
export const URGENT_PER_DAY = 5;

/** Whether today's limit for `kind` is used, given the kinds already pushed this local day. */
export function limitUsed(kind: PushKind, today: readonly PushKind[]): boolean {
  if (!URGENT_KINDS.has(kind)) return today.length > 0;
  return today.filter((k) => URGENT_KINDS.has(k)).length >= URGENT_PER_DAY;
}

export type PushDecision =
  | { readonly kind: 'send' }
  | { readonly kind: 'drop'; readonly reason: 'quiet' | 'daily' }
  /** The weekly summary waits: send it at `at` (09:00 local, the next day when a push went today). */
  | { readonly kind: 'later'; readonly at: Date };

export function isQuiet(now: Date, zone: string): boolean {
  const h = localHour(now, zone);
  return h >= QUIET_FROM_HOUR || h < QUIET_TO_HOUR;
}

export function decidePush(kind: PushKind, now: Date, zone: string, used: boolean): PushDecision {
  const quiet = isQuiet(now, zone);
  if (URGENT_KINDS.has(kind)) {
    if (quiet) return { kind: 'drop', reason: 'quiet' };
    return used ? { kind: 'drop', reason: 'daily' } : { kind: 'send' };
  }
  if (!quiet && !used) return { kind: 'send' };
  // The next 09:00: today's before it (nothing is sent in quiet hours, so the day is unused), else tomorrow's.
  return { kind: 'later', at: nextLocalHour(now, zone, QUIET_TO_HOUR) };
}
