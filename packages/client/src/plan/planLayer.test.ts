// @vitest-environment jsdom
import { virtual } from '@guidepup/virtual-screen-reader';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountPlanLayer, type PlanLayer, type PlanState } from './planLayer.ts';

const TEXT = { actions: 'Дії', field: 'Поле', journal: 'Журнал' };
const CELLS = Array.from({ length: 32 }, (_, i) => `${i}. Клітинка ${i}`);

function state(overrides: Partial<PlanState> = {}): PlanState {
  return {
    actions: [
      { id: 'roll', label: 'Кинути кубики', primary: true },
      { id: 'end', label: 'Завершити хід', disabled: true },
    ],
    cells: CELLS,
    journal: ['Партія почалась'],
    ...overrides,
  };
}

function key(target: Element | Document, code: string, keyName = code): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    key: keyName,
    code,
    bubbles: true,
    cancelable: true,
  });
  target.dispatchEvent(event);
  return event;
}

function cellButtons(): HTMLButtonElement[] {
  return [...document.querySelectorAll<HTMLButtonElement>('section li > button')];
}

describe('mountPlanLayer', () => {
  let root: HTMLElement;
  let layer: PlanLayer;
  const onAction = vi.fn<(id: string) => void>();
  const onCellActivate = vi.fn<(index: number) => void>();
  const onCellFocus = vi.fn<(index: number) => void>();

  beforeEach(() => {
    document.body.innerHTML = '<canvas aria-hidden="true"></canvas><main id="plan"></main>';
    root = document.getElementById('plan') as HTMLElement;
    layer = mountPlanLayer(root, { text: TEXT, onAction, onCellActivate, onCellFocus });
    layer.render(state());
  });

  afterEach(() => {
    layer.destroy();
    vi.clearAllMocks();
  });

  it('renders landmarks in the focus order of ux-spec-v2 §7.1 and 32 named cells', () => {
    const labels = [...root.querySelectorAll('section')].map(
      (s) => document.getElementById(s.getAttribute('aria-labelledby') ?? '')?.textContent,
    );
    expect(labels).toEqual(['Дії', 'Поле', 'Журнал']);
    expect(cellButtons().map((b) => b.textContent)).toEqual(CELLS);
  });

  it('gives the field a single Tab stop and moves it with arrows, Home and End, wrapping around the board', () => {
    expect(cellButtons().filter((b) => b.tabIndex === 0)).toHaveLength(1);
    layer.focusCell(0);
    key(document.activeElement as Element, 'ArrowDown');
    expect(document.activeElement?.textContent).toBe(CELLS[1]);
    key(document.activeElement as Element, 'ArrowUp');
    key(document.activeElement as Element, 'ArrowUp');
    expect(document.activeElement?.textContent).toBe(CELLS[31]);
    key(document.activeElement as Element, 'Home');
    expect(document.activeElement?.textContent).toBe(CELLS[0]);
    key(document.activeElement as Element, 'End');
    expect(document.activeElement?.textContent).toBe(CELLS[31]);
    expect(
      cellButtons()
        .filter((b) => b.tabIndex === 0)
        .map((b) => b.textContent),
    ).toEqual([CELLS[31]]);
    expect(onCellFocus).toHaveBeenLastCalledWith(31);
  });

  it('activates a cell by click (what Enter and Space on a native button do)', () => {
    cellButtons()[12]?.click();
    expect(onCellActivate).toHaveBeenCalledWith(12);
  });

  it('Enter outside any control runs the primary action; Enter on a control does not (D209)', () => {
    key(document.body, 'Enter');
    expect(onAction).toHaveBeenCalledWith('roll');
    onAction.mockClear();
    layer.focusCell(3);
    key(document.activeElement as Element, 'Enter');
    expect(onAction).not.toHaveBeenCalled();
  });

  it('Enter does not run the primary action while a modal card is open', () => {
    const dialog = document.createElement('dialog');
    dialog.setAttribute('open', '');
    document.body.append(dialog);
    key(document.body, 'Enter');
    expect(onAction).not.toHaveBeenCalled();
    dialog.remove();
  });

  it('Enter on a disabled control falls through to the primary action', () => {
    root.querySelector<HTMLButtonElement>('button[data-action="end"]')?.focus();
    key(document.activeElement as Element, 'Enter');
    expect(onAction).toHaveBeenCalledWith('roll');
  });

  it('keeps a disabled action focusable and ignores its activation', () => {
    const end = root.querySelector<HTMLButtonElement>('button[data-action="end"]');
    expect(end?.getAttribute('aria-disabled')).toBe('true');
    end?.focus();
    end?.click();
    expect(document.activeElement).toBe(end);
    expect(onAction).not.toHaveBeenCalled();
  });

  it('keeps focus on an action button across a re-render', () => {
    const end = root.querySelector<HTMLButtonElement>('button[data-action="end"]');
    end?.focus();
    layer.render(
      state({
        actions: [
          { id: 'roll', label: 'Кинути кубики', disabled: true },
          { id: 'end', label: 'Завершити хід', primary: true },
        ],
      }),
    );
    expect(document.activeElement).toBe(end);
    expect(end?.hasAttribute('aria-disabled')).toBe(false);
  });

  it('updates cell names in place so focus survives a state change', () => {
    layer.focusCell(5);
    const focused = document.activeElement;
    layer.render(state({ cells: CELLS.map((c, i) => (i === 5 ? `${c}; тут: ти` : c)) }));
    expect(document.activeElement).toBe(focused);
    expect(focused?.textContent).toBe('5. Клітинка 5; тут: ти');
  });

  it('reads through a virtual screen reader: canvas hidden, landmarks and cell names spoken, live regions announced', async () => {
    await virtual.start({ container: document.body });
    try {
      for (let i = 0; i < 12; i += 1) await virtual.next();
      layer.announce('Ти: 4 і 3, клітинка 7, Чутки з базару', 'polite');
      layer.announce('Твій хід', 'assertive');
      layer.announce('Твій хід', 'assertive');
      const log = await virtual.spokenPhraseLog();
      expect(log.join('\n')).not.toMatch(/canvas|image/i);
      expect(log).toContain('region, Дії');
      expect(log).toContain('heading, Дії, level 2');
      expect(log).toContain('button, Кинути кубики');
      expect(log).toContain('region, Поле');
      expect(log).toContain('button, 0. Клітинка 0');
      expect(log).toContain('polite: Ти: 4 і 3, клітинка 7, Чутки з базару');
      expect(log.filter((p) => p === 'assertive: Твій хід')).toHaveLength(2);
    } finally {
      await virtual.stop();
    }
  });
});
