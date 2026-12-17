/**
 * DOM layer of «План» (docs/product/ux-spec-v2.md §7): the accessible mirror of the
 * board that lives next to the PixiJS canvas. Spike for issue #10, see docs/adr/0007.
 *
 * Framework-free on purpose: the spike answers whether the DOM mirror works with
 * screen readers and keyboards, not how React renders it.
 */

export type Politeness = 'polite' | 'assertive';

export interface PlanAction {
  readonly id: string;
  readonly label: string;
  /** The main action of the moment: Enter outside any control triggers it (D209). */
  readonly primary?: boolean;
  readonly disabled?: boolean;
}

export interface PlanState {
  readonly actions: readonly PlanAction[];
  /** Accessible names of the 32 cells in move order (texts-v1 §7). */
  readonly cells: readonly string[];
  /** Newest first (ux-spec-v2 §7.1 item 6). */
  readonly journal: readonly string[];
}

export interface PlanLayerOptions {
  readonly text: { readonly actions: string; readonly field: string; readonly journal: string };
  readonly onAction: (id: string) => void;
  readonly onCellActivate: (index: number) => void;
  /** Lets the diorama highlight the focused cell for sighted keyboard users. */
  readonly onCellFocus?: (index: number) => void;
}

export interface PlanLayer {
  render(state: PlanState): void;
  announce(text: string, politeness: Politeness): void;
  focusCell(index: number): void;
  destroy(): void;
}

/** Live region keeps a few nodes so a repeated identical phrase is still an addition. */
const LIVE_NODES_KEPT = 3;

const VISUALLY_HIDDEN =
  'position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0';

const INTERACTIVE =
  'button, a[href], input, select, textarea, summary, [tabindex]:not([tabindex="-1"]), dialog';

let nextId = 0;

/** Landmark named by a visible heading: screen readers list it both as a region and as a heading. */
function section(doc: Document, label: string): HTMLElement {
  nextId += 1;
  const heading = doc.createElement('h2');
  heading.id = `plan-heading-${nextId}`;
  heading.textContent = label;
  const el = doc.createElement('section');
  el.setAttribute('aria-labelledby', heading.id);
  el.append(heading);
  return el;
}

function liveRegion(doc: Document, politeness: Politeness): HTMLElement {
  const el = doc.createElement('div');
  el.setAttribute('aria-live', politeness);
  el.setAttribute('aria-relevant', 'additions text');
  el.style.cssText = VISUALLY_HIDDEN;
  return el;
}

