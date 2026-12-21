// @vitest-environment jsdom
/**
 * Round 2 H2 (phone frame): the reactions picker closes on Esc and on a tap outside it, not on a tap of the dock slot
 * that toggles it; the page may hold its open state.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { ReactionPicker } from './ReactionPicker.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const picker = (): Element | null => document.querySelector('.reaction-picker');
const down = (el: Element): void => {
  el.dispatchEvent(new Event('pointerdown', { bubbles: true }));
};

describe('ReactionPicker closing (round 2 H2)', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    document.body.innerHTML =
      '<button data-testid="dock-reactions">Реакції</button><p id="away">x</p>';
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = '';
  });

  const open = (): HTMLButtonElement => {
    const b = document.querySelector<HTMLButtonElement>('button[data-key="reactions"]');
    if (b === null) throw new Error('no reactions button');
    act(() => b.click());
    return b;
  };

  it('Esc closes it', () => {
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <ReactionPicker onReact={() => undefined} />
        </I18nProvider>,
      ),
    );
    open();
    expect(picker()).not.toBeNull();
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(picker()).toBeNull();
  });

  it('a tap outside closes it; a tap inside or on the dock slot does not', () => {
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <ReactionPicker onReact={() => undefined} />
        </I18nProvider>,
      ),
    );
    open();
    const row = picker()?.querySelector('.reaction-row');
    if (row == null) throw new Error('no row');
    act(() => down(row));
    expect(picker()).not.toBeNull();
    const slot = document.querySelector('[data-testid="dock-reactions"]');
    if (slot === null) throw new Error('no slot');
    act(() => down(slot));
    expect(picker()).not.toBeNull();
    const away = document.getElementById('away');
    if (away === null) throw new Error('no away');
    act(() => down(away));
    expect(picker()).toBeNull();
  });

  it('held by the page: the page is told, and its state is shown', () => {
    const change = vi.fn();
    const view = (open: boolean) => (
      <I18nProvider locale="uk">
        <ReactionPicker onReact={() => undefined} open={open} onOpenChange={change} />
      </I18nProvider>
    );
    act(() => root.render(view(false)));
    open();
    expect(change).toHaveBeenLastCalledWith(true);
    expect(picker()).toBeNull();
    act(() => root.render(view(true)));
    expect(picker()).not.toBeNull();
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(change).toHaveBeenLastCalledWith(false);
  });
});
