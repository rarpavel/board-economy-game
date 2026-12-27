// @vitest-environment jsdom
/**
 * Clarity audit r4 L6, UI re-audit r7 L9 (spec §25 З421): the auction of the viewer's own property after bankruptcy
 * says «Твоє майно…», not «Банкрутство: Ти».
 */
import { createRulesetConfig } from '@rollisle/engine';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { emptySession, type RoomSession } from '../net/session.ts';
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

const auction = {
  kind: 'auction',
  cell: 3,
  reason: 'liquidation',
  nominal: 190,
  minBid: 95,
  maxBid: null,
  high: null,
  eligible: [1, 2],
  mortgaged: false,
  proceedsTo: { kind: 'liquidation', debtor: 0 },
};

function why(interrupts: unknown[], status = 'bankrupt'): string | null | undefined {
  const session = {
    ...emptySession('m'),
    welcome: { config, seat: 0 },
    state: {
      seq: 1,
      interrupts,
      seats: [0, 1, 2].map((seat) => ({
        seat,
        cash: 1500,
        status: seat === 0 ? status : 'active',
      })),
    } as unknown as State,
  } as unknown as RoomSession;
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <AuctionCard session={session} send={() => {}} />
      </I18nProvider>,
    ),
  );
  return host.querySelector('[data-testid="auction-why"]')?.textContent;
}

it('says «Твоє майно» to the bankrupt watching its own lots', () => {
  const liquidation = {
    kind: 'liquidation',
    debtor: 0,
    creditor: { kind: 'bank' },
    owedRemaining: 0,
    queue: [3],
  };
  expect(why([liquidation, auction])).toBe(
    'Твоє майно після банкрутства. Ставить кожен, платить лише переможець',
  );
});
