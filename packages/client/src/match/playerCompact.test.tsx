// @vitest-environment jsdom
/** D207 / issue 105: the compact phone row makes every avatar a button; the open one carries `data-open`. */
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
    { seat: 0, cash: 300, role: null, status: 'active' },
    { seat: 1, cash: 500, role: null, status: 'active' },
  ],
} as unknown as State;

describe('compact player row', () => {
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
            zapas={new Map([[0, 90_000]])}
            onToggleMute={() => undefined}
          />
        </I18nProvider>,
      ),
    );
  const own = () => host.querySelector<HTMLLIElement>('li.you');

  it('the own avatar is a button only when compact, and opens without a mute action', () => {
    render(false);
    expect(own()?.querySelector('.avatar-menu')).toBeNull();
    render(true);
    const button = own()?.querySelector<HTMLButtonElement>('.avatar-menu');
    expect(button).not.toBeNull();
    act(() => button?.click());
    expect(own()?.dataset['open']).toBe('true');
    expect(button?.getAttribute('aria-expanded')).toBe('true');
    expect(own()?.querySelector('.mute-toggle')).toBeNull();
    expect(own()?.querySelector('[data-testid="zapas"]')).not.toBeNull();
    act(() => button?.click());
    expect(own()?.dataset['open']).toBeUndefined();
  });
});
