/**
 * Keyboard of the match screen (issue 106 decisions 3, 5; UX v2 §7.3):
 * - Enter on an enabled control is that control (native). Enter off any control is the main action of the moment
 *   (F3); never while a modal card is open. Space is only ever the control under focus.
 * - Enter on a disabled control (spec §25 З10, scenario audit r1 group 7 H4) is the main action only for the action
 *   bar's own buttons (not a decision card's in it), where focus is left on the turn's own button once it is spent (F8: «Завершити хід», then «Кинути»). On any
 *   other disabled control («Збудувати» with no level picked, «Надіслати») it does nothing: pressing a control never
 *   runs a different, irreversible action.
 * - KeyB «Будувати», KeyT «Обмін», Equal/Minus zoom (issue 103) by `code` (so «И» / «Е» on a Ukrainian layout too), unless switched off in
 *   Settings, never inside an input and never with a modifier.
 * The buttons are found in the DOM by `data-key`, so the panels keep their own logic and guards.
 */

/** Controls Enter must leave alone when they are enabled. */
const CONTROL = 'button, a[href], summary, [role="button"], [role="tab"], [role="checkbox"]';
const TYPING = 'input, select, textarea, [contenteditable="true"]';
const MODAL = 'dialog[open], [role="dialog"][aria-modal="true"]';
/**
 * The turn's own spent button (F8: «Завершити хід», «Кинути» once used): a button of the action bar itself, not of a
 * decision card in it (the jail card's «Сплатити» when there is no money must not roll).
 */
const spentMain = (control: Element): boolean =>
  control.closest('.action-bar, [data-key="main"]') !== null &&
  control.closest('.rl-card, .role-pick, [data-testid="jail-card"]') === null;

const enabled = (el: Element | null): el is HTMLElement =>
  el instanceof HTMLElement &&
  el.getAttribute('aria-disabled') !== 'true' &&
  !(el as HTMLButtonElement).disabled;

/**
 * Out of view (round 2 H6): a card waiting in the phone's slot queue, or one an open sheet keeps out of view. Enter
 * never acts on what the player cannot see.
 */
const unseen = (el: HTMLElement): boolean =>
  el.closest('[data-queued]') !== null ||
  (typeof el.checkVisibility === 'function' && !el.checkVisibility({ visibilityProperty: true }));

/** The main action: the enabled primary button of the action bar, when it is in view. */
export function mainAction(doc: Document): HTMLElement | null {
  const all = doc.querySelectorAll('[data-key="main"], .action-bar .rl-cta-md');
  for (const el of all) if (enabled(el) && !unseen(el)) return el;
  return null;
}

export interface KeyOptions {
  readonly shortcuts: boolean;
}

/** Handles one keydown; true when it acted (and prevented the default). */
export function onMatchKey(e: KeyboardEvent, doc: Document, o: KeyOptions): boolean {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return false;
  const target = e.target instanceof Element ? e.target : null;
  if (target?.closest(TYPING)) return false;
  const act = (el: HTMLElement | null): boolean => {
    if (el === null) return false;
    e.preventDefault();
    el.click();
    return true;
  };
  if (e.key === 'Enter') {
    if (doc.querySelector(MODAL) !== null) return false;
    const control = target?.closest(CONTROL) ?? null;
    if (control !== null && (enabled(control) || !spentMain(control))) return false;
    return act(mainAction(doc));
  }
  if (!o.shortcuts) return false;
  // Issue 103 decision 4: «+» / «−» zoom the desktop board (the buttons exist only there); «+» is Shift+Equal on many
  // layouts, so Shift is allowed for these two.
  if (e.code === 'Equal' || e.code === 'NumpadAdd') return act(pick(doc, 'zoomIn'));
  if (e.code === 'Minus' || e.code === 'NumpadSubtract') return act(pick(doc, 'zoomOut'));
  if (e.shiftKey) return false;
  // Scenario r1 g7 M5: B puts focus on «Будувати» once its panel is shown (a hidden tab or sheet takes no focus until
  // the press opens it), so the list it opens is the next Tab. T's button goes away with the draft, which takes the
  // focus itself (TradePanel).
  if (e.code === 'KeyB') return act(focusAfter(pick(doc, 'build'))) || showWhyOff(doc, 'build');
  if (e.code === 'KeyT') return act(pick(doc, 'trade'));
  return false;
}

/**
 * Scenario audit r2 group 7 L-8: B on a «Будувати» that cannot open (no full group) said nothing. Focus goes to the
 * button in view, whose description («build-why») says why; nothing is pressed, so the key still counts as not acted.
 */
