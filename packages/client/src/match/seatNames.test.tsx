// @vitest-environment jsdom
/** Round-2 audit H7: seats are named by nick, «Бот N» for a bot, «Гравець N» for an unnamed seat. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { WireEvent } from '@rollisle/protocol';
import { describe, expect, it } from 'vitest';
import type { State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { createTranslator } from '../i18n/i18n.ts';
import { journalLine } from './journal.ts';
import { PlayerPanel } from './PlayerPanel.tsx';
import type { SeatPresence } from './presence.ts';
import { SeatNamesProvider, seatNamer, seatNumber } from './seatNames.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const presence = new Map<number, SeatPresence>([
  [0, { seat: 0, control: 'human', connected: true }],
  [1, { seat: 1, control: 'bot', connected: true }],
  [2, { seat: 2, control: 'substitute', connected: false }],
  [3, { seat: 3, control: 'human', connected: true }],
]);
const players = [
  { seat: 0, userId: 'u0', nick: 'Медуза', tag: 99 },
  { seat: 2, userId: 'u2', nick: 'Бухта', tag: null },
  { seat: 3, userId: 'u3', nick: null, tag: null },
] as const;

describe('seat names', () => {
  const uk = seatNamer([...players], presence, createTranslator('uk'));
  const en = seatNamer([...players], presence, createTranslator('en'));

  it('a named human by nick without the tag, a substitute keeps it', () => {
    expect(uk(0)).toBe('Медуза');
    expect(uk(2)).toBe('Бухта');
  });

  it('a lobby bot as «Бот N», with the seat number of its flag', () => {
    expect(uk(1)).toBe('Бот 2');
    expect(en(1)).toBe('Bot 2');
  });

  it('a 13–17 player and a seat the room did not name yet as «Гравець N»', () => {
    expect(uk(3)).toBe('Гравець 4');
    expect(seatNamer([], new Map(), createTranslator('en'))(4)).toBe('Player 5');
  });

  it('the seat number alone outside a match screen', () => {
    expect(seatNumber(2)).toBe('3');
  });

  it('the journal names the seat', () => {
    const line = journalLine(
      { type: 'PROPERTY_BOUGHT', payload: { seat: 1, cell: 3, price: 60 } } as unknown as WireEvent,
      { t: createTranslator('uk'), locale: 'uk', cellName: (c) => `К${c}`, name: uk },
    );
    expect(line).toBe('Купівля → Бот 2: К3, 60');
  });

  it('the player chips show the names the match screen provides', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const state = {
      status: 'playing',
      turn: null,
      seats: [0, 1].map((seat) => ({ seat, cash: 300, role: null, status: 'active' })),
    } as unknown as State;
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <SeatNamesProvider value={uk}>
            <PlayerPanel state={state} you={0} />
          </SeatNamesProvider>
        </I18nProvider>,
      ),
    );
    const nicks = [...host.querySelectorAll('.nick')].map((n) => n.textContent);
    expect(nicks).toEqual(['Медуза', 'Бот 2']);
    act(() => root.unmount());
    host.remove();
  });
});
