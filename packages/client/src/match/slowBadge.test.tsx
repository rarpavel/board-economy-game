// @vitest-environment jsdom
/** D209: a seat with personal ×2 timers (screen reader or «План») carries the mark «Таймери ×2» for everyone. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { PlayerPanel } from './PlayerPanel.tsx';
import { presenceBySeat } from './presence.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const state = {
  status: 'playing',
  turn: null,
  seats: [
    { seat: 0, cash: 300, role: null, status: 'active' },
    { seat: 1, cash: 500, role: null, status: 'active' },
  ],
} as unknown as State;

describe('slow mark of a seat', () => {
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

  it('only on the seat the room marked', () => {
    const presence = presenceBySeat({
      type: 'presence',
      seq: 1,
      seats: [
        { seat: 0, control: 'human', connected: true },
        { seat: 1, control: 'human', connected: true, slow: true },
      ],
    });
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <PlayerPanel state={state} you={0} presence={presence} />
        </I18nProvider>,
      ),
    );
    const rows = [...host.querySelectorAll('[data-testid="player"]')];
    expect(rows[0]?.querySelector('[data-testid="slow"]')).toBeNull();
    expect(rows[1]?.querySelector('[data-testid="slow"]')?.textContent).toBe('Таймери ×2');
  });
});
