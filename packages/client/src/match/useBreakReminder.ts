/**
 * Spec 121 decision 7 on the match screen: counts play every minute while mounted (only for a player whose policy has
 * a break reminder, i.e. 13–17) and says when the toast is due; the results card waits for `ackCard`.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { deviceStorage } from '../app/storage.ts';
import { breakReminderMinutes } from '../net/me.ts';
import {
  BREAK_TICK_MS,
  cardDue,
  loadClock,
  markCarded,
  markToasted,
  resumeClock,
  saveClock,
  tickClock,
  toastDue,
} from './breakClock.ts';

export interface BreakReminder {
  /** The results card «Час на перерву?» is due. */
  readonly card: boolean;
  readonly ackCard: () => void;
}

export interface BreakOptions {
  /** The policy's minutes (tests); by default `GET /api/me`. */
  readonly minutes?: () => Promise<number | null>;
  readonly now?: () => number;
  readonly storage?: Pick<Storage, 'getItem' | 'setItem'>;
}

const serverMinutes = (): Promise<number | null> => breakReminderMinutes(ENDPOINT, TOKENS);

export function useBreakReminder(onToast: () => void, options: BreakOptions = {}): BreakReminder {
  const { minutes: ask = serverMinutes, now = Date.now, storage = deviceStorage() } = options;
  const [minutes, setMinutes] = useState<number | null>(null);
  const [card, setCard] = useState(false);
  const askRef = useRef(ask);

  useEffect(() => {
    let live = true;
    void askRef.current().then((m) => {
      if (live) setMinutes(m);
    });
    return () => {
      live = false;
    };
  }, []);
  const toast = useRef(onToast);
  toast.current = onToast;
  const store = useRef(storage);
  const clock = useRef(now);

  useEffect(() => {
    if (minutes === null) return;
    let first = true;
    const tick = (): void => {
      // Time before this screen was outside a match: it resumes the count, it does not add to it.
      const step = first ? resumeClock : tickClock;
      first = false;
      let c = step(loadClock(store.current), clock.current());
      if (toastDue(c, minutes)) {
        c = markToasted(c, minutes);
        toast.current();
      }
      saveClock(store.current, c);
      setCard(cardDue(c, minutes));
    };
    tick();
    const id = window.setInterval(tick, BREAK_TICK_MS);
    return () => window.clearInterval(id);
  }, [minutes]);

  const ackCard = useCallback((): void => {
    if (minutes === null) return;
    saveClock(store.current, markCarded(loadClock(store.current), minutes));
    setCard(false);
  }, [minutes]);

  return { card, ackCard };
}
