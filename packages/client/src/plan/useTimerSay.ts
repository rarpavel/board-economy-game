/**
 * Issue 106 (UX v2 §7.2): «Залишилось 10 / 5 секунд» of this seat's own deadline, once each as the time crosses the
 * mark. Reads the room's last `timers` message; ticks only while this seat has a deadline (a role pick deadline with
 * no seat counts too). Auctions are left out: their time moves with every bid and the bid line already speaks. The
 * auto-end after the roll (D114) is left out too: the turn ends by itself, nothing runs out (round 2 fix H16).
 */
import { useEffect, useRef } from 'react';
import type { Translate } from '../i18n/i18n.ts';
import type { RoomSession } from '../net/session.ts';
import { timerAnnouncement, type Say } from './announce.ts';

/** How often the remaining time is checked; fine enough for a 5 s mark. */
export const TIMER_SAY_TICK_MS = 250;

export function useTimerSay(
  session: RoomSession,
  t: Translate,
  push: (say: Say | null) => void,
): void {
  const me = session.welcome?.seat ?? null;
  const own =
    me === null
      ? undefined
      : (session.timers?.deadlines.find(
          (d) => d.seat === me && d.scope !== 'auction' && d.auto !== true,
        ) ?? session.timers?.deadlines.find((d) => d.seat === null && d.scope !== 'auction'));
  const msLeft = own?.msLeft ?? null;
  const latest = useRef({ t, push });
  latest.current = { t, push };
  /** The time left at the last check: a fresh `timers` that lands past a mark still says it once. */
  const lastLeft = useRef<number | null>(null);
  useEffect(() => {
    if (msLeft === null) {
      lastLeft.current = null;
      return;
    }
    const start = performance.now();
    const check = (): number => {
      const next = msLeft - (performance.now() - start);
      latest.current.push(timerAnnouncement(latest.current.t, lastLeft.current ?? next, next));
      lastLeft.current = next;
      return next;
    };
    check();
    const id = window.setInterval(() => {
      if (check() <= 0) window.clearInterval(id);
    }, TIMER_SAY_TICK_MS);
    return () => window.clearInterval(id);
    // A new `timers` message restarts the count, even with the same msLeft.
  }, [msLeft, session.timers]);
}
