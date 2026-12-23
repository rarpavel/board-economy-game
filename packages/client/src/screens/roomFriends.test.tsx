// @vitest-environment jsdom
/**
 * Scenario audit r2 group 4 M-1: friends are called from the waiting room into this room («Запросити»), with no new
 * room; a sent invite says so on its row.
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import type { ServerMessage } from '@rollisle/protocol';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { WaitingRoom, type RoomFriend } from './WaitingRoom.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const lobby = (members: number): Extract<ServerMessage, { type: 'lobby' }> => ({
  type: 'lobby',
  code: 'ABC234',
  host: 0,
  you: 0,
  seats: 3,
  members: Array.from({ length: members }, (_, slot) => ({ slot, connected: true })),
});

function render(
  friends: readonly RoomFriend[] | undefined,
  onInviteFriend: ((id: string) => void) | undefined,
  members = 1,
  locale: 'uk' | 'en' = 'uk',
): HTMLDivElement {
  const host = document.createElement('div');
  act(() =>
    createRoot(host).render(
      <I18nProvider locale={locale}>
        <WaitingRoom
          lobby={lobby(members)}
          link="https://x/r/ABC234"
          onStart={() => undefined}
          onKick={() => undefined}
          onLeave={() => undefined}
          {...(friends === undefined ? {} : { friends })}
          {...(onInviteFriend === undefined ? {} : { onInviteFriend })}
        />
      </I18nProvider>,
    ),
  );
  return host;
}

const FRIENDS: RoomFriend[] = [
  { userId: 'u-1', nick: 'Соля', invited: false },
  { userId: 'u-2', nick: 'Юрко', invited: true },
];

describe('friends in the waiting room', () => {
  it('lists friends; «Запросити» calls the friend into this room', () => {
    const invite = vi.fn<(id: string) => void>();
    const host = render(FRIENDS, invite);
    const list = host.querySelector('[data-testid=room-friends]');
    expect(list?.querySelector('h3')?.textContent).toBe('Покликати друга');
    const row = (id: string) => list?.querySelector(`[data-friend="${id}"]`);
    expect(row('u-1')?.textContent).toContain('Соля');
    const button = row('u-1')?.querySelector<HTMLButtonElement>('[data-testid=room-friend-invite]');
    expect(button?.getAttribute('aria-label')).toBe('Запросити: Соля');
    act(() => button?.click());
    expect(invite).toHaveBeenCalledWith('u-1');
    expect(row('u-2')?.querySelector('[data-testid=room-friend-invite]')).toBeNull();
    expect(row('u-2')?.querySelector('[data-testid=room-friend-invited]')?.textContent).toBe(
      'Запрошення надіслано',
    );
  });

  it('in English', () => {
    const host = render(FRIENDS, () => undefined, 1, 'en');
    expect(host.querySelector('[data-testid=room-friends] h3')?.textContent).toBe('Call a friend');
  });

  it('no list without friends, without an invite handler, or in a full room', () => {
    expect(render([], () => undefined).querySelector('[data-testid=room-friends]')).toBeNull();
    expect(render(FRIENDS, undefined).querySelector('[data-testid=room-friends]')).toBeNull();
    expect(
      render(FRIENDS, () => undefined, 3).querySelector('[data-testid=room-friends]'),
    ).toBeNull();
  });
});
