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
const ROOT_VARS = ['--rl-toast-top', '--rl-sheet-bottom', '--rl-rail-w'] as const;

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

/**
 * Round 2 C5: what lies over the island's bottom in the frame, besides the dock: the queue row, the slot's cards and
 * the action bar's cards (and a building preview that breaks a card's top edge). The picked cell's card is left out: the camera brings its cell above it on its own (Z1).
 */
export const OVER_ISLAND =
  '.slot-queue, .card-slot > :not(.cell-card, [data-queued]), .action-bar > :not(.timer, [data-queued]), .action-bar > :not([data-queued]) > .rl2-thumb';

/** The least share of the frame's height the island keeps above a card (round 2 C5). */
const MIN_STRIP = 0.28;

/**
 * The camera's bottom band (round 2 C5): the dock band, or from the highest card over the island to the frame's
 * bottom when a card stands higher, so the overview fits the island into the strip above the card. Boxes of no
 * height (a hidden panel button) do not count.
 */
export function cameraBottom(
  frame: Pick<DOMRect, 'top' | 'bottom'>,
  hudBand: number,
  dockBand: number,
  cards: readonly Pick<DOMRect, 'top' | 'height'>[],
  minStrip = MIN_STRIP,
): number {
  let top = Infinity;
  for (const c of cards) if (c.height > 4) top = Math.min(top, c.top);
  if (top === Infinity) return dockBand;
  // The strip keeps at least MIN_STRIP of the frame: on the shortest phones a tall card covers the island's bottom
  // rather than leaving it a sliver.
  const height = frame.bottom - frame.top;
  const most = Math.max(dockBand, height - hudBand - height * minStrip);
  return Math.round(Math.min(most, Math.max(dockBand, frame.bottom - top)));
}

/** Room the zoom buttons get between the HUD and the cards: a column, a row, or none (round 2 C5). */
export type ZoomRoom = 'column' | 'row' | 'none';
/** The gap after each button and above the first. */
const ZOOM_GAP = 8;

