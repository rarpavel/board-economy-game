/**
 * Round 2 audits, fix C1 (UI game feel C1, island motion C1): what the board has not played yet is not shown in the
 * DOM either. The state runs ahead of the board by the dice and the hops, so without this the buy card, «Завершити
 * хід» or «Кинути ще» tell the roll before the dice land, and «Кинути» comes while a bot's dice still roll.
 *
 * Only the showing waits; what the server allows does not (D4 H4): the held picture keeps its buttons disabled, and it
 * gives way when the board has played its events (re-audit r3 i3 M1: not when the last outline, dust or coin fades,
 * those play on under the new picture), when it is skipped (a skip ends the play), after a cap when the board never gets to
 * it (a hidden tab stops the frames), and at once in «Без анімацій».
 */
import { useEffect, useRef, useState } from 'react';
import {
  FINALE_RING_MS,
  FINALE_RINGS,
  FINALE_STAGGER_MS,
  LANDING_MS,
  TIMING,
  hopTotal,
  type MotionMode,
} from '../motion/timing.ts';
import type { BoardSignal } from './moneyFeed.ts';

/** True while `feed` says the board plays. */
export function useBoardPlaying(feed: BoardSignal): boolean {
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
 * or for `holdCapMs` from the start of the wait; one that comes while it rests shows at once. Values that come during a
 * wait do not restart it (a burst of states must not hold the picture for good); after a wait gives way, the next new
 * value waits again (a bot's next roll). After a wait the held picture first goes out for `exitMs`.
 */
export function useBoardHold<T>(value: T, feed: BoardSignal, mode: MotionMode): Held<T> {
  const playing = useBoardPlaying(feed);
  const [shown, setShown] = useState(value);
  /** The current wait ran out while the board still played: the newest value shows. */
  const [gaveUp, setGaveUp] = useState(false);
  /** The shown picture was held back: it goes out before the newest shows. */
  const [wasHeld, setWasHeld] = useState(false);
  const latest = useRef(value);
  latest.current = value;
  const cap = holdCapMs(mode);
  const exit = exitMs(mode);
  const ready = !playing || cap === 0 || gaveUp;
  const differs = shown !== value;
  const waiting = !ready && differs;
  const leaving = ready && differs && wasHeld && exit > 0;
  // Adjusting state while rendering (React's pattern for state derived from props): no frame shows the stale value.
  if (waiting && !wasHeld) setWasHeld(true);
  if (ready && differs && !leaving) setShown(value);
  if (!differs && wasHeld) setWasHeld(false);
  if (!differs && gaveUp) setGaveUp(false);
  useEffect(() => {
    if (!waiting) return;
    const id = window.setTimeout(() => setGaveUp(true), cap);
    return () => window.clearTimeout(id);
  }, [waiting, cap]);
  useEffect(() => {
    if (!leaving) return;
    const id = window.setTimeout(() => {
      setShown(latest.current);
      setWasHeld(false);
    }, exit);
    return () => window.clearTimeout(id);
  }, [leaving, exit]);
  if (ready && !leaving) return { shown: value, stale: false, leaving: false };
  return { shown, stale: differs, leaving };
}

/**
 * Re-audit r4 i3 M1: the finale on the winner (camera and rings, island plan I-M7) has no slot of its own in the event
 * queue, so the results would come 0.36 s into it. They wait for its rings (the board plays all of them in «Звичайні» and
 * «Швидкі»), one ring in «Менше руху», nothing in «Без анімацій».
 */
export function finaleMs(mode: MotionMode): number {
  if (mode === 'none') return 0;
  const all = FINALE_STAGGER_MS * (FINALE_RINGS - 1) + FINALE_RING_MS;
  if (mode === 'normal' || mode === 'fast') return all;
  return FINALE_RING_MS;
}

/**
 * Re-audit r5 i3 M2: the finale starts when the board's queue settles on the finished state (selling many levels can
 * outlast the hold cap); this long after that the results still come, should the board never settle.
 */
export const FINALE_FALLBACK_MS = 8_000;

/**
 * True once a finished match's finale has had `finaleMs` on the board (`finished`: the board shows the end).
 * `settled`: the board has played its queued events, so the finale is on; the wait counts from then (re-audit r5 i3
 * M2), never from a hold released by its cap while levels still fall.
 */
export function useFinalePlayed(finished: boolean, settled: boolean, mode: MotionMode): boolean {
  const wait = finaleMs(mode);
  const [played, setPlayed] = useState(false);
  if (!finished && played) setPlayed(false);
  useEffect(() => {
    if (!finished || played || wait === 0) return;
    const id = window.setTimeout(() => setPlayed(true), settled ? wait : wait + FINALE_FALLBACK_MS);
    return () => window.clearTimeout(id);
  }, [finished, settled, played, wait]);
  return finished && (played || wait === 0);
}
