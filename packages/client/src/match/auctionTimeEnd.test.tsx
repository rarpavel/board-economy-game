// @vitest-environment jsdom
/** Clarity audit r2 match L5: the auction says what the end of its timer does, once there is a bid to win. */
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

describe('clarity audit r2 match L5: the auction timer', () => {
  it('L5: a bidder is told the top bid wins when time runs out', () => {
    const card = show(auction({ high: { seat: 1, bid: 120 } } as Partial<Auction>));
    expect(card?.querySelector('[data-testid="auction-time-end"]')?.textContent).toBe(
      'Час вийде: перемагає найвища ставка',
    );
  });

  it("L5: after one's own pass the line is gone", () => {
    const card = show(auction({ passed: [0] } as Partial<Auction>));
    expect(card?.querySelector('[data-testid="auction-passed"]')).not.toBeNull();
    expect(card?.querySelector('[data-testid="auction-time-end"]')).toBeNull();
  });

  it('L5: with no bid yet the line is not shown', () => {
    expect(show(auction())?.querySelector('[data-testid="auction-time-end"]')).toBeNull();
  });
});
