// @vitest-environment jsdom
/**
 * Safety audit r1 H3 (D314): in the waiting room a member who is not the host can report or block another member
 * by seat; the own row has no menu.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ServerMessage } from '@rollisle/protocol';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { WaitingRoom } from './WaitingRoom.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const LOBBY: Extract<ServerMessage, { type: 'lobby' }> = {
  type: 'lobby',
  code: 'ABC234',
  host: 0,
  you: 1,
  seats: 4,
  members: [
    { slot: 0, connected: true },
    { slot: 1, connected: true },
    { slot: 2, connected: true },
  ],
};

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

const click = async (el: Element | null | undefined): Promise<void> => {
  expect(el).toBeTruthy();
  await act(async () => {
    (el as HTMLElement).click();
    await Promise.resolve();
  });
};

it('a guest reports the host by seat, picks a reason, and blocks behind a confirmation', async () => {
  const onSafety = vi.fn(async () => true);
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <WaitingRoom
          lobby={LOBBY}
          link="https://x/r/ABC234"
          onStart={() => undefined}
          onKick={() => undefined}
          onLeave={() => undefined}
          nicks={[{ slot: 0, nick: 'Meeple' }]}
          onSafety={onSafety}
        />
      </I18nProvider>,
    ),
  );
  const seats = [...host.querySelectorAll('[data-testid="seat"]')];
  // Two other members have a menu; the own row (slot 1) does not.
  expect(host.querySelectorAll('[data-testid="seat-more"]')).toHaveLength(2);
  expect(seats[1]?.querySelector('[data-testid="seat-more"]')).toBeNull();

  const hostRow = seats[0];
  await click(hostRow?.querySelector('[data-testid="seat-more"]'));
  await click(hostRow?.querySelector('[data-testid="seat-report"]'));
  expect(onSafety).toHaveBeenLastCalledWith(0, 'nick');
  expect(hostRow?.querySelector('[data-testid="seat-safety-note"]')?.textContent).toBe(
    'Скаргу надіслано',
  );

  await click(hostRow?.querySelector('[data-testid="seat-more"]'));
  await click(hostRow?.querySelector('[data-testid="seat-report-more"]'));
  expect(hostRow?.querySelector('[data-testid="report-behavior"]')).toBeNull();
  await click(hostRow?.querySelector('[data-testid="report-request"]'));
  expect(onSafety).toHaveBeenLastCalledWith(0, 'request');

  await click(hostRow?.querySelector('[data-testid="seat-more"]'));
  await click(hostRow?.querySelector('[data-testid="seat-block"]'));
  expect(hostRow?.querySelector('[data-testid="seat-block-confirm"]')?.textContent).toContain(
    'Meeple',
  );
  await click(hostRow?.querySelector('[data-testid="seat-block-yes"]'));
  expect(onSafety).toHaveBeenLastCalledWith(0, 'block');
  expect(onSafety).toHaveBeenCalledTimes(3);
});
