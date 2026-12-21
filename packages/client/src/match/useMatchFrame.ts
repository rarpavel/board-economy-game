/**
 * Frame of the match on a phone held upright (UI redesign M1, plan decision 1): the screen is exactly the viewport, the
 * island fills it and the HUD and the dock lie over it. This measures the two bands and tells the rest of the page:
 * - `--rl-hud-h`, `--rl-dock-h` on the frame, for what is placed over the board (the cell card);
 * - `--rl-toast-top` (the HUD's bottom) and `--rl-sheet-bottom` (the dock's top) on the root, since toasts and sheets
 *   are portalled out of the frame;
 * - the camera's safe area, so the overview of the island sits in the part neither band covers.
 */
import { useLayoutEffect, useRef, type RefObject } from 'react';
import { NO_SAFE_AREA, type SafeArea } from '../motion/camera.ts';

/**
 * The hero button's row above the dock's slots (64 pt button, UX v2 §6.3, and the gap): the action bar holds the
 * decision cards too, so the dock band is the slot row plus this, not the bar's own box.
 */
export const HERO_ROW = 80;

/** Root variables the frame owns while it is up. */
const ROOT_VARS = ['--rl-toast-top', '--rl-sheet-bottom'] as const;

export interface FrameBands {
  /** CSS px from the frame's top to the HUD's bottom. */
  readonly top: number;
  /** CSS px from the dock's top to the frame's bottom. */
  readonly bottom: number;
}

/** Bands of the frame from the boxes of the frame, the HUD and the dock's slot row (client px); a missing box is no band. */
export function frameBands(
  frame: Pick<DOMRect, 'top' | 'bottom'>,
  hud: Pick<DOMRect, 'bottom'> | null,
  dock: Pick<DOMRect, 'top' | 'height'> | null,
): FrameBands {
  const top = hud === null ? 0 : Math.max(0, hud.bottom - frame.top);
  // A slot row stepped aside (a short phone with a card up) leaves the hero row only.
  const bottom =
    dock === null
      ? 0
      : dock.height === 0
        ? HERO_ROW
        : Math.max(0, frame.bottom - dock.top + HERO_ROW);
  return { top: Math.round(top), bottom: Math.round(bottom) };
}

export function useMatchFrame(
  on: boolean,
  frame: RefObject<HTMLElement | null>,
  hud: RefObject<HTMLElement | null>,
  dock: RefObject<HTMLElement | null>,
  setSafeArea: (cssPx: SafeArea) => void,
): void {
  useLayoutEffect(() => {
    const el = frame.current;
    if (!on || el === null) return;
    const root = document.documentElement;
    let last: FrameBands | null = null;
    const measure = (): void => {
      const bands = frameBands(
        el.getBoundingClientRect(),
        hud.current?.getBoundingClientRect() ?? null,
        dock.current?.getBoundingClientRect() ?? null,
      );
      if (last !== null && last.top === bands.top && last.bottom === bands.bottom) return;
      last = bands;
      el.style.setProperty('--rl-hud-h', `${bands.top}px`);
      el.style.setProperty('--rl-dock-h', `${bands.bottom}px`);
      root.style.setProperty('--rl-toast-top', `${bands.top + 8}px`);
      root.style.setProperty('--rl-sheet-bottom', `${bands.bottom}px`);
      setSafeArea({ top: bands.top, right: 0, bottom: bands.bottom, left: 0 });
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    if (hud.current !== null) watch.observe(hud.current);
    if (dock.current !== null) watch.observe(dock.current);
    return () => {
      watch.disconnect();
      for (const v of ROOT_VARS) root.style.removeProperty(v);
      setSafeArea(NO_SAFE_AREA);
    };
  }, [on, frame, hud, dock, setSafeArea]);
}

/**
 * A card slot that grows (a new card, a longer one) shows its bottom, where the card's actions are: on a short phone or
 * with large text a decision card may be taller than the slot, and its buttons must not start out of view (D207,
 * issue 107). A slot that shrinks or keeps its height (typing in a trade draft) is left where the player scrolled it.
 */
export function useShowNewest(on: boolean, boxes: readonly RefObject<HTMLElement | null>[]): void {
  useLayoutEffect(() => {
    if (!on) return;
    const els = boxes.map((b) => b.current).filter((e): e is HTMLElement => e !== null);
    const heights = new Map(els.map((e) => [e, e.scrollHeight]));
    const check = (): void => {
      for (const e of els) {
        const h = e.scrollHeight;
        if (h > (heights.get(e) ?? 0) && h > e.clientHeight) e.scrollTop = h;
        heights.set(e, h);
      }
    };
    const watch = new MutationObserver(check);
    for (const e of els) watch.observe(e, { childList: true, subtree: true });
    return () => watch.disconnect();
    // The refs are stable objects; their elements are read when the frame turns on.
  }, [on, boxes.length]);
}

/** Cards in the slot and the dock that ask the player to act (the buy, jail and role cards sit in the action bar). */
export const DECISION_SELECTOR =
  '.action-bar > .rl-card, .action-bar > .role-pick, [data-testid="jail-card"], .auction-card, .event-card.choice, .trade-card.incoming, [data-testid="play-on"]';

/**
 * Calls `onArrive` each time the number of decision cards in `boxes` grows (redesign M1): the page closes an open sheet,
 * which lies over the card slot, so a timed decision is never hidden under it.
 */
export function useDecisionCloses(
  on: boolean,
  boxes: readonly RefObject<HTMLElement | null>[],
  onArrive: () => void,
): void {
  const arrive = useRef(onArrive);
  arrive.current = onArrive;
  useLayoutEffect(() => {
    if (!on) return;
    const els = boxes.map((b) => b.current).filter((e): e is HTMLElement => e !== null);
    const count = (): number =>
      els.reduce((n, e) => n + e.querySelectorAll(DECISION_SELECTOR).length, 0);
    let last = count();
    const watch = new MutationObserver(() => {
      const n = count();
      if (n > last) arrive.current();
      last = n;
    });
    for (const e of els) watch.observe(e, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, [on, boxes.length]);
}
