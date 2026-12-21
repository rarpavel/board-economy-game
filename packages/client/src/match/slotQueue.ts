/**
 * Round 2 H6 (u2 H1, plan decision 3): the phone's card slot shows one card at a time. Two cards at once (a buy card
 * and a trade draft, a buy card and a picked cell) used to stack in the slot and push the turn's main button under the
 * dock or off the screen. Now the others wait, out of view, behind «1 з 2 · Далі в черзі».
 *
 * The cards are the slot's cards and the decision cards of the action bar. The one shown is the one the player turned
 * to with «Далі в черзі», while it is there; else the newest card that asks for a decision or that the player opened
 * (a picked cell, a trade draft); else the newest card. Each new card is shown first, unless it only informs (a hint,
 * a drawn event) and a decision is up. The queue does not decide when a card shows (line B), only where.
 */
import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { DECISION_SELECTOR } from './useMatchFrame.ts';

/** Cards that take the slot, inside the frame's `.match-area--panel`. A trade panel's cards each count. */
export const SLOT_CARDS =
  '.card-slot > :not(.trade-panel), .card-slot > .trade-panel > .trade-card, .action-bar > .rl-card, .action-bar > .role-pick, .action-bar > [data-testid="jail-card"]';

/** Cards the player opened: theirs to read now. */
const OPENED = '.cell-card, .trade-draft';

/** The attribute that keeps a waiting card out of view (match-frame.css). */
export const QUEUED = 'data-queued';

export interface SlotCard {
  /** Order of arrival, older first. */
  readonly arrived: number;
  /** Asks for a decision or the player opened it. */
  readonly urgent: boolean;
}

/**
 * Index of the card to show: `chosen` while it is there, else the newest urgent card, else the newest card; -1 when
 * there is none.
 */
export function shownCard(cards: readonly SlotCard[], chosen: number | null): number {
  if (chosen !== null) {
    const i = cards.findIndex((c) => c.arrived === chosen);
    if (i >= 0) return i;
  }
  let best = -1;
  for (let i = 0; i < cards.length; i++) {
    const c = cards[i];
    const b = best < 0 ? undefined : cards[best];
    if (c === undefined) continue;
    if (
      b === undefined ||
      (c.urgent && !b.urgent) ||
      (c.urgent === b.urgent && c.arrived > b.arrived)
    )
      best = i;
  }
  return best;
}

export interface SlotQueue {
  /** 1-based place of the shown card, by arrival. */
  readonly pos: number;
  readonly total: number;
  /** Shows the next card (by arrival, round). */
  readonly next: () => void;
}

const NONE: SlotQueue = { pos: 0, total: 0, next: () => undefined };

/**
 * Keeps one card of the frame's panel in view (the rest get `data-queued`) and tells the page the queue's place and
 * size for its «1 з 2» row. Off outside the frame.
 */
export function useSlotQueue(on: boolean, panel: RefObject<HTMLElement | null>): SlotQueue {
  const [view, setView] = useState<{ pos: number; total: number }>({ pos: 0, total: 0 });
  const chosen = useRef<number | null>(null);
  /** The panel's cards in order of arrival, as last laid out; empty while off. */
  const cards = useRef<Element[]>([]);
  const arrival = useRef(new WeakMap<Element, number>());
  const arrivals = useRef(0);
  const apply = useRef<() => void>(() => undefined);
  useLayoutEffect(() => {
    const el = panel.current;
    if (!on || el === null) {
      setView({ pos: 0, total: 0 });
      return;
    }
    const seen = arrival.current;
    const run = (): void => {
      const els = [...el.querySelectorAll(SLOT_CARDS)];
      let fresh = false;
      for (const e of els) {
        if (seen.has(e)) continue;
        seen.set(e, ++arrivals.current);
        fresh = true;
      }
      // A new card is a new look at the slot: the player's turn back to an older one ends.
      if (fresh) chosen.current = null;
      els.sort((a, b) => (seen.get(a) ?? 0) - (seen.get(b) ?? 0));
      cards.current = els;
      const shown = shownCard(
        els.map((e) => ({
          arrived: seen.get(e) ?? 0,
          urgent: e.matches(DECISION_SELECTOR) || e.matches(OPENED),
        })),
        chosen.current,
      );
      els.forEach((e, i) => {
        if (i === shown) e.removeAttribute(QUEUED);
        else if (!e.hasAttribute(QUEUED)) e.setAttribute(QUEUED, '');
      });
      setView((v) =>
        v.pos === shown + 1 && v.total === els.length ? v : { pos: shown + 1, total: els.length },
      );
    };
    apply.current = run;
    run();
    // Attributes are not watched: the queue's own marks would wake it again.
    const watch = new MutationObserver(run);
    watch.observe(el, { childList: true, subtree: true });
    return () => {
      watch.disconnect();
      apply.current = () => undefined;
      for (const e of el.querySelectorAll(`[${QUEUED}]`)) e.removeAttribute(QUEUED);
      cards.current = [];
      chosen.current = null;
    };
  }, [on, panel]);
  const next = useCallback((): void => {
    const els = cards.current;
    if (els.length < 2) return;
    const i = els.findIndex((e) => !e.hasAttribute(QUEUED));
    const after = els[(i + 1) % els.length];
    chosen.current = after === undefined ? null : (arrival.current.get(after) ?? null);
    apply.current();
  }, []);
  return view.total < 2 ? { ...NONE, ...view } : { ...view, next };
}
