/**
 * Overlay layers of «Глина і мед 2.0» (redesign stage 2, line C). Every overlay renders into its own container at the
 * end of <body>. While a modal layer (Modal, sheet) is open, every other child of <body> is `inert`, so pointer, Tab
 * and the screen reader stay inside the top layer; a container marked `data-rl-keep` (the toast stack, popovers) stays
 * live. Modal layers stack: only the top one takes Escape and holds focus, closing it gives the one below back.
 */

const KEEP = 'data-rl-keep';
const stack: HTMLElement[] = [];
/** Body children this module made inert, so it never clears an `inert` someone else set. */
const madeInert = new Set<Element>();
let savedOverflow: string | null = null;

/** A fresh container at the end of <body> for one overlay. `keep`: stays live under a modal layer. */
export function createLayer(
  kind: 'modal' | 'sheet' | 'popover' | 'toast',
  keep = false,
): HTMLElement {
  const el = document.createElement('div');
  el.className = 'rl rl-layer';
  el.dataset['rlLayer'] = kind;
  if (keep) el.setAttribute(KEEP, '');
  document.body.appendChild(el);
  return el;
}

export function removeLayer(el: HTMLElement): void {
  popModal(el);
  el.remove();
}

/** Marks `el` as the top modal layer: the rest of the page goes inert and stops scrolling. */
export function pushModal(el: HTMLElement): void {
  if (stack.includes(el)) return;
  stack.push(el);
  // A layer opened later stays above one opened earlier, even if its container was created first.
  document.body.appendChild(el);
  sync();
}

export function popModal(el: HTMLElement): void {
  const at = stack.indexOf(el);
  if (at === -1) return;
  stack.splice(at, 1);
  sync();
}

export function isTopModal(el: HTMLElement): boolean {
  return stack.length > 0 && stack[stack.length - 1] === el;
}

export function hasModal(): boolean {
  return stack.length > 0;
}

/** Re-applies `inert` after a non-modal layer was added under an open modal. */
export function refreshInert(): void {
  sync();
}

function sync(): void {
  const top = stack[stack.length - 1];
  for (const child of Array.from(document.body.children)) {
    const shouldBeInert = top !== undefined && child !== top && !child.hasAttribute(KEEP);
    if (shouldBeInert && !child.hasAttribute('inert')) {
      child.setAttribute('inert', '');
      madeInert.add(child);
    } else if (!shouldBeInert && madeInert.has(child)) {
      child.removeAttribute('inert');
      madeInert.delete(child);
    }
  }
  for (const el of madeInert) if (!el.isConnected) madeInert.delete(el);
  const root = document.documentElement;
  if (top !== undefined && savedOverflow === null) {
    savedOverflow = root.style.overflow;
    root.style.overflow = 'hidden';
  } else if (top === undefined && savedOverflow !== null) {
    root.style.overflow = savedOverflow;
    savedOverflow = null;
  }
}

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
  '[contenteditable="true"]',
].join(',');

/** Elements Tab reaches inside `root`, in order (hidden ones left out). */
export function focusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => !el.hasAttribute('inert') && el.closest('[hidden],[inert]') === null,
  );
}

/** First focus on open: `[data-autofocus]`, else the first focusable, else the panel itself. */
export function focusFirst(panel: HTMLElement): void {
  const target =
    panel.querySelector<HTMLElement>('[data-autofocus]') ?? focusables(panel)[0] ?? panel;
  target.focus({ preventScroll: true });
}

/** Keeps Tab and Shift+Tab inside `panel` (wraps at the ends). Returns true when it moved focus. */
export function trapTab(
  event: KeyboardEvent | { key: string; shiftKey: boolean; preventDefault(): void },
  panel: HTMLElement,
): boolean {
  if (event.key !== 'Tab') return false;
  const items = focusables(panel);
  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement;
  // A popover opened inside the modal lives in its own kept layer: Tab moves within it, not back into the panel.
  if (active instanceof Element && active.closest(`[${KEEP}]`) !== null) return false;
  if (first === undefined || last === undefined) {
    event.preventDefault();
    panel.focus({ preventScroll: true });
    return true;
  }
  const outside = !(active instanceof Node) || !panel.contains(active);
  if (event.shiftKey && (active === first || active === panel || outside)) {
    event.preventDefault();
    last.focus({ preventScroll: true });
    return true;
  }
  if (!event.shiftKey && (active === last || outside)) {
    event.preventDefault();
    first.focus({ preventScroll: true });
    return true;
  }
  return false;
}

/** The motion mode of the app (#89): `<html data-motion>` or the OS setting. */
export function reducedMotion(): boolean {
  const mode = document.documentElement.dataset['motion'];
  if (mode === 'reduced' || mode === 'none') return true;
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}
