// @vitest-environment jsdom
/** Round-3 audit u4 M3 (and M2): the waiting room names its members by nick; a 13–17 member sees their own. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import type { ServerMessage } from '@rollisle/protocol';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { applyMessage, emptySession } from '../net/session.ts';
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

describe('waiting room nicks', () => {
  it('the session keeps the last list', () => {
    const members = [{ slot: 0, nick: 'Meeple' }];
    const s = applyMessage(emptySession('m1'), { type: 'lobbyNicks', members });
    expect(s.lobbyNicks).toEqual(members);
  });

  it('members by nick, a free place as an open seat', () => {
    expect(
      titles(
        [
          { slot: 0, nick: 'Meeple' },
          { slot: 1, nick: 'Бухта' },
          { slot: 2, nick: 'Кит' },
        ],
        null,
      ),
    ).toEqual(['Meeple', 'Бухта', 'Кит', 'Вільне місце']);
  });

  it('a 13–17 member is «Гравець N» to the others and their own nick to themself (D191)', () => {
    const nicks = [
      { slot: 0, nick: 'Meeple' },
      { slot: 1, nick: null },
      { slot: 2, nick: null },
    ];
    expect(titles(nicks, 'Марко')).toEqual(['Meeple', 'Марко', 'Гравець 3', 'Вільне місце']);
    expect(titles(nicks, null)).toEqual(['Meeple', 'Гравець 2', 'Гравець 3', 'Вільне місце']);
  });
});
