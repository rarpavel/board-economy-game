// @vitest-environment jsdom
/**
 * Spec §25 З40 (scenario audit r1 group 7 M4): an auction the player can bid in takes free focus to its heading, so
 * «Пас» and the bids are the next Tab stops. Focus held elsewhere (typing, reading) stays, and no bid takes focus.
 */
import { createRulesetConfig } from '@rollisle/engine';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => {
    f(0);
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {});
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const auction = {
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
} as unknown as Auction;

function show(seat: number, eligible: readonly number[] = [0, 1, 2]): void {
  const session = {
    ...emptySession('m'),
    welcome: { config, seat },
    state: {
      seq: 1,
      interrupts: [{ ...auction, eligible }],
      seats: [0, 1, 2].map((s) => ({ seat: s, cash: 1500 })),
    } as unknown as State,
  } as unknown as RoomSession;
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <AuctionCard session={session} send={() => {}} />
      </I18nProvider>,
    ),
  );
}

describe('auction focus (spec §25 З40)', () => {
  it('free focus moves to the heading, not to a bid', () => {
    show(0);
    expect(document.activeElement?.id).toBe('auction-title');
  });

  it('focus in a field elsewhere stays', () => {
    const input = document.createElement('input');
    document.body.append(input);
    input.focus();
    show(0);
    expect(document.activeElement).toBe(input);
    input.remove();
  });

  it('a seat that cannot bid keeps its focus where it was', () => {
    show(1, [0, 2]);
    expect(document.activeElement).toBe(document.body);
  });
});
