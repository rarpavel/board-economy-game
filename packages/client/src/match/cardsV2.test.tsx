// @vitest-environment jsdom
/**
 * UI redesign S3 + G7: the buy card on the property card v2 (kicker, price, status, what stays, rent tiles, the turn's
 * buttons; `.rl-card` kept for the match frame), the auction on the decision card v2 (heading chip «Аукціон · group»,
 * leader and bid, the bid sentence for screen readers, raises with their totals, who is still in, the outbid shake)
 * and the drawn event card's money tone.
 */
import { createRulesetConfig } from '@rollisle/engine';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { emptySession, type RoomSession } from '../net/session.ts';
import type { Auction } from './auction.ts';
import { AuctionCard, SOLD_MS } from './AuctionCard.tsx';
import { BuyCard } from './BuyCard.tsx';
import { buyCardModel } from './buyCard.ts';
import { CardPanel } from './CardPanel.tsx';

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

const render = (node: React.ReactNode): void =>
  act(() => root.render(<I18nProvider locale="uk">{node}</I18nProvider>));

describe('buy card v2', () => {
  it('shows the cell as a property card and keeps the frame hooks', () => {
    const model = buyCardModel(config, 3, null, 'uk');
    if (model === null) throw new Error('cell 3 is a property');
    render(
      <div className="action-bar">
        <BuyCard model={model} after={1730}>
          <button type="button" className="rl-cta rl-cta-md">
            Купити
          </button>
        </BuyCard>
      </div>,
    );
    const card = host.querySelector('.action-bar > [data-testid="buy-card"]');
    expect(card?.classList.contains('rl-card')).toBe(true);
    expect(card?.classList.contains('rl2-card')).toBe(true);
    expect(card?.querySelector('.rib .kicker')?.textContent).toMatch(/№ 3$/);
    expect(card?.querySelector('.rl2-prop-price .rl2-money')?.textContent).toContain(
      String(model.price),
    );
    expect(card?.querySelector('.rl2-prop-price .note')?.textContent).toBe(
      `Вільний · рівень коштує ${model.levelPrice ?? 0}`,
    );
    expect(card?.querySelector('.rl2-prop-price .note.aside')?.textContent).toBe(
      'Лишиться 1\u00a0730',
    );
    expect(card?.querySelectorAll('.rl2-tiles > li')).toHaveLength(model.rents.length);
    expect(card?.querySelector('.card-actions > .rl-cta')).not.toBeNull();
  });

  it('drops «Лишиться» when the buyer cannot pay', () => {
    const model = buyCardModel(config, 3, null, 'uk');
    if (model === null) throw new Error('cell 3 is a property');
    render(<BuyCard model={model} after={null} />);
    expect(host.querySelector('.note.aside')).toBeNull();
  });
});

function auction(over: Partial<Auction> = {}): Auction {
  return {
    kind: 'auction',
    cell: 3,
    reason: 'declined',
    nominal: 60,
    minBid: 30,
    maxBid: null,
    high: null,
    eligible: [0, 1, 2],
    mortgaged: false,
    proceedsTo: { kind: 'bank' },
    ...over,
  } as Auction;
}

function session(a: Auction, seq = 1): RoomSession {
  const state = {
    seq,
    interrupts: [a],
    seats: [0, 1, 2].map((seat) => ({ seat, cash: 1500 })),
  } as unknown as State;
  return {
    ...emptySession('m'),
    welcome: { config, seat: 0 },
    state,
  } as unknown as RoomSession;
}

