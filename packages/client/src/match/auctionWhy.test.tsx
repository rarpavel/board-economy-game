// @vitest-environment jsdom
/**
 * Clarity audit r1 H3: the auction card says why it is open in someone else's turn and that only the winner pays,
 * shows the raise steps as percentages of the face value, and after one's own pass says so instead of going blank.
 */
import { createRulesetConfig } from '@rollisle/engine';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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

function auction(over: Partial<Auction> = {}): Auction {
  return {
    kind: 'auction',
    cell: 3,
    reason: 'declined',
    nominal: 190,
    minBid: 95,
    maxBid: null,
    high: null,
    eligible: [0, 1, 2],
    mortgaged: false,
    proceedsTo: { kind: 'bank' },
    ...over,
  } as Auction;
}

function show(a: Auction): Element | null {
  const session = {
    ...emptySession('m'),
    welcome: { config, seat: 0 },
    state: {
      seq: 1,
      interrupts: [a],
      seats: [0, 1, 2].map((seat) => ({ seat, cash: 1500 })),
    } as unknown as State,
  } as unknown as RoomSession;
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <AuctionCard session={session} send={() => {}} />
      </I18nProvider>,
    ),
  );
  return host.querySelector('[data-testid="auction"]');
}

describe('auction card explains itself (clarity audit r1 H3)', () => {
  it('a declined cell: anyone bids, only the winner pays; the steps are percentages', () => {
    const card = show(auction());
    expect(card?.querySelector('[data-testid="auction-why"]')?.textContent).toBe(
      'Не купили з ходу: ставить кожен, платить лише переможець',
    );
    expect(card?.querySelector('[data-testid="auction-steps"]')?.textContent).toMatch(
      /^Кроки ставки: \+5\s?% · \+10\s?% · \+25\s?% від номіналу 190$/,
    );
  });

  it('«Торги на площі» names the seller', () => {
    const card = show(auction({ reason: 'cardTrade', seller: 1, maxBid: 283, eligible: [0, 2] }));
    expect(card?.querySelector('[data-testid="auction-why"]')?.textContent).toMatch(/^Продає /);
  });

  it('after one’s own pass the card says so and offers no bids', () => {
    const card = show(auction({ passed: [0] } as Partial<Auction>));
    expect(card?.querySelector('[data-testid="auction-passed"]')?.textContent).toBe(
      'Ти спасував: пас остаточний, чекаємо решту',
    );
    expect(card?.querySelector('[data-testid="auction-steps"]')).toBeNull();
    expect(card?.querySelector('.auction-bids')).toBeNull();
  });
});
