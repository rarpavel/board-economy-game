// @vitest-environment jsdom
/**
 * UI redesign M3: in the compact (phone frame) row the own chip says «Ти», the open chip's role, «Запас» and menu sit in
 * `.player-more`, and a tap elsewhere or Esc closes it, Esc returning focus to the avatar.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { PlayerPanel } from './PlayerPanel.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const state = {
  status: 'playing',
  turn: null,
  seats: [
    { seat: 0, cash: 1800, role: 'builder', status: 'active' },
    { seat: 1, cash: 500, role: null, status: 'active' },
  ],
} as unknown as State;

describe('compact player card (M3)', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  const render = (compact: boolean) =>
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <PlayerPanel
            state={state}
            you={0}
            compact={compact}
            zapas={new Map([[1, 90_000]])}
            onToggleMute={() => undefined}
          />
        </I18nProvider>,
      ),
    );
  const li = (seat: number) => host.querySelector<HTMLLIElement>(`li[data-seat="${seat}"]`);

  it('the own chip wears «Ти» and is named for the screen reader; the card only when compact', () => {
    // M4b: the desktop row says «Ти» too; the «Запас» card stays a compact-only thing.
    render(false);
    expect(li(0)?.querySelector('.you-tag')?.textContent).toBe('Ти');
    expect(li(1)?.querySelector('.you-tag')).toBeNull();
    expect(host.querySelector('.player-more')).toBeNull();
    render(true);
    expect(li(0)?.querySelector('.you-tag')?.textContent).toBe('Ти');
    expect(li(1)?.querySelector('.you-tag')).toBeNull();
    expect(li(0)?.querySelector('.avatar-menu')?.getAttribute('aria-label')).toMatch(
      /^Ти: .+, готівка 1\s?800$/,
    );
  });

  it('the open card holds the role, «Запас» and the menu; a tap elsewhere closes it', () => {
    render(true);
    act(() => li(1)?.querySelector<HTMLButtonElement>('.avatar-menu')?.click());
    const more = li(1)?.querySelector('.player-more');
    expect(more?.querySelector('[data-testid="zapas"]')?.textContent).toBe('запас 1:30');
    expect(more?.querySelector('.mute-toggle')).not.toBeNull();
    act(() => {
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    });
    expect(li(1)?.dataset['open']).toBeUndefined();
  });

  it('Esc closes the card and gives focus back to the avatar', () => {
    render(true);
    const avatar = li(1)?.querySelector<HTMLButtonElement>('.avatar-menu');
    act(() => avatar?.click());
    li(1)?.querySelector<HTMLButtonElement>('.mute-toggle')?.focus();
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(li(1)?.dataset['open']).toBeUndefined();
    expect(document.activeElement).toBe(li(1)?.querySelector('.avatar-menu'));
  });
});
