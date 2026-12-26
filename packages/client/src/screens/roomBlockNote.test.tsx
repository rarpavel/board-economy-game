// @vitest-environment jsdom
/**
 * Safety audit r2 L4 and L6 (D342): a block in the waiting room says it holds from the next room and that this one
 * can be left; the address on the age refusal screen is a mail link.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ServerMessage } from '@rollisle/protocol';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { OPERATOR_EMAIL } from '../legal/links.ts';
import { AgeBlocked } from '../onboarding/Onboarding.tsx';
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
  ],
};

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const click = async (el: Element | null | undefined): Promise<void> => {
  expect(el).toBeTruthy();
  await act(async () => {
    (el as HTMLElement).click();
    await Promise.resolve();
  });
};

it('after «Заблокувати» the row says the block holds from the next room', async () => {
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <WaitingRoom
          lobby={LOBBY}
          link="https://x/r/ABC234"
          onStart={() => undefined}
          onKick={() => undefined}
          onLeave={() => undefined}
          nicks={[{ slot: 0, nick: 'Meeple' }]}
          onSafety={vi.fn(async () => true)}
        />
      </I18nProvider>,
    ),
  );
  const row = host.querySelectorAll('[data-testid="seat"]')[0];
  await click(row?.querySelector('[data-testid="seat-more"]'));
  await click(row?.querySelector('[data-testid="seat-block"]'));
  await click(row?.querySelector('[data-testid="seat-block-yes"]'));
  await act(async () => Promise.resolve());
  expect(row?.querySelector('[data-testid="seat-safety-note"]')?.textContent).toBe(
    'Заблоковано. У нових кімнатах ви не зустрінетесь, а з цієї можна вийти',
  );
});

it('the age refusal screen links the address for parents', () => {
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <AgeBlocked />
      </I18nProvider>,
    ),
  );
  const line = host.querySelector('[data-testid="age-parents"]');
  expect(line?.querySelector('a')?.getAttribute('href')).toBe(`mailto:${OPERATOR_EMAIL}`);
  expect(line?.textContent).toBe(
    `Для батьків: питання і прохання видалити дані надсилайте на ${OPERATOR_EMAIL}`,
  );
});
