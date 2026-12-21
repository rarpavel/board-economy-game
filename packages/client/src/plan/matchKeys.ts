/**
 * Keyboard of the match screen (issue 106 decisions 3, 5; UX v2 §7.3):
 * - Enter on an enabled control is that control (native). Enter elsewhere, or on a disabled control, is the main
 *   action of the moment (F3); never while a modal card is open. Space is only ever the control under focus.
 * - KeyB «Будувати», KeyT «Обмін», Equal/Minus zoom (issue 103) by `code` (so «И» / «Е» on a Ukrainian layout too), unless switched off in
 *   Settings, never inside an input and never with a modifier.
 * The buttons are found in the DOM by `data-key`, so the panels keep their own logic and guards.
 */

/** Controls Enter must leave alone when they are enabled. */
const CONTROL = 'button, a[href], summary, [role="button"], [role="tab"], [role="checkbox"]';
const TYPING = 'input, select, textarea, [contenteditable="true"]';
const MODAL = 'dialog[open], [role="dialog"][aria-modal="true"]';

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
  const all = doc.querySelectorAll('[data-key="main"], .action-bar button.primary');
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
    if (control !== null && enabled(control)) return false;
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
  const at = doc.activeElement;
  const free = at === null || at === doc.body || at.closest('.action-bar') !== null;
  const main = mainAction(doc);
  if (!free || main === null) return false;
  main.focus();
  return true;
}
