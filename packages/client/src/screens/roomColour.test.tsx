// @vitest-environment jsdom
/** Scenario audit r1 group 1 L-2: a member keeps their colour when someone above them leaves the room. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import type { ServerMessage } from '@rollisle/protocol';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { WaitingRoom } from './WaitingRoom.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Lobby = Extract<ServerMessage, { type: 'lobby' }>;

function colours(lobby: Lobby): string[] {
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <WaitingRoom
          lobby={lobby}
          link="https://x/r/ABC234"
          onStart={() => undefined}
          onKick={() => undefined}
          onLeave={() => undefined}
          nicks={[]}
          ownNick={null}
        />
      </I18nProvider>,
    ),
  );
  const out = [
    ...host.querySelectorAll<HTMLElement>('[data-testid="seat"][data-kind="member"] [style]'),
  ]
    .map((e) => e.style.getPropertyValue('--pc'))
    .filter((c) => c !== '');
  act(() => root.unmount());
  return out;
}

describe('waiting room colours', () => {
  it('colour follows the member, not the row', () => {
    const before: Lobby = {
      type: 'lobby',
      code: 'ABC234',
      host: 0,
      you: 2,
      seats: 4,
      members: [
        { slot: 0, connected: true },
        { slot: 1, connected: true },
        { slot: 2, connected: true },
      ],
    };
    const after: Lobby = { ...before, members: before.members.filter((m) => m.slot !== 1) };
    expect(colours(before)).toEqual(['var(--player-1)', 'var(--player-2)', 'var(--player-3)']);
    // Slot 1 left: slot 2 keeps --player-3.
    expect(colours(after)).toEqual(['var(--player-1)', 'var(--player-3)']);
  });
});
