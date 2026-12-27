// @vitest-environment jsdom
/**
 * Clarity audit r3 menus (spec §25 З183, D443–D447): the friends already seated in the room are named by the server,
 * the host reads that a friend can come after «Старт», and «Вийти» says how to take a short break instead.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ServerMessage } from '@rollisle/protocol';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { MatchMenu } from '../match/MatchMenu.tsx';
import { parseFriends } from '../net/friends.ts';
import { WaitingRoom } from './WaitingRoom.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  document.documentElement.dataset['motion'] = 'none';
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  delete document.documentElement.dataset['motion'];
});

const byTestId = (id: string): HTMLElement | null =>
  document.querySelector<HTMLElement>(`[data-testid="${id}"]`);

describe('friends seated in the room (D443)', () => {
  const body = { code: 'ABCD34', friends: [], incoming: [] };
  it('reads the seated ids, and none from an older server', () => {
    expect(parseFriends({ ...body, seated: ['u-1', 7, 'u-2'] })?.seated).toEqual(['u-1', 'u-2']);
    expect(parseFriends(body)?.seated).toEqual([]);
  });
});

describe('«Старт» says a friend can come later (D445)', () => {
  const lobby = (you: number): Extract<ServerMessage, { type: 'lobby' }> => ({
    type: 'lobby',
    code: 'ABC234',
    host: 0,
    you,
    seats: 4,
    members: [
      { slot: 0, connected: true },
      { slot: 1, connected: true },
    ],
  });
  const render = (you: number, seats = 4): void =>
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <WaitingRoom
            lobby={{ ...lobby(you), seats }}
            link="https://x/r/ABC234"
            onStart={() => undefined}
            onKick={() => undefined}
            onLeave={() => undefined}
            onInviteFriend={() => undefined}
          />
        </I18nProvider>,
      ),
    );
  it('to the host while a seat is free', () => {
    render(0);
    expect(byTestId('room-call-later')?.textContent).toBe(
      'Друга можна покликати й після «Старт»: у меню партії, на місце бота',
    );
  });
  it('not to a guest, nor in a full room', () => {
    render(1);
    expect(byTestId('room-call-later')).toBeNull();
    render(0, 2);
    expect(byTestId('room-call-later')).toBeNull();
  });
});

describe('«Вийти» names the short break (D444)', () => {
  const ask = (soloPause: boolean, out = false): string => {
    act(() =>
      root.render(
        <MatchMenu
          config={null}
          playing
          running
          out={out}
          soloPause={soloPause}
          onSurrender={() => {}}
          onLeave={() => {}}
        />,
      ),
    );
    act(() => byTestId('menu-open')?.click());
    act(() =>
      [...document.querySelectorAll<HTMLButtonElement>('button')]
        .find((b) => b.textContent === 'Вийти')
        ?.click(),
    );
    return byTestId('match-confirm')?.textContent ?? '';
  };
  it('with other people: close the game, the seat stays', () => {
    const text = ask(false);
    expect(text).toContain('Повернутися не можна, за тебе гратиме бот, місце останнє');
    expect(text).toContain('Просто закрий гру');
  });
  it('alone with bots: the 30-minute pause', () => {
    expect(ask(true)).toContain('партія з ботами почекає тебе до 30 хв');
  });
  it('already out of the game: only that', () => {
    expect(ask(false, true)).not.toContain('Просто закрий гру');
  });
});
