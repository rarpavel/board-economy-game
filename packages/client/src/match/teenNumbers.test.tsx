// @vitest-environment jsdom
/**
 * Scenario audit r2 group 5 H-1 (spec §25 З109): two 13–17 players were «Гравець 2» and «Гравець 3» in the room and
 * «Гравець 1» and «Гравець 2» in the match, so «Гравець 2» became another person. The match keeps the room's number
 * (slot + 1), and a 13–17 player reads in the room the name the others see.
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { ServerMessage } from '@rollisle/protocol';
import { expect, it } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { createTranslator } from '../i18n/i18n.ts';
import { WaitingRoom } from '../screens/WaitingRoom.tsx';
import { seatNamer } from './seatNames.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it('a hidden nick keeps the waiting-room number in the match', () => {
  // Room: host Степан slot 0, Ліза slot 1, Артем slot 2. The draw put Ліза first and Артем second.
  const name = seatNamer(
    [
      { seat: 0, userId: 'liza', nick: null, tag: null },
      { seat: 1, userId: 'artem', nick: null, tag: null },
      { seat: 2, userId: 'stepan', nick: 'Степан', tag: 7 },
    ],
    new Map(),
    createTranslator('uk'),
    null,
    [
      { seat: 0, slot: 1 },
      { seat: 1, slot: 2 },
      { seat: 2, slot: 0 },
    ],
  );
  expect([name(0), name(1), name(2)]).toEqual(['Гравець 2', 'Гравець 3', 'Степан']);
});

it('without `seatSlots` (an older server) the seat number stays', () => {
  const name = seatNamer(
    [{ seat: 1, userId: 'x', nick: null, tag: null }],
    new Map(),
    createTranslator('en'),
  );
  expect(name(1)).toBe('Player 2');
});

const LOBBY: Extract<ServerMessage, { type: 'lobby' }> = {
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

function seenAs(
  locale: 'uk' | 'en',
  nicks: { slot: number; nick: string | null }[],
): string | null {
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() =>
    root.render(
      <I18nProvider locale={locale}>
        <WaitingRoom
          lobby={LOBBY}
          link="https://x/r/ABC234"
          onStart={() => undefined}
          onKick={() => undefined}
          onLeave={() => undefined}
          nicks={nicks}
          ownNick="Артем"
        />
      </I18nProvider>,
    ),
  );
  const out = host.querySelector('[data-testid="seen-as"]')?.textContent ?? null;
  act(() => root.unmount());
  return out;
}

it('a 13–17 player reads the name the others see; an adult does not', () => {
  const hidden = [
    { slot: 0, nick: 'Степан' },
    { slot: 1, nick: null },
    { slot: 2, nick: null },
  ];
  expect(seenAs('uk', hidden)).toBe('Інші бачать тебе як «Гравець 3»');
  expect(seenAs('en', hidden)).toBe('Others see you as Player 3');
  expect(
    seenAs('uk', [
      { slot: 0, nick: 'Степан' },
      { slot: 2, nick: 'Артем' },
    ]),
  ).toBeNull();
});
