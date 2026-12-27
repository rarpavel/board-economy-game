/**
 * Backlog A20 (scenario audit r6 group 7 M-2, spec §25 З418): with large text on a phone the sheet is a strip under
 * the players, and the build basket opened under its bottom edge (the first «+» took 2–16 swipes).
 */

/** The phone's sheet or the desktop side panel's body: the box that scrolls the basket. */
function viewOf(basket: Element): Element | null {
  return basket.closest('.rl-sheet, .panel-body');
}

/**
 * With its first «+» out of view the basket comes into view, once, when it opens or its sheet is shown again («nearest»:
 * from its top when it is taller than the sheet). A basket already in view stays where it is.
 */
export function showBasket(basket: Element | null): void {
  if (basket === null) return;
  const plus = basket.querySelector('.stepper')?.getBoundingClientRect();
  const view = viewOf(basket);
  if (plus === undefined || view === null) return;
  const v = view.getBoundingClientRect();
  if (plus.top >= v.top && plus.bottom <= v.bottom) return;
  // Up and down only: a sheet a long word makes a few pixels too narrow must not slide sideways (scrollIntoView would).
  const b = basket.getBoundingClientRect();
  view.scrollTop += b.height > v.height || b.top < v.top ? b.top - v.top : b.bottom - v.bottom;
}

/** The «−» just tapped (or «+») stays above the foot that sticks over the rows once a level is in. */
export function keepAboveFoot(basket: Element | null, cell: number): void {
  if (basket === null) return;
  const step = basket.querySelector(`.stepper[data-cell="${cell}"]`);
  const foot = basket.querySelector('.basket-foot');
  const view = viewOf(basket);
  if (step === null || foot === null || view === null) return;
  // The foot sticks no higher than the basket's top: while the basket starts low in the sheet the foot scrolls with the
  // rows, so a second step (rarely a third) takes what the first could not.
  for (let i = 0; i < 3; i += 1) {
    const over = step.getBoundingClientRect().bottom + 8 - foot.getBoundingClientRect().top;
    const before = view.scrollTop;
    if (over <= 0) return;
    view.scrollTop += over;
    if (view.scrollTop === before) return;
  }
}

/** «Майно» from the basket: the list under it comes to the top of the sheet, clear of the sticky buy line (З467). */
export function showHoldings(list: Element | null): void {
  const view = list === null ? null : viewOf(list);
  if (list === null || view === null) return;
  const line = view.querySelector('.buy-gap')?.getBoundingClientRect().height ?? 0;
  view.scrollTop += list.getBoundingClientRect().top - view.getBoundingClientRect().top - line - 8;
}