function showWhyOff(doc: Document, key: string): false {
  const el = doc.querySelector<HTMLElement>(`[data-key="${key}"]`);
  if (el !== null && el.getAttribute('aria-disabled') === 'true' && !unseen(el)) {
    el.focus({ preventScroll: true });
  }
  return false;
}

function focusAfter(el: HTMLElement | null): HTMLElement | null {
  if (el !== null) requestAnimationFrame(() => el.isConnected && el.focus({ preventScroll: true }));
  return el;
}

function pick(doc: Document, key: string): HTMLElement | null {
  const el = doc.querySelector(`[data-key="${key}"]`);
  return enabled(el) ? el : null;
}

/**
 * F8: at «Твій хід» focus moves to the main action only when it is on the page body or already inside the action
 * bar; anywhere else it stays, and the assertive line tells the player.
 */
export function focusMainOnTurn(doc: Document): boolean {
  const main = mainAction(doc);
  // Scenario audit r3 group 7 L-2: in jail the roll is the card's last button; focus goes to the card's name, so
  // «Сплатити» and the roll are the next Tab stops (Enter there still rolls, as on the button).
  const jail = main
    ?.closest('[data-testid="jail-card"]')
    ?.querySelector<HTMLElement>('.rib h3 > [tabindex="-1"]');
  return focusIfFree(doc, jail ?? main);
}

/**
 * Moves focus to `el` when the player's focus is free (on the page body or in the action bar), as at «Твій хід»
 * (F8). Also used by a timed decision that is not the main button, the role pick (scenario audit r1 group 7 H3).
 */
export function focusIfFree(
  doc: Document,
  el: HTMLElement | null | undefined,
  options?: FocusOptions,
): boolean {
  const at = doc.activeElement;
  const free = at === null || at === doc.body || at.closest('.action-bar') !== null;
  if (!free || el === null || el === undefined) return false;
  el.focus(options);
  return true;
}

/** How long a shown card waits for the focus to come free (the button pressed last can go a moment later). */
const FREE_WAIT_MS = 3000;

/**
 * Scenario audit r3 group 7 M-4: focusIfFree once `el` is in view; a card waiting in the phone's slot queue is checked a
 * few times a second until it comes to the front (or out of a closed panel). Scenario audit r4 group 7 M-4: on a phone «Кинути» sits in the dock,
 * outside the bar, and goes only after the card shows; for up to 3 s after it shows the card takes the focus once it
 * falls to the page (never from where the player has put it). Returns the cancel.
 */
export function focusFreeWhenShown(doc: Document, el: HTMLElement): () => void {
  let poll: number | undefined;
  let shownAt: number | null = null;
  const ready = (): boolean => {
    if (!el.isConnected) return true;
    // Out of view (a queued card, a closed panel): it waits, as focus() would not take.
    if (unseen(el)) return false;
    // The first look counts focus in the bar as free, as everywhere; a later one only focus that fell to the page,
    // so a player who has gone to the bar or elsewhere meanwhile keeps it.
    if (shownAt === null) {
      shownAt = performance.now();
      return focusIfFree(doc, el);
    }
    if (doc.activeElement === null || doc.activeElement === doc.body) {
      el.focus();
      return true;
    }
    return performance.now() - shownAt > FREE_WAIT_MS;
  };
  const id = requestAnimationFrame(() => {
    if (ready()) return;
    poll = window.setInterval(() => {
      if (ready()) window.clearInterval(poll);
    }, 250);
  });
  return () => {
    cancelAnimationFrame(id);
    window.clearInterval(poll);
  };
}

/** Where «До дій» looks after the main action, in this order: the auction's bids, a decision card, the bar, the dock. */
const ACTIONS = [
  '.dock-bids button',
  // The phone's card slot, or the desktop's «Хід» panel.
  ':is(.card-slot, [data-testid="panel-turn"]) :is(.rl-card, .rl2-card) button',
  '.action-bar button',
  '[data-testid="dock-slots"] button',
] as const;

/**
 * «До дій» (spec §25 З41, scenario audit r1 group 7 M6): the skip button at the top of the match moves focus to the
 * main action, else to the first control in view of the auction bids, the newest decision card, the bar or the dock.
 * The player pressed it, so it moves focus from anywhere.
 */
export function focusActions(doc: Document): boolean {
  const main = mainAction(doc);
  if (main !== null) {
    main.focus();
    return true;
  }
  for (const selector of ACTIONS) {
    for (const el of doc.querySelectorAll(selector)) {
      if (enabled(el) && !unseen(el)) {
        el.focus();
        return true;
      }
    }
  }
  return false;
}
