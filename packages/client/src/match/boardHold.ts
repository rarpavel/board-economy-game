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
  /** Re-audit game feel M7: the held picture is going out (its cards fade down) before the newest one shows. */
  readonly leaving: boolean;
}

/** How long a held card takes to go out (game feel M7: 140 ms; «Швидкі» ×0.6 as `--cards-k`); none without motion. */
export function exitMs(mode: MotionMode): number {
  if (mode === 'normal') return 140;
  if (mode === 'fast') return 84;
  return 0;
}

/**
 * The value to show while the board plays: a new value that comes while the board is playing waits for it to rest,
 * or for `holdCapMs` from its arrival (each new value gets its own wait); one that comes while it rests shows at once.
 * After a wait the held picture first goes out for `exitMs`.
 */
export function useBoardHold<T>(value: T, feed: MoneyFeed, mode: MotionMode): Held<T> {
  const playing = useBoardPlaying(feed);
  const [shown, setShown] = useState(value);
  /** The value whose wait ran out while the board still played. */
  const [gaveUp, setGaveUp] = useState<{ readonly value: T } | null>(null);
  /** The shown picture was held back: it goes out before the newest shows. */
  const [wasHeld, setWasHeld] = useState(false);
  const cap = holdCapMs(mode);
  const exit = exitMs(mode);
  const ready = !playing || cap === 0 || gaveUp?.value === value;
  const differs = shown !== value;
  const waiting = !ready && differs;
  const leaving = ready && differs && wasHeld && exit > 0;
  // Adjusting state while rendering (React's pattern for state derived from props): no frame shows the stale value.
  if (waiting && !wasHeld) setWasHeld(true);
  if (ready && differs && !leaving) setShown(value);
  if (!differs && wasHeld) setWasHeld(false);
  useEffect(() => {
    if (!waiting) return;
    const id = window.setTimeout(() => setGaveUp({ value }), cap);
    return () => window.clearTimeout(id);
  }, [waiting, value, cap]);
  useEffect(() => {
    if (!leaving) return;
    const id = window.setTimeout(() => {
      setShown(value);
      setWasHeld(false);
    }, exit);
    return () => window.clearTimeout(id);
  }, [leaving, value, exit]);
  if (ready && !leaving) return { shown: value, stale: false, leaving: false };
  return { shown, stale: differs, leaving };
}