/** `button`: a zoom button's height in CSS px (44 at 100 % text). */
export function zoomRoom(free: number, button = 44): ZoomRoom {
  const one = button + ZOOM_GAP;
  if (free >= 2 * one + ZOOM_GAP) return 'column';
  if (free >= one + ZOOM_GAP) return 'row';
  return 'none';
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

/** How long after the role cards go a new safe area still snaps the camera (their exit and the first measures). */
const ROLE_PICK_SNAP_MS = 2_000;

/** Side water of the upright frame on a tablet (the frame carries `.tablet` from layout 'tablet'). */
const TABLET_SIDE = 32;

export function useMatchFrame(
  on: boolean,
  frame: RefObject<HTMLElement | null>,
  hud: RefObject<HTMLElement | null>,
  dock: RefObject<HTMLElement | null>,
  /** `snap`: the camera takes the new area at once instead of easing to it (the role pick has just closed). */
  setSafeArea: (cssPx: SafeArea, snap?: boolean) => void,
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
    /**
     * The rail as a side band: on a small phone held sideways (under 700 px) the players are a row in the top band
     * instead (re-audit r5 island-2 M1), and a row is no side band.
     */
    const sideRail = (): DOMRect | null => {
      const b = box(rail());
      return b !== null && b.height > b.width ? b : null;
    };
    // Held sideways the HUD box is the top row only: the rail inside it is out of the flow.
    const topRow = (): Element | null => hud.current;
    const panel = (): Element | null => el.querySelector(':scope > .match-area--panel');
    let last: SafeArea | null = null;
    let lastBand = -1;
    let lastVars = '';
    let lastToastTop = -1;
    const banners = (): Element | null => el.querySelector(':scope > .match-banners');
    /**
     * Re-audit r6 i2 M1: the role cards stood over the island; the first new area after they go is taken at once.
     * Eased, the island slid under «Кинути» for up to 1.4 s on a slow phone and a tap took the cell beside.
     */
    let rolePick = false;
    let snapUntil = 0;
    const measure = (): void => {
      const roles = el.querySelector('.role-cards') !== null;
      if (rolePick && !roles) snapUntil = performance.now() + ROLE_PICK_SNAP_MS;
      rolePick = roles;
      const frameBox = el.getBoundingClientRect();
      let area: SafeArea;
      let dockBand: number | null = null;
      if (sideways) {
        area = sideBands(frameBox, sideRail(), box(topRow()), box(panel()));
      } else {
        const bands = frameBands(frameBox, box(hud.current), box(dock.current));
        // Cards an open sheet keeps out of view (visibility) do not count.
        const over = [...(panel()?.querySelectorAll(OVER_ISLAND) ?? [])]
          .filter(
            (e) =>
              typeof e.checkVisibility !== 'function' ||
              e.checkVisibility({ visibilityProperty: true }),
          )
          .map((e) => e.getBoundingClientRect());
        const bottom = cameraBottom(frameBox, bands.top, bands.bottom, over);
        // Round 2 (u4 M16): on a tablet held upright the island keeps some water at its sides.
        const side = el.classList.contains('tablet') ? TABLET_SIDE : 0;
        area = { top: bands.top, right: side, bottom, left: side };
        // The dock band stays the sheet's floor: the sheet covers the cards, it does not open above them.
        dockBand = bands.bottom;
        // The buttons go by the cards' real top, not the camera's band (which may leave the cards over the island).
        // A button grows with the text size (2.75rem).
        const button = el.querySelector('.zoom-buttons > button')?.getBoundingClientRect().height;
        const room = zoomRoom(
          frameBox.height - bands.top - cameraBottom(frameBox, 0, bands.bottom, over, 0),
          button === undefined || button === 0 ? 44 : button,
        );
        if (el.dataset['zoomRoom'] !== room) el.dataset['zoomRoom'] = room;
      }
      // Held sideways the HUD row sits beside the rail, whichever side it is on, and the sheet opens under the slots.
      const slots = sideways ? box(dock.current) : null;
      const vars = `${Math.round((sideways ? sideRail() : box(rail()))?.width ?? 0)}px ${slots === null ? 0 : Math.round(Math.max(0, slots.bottom - frameBox.top))}px`;
      if (vars !== lastVars) {
        lastVars = vars;
        const [railW = '0px', slotsH = '0px'] = vars.split(' ');
        el.style.setProperty('--rl-rail-w', railW);
        // The toast stack is a layer at the end of <body>: it steps clear of the rail by the root's copy.
        root.style.setProperty('--rl-rail-w', railW);
        el.style.setProperty('--rl-slots-h', slotsH);
      }
      // Postponed Low B19 (scenario audit r5 g2 L-12, spec §25 З483): «Ти поза грою» stays for the rest of the match
      // under the HUD, where the toasts start too; held upright the toasts start under it instead of covering it.
      const out = sideways ? null : (banners()?.querySelector('.out-banner') ?? null);
      const outBottom = out === null ? 0 : out.getBoundingClientRect().bottom - frameBox.top;
      const toastTop = Math.round(Math.max(area.top, outBottom) + 8);
      if (toastTop !== lastToastTop) {
        lastToastTop = toastTop;
        root.style.setProperty('--rl-toast-top', `${toastTop}px`);
      }
      const band = dockBand ?? area.bottom;
      if (last !== null && same(last, area) && band === lastBand) return;
      last = area;
      lastBand = band;
      el.style.setProperty('--rl-hud-h', `${area.top}px`);
      el.style.setProperty('--rl-dock-h', `${band}px`);
      root.style.setProperty('--rl-sheet-bottom', `${band}px`);
      // Every step of the area in the window snaps: the dock may settle in two (the button's entrance re-measures).
      if (performance.now() < snapUntil) setSafeArea(area, true);
      else setSafeArea(area);
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    for (const e of [hud.current, dock.current, rail(), topRow(), panel(), banners()]) {
      if (e !== null) watch.observe(e);
    }
    // A card that takes the place of another of the same height (the slot queue) resizes nothing.
    // A card's entrance (rl-cards-in) moves its box without a resize: the end of an animation measures again.
    const swaps = new MutationObserver(measure);
    const p = panel();
    p?.addEventListener('animationend', measure);
    p?.addEventListener('animationcancel', measure);
    if (!sideways && p !== null)
      swaps.observe(p, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['data-queued'],
      });
    return () => {
      watch.disconnect();
      swaps.disconnect();
      p?.removeEventListener('animationend', measure);
      p?.removeEventListener('animationcancel', measure);
      delete el.dataset['zoomRoom'];
      for (const v of ROOT_VARS) root.style.removeProperty(v);
      setSafeArea(NO_SAFE_AREA);
    };
  }, [on, frame, hud, dock, setSafeArea, sideways]);
}

/**
 * Cards whose own changes never scroll the slot to its bottom: the trade draft (re-audit r5 u4 M1, u2 M2) and the
 * auction, which opens from its title (u4 M2) while bids change it.
 */
