/**
 * Round 2 H6 (u2 H1, plan decision 3): the phone's card slot shows one card at a time. Two cards at once (a buy card
 * and a trade draft, a buy card and a picked cell) used to stack in the slot and push the turn's main button under the
 * dock or off the screen. Now the others wait, out of view, behind «1 з 2 · Далі в черзі».
 *
 * The cards are the slot's cards and the decision cards of the action bar. The one shown is the one the player turned
 * to with «Далі в черзі», while it is there; else the newest card that asks for a decision or that the player opened
 * (a picked cell, a trade draft); else the newest card. Each new card is shown first, unless it only informs (a hint,
 * a drawn event) and a decision is up. The queue does not decide when a card shows (line B), only where.
 *
 * Re-audit r3 (i2 M5, u4 M10): a cell picked on the board while a decision is up waits behind the decision (a tap that
 * looks at the island must not hide «Купити» while its timer runs); a trade draft the player opened («Хочу це») is
 * still shown first, decision or not. The row names the card «далі» turns to (u2 L12).
 */
import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { DECISION_SELECTOR } from './useMatchFrame.ts';

/** Cards that take the slot, inside the frame's `.match-area--panel`. A trade panel's cards each count. */
export const SLOT_CARDS =
  '.card-slot > :not(.trade-panel), .card-slot > .trade-panel > .trade-card, .action-bar > .rl-card, .action-bar > .role-pick, .action-bar > [data-testid="jail-card"]';

/** A card the player opened on purpose: theirs to read now. */
const OPENED = '.trade-draft';

/**
 * Re-audit r5 u2 M1: held sideways an open trade draft takes the whole column, «Кинути» included. The own turn's first
 * roll counts there as a decision: the draft waits behind it in the queue (what the player typed is kept).
 */
const ROLL = '.action-bar > .turn-go';

/** A cell picked on the board: shown first unless a decision is up. */
const PICKED = '.cell-card';

/**
 * Scenario audit r5 g2 M-1 (З387): «Суперник вийшов · Грати далі» has no timer. Arriving during an auction, a debt or
 * an incoming offer it waits behind that card, whose lot and seconds must stay in view; alone it is shown first.
 */
const PLAY_ON = '[data-testid="play-on"]';

export const FOCUSABLE = 'button:not([disabled]), [href], input, select, textarea, [tabindex="0"]';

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

/** A card's name for the queue row: its heading. */
export function cardName(card: Element): string | null {
  // UI re-audit r6 H1: the sideways roll is a bare button; its label names it («Назад: Кинути»).
  const text =
    (card instanceof HTMLButtonElement
      ? card.textContent
      : card.querySelector('h2, h3')?.textContent
    )?.trim() ?? '';
  return text === '' ? null : text;
}

export interface SlotQueue {
  /** 1-based place of the shown card, by arrival. */
  readonly pos: number;
  readonly total: number;
  /** The name of the card «далі» shows; null when it has no heading. */
  readonly nextName: string | null;
  /** Shows the next card (by arrival, round). */
  readonly next: () => void;
}

const NONE: SlotQueue = { pos: 0, total: 0, nextName: null, next: () => undefined };

interface View {
  readonly pos: number;
  readonly total: number;
  readonly nextName: string | null;
}

/**
 * Keeps one card of the frame's panel in view (the rest get `data-queued`) and tells the page the queue's place and
 * size for its «1 з 2» row. Off outside the frame.
 */
export function useSlotQueue(on: boolean, panel: RefObject<HTMLElement | null>): SlotQueue {
  const [view, setView] = useState<View>({ pos: 0, total: 0, nextName: null });
  const chosen = useRef<number | null>(null);
  /** The panel's cards in order of arrival, as last laid out; empty while off. */
  const cards = useRef<Element[]>([]);
  const arrival = useRef(new WeakMap<Element, number>());
  const arrivals = useRef(0);
  const apply = useRef<() => void>(() => undefined);
  useLayoutEffect(() => {
    const el = panel.current;
    if (!on || el === null) {
      setView({ pos: 0, total: 0, nextName: null });
      return;
    }
    const seen = arrival.current;
    const run = (): void => {
      // Only beside a draft: a cell picked before the roll stays in view as before.
      const sideways = el.closest('.phoneLandscape') !== null && el.querySelector(OPENED) !== null;
      const els = [...el.querySelectorAll(sideways ? `${SLOT_CARDS}, ${ROLL}` : SLOT_CARDS)];
      const decision = (e: Element): boolean =>
        (e.matches(DECISION_SELECTOR) && !e.matches(PLAY_ON)) || (sideways && e.matches(ROLL));
      const decisionUp = els.some(decision);
      const urgent = (e: Element): boolean =>
        decision(e) ||
        e.matches(OPENED) ||
        (!decisionUp && (e.matches(PICKED) || e.matches(PLAY_ON)));
      // A card React draws again (a choice card on each room update) keeps its place: same test id, the old one gone.
      const gone = new Map<string, number>();
      for (const e of cards.current) {
        const id = e.getAttribute('data-testid');
        if (id !== null && !e.isConnected) gone.set(id, seen.get(e) ?? 0);
      }
      let fresh = false;
      // UI re-audit r6 H1: sideways, a draft opened on the own turn and the roll enter the queue in the same pass. The
      // roll is older (it was on screen first), so the draft the player just opened is the newer card and is shown.
      const arriving = [...els].sort((a, b) => Number(b.matches(ROLL)) - Number(a.matches(ROLL)));
      for (const e of arriving) {
        if (seen.has(e)) continue;
        const again = gone.get(e.getAttribute('data-testid') ?? '');
        if (again !== undefined) {
          seen.set(e, again);
          continue;
        }
        seen.set(e, ++arrivals.current);
        // A new decision, or a card the player opened, is a new look at the slot: the turn back to an older one ends.
        // A card that only informs waits behind the player's choice.
        if (urgent(e)) fresh = true;
      }
      if (fresh) chosen.current = null;
      els.sort((a, b) => (seen.get(a) ?? 0) - (seen.get(b) ?? 0));
      // An element that left the queue but stays on the page (the roll once the sideways draft is gone) shows again.
      for (const e of cards.current) if (!els.includes(e)) e.removeAttribute(QUEUED);
      cards.current = els;
      const shown = shownCard(
        els.map((e) => ({
          arrived: seen.get(e) ?? 0,
          urgent: urgent(e),
        })),
        chosen.current,
      );
      // Focus in a card that steps out of view goes to the card shown (round 2 H6, a11y).
      const active = document.activeElement;
      let lost = false;
      els.forEach((e, i) => {
        if (i === shown) e.removeAttribute(QUEUED);
        else if (!e.hasAttribute(QUEUED)) {
          if (active !== null && e.contains(active)) lost = true;
          e.setAttribute(QUEUED, '');
        }
      });
      if (lost) els[shown]?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
      const after = els.length < 2 ? undefined : els[(shown + 1) % els.length];
      const nextName = after === undefined ? null : cardName(after);
      setView((v) =>
        v.pos === shown + 1 && v.total === els.length && v.nextName === nextName
          ? v
          : { pos: shown + 1, total: els.length, nextName },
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
