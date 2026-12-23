// @vitest-environment jsdom
/** Safety audit r2 L1: an open «…» menu of a seat is marked to take its own line, so 390 px cuts nothing off. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { WaitingRoom } from './WaitingRoom.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it('the seat menu gets its own line only while open', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <WaitingRoom
          lobby={{
            type: 'lobby',
            code: 'ABC234',
            host: 0,
            you: 1,
            seats: 2,
            members: [
              { slot: 0, connected: true },
              { slot: 1, connected: true },
            ],
          }}
          link="https://x/r/ABC234"
          onStart={() => undefined}
          onKick={() => undefined}
          onLeave={() => undefined}
          nicks={[{ slot: 0, nick: 'Meeple' }]}
          onSafety={async () => true}
        />
      </I18nProvider>,
    ),
  );
  const safety = (): Element | null => host.querySelector('[data-testid="seat-safety"]');
  expect(safety()?.classList.contains('seat-safety-open')).toBe(false);
  await act(async () => {
    host.querySelector<HTMLElement>('[data-testid="seat-more"]')?.click();
    await Promise.resolve();
  });
  expect(safety()?.classList.contains('seat-safety-open')).toBe(true);
  act(() => root.unmount());
  host.remove();
});