export function mountPlanLayer(root: HTMLElement, options: PlanLayerOptions): PlanLayer {
  const doc = root.ownerDocument;

  const actionsSection = section(doc, options.text.actions);
  const fieldSection = section(doc, options.text.field);
  const fieldList = doc.createElement('ol');
  fieldSection.append(fieldList);
  const journalSection = section(doc, options.text.journal);
  const journalList = doc.createElement('ol');
  journalSection.append(journalList);
  const live: Record<Politeness, HTMLElement> = {
    polite: liveRegion(doc, 'polite'),
    assertive: liveRegion(doc, 'assertive'),
  };
  // Live regions exist before their first message, otherwise VoiceOver and TalkBack skip it.
  root.append(actionsSection, fieldSection, journalSection, live.polite, live.assertive);

  let actions: readonly PlanAction[] = [];
  const cellButtons: HTMLButtonElement[] = [];
  let activeCell = 0;

  function setActiveCell(index: number): void {
    const prev = cellButtons[activeCell];
    if (prev) prev.tabIndex = -1;
    activeCell = index;
    const next = cellButtons[activeCell];
    if (next) next.tabIndex = 0;
  }

  function focusCell(index: number): void {
    const count = cellButtons.length;
    if (count === 0) return;
    setActiveCell(((index % count) + count) % count);
    cellButtons[activeCell]?.focus();
  }

  function onActionClick(event: Event): void {
    const button = event.currentTarget as HTMLButtonElement;
    if (button.getAttribute('aria-disabled') === 'true') return;
    const id = button.dataset['action'];
    if (id !== undefined) options.onAction(id);
  }

  function onFieldKeyDown(event: KeyboardEvent): void {
    const keys: Record<string, number | undefined> = {
      ArrowDown: activeCell + 1,
      ArrowRight: activeCell + 1,
      ArrowUp: activeCell - 1,
      ArrowLeft: activeCell - 1,
      Home: 0,
      End: cellButtons.length - 1,
    };
    const target = keys[event.key];
    if (target === undefined) return;
    event.preventDefault();
    focusCell(target);
  }

  function onFieldFocusIn(event: FocusEvent): void {
    const index = cellButtons.indexOf(event.target as HTMLButtonElement);
    if (index < 0) return;
    setActiveCell(index);
    options.onCellFocus?.(index);
  }

  /** D209: Enter = main action when focus is on no enabled control; Space and Enter on a control stay native. */
  function onDocumentKeyDown(event: KeyboardEvent): void {
    // key, not code: some virtual keyboards send an empty code for Enter.
    if (event.key !== 'Enter') return;
    if (event.defaultPrevented || event.repeat) return;
    // A modal card owns the keyboard: never roll behind it.
    if (doc.querySelector('dialog[open]') !== null) return;
    const control = event.target instanceof Element ? event.target.closest(INTERACTIVE) : null;
    // A control under focus keeps native Enter, unless it is disabled: then Enter falls through to the
    // main action, so «Завершити хід» left under focus does not swallow Enter on the next turn.
    if (control !== null && control.getAttribute('aria-disabled') !== 'true') return;
    const primary = actions.find((a) => a.primary === true && a.disabled !== true);
    if (primary === undefined) return;
    event.preventDefault();
    options.onAction(primary.id);
  }

  fieldList.addEventListener('keydown', onFieldKeyDown);
  fieldList.addEventListener('focusin', onFieldFocusIn);
  doc.addEventListener('keydown', onDocumentKeyDown);

  function renderActions(next: readonly PlanAction[]): void {
    const existing = new Map<string, HTMLButtonElement>();
    for (const el of actionsSection.querySelectorAll<HTMLButtonElement>('button[data-action]')) {
      existing.set(el.dataset['action'] ?? '', el);
    }
    const wanted: HTMLButtonElement[] = next.map((action) => {
      let button = existing.get(action.id);
      if (button === undefined) {
        button = doc.createElement('button');
        button.type = 'button';
        button.dataset['action'] = action.id;
        button.addEventListener('click', onActionClick);
      }
      existing.delete(action.id);
      button.textContent = action.label;
      // aria-disabled, not disabled: a disabled button drops focus to <body> mid-turn.
      if (action.disabled === true) button.setAttribute('aria-disabled', 'true');
      else button.removeAttribute('aria-disabled');
      return button;
    });
    for (const stale of existing.values()) stale.remove();
    // Move nodes only when the order changes: re-inserting the focused button drops focus to <body>.
    // Children: the heading first, then the buttons.
    wanted.forEach((button, index) => {
      const atIndex = actionsSection.children[index + 1] ?? null;
      if (atIndex !== button) actionsSection.insertBefore(button, atIndex);
    });
    actions = next;
  }

  function renderCells(labels: readonly string[]): void {
    while (cellButtons.length < labels.length) {
      const index = cellButtons.length;
      const item = doc.createElement('li');
      const button = doc.createElement('button');
      button.type = 'button';
      button.tabIndex = index === activeCell ? 0 : -1;
      button.addEventListener('click', () => options.onCellActivate(index));
      item.append(button);
      fieldList.append(item);
      cellButtons.push(button);
    }
    labels.forEach((label, index) => {
      const button = cellButtons[index];
      // Update in place: replacing the node would drop focus and re-read the whole list.
      if (button && button.textContent !== label) button.textContent = label;
    });
  }

  function renderJournal(entries: readonly string[]): void {
    journalList.replaceChildren(
      ...entries.map((entry) => {
        const item = doc.createElement('li');
        item.textContent = entry;
        return item;
      }),
    );
  }

  return {
    render(state) {
      renderActions(state.actions);
      renderCells(state.cells);
      renderJournal(state.journal);
    },
    announce(text, politeness) {
      const region = live[politeness];
      const node = doc.createElement('p');
      node.textContent = text;
      region.append(node);
      while (region.childElementCount > LIVE_NODES_KEPT) region.firstElementChild?.remove();
    },
    focusCell,
    destroy() {
      doc.removeEventListener('keydown', onDocumentKeyDown);
      root.replaceChildren();
    },
  };
}