const KEEP_SCROLL_SELECTOR = '.trade-draft, .auction-card';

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
    const check = (records: readonly MutationRecord[]): void => {
      // Re-audit r5 u4 M1, u2 M2: a change inside an open trade draft (a picked object, its verdict, a new state) keeps
      // the player where they are; the draft comes into view from its title once, when it opens (TradePanel).
      const kept = (r: MutationRecord): boolean =>
        r.target instanceof Element && r.target.closest(KEEP_SCROLL_SELECTOR) !== null;
      // Scenario audit r3 group 7: a new card counts even when it is shorter than the one it replaces (the buy card
      // after the goal card at 150 %), or the box stays where the last focus scrolled it, past the new card's title.
      const arrived = (r: MutationRecord): boolean =>
        Array.from(r.addedNodes).some(
          (n) =>
            n instanceof Element &&
            !n.matches('[data-queued], [data-queued] *') &&
            (n.matches(NEW_CARD) || n.querySelector(NEW_CARD) !== null),
        );
      for (const e of els.flatMap(scrollers)) {
        const own = records.filter((r) => e.contains(r.target));
        const keep = own.length > 0 && own.every(kept);
        const h = e.scrollHeight;
        const grew = h > (heights.get(e) ?? 0) || own.some((r) => !kept(r) && arrived(r));
        if (!keep && grew && h > e.clientHeight) {
          const top = stickyCardTop(e);
          e.scrollTop = top ?? h;
        }
        heights.set(e, h);
      }
    };
    const watch = new MutationObserver(check);
    for (const e of els) watch.observe(e, { childList: true, subtree: true });
    return () => watch.disconnect();
    // The refs are stable objects; their elements are read when the frame turns on.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- predates the rule (tech-lead audit r1 M6); check what the effect must react to before adding
  }, [on, boxes.length]);
}

/**
 * Cards in the slot that fit it with their buttons at their own foot (cards-v2.css, spec §25 З121): the middle scrolls
 * inside the card, so the slot shows the card from its title.
 */
const FITTED_CARD_SELECTOR = [
  '.auction-card',
  '.frame:not(.tablet) .event-card.choice',
  // Upright and, since UI re-audit r7 M2, sideways too: its answers keep the slot's bottom edge (layout-landscape.css).
  '.frame:not(.tablet) .trade-card.incoming',
  // Scenario audit r5 group 7 M-3 (spec §25 З374): every role is a button, so the pick shows from its title and timer.
  // Sideways the skin's character lines grew it a moment after it opened, and the bar scrolled to its end: «Обери роль»,
  // the timer and at 200 % the first role went off the screen.
  '.role-pick',
]
  .map((c) => `${c}:not([data-queued], [data-queued] *)`)
  .join(', ');
/** A card whose arrival shows it as the slot or the bar grows would (useShowNewest). */
const NEW_CARD = '.rl-card, .auction-card, .event-card.choice, .trade-card.incoming';

/**
 * Scenario audit r1 group 7 H1: with large text a card's buttons are sticky at the bottom of its scroll box
 * (text-large.css), so they stay in view anyway; the newest such card then opens from its top (name, price), which the
 * scroll to the bottom would hide. Scenario audit r3 group 7 H-2: so does a card that fits the slot (the choice card
 * opened at its end, title and options off the screen). Null when the newest card's buttons are not sticky.
 */
function stickyCardTop(box: HTMLElement): number | null {
  const fitted = box.querySelectorAll<HTMLElement>(FITTED_CARD_SELECTOR);
  const cards = box.querySelectorAll<HTMLElement>('.rl-card:not([data-queued], [data-queued] *)');
  const last = cards[cards.length - 1];
  const actions = last?.querySelector('.card-actions');
  const sticky =
    last !== undefined &&
    actions !== null &&
    actions !== undefined &&
    getComputedStyle(actions).position === 'sticky';
  const card = fitted[fitted.length - 1] ?? (sticky ? last : undefined);
  if (card === undefined) return null;
  // By layout, not by the boxes on screen: the card may still be sliding in (a transform) when it arrives. The action
  // bar is not the card's offset parent, and the box on screen put the buy card's title above the bar at 150 % text.
  const pad = parseFloat(getComputedStyle(box).paddingTop) || 0;
  return Math.max(0, pageTop(card) - pageTop(box) - box.clientTop - pad);
}

/** An element's top in the page by layout: offsets only, so neither a transform nor a scroll moves it. */
function pageTop(el: HTMLElement): number {
  let top = el.offsetTop;
  for (let p = el.offsetParent; p instanceof HTMLElement; p = p.offsetParent) {
    top += p.offsetTop + p.clientTop;
  }
  return top;
}

/** Cards in the slot and the dock that ask the player to act (the buy, jail and role cards sit in the action bar). */
export const DECISION_SELECTOR =
  '.action-bar > .rl-card, .action-bar > .role-pick, [data-testid="jail-card"], .auction-card, .event-card.choice, .trade-card.incoming, [data-testid="play-on"], [data-testid="pass-card"]';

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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- predates the rule (tech-lead audit r1 M6); check what the effect must react to before adding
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
