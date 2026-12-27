// @vitest-environment jsdom
/** Scenario audit r6 group 1 L-3 (spec §25 З404): «Старт» with one person away explains it in the singular. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import type { ServerMessage } from '@rollisle/protocol';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { WaitingRoom } from './WaitingRoom.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function lobby(away: readonly number[]): Extract<ServerMessage, { type: 'lobby' }> {
  return {
    type: 'lobby',
    code: 'ABC234',
    host: 0,
    you: 0,
    seats: 4,
    members: [0, 1, 2].map((slot) => ({ slot, connected: !away.includes(slot) })),
  };
}

function askAfterStart(away: readonly number[]): string {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <WaitingRoom
          lobby={lobby(away)}
          link="https://x/r/ABC234"
          onStart={() => undefined}
          onKick={() => undefined}
          onLeave={() => undefined}
        />
      </I18nProvider>,
    ),
  );
  const start = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Старт');
  if (start === undefined) throw new Error('no «Старт»');
  act(() => start.click());
  const text = document.querySelector('[data-testid="start-away"]')?.textContent ?? '';
  act(() => root.unmount());
  host.remove();
  return text;
}

describe('«Старт» while someone is away', () => {
  it('one person away: the singular line', () => {
    const text = askAfterStart([1]);
    expect(text).toContain('поки людини немає, за неї гратиме бот');
    expect(text).not.toContain('поки їх немає');
  });

  it('two people away: the plural line', () => {
    const text = askAfterStart([1, 2]);
    expect(text).toContain('поки їх немає, за них гратиме бот');
    expect(text).not.toContain('поки людини немає');
  });
});