describe('auction card v2', () => {
  it('names the auction in the heading chip and offers raises with their totals', () => {
    render(<AuctionCard session={session(auction())} send={() => {}} />);
    const card = host.querySelector('[data-testid="auction"]');
    expect(card?.classList.contains('auction-card')).toBe(true);
    expect(card?.querySelector('[role="heading"][aria-level="2"]')?.textContent).toMatch(
      /^Аукціон/,
    );
    const raises = [...(card?.querySelectorAll('.auction-bids > .bid') ?? [])];
    expect(raises.length).toBeGreaterThan(0);
    const first = raises[0];
    const total = first?.getAttribute('data-amount') ?? '';
    expect(first?.querySelector('small')?.textContent).toBe(`= ${total}`);
    expect(first?.textContent).toMatch(/^\+\d+ = \d+$/);
    expect(first?.getAttribute('aria-label')).toBe(
      `Підняти ставку до ${total} · ${first?.textContent}`,
    );
    expect(card?.querySelector('.auction-bids > .rl-cta')?.textContent).toMatch(/^Почати з /);
  });

  it('shows the leader and the bid, and the whole sentence for screen readers', () => {
    render(
      <AuctionCard
        session={session(auction({ high: { seat: 0, bid: 35 } } as Partial<Auction>))}
        send={() => {}}
      />,
    );
    expect(host.querySelector('.auction-lead .by')?.textContent).toBe('Ставка: Ти');
    expect(host.querySelector('.auction-lead .rl2-money')?.textContent).toContain('35');
    const live = host.querySelector('[data-testid="auction-high"]');
    expect(live?.getAttribute('aria-live')).toBe('polite');
    expect(live?.textContent).toBe('Ставка 35, 1');
    expect(host.querySelector('.status.leader')?.textContent).toBe('Ти лідер');
  });

  it('lists who is still in for the auctioneer, the leader marked', () => {
    const a = auction({ high: { seat: 1, bid: 40 }, passed: [2] } as Partial<Auction>);
    render(<AuctionCard session={session(a)} send={() => {}} />);
    const rows = [...host.querySelectorAll('.auction-bidders > li')];
    expect(rows.map((r) => r.className)).toEqual(['in', 'leader', 'passed']);
    expect(rows.map((r) => r.querySelector('.state')?.textContent)).toEqual([
      'у грі',
      'лідер',
      'пас',
    ]);
  });

  it('shakes once when someone outbids the viewer (G7)', () => {
    const send = (): void => {};
    render(
      <AuctionCard
        session={session(auction({ high: { seat: 0, bid: 35 } } as Partial<Auction>), 1)}
        send={send}
      />,
    );
    expect(host.querySelector('.auction-card.outbid')).toBeNull();
    render(
      <AuctionCard
        session={session(auction({ high: { seat: 1, bid: 40 } } as Partial<Auction>), 2)}
        send={send}
      />,
    );
    expect(host.querySelector('.auction-card.outbid')).not.toBeNull();
  });
});

describe('auction bids in the dock and the «Продано» stamp', () => {
  it('puts the bids into the dock target and keeps «Пас» in the card', () => {
    const dock = document.createElement('div');
    document.body.append(dock);
    render(<AuctionCard session={session(auction())} send={() => {}} bidsTarget={dock} />);
    expect(dock.querySelector('.auction-bids.docked > .rl-cta')?.textContent).toMatch(/^Почати з /);
    expect(dock.querySelectorAll('.auction-bids.docked > .rl-cta.bid').length).toBeGreaterThan(0);
    const card = host.querySelector('[data-testid="auction"]');
    expect(card?.querySelector('.auction-bids')).toBeNull();
    expect(card?.querySelector('.foot > .pass')?.textContent).toBe('Пас');
    act(() => root.render(<I18nProvider locale="uk">{null}</I18nProvider>));
    dock.remove();
  });

  it('stamps «Продано» on a closed auction with a bid, then clears it', () => {
    vi.useFakeTimers();
    try {
      const a = auction({ high: { seat: 1, bid: 40 } } as Partial<Auction>);
      render(<AuctionCard session={session(a, 1)} send={() => {}} />);
      const closed = {
        ...session(a, 2),
        state: { seq: 2, interrupts: [], seats: [] } as unknown as State,
      } as RoomSession;
      render(<AuctionCard session={closed} send={() => {}} />);
      const sold = host.querySelector('[data-testid="auction-sold"]');
      expect(sold?.querySelector('.auction-stamp')?.textContent).toBe('Продано');
      expect(sold?.closest('[aria-hidden="true"]')).not.toBeNull();
      expect(host.querySelector('[data-testid="auction"]')).toBeNull();
      act(() => vi.advanceTimersByTime(SOLD_MS.normal));
      expect(host.querySelector('[data-testid="auction-sold"]')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('closes an auction without bids at once', () => {
    const a = auction();
    render(<AuctionCard session={session(a, 1)} send={() => {}} />);
    const closed = {
      ...session(a, 2),
      state: { seq: 2, interrupts: [], seats: [] } as unknown as State,
    } as RoomSession;
    render(<AuctionCard session={closed} send={() => {}} />);
    expect(host.querySelector('[data-testid="auction-sold"]')).toBeNull();
  });

  it('holds no stamp with «Без анімацій»', () => {
    expect(SOLD_MS.none).toBe(0);
    expect(SOLD_MS.fast).toBeLessThan(SOLD_MS.normal);
  });
});

describe('event card v2', () => {
  it('tones a money effect and keeps the effect line', () => {
    const deck = (config as unknown as { deck: { id: string; effect: { type: string } }[] }).deck;
    const gain = deck.find((c) => c.effect.type === 'bankPays');
    if (gain === undefined) throw new Error('no bankPays card');
    const s = {
      ...emptySession('m'),
      welcome: { config, seat: 0 },
      state: { cardChoice: null, globalEvent: null, round: 1, seq: 1 } as unknown as State,
    } as unknown as RoomSession;
    render(<CardPanel session={s} send={() => {}} drawn={{ card: gain.id, seat: 0, round: 1 }} />);
    const card = host.querySelector('[data-testid="event-card"]');
    expect(card?.getAttribute('data-tone')).toBe('plus');
    expect(card?.querySelector('.effect')?.textContent).toMatch(/^\+/);
    expect(card?.querySelector('.who')?.textContent).toBe('1Ти');
  });
});
