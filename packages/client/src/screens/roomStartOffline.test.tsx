// @vitest-environment jsdom
/**
 * Scenario audit r7 group 3 L-3 (spec §25 З441): the host lost the connection; «Старт» looked live and a tap did
 * nothing. It is off until the room answers again.
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import type { ServerMessage } from '@rollisle/protocol';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { WaitingRoom } from './WaitingRoom.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const lobby: Extract<ServerMessage, { type: 'lobby' }> = {
  type: 'lobby',
  code: 'ABC234',
  host: 0,
  you: 0,
  seats: 4,
  members: [0, 1].map((slot) => ({ slot, connected: true })),
};

it.each([
  [true, false],
  [false, true],
])('offline %s → «Старт» works %s', (offline, works) => {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const onStart = vi.fn();
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <WaitingRoom
          lobby={lobby}
          link="https://x/r/ABC234"
          offline={offline}
          onStart={onStart}
          onKick={() => undefined}
          onLeave={() => undefined}
        />
      </I18nProvider>,
    ),
  );
  const start = host.querySelector<HTMLButtonElement>('[data-testid="room-start"]');
  expect(start?.disabled).toBe(!works);
  act(() => start?.click());
  expect(onStart).toHaveBeenCalledTimes(works ? 1 : 0);
  act(() => root.unmount());
  host.remove();
  delete document.documentElement.dataset['motion'];
});

it('the «someone is away» question closes when the connection goes', () => {
  // No closing animation: the modal leaves the page at once.
  document.documentElement.dataset['motion'] = 'none';
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const away = { ...lobby, members: [0, 1].map((slot) => ({ slot, connected: slot === 0 })) };
  const draw = (offline: boolean): void =>
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <WaitingRoom
            lobby={away}
            link="https://x/r/ABC234"
            offline={offline}
            onStart={() => undefined}
            onKick={() => undefined}
            onLeave={() => undefined}
          />
        </I18nProvider>,
      ),
    );
  draw(false);
  act(() => host.querySelector<HTMLButtonElement>('[data-testid="room-start"]')?.click());
  expect(document.querySelector('[data-testid="start-away"]')).not.toBeNull();
  draw(true);
  expect(document.querySelector('[data-testid="start-away"]')).toBeNull();
  act(() => root.unmount());
  host.remove();
  delete document.documentElement.dataset['motion'];
});
