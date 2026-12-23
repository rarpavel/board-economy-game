// @vitest-environment jsdom
/**
 * Scenario audit r2 group 2 H-2 (spec §25 З150): a seat left with «Вийти» reads «вихід з гри», not «без зв'язку» or
 * «грає бот»; a seat out of the game (surrendered) has no mark at all.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { PlayerPanel } from './PlayerPanel.tsx';
import { newLeavers, newTakeovers, type SeatPresence } from './presence.ts';

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('a seat left on purpose', () => {
  it('reads «вихід з гри»; a surrendered seat reads nothing', () => {
    const state = {
      status: 'playing',
      turn: { seat: 1 },
      seats: [
        { seat: 0, cash: 300, role: null, status: 'active' },
        { seat: 1, cash: 300, role: null, status: 'active' },
        { seat: 2, cash: 0, role: null, status: 'surrendered' },
      ],
    } as unknown as State;
    const presence = new Map<number, SeatPresence>([
      [0, { seat: 0, control: 'human', connected: true } as SeatPresence],
      [1, { seat: 1, control: 'substitute', connected: false } as SeatPresence],
      [2, { seat: 2, control: 'substitute', connected: false } as SeatPresence],
    ]);
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <PlayerPanel state={state} you={0} presence={presence} left={new Set([1])} compact />
        </I18nProvider>,
      ),
    );
    const away = (seat: number): string | null =>
      host.querySelector(`[data-seat="${seat}"] [data-testid="away"]`)?.textContent ?? null;
    expect(away(1)).toBe('вихід з гри');
    expect(away(2)).toBeNull();
  });

  it('is told once, and its takeover is not told as a stand-in', () => {
    const msg = (seats: (0 | 1 | 2 | 3 | 4)[], seq: number) => ({
      type: 'leftSeats' as const,
      seq,
      seats,
    });
    expect(newLeavers(null, msg([1], 2), 0)).toEqual([]);
    expect(newLeavers(msg([], 1), msg([1], 2), 0)).toEqual([1]);
    expect(newLeavers(msg([1], 2), msg([1], 3), 0)).toEqual([]);
    expect(newLeavers(msg([], 1), msg([0], 2), 0)).toEqual([]);
    const p = (control: SeatPresence['control']) => ({
      type: 'presence' as const,
      seq: 1,
      seats: [{ seat: 1 as const, control, connected: false }],
    });
    expect(newTakeovers(p('human'), p('substitute'), 0)).toEqual([1]);
    expect(newTakeovers(p('human'), p('substitute'), 0, new Set([1]))).toEqual([]);
  });
});
