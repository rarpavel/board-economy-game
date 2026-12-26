// @vitest-environment jsdom
/** Safety audit r3 M2 (D431): the others see a 13–17 member by an alias; the member sees their own nick. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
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

function titles(nicks: { slot: number; nick: string | null }[], ownNick: string | null): string[] {
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <WaitingRoom
          lobby={LOBBY}
          link="https://x/r/ABC234"
          onStart={() => undefined}
          onKick={() => undefined}
          onLeave={() => undefined}
          nicks={nicks}
          ownNick={ownNick}
        />
      </I18nProvider>,
    ),
  );
  const out = [...host.querySelectorAll('[data-testid="seat"] .seat-title')].map(
    (e) => e.firstChild?.textContent ?? '',
  );
  act(() => root.unmount());
  return out;
}

describe('waiting room alias', () => {
  it('the alias the room sends for me does not replace my own nick', () => {
    const nicks = [
      { slot: 0, nick: 'Meeple' },
      { slot: 1, nick: 'Якір 0329' },
      { slot: 2, nick: 'Кит 4410' },
    ];
    expect(titles(nicks, 'Марко')).toEqual(['Meeple', 'Марко', 'Кит 4410', 'Вільне місце']);
    expect(titles(nicks, null)).toEqual(['Meeple', 'Якір 0329', 'Кит 4410', 'Вільне місце']);
  });
});
