/**
 * Keyboard for a `role="tablist"` row (issue 105, Z12, WAI-ARIA tabs pattern): only the selected tab is in the Tab
 * order; Left/Right move to the previous/next tab (wrapping), Home/End to the first/last, and the tab reached is
 * selected at once. Enter/Space select through the button's own click. Focus follows the selected tab, so an owner
 * that refuses a switch (the own debt holds «Моє майно») keeps focus and selection together.
 */
import type { KeyboardEvent } from 'react';
import { flushSync } from 'react-dom';

/** `tabIndex` of a tab: the selected one takes focus from Tab, the others through the arrows. */
export function tabIndexOf(selected: boolean): 0 | -1 {
  return selected ? 0 : -1;
}

/** Index the key moves to from `at` among `count` tabs, or null for any other key. */
export function nextTab(key: string, at: number, count: number): number | null {
  if (count === 0) return null;
  switch (key) {
    case 'ArrowRight':
      return (at + 1) % count;
    case 'ArrowLeft':
      return (at - 1 + count) % count;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}

/** `onKeyDown` of the tablist: moves focus to the tab the key points at and selects it. */
export function onTablistKey<T extends string>(
  ids: readonly T[],
  current: T,
  select: (id: T) => void,
): (e: KeyboardEvent<HTMLElement>) => void {
  return (e) => {
    const to = nextTab(e.key, Math.max(0, ids.indexOf(current)), ids.length);
    if (to === null) return;
    e.preventDefault();
    const id = ids[to];
    if (id === undefined) return;
    const list = e.currentTarget;
    flushSync(() => select(id));
    list.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
  };
}
