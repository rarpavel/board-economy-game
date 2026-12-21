/**
 * Round 2 audits, fix C1 (UI game feel C1, island motion C1): what the board has not played yet is not shown in the
 * DOM either. The state runs ahead of the board by the dice and the hops, so without this the buy card, «Завершити
 * хід» or «Кинути ще» tell the roll before the dice land, and «Кинути» comes while a bot's dice still roll.
 *
 * Only the showing waits; what the server allows does not (D4 H4): the held picture keeps its buttons disabled, and it
 * gives way when the board rests, when it is skipped (a skip ends the play), after a cap when the board never gets to
 * it (a hidden tab stops the frames), and at once in «Без анімацій».
 */
import { useEffect, useState } from 'react';
import { LANDING_MS, TIMING, hopTotal, type MotionMode } from '../motion/timing.ts';
import type { MoneyFeed } from './moneyFeed.ts';

/** True while the board plays (the motion queue runs). */
export function useBoardPlaying(feed: MoneyFeed): boolean {
  const [playing, setPlaying] = useState(feed.playing);
  useEffect(() => {
    setPlaying(feed.playing);
    return feed.onBusy(setPlaying);
  }, [feed]);
  return playing;
}

/**
 * The longest one new picture waits for the board: a roll's dice, the longest move (a fade where there are no hops),
 * its landing, the camera and the payment or card that follows the landing.
 */
export function holdCapMs(mode: MotionMode): number {
  if (mode === 'none') return 0;
  const t = TIMING[mode];
  const hop = hopTotal(40, mode);
  const move = Math.max(hop, t.card);
  return t.dice + move + (hop > 0 ? LANDING_MS : 0) + t.cam + Math.max(t.rent, t.buy, t.card);
}

export interface Held<T> {
  /** What to show now: the newest value, or the one shown before the board started playing. */
  readonly shown: T;
  /** True while `shown` is older than the newest value: its buttons stay disabled. */
  readonly stale: boolean;
}

/**
 * The value to show while the board plays: a new value that comes while the board is playing waits for it to rest,
 * or for `holdCapMs` from its arrival (each new value gets its own wait); one that comes while it rests shows at once.
 */
export function useBoardHold<T>(value: T, feed: MoneyFeed, mode: MotionMode): Held<T> {
  const playing = useBoardPlaying(feed);
  const [shown, setShown] = useState(value);
  /** The value whose wait ran out while the board still played. */
  const [gaveUp, setGaveUp] = useState<{ readonly value: T } | null>(null);
  const cap = holdCapMs(mode);
  const live = !playing || cap === 0 || gaveUp?.value === value;
  // Adjusting state while rendering (React's pattern for state derived from props): no frame shows the stale value.
  if (live && shown !== value) setShown(value);
  const waiting = !live && shown !== value;
  useEffect(() => {
    if (!waiting) return;
    const id = window.setTimeout(() => setGaveUp({ value }), cap);
    return () => window.clearTimeout(id);
  }, [waiting, value, cap]);
  return live ? { shown: value, stale: false } : { shown, stale: shown !== value };
}
