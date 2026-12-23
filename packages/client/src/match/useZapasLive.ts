/**
 * Scenario audit group 3 H3: «Запас» per seat as it is now, not as of the last `timers` message. The seat named by
 * the room's `zapasRun` counts down once a second on every screen, so a player who thinks for minutes does not look
 * like a frozen game to the others.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { RoomSession } from '../net/session.ts';

/** The pool of the running seat after `elapsed` ms since the message: it starts after `inMs`. */
export function zapasAfter(pool: number, inMs: number, elapsed: number): number {
  return Math.max(0, pool - Math.max(0, elapsed - inMs));
}

/** `base` = the pools of the last `timers` message (zapasBySeat). Ticks only while a seat's «Запас» runs. */
export function useZapasLive(
  base: ReadonlyMap<number, number>,
  run: RoomSession['zapasRun'],
): ReadonlyMap<number, number> {
  const at = useRef(0);
  // The run that `at` was taken for: until the effect below runs, a new run counts from 0, not the old elapsed.
  const counted = useRef<RoomSession['zapasRun']>(null);
  const [now, setNow] = useState(0);
  const seat = run?.seat ?? null;
  // A new run message restarts the count from its arrival.
  useEffect(() => {
    at.current = performance.now();
    counted.current = run;
    setNow(at.current);
    if (seat === null) return;
    const id = window.setInterval(() => setNow(performance.now()), 1000);
    return () => window.clearInterval(id);
  }, [run, seat]);
  return useMemo(() => {
    const pool = seat === null ? undefined : base.get(seat);
    if (run === null || seat === null || pool === undefined) return base;
    const live = new Map(base);
    const elapsed = counted.current === run ? now - at.current : 0;
    live.set(seat, zapasAfter(pool, run.inMs, elapsed));
    return live;
  }, [base, run, seat, now]);
}
