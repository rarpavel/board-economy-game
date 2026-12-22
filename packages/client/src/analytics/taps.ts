/**
 * Plan «Аналітика гравців» (22.12): where players tap. One capture listener on the page reads the test id of the
 * tapped control (a constant of the code, never user text) and the screen it is on, counts them, and hands the
 * counts to analytics once a minute and when the page hides: one `ui_tap` per screen and target, not one per tap.
 * Island cells come from the match (`cellTap`), with whether it was the player's own turn. These events leave only
 * with consent given: before an answer they are dropped, not kept in the device buffer.
 */
import { EVENT_PROPS, type EventProps } from '@rollisle/protocol';
import { analytics } from './instance.ts';

export type Screen = EventProps<'screen_view'>['screen'];

const FLUSH_MS = 60_000;

let screen: Screen | null = null;
const taps = new Map<string, number>();
const cells = new Map<string, number>();
let started = false;

/** The screen on view; a change is a `screen_view`. */
export function setScreen(next: Screen): void {
  if (next === screen) return;
  screen = next;
  if (analytics().consent() === 'granted') analytics().track('screen_view', { screen: next });
}

/** An island cell opened in a match (board, holdings or «План»). */
export function cellTap(cell: number, ownTurn: boolean): void {
  if (analytics().consent() !== 'granted') return;
  const k = `${cell}|${ownTurn ? 1 : 0}`;
  cells.set(k, (cells.get(k) ?? 0) + 1);
}

/** The test id of the tapped control, or null for a tap outside any. */
export function tapTarget(el: Element | null): string | null {
  const id = el?.closest('[data-testid]')?.getAttribute('data-testid') ?? null;
  return id !== null && EVENT_PROPS.ui_tap.shape.target.safeParse(id).success ? id : null;
}

function onTap(e: Event): void {
  if (screen === null || analytics().consent() !== 'granted') return;
  const target = tapTarget(e.target instanceof Element ? e.target : null);
  if (target === null) return;
  const k = `${screen}|${target}`;
  taps.set(k, (taps.get(k) ?? 0) + 1);
}

/** Hands the counts to analytics and starts over. */
export function flushTaps(): void {
  if (analytics().consent() !== 'granted') {
    taps.clear();
    cells.clear();
    return;
  }
  for (const [k, n] of taps) {
    const [s, target] = k.split('|') as [Screen, string];
    analytics().track('ui_tap', { screen: s, target, n });
  }
  for (const [k, n] of cells) {
    const [cell, own] = k.split('|');
    analytics().track('cell_tap', { cell: Number(cell), own_turn: own === '1', n });
  }
  taps.clear();
  cells.clear();
}

/** Once per page, from the app root; the root also flushes when the page hides, before `Analytics.hidden`. */
export function startTaps(doc: Document = document): void {
  if (started) return;
  started = true;
  doc.addEventListener('click', onTap, { capture: true, passive: true });
  setInterval(flushTaps, FLUSH_MS);
}
