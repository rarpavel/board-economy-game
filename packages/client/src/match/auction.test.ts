import { describe, expect, it } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { activeAuction, auctionRole, stillIn, type Auction } from './auction.ts';

const config = {
  mortgagedTakeFeeBp: 1000,
  auction: { minBidBp: 5000, stepsBp: [500, 1000, 2500] },
} as unknown as Config;

function auction(over: Partial<Auction> = {}): Auction {
  return {
    kind: 'auction',
    cell: 6,
    reason: 'declined',
    nominal: 190,
    minBid: 95,
    maxBid: null,
    high: null,
    eligible: [0, 1, 2],
    mortgaged: false,
    proceedsTo: { kind: 'bank' },
    ...over,
  };
}

const amounts = (a: Auction, me: number | null, cash = 10_000): unknown => {
  const r = auctionRole(a, config, me, cash);
  return r.kind === 'bidder' ? r.bids.map((b) => [b.amount, b.step, b.enabled]) : r.kind;
};

describe('auction card model', () => {
  it('finds the auction on top of the interrupt stack only', () => {
    const au = auction();
    const debt = { kind: 'debt' };
    expect(activeAuction({ interrupts: [au] } as unknown as State)).toBe(au);
    expect(activeAuction({ interrupts: [au, debt] } as unknown as State)).toBeNull();
    expect(activeAuction({ interrupts: [] } as unknown as State)).toBeNull();
  });

  it('opens with «Почати з 95 · +10 · +19 · +48» for a nominal of 190 (ux-spec-v2 §6.5)', () => {
    expect(amounts(auction(), 0)).toEqual([
      [95, null, true],
      [105, 10, true],
      [114, 19, true],
      [143, 48, true],
    ]);
  });

  it('raises over the high bid; the leader sees «Ти лідер», a passed seat nothing', () => {
    const a = auction({ high: { seat: 1, bid: 120 } });
    expect(amounts(a, 0)).toEqual([
      [130, 10, true],
      [139, 19, true],
      [168, 48, true],
    ]);
    expect(amounts(a, 1)).toBe('leader');
    expect(amounts(auction({ passed: [0] }), 0)).toBe('passed');
  });

  it('the seller of «Торги», spectators and seats out of the auction only watch', () => {
    const a = auction({ reason: 'cardTrade', seller: 2, eligible: [0, 1], maxBid: 283 });
    expect(amounts(a, 2)).toBe('watching');
    expect(amounts(a, null)).toBe('watching');
  });

  it('clamps raises past the «Торги» cap to one bid at the cap (D235)', () => {
    const a = auction({ maxBid: 283, high: { seat: 1, bid: 260 } });
    expect(amounts(a, 0)).toEqual([
      [270, 10, true],
      [279, 19, true],
      [283, 23, true],
    ]);
    expect(amounts(auction({ maxBid: 283, high: { seat: 1, bid: 280 } }), 0)).toEqual([
      [283, 3, true],
    ]);
    expect(amounts(auction({ maxBid: 283, high: { seat: 1, bid: 283 } }), 0)).toEqual([]);
  });

  it('greys out bids over cash, keeping 10% of the nominal on a mortgaged lot (D50, D257)', () => {
    expect(amounts(auction(), 0, 110)).toEqual([
      [95, null, true],
      [105, 10, true],
      [114, 19, false],
      [143, 48, false],
    ]);
    // Reserve ceil(190 × 10%) = 19: 95 + 19 = 114 ≤ 114, 105 + 19 > 114.
    expect(amounts(auction({ mortgaged: true }), 0, 114)).toEqual([
      [95, null, true],
      [105, 10, false],
      [114, 19, false],
      [143, 48, false],
    ]);
    const r = auctionRole(auction(), config, 0, 100);
    expect(r.kind === 'bidder' && r.bids.map((b) => b.noCash)).toEqual([false, true, true, true]);
  });

  it('lists seats still bidding only for the auctioneer, who gets `passed`', () => {
    expect(stillIn(auction())).toBeNull();
    expect(stillIn(auction({ passed: [1] }))).toEqual([0, 2]);
  });
});
