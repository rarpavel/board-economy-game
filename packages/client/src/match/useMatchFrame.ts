/**
 * Frame of the match on a phone (UI redesign M1, plan decision 1; held sideways from M4a): the screen is exactly the viewport, the
 * island fills it and the HUD and the dock lie over it. This measures the two bands and tells the rest of the page:
 * - `--rl-hud-h`, `--rl-dock-h` on the frame, for what is placed over the board (the cell card);
 * - `--rl-toast-top` (the HUD's bottom) and `--rl-sheet-bottom` (the dock's top) on the root, since toasts and sheets
 *   are portalled out of the frame;
 * - the camera's safe area, so the overview of the island sits in the part neither band covers.
 */
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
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

type Box = Pick<DOMRect, 'top' | 'right' | 'bottom' | 'left'>;

/**
 * UI redesign M4a, a phone held sideways: the players are a rail on one side, the clock and the place a row over the
 * board's top, and the card slot with the dock a column on the other side («Для лівої руки» swaps the sides). The
 * island fits between them: each column bounds the side its middle is on.
 */
export function sideBands(
  frame: Box,
  rail: Box | null,
  top: Box | null,
  panel: Box | null,
): SafeArea {
  let left = 0;
  let right = 0;
  const middle = (frame.left + frame.right) / 2;
  for (const b of [rail, panel]) {
    if (b === null || b.right <= b.left) continue;
    if ((b.left + b.right) / 2 < middle) left = Math.max(left, b.right - frame.left);
    else right = Math.max(right, frame.right - b.left);
  }
  return {
    top: top === null ? 0 : Math.round(Math.max(0, top.bottom - frame.top)),
    right: Math.round(Math.max(0, right)),
    bottom: 0,
    left: Math.round(Math.max(0, left)),
  };
}

const same = (a: SafeArea, b: SafeArea): boolean =>
  a.top === b.top && a.right === b.right && a.bottom === b.bottom && a.left === b.left;

