// @vitest-environment jsdom
/**
 * Spec §25 З40: when a rival's bid replaces the bid under keyboard focus, focus goes back to the auction heading, never
 * to another bid (a reflex Enter must not spend money) and not to the page.
 */
import { createRulesetConfig } from '@rollisle/engine';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { emptySession, type RoomSession } from '../net/session.ts';
import type { Auction } from './auction.ts';
import { AuctionCard } from './AuctionCard.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const config = createRulesetConfig(40, 3) as unknown as Config;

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

function session(high: { seat: number; bid: number } | null, seq: number): RoomSession {
  const auction = {
    kind: 'auction',
    cell: 3,
    reason: 'declined',
    nominal: 60,
    minBid: 30,
    maxBid: null,
    high,
    eligible: [0, 1, 2],
    mortgaged: false,
    proceedsTo: { kind: 'bank' },
  } as unknown as Auction;
  const state = {
    seq,
    interrupts: [auction],
    seats: [0, 1, 2].map((seat) => ({ seat, cash: 1500 })),
  } as unknown as State;
  return { ...emptySession('m'), welcome: { config, seat: 0 }, state } as unknown as RoomSession;
}

const render = (s: RoomSession): void =>
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <AuctionCard session={s} send={() => {}} />
      </I18nProvider>,
    ),
  );

it('takes focus back to the heading when a rival bids', () => {
  render(session(null, 1));
  const first = host.querySelector<HTMLButtonElement>('.auction-bids > button');
  if (first === null) throw new Error('no bid buttons');
  const before = first.getAttribute('data-amount');
  first.focus();
  expect(document.activeElement).toBe(first);

  render(session({ seat: 1, bid: 35 }, 2));
  const now = host.querySelector<HTMLButtonElement>('.auction-bids > button');
  expect(now?.getAttribute('data-amount')).not.toBe(before);
  expect(document.activeElement?.id).toBe('auction-title');
});
