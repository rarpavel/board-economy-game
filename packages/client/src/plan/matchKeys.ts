/**
 * Keyboard of the match screen (issue 106 decisions 3, 5; UX v2 §7.3):
 * - Enter on an enabled control is that control (native). Enter off any control is the main action of the moment
 *   (F3); never while a modal card is open. Space is only ever the control under focus.
 * - Enter on a disabled control (spec §25 З7, scenario audit r1 group 7 H4) is the main action only inside the action
 *   bar, where focus is left on the turn's own button once it is spent (F8: «Завершити хід», then «Кинути»). On any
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
/** Where the turn's main button lives: a spent button there still hands Enter on to the next main action. */
const MAIN_HOME = '.action-bar, [data-key="main"]';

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
    if (control !== null && (enabled(control) || control.closest(MAIN_HOME) === null)) return false;
    return act(mainAction(doc));
  }
  if (!o.shortcuts) return false;
  // Issue 103 decision 4: «+» / «−» zoom the desktop board (the buttons exist only there); «+» is Shift+Equal on many
  // layouts, so Shift is allowed for these two.
  if (e.code === 'Equal' || e.code === 'NumpadAdd') return act(pick(doc, 'zoomIn'));
  if (e.code === 'Minus' || e.code === 'NumpadSubtract') return act(pick(doc, 'zoomOut'));
  if (e.shiftKey) return false;
  if (e.code === 'KeyB') return act(pick(doc, 'build'));
  if (e.code === 'KeyT') return act(pick(doc, 'trade'));
  return false;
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
  return focusIfFree(doc, mainAction(doc));
}

/**
 * Moves focus to `el` when the player's focus is free (on the page body or in the action bar), as at «Твій хід»
 * (F8). Also used by a timed decision that is not the main button, the role pick (scenario audit r1 group 7 H3).
 */
export function focusIfFree(doc: Document, el: HTMLElement | null | undefined): boolean {
  const at = doc.activeElement;
  const free = at === null || at === doc.body || at.closest('.action-bar') !== null;
  if (!free || el === null || el === undefined) return false;
  el.focus();
  return true;
}