export function useMatchFrame(
  on: boolean,
  frame: RefObject<HTMLElement | null>,
  hud: RefObject<HTMLElement | null>,
  dock: RefObject<HTMLElement | null>,
  setSafeArea: (cssPx: SafeArea) => void,
  /** A phone held sideways (M4a): the bands are the rail, the top row and the right column. */
  sideways = false,
): void {
  useLayoutEffect(() => {
    const el = frame.current;
    if (!on || el === null) return;
    const root = document.documentElement;
    const box = (e: Element | null | undefined): DOMRect | null =>
      e?.getBoundingClientRect() ?? null;
    const rail = (): Element | null => hud.current?.querySelector('.match-area--players') ?? null;
    // Held sideways the HUD box is the top row only: the rail inside it is out of the flow.
    const topRow = (): Element | null => hud.current;
    const panel = (): Element | null => el.querySelector(':scope > .match-area--panel');
    let last: SafeArea | null = null;
    let lastVars = '';
    const measure = (): void => {
      const frameBox = el.getBoundingClientRect();
      let area: SafeArea;
      if (sideways) {
        area = sideBands(frameBox, box(rail()), box(topRow()), box(panel()));
      } else {
        const bands = frameBands(frameBox, box(hud.current), box(dock.current));
        area = { top: bands.top, right: 0, bottom: bands.bottom, left: 0 };
      }
      // Held sideways the HUD row sits beside the rail, whichever side it is on, and the sheet opens under the slots.
      const slots = sideways ? box(dock.current) : null;
      const vars = `${Math.round(box(rail())?.width ?? 0)}px ${slots === null ? 0 : Math.round(Math.max(0, slots.bottom - frameBox.top))}px`;
      if (vars !== lastVars) {
        lastVars = vars;
        const [railW = '0px', slotsH = '0px'] = vars.split(' ');
        el.style.setProperty('--rl-rail-w', railW);
        el.style.setProperty('--rl-slots-h', slotsH);
      }
      if (last !== null && same(last, area)) return;
      last = area;
      el.style.setProperty('--rl-hud-h', `${area.top}px`);
      el.style.setProperty('--rl-dock-h', `${area.bottom}px`);
      root.style.setProperty('--rl-toast-top', `${area.top + 8}px`);
      root.style.setProperty('--rl-sheet-bottom', `${area.bottom}px`);
      setSafeArea(area);
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    for (const e of [hud.current, dock.current, rail(), topRow(), panel()]) {
      if (e !== null) watch.observe(e);
    }
    return () => {
      watch.disconnect();
      for (const v of ROOT_VARS) root.style.removeProperty(v);
      setSafeArea(NO_SAFE_AREA);
    };
  }, [on, frame, hud, dock, setSafeArea, sideways]);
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
    // Held sideways (M4a) the dock's box is laid out away (`display: contents`) and its action bar scrolls itself.
    const scrollers = (e: HTMLElement): HTMLElement[] => [
      e,
      ...Array.from(e.children).filter(
        (c): c is HTMLElement =>
          c instanceof HTMLElement && /auto|scroll/.test(getComputedStyle(c).overflowY),
      ),
    ];
    const heights = new Map<HTMLElement, number>(
      els.flatMap(scrollers).map((e) => [e, e.scrollHeight]),
    );
    const check = (): void => {
      for (const e of els.flatMap(scrollers)) {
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
  /** The cards counted: decision cards by default; round 2 H6 also watches the trade draft. */
  selector: string = DECISION_SELECTOR,
): void {
  const arrive = useRef(onArrive);
  arrive.current = onArrive;
  useLayoutEffect(() => {
    if (!on) return;
    const els = boxes.map((b) => b.current).filter((e): e is HTMLElement => e !== null);
    const count = (): number => els.reduce((n, e) => n + e.querySelectorAll(selector).length, 0);
    let last = count();
    const watch = new MutationObserver(() => {
      const n = count();
      if (n > last) arrive.current();
      last = n;
    });
    for (const e of els) watch.observe(e, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, [on, boxes.length, selector]);
}

/**
 * The number of decision cards in `box` (redesign M4c): the side panel marks a tab that holds one it does not show, and
 * does not leave such a tab for another card.
 */
export function useDecisionCount(on: boolean, box: RefObject<HTMLElement | null>): number {
  const [count, setCount] = useState(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!on || el === null) {
      setCount(0);
      return;
    }
    const recount = (): void => setCount(el.querySelectorAll(DECISION_SELECTOR).length);
    recount();
    const watch = new MutationObserver(recount);
    watch.observe(el, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, [on, box]);
  return count;
}

/** CSS px of water kept between the island and the zoom row on desktop. */
const CONTROLS_GAP = 8;

/**
 * Round 2 plan C4, desktop and a tablet held sideways: the canvas covers the whole board column, and the zoom row lies
 * over its bottom. The overview keeps the island above that row (CSS px from the column's bottom; 0 without the row).
 */
export function controlsBand(
  wrap: Pick<DOMRect, 'bottom'>,
  controls: Pick<DOMRect, 'top' | 'height'> | null,
): number {
  if (controls === null || controls.height <= 0) return 0;
  return Math.round(Math.max(0, wrap.bottom - controls.top + CONTROLS_GAP));
}

/** The side grid's safe area: the board column less its zoom row (`controlsBand`). */
export function useSideGridSafeArea(
  on: boolean,
  wrap: RefObject<HTMLElement | null>,
  setSafeArea: (cssPx: SafeArea) => void,
): void {
  useLayoutEffect(() => {
    const el = wrap.current;
    if (!on || el === null) return;
    let last = -1;
    const controls = (): Element | null => el.querySelector(':scope > .zoom-controls');
    const measure = (): void => {
      const bottom = controlsBand(
        el.getBoundingClientRect(),
        controls()?.getBoundingClientRect() ?? null,
      );
      if (bottom === last) return;
      last = bottom;
      setSafeArea({ top: 0, right: 0, bottom, left: 0 });
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    // The zoom row mounts with the view, after the column.
    const added = new MutationObserver(() => {
      const c = controls();
      if (c !== null) watch.observe(c);
      measure();
    });
    added.observe(el, { childList: true });
    const c = controls();
    if (c !== null) watch.observe(c);
    return () => {
      watch.disconnect();
      added.disconnect();
      setSafeArea(NO_SAFE_AREA);
    };
  }, [on, wrap, setSafeArea]);
}
