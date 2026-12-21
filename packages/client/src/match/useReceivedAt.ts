/**
 * When this client got the room's timers (`session.timers`), for a countdown from their `msLeft`. Taken in the same
 * render as the timers themselves: an effect that set it afterwards drew one frame of the new `msLeft` against the old
 * moment, so a ring jumped back a second and up again (round 3 u4 M5: the role pick went 9 → 7 → 8).
 */
import { useRef } from 'react';

export function useReceivedAt(timers: unknown): number {
  const got = useRef<{ readonly timers: unknown; readonly at: number } | null>(null);
  if (got.current === null || got.current.timers !== timers)
    got.current = { timers, at: performance.now() };
  return got.current.at;
}
