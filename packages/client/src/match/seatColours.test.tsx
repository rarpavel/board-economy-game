// @vitest-environment jsdom
/** Postponed M C01 (spec §25 З570): a person keeps the waiting room's colour whatever seat the turn order gives. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import type { ServerMessage } from '@rollisle/protocol';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { JournalList } from './JournalList.tsx';
import { SeatColoursProvider, seatColours } from './seatColours.ts';
import { SeatPortrait } from './SeatPortrait.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Seated = Extract<ServerMessage, { type: 'seatSlots' }>['seats'][number];
const at = (seat: number, slot: number): Seated => ({ seat: seat as Seated['seat'], slot });

it('people take slot + 1, bots the colours left in seat order, nobody shares one', () => {
  // Olia (slot 0) got seat 1, Yulia (slot 2) seat 0; bots at seats 2 and 3.
  const colour = seatColours(4, [at(1, 0), at(0, 2)]);
  expect([0, 1, 2, 3].map(colour)).toEqual([3, 1, 2, 4]);
});

it('without slots (a spectator, before the room says them) colours go by seat', () => {
  expect([0, 1, 2].map(seatColours(3, []))).toEqual([1, 2, 3]);
});

it('five people at a five-seat table keep their five colours', () => {
  const slots = [4, 2, 0, 1, 3];
  const colour = seatColours(
    5,
    slots.map((slot, seat) => at(seat, slot)),
  );
  expect(slots.map((_, seat) => colour(seat))).toEqual([5, 3, 1, 2, 4]);
});

it('portraits and the journal flag draw that colour', () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <SeatColoursProvider value={seatColours(2, [at(0, 1), at(1, 0)])}>
          <SeatPortrait seat={0} />
          <JournalList journal={[{ id: 1, text: 'x', seat: 0 }]} you={1} />
        </SeatColoursProvider>
      </I18nProvider>,
    ),
  );
  expect(host.innerHTML).toContain('--pc: var(--player-2)');
  expect(host.querySelector('.journal-flag [fill]')?.getAttribute('fill')).toBe('var(--player-2)');
  act(() => root.unmount());
});
