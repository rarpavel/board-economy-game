/**
 * #120 decisions 4–5 (D77, meta-game §7): which push may go now. Pure: the caller gives the user's zone and whether
 * a push already went this local day. At most one push per local day across kinds; quiet hours 22:00–09:00 local
 * drop the urgent kinds (the inbox still shows them) and hold the weekly summary until 09:00.
 */
import type { PushKind } from '../db/schema.ts';
import { localHour, nextLocalHour } from '../accounts/time-zone.ts';

export const QUIET_FROM_HOUR = 22;
export const QUIET_TO_HOUR = 9;

/** Kinds sent at once or never: a friend's room invite and a friend's rematch offer. */
export const URGENT_KINDS: ReadonlySet<PushKind> = new Set(['friendInvite', 'rematch']);

export type PushDecision =
  | { readonly kind: 'send' }
  | { readonly kind: 'drop'; readonly reason: 'quiet' | 'daily' }
  /** The weekly summary waits: send it at `at` (09:00 local, the next day when today's push was used). */
  | { readonly kind: 'later'; readonly at: Date };

export function isQuiet(now: Date, zone: string): boolean {
  const h = localHour(now, zone);
  return h >= QUIET_FROM_HOUR || h < QUIET_TO_HOUR;
}

export function decidePush(
  kind: PushKind,
  now: Date,
  zone: string,
  sentToday: boolean,
): PushDecision {
  const quiet = isQuiet(now, zone);
  if (URGENT_KINDS.has(kind)) {
    if (quiet) return { kind: 'drop', reason: 'quiet' };
    return sentToday ? { kind: 'drop', reason: 'daily' } : { kind: 'send' };
  }
  if (!quiet && !sentToday) return { kind: 'send' };
  // The next 09:00: today's before it (nothing is sent in quiet hours, so the day is unused), else tomorrow's.
  return { kind: 'later', at: nextLocalHour(now, zone, QUIET_TO_HOUR) };
}
