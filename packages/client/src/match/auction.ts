/**
 * What the auction card offers the viewer (ux-spec-v2 §6.5, #52). Mirrors the engine checks of BID
 * (engine rules/auction.ts): the opening bid, raises of +5/+10/+25% of the nominal rounded up, the «Торги» cap with
 * the last step clamped to it (D235), cash, and the 10% fee reserve on a mortgaged lot (D50, D257). The server stays
 * the judge; the card only greys out bids it would reject.
 */
import type { Config, State } from '../board/model.ts';

export type Auction = Extract<State['interrupts'][number], { kind: 'auction' }>;

/** The auction the room is running now: the top of the interrupt stack. */
export function activeAuction(state: State): Auction | null {
  const top = state.interrupts.at(-1);
  return top?.kind === 'auction' ? top : null;
}

export interface BidOption {
  readonly amount: number;
  /** Raise over the current high bid (over the opening bid before the first one); null for the opening bid. */
  readonly step: number | null;
  readonly enabled: boolean;
  /** The bid is valid but the bidder lacks the cash for it. */
  readonly noCash: boolean;
}

export type AuctionRole =
  | { readonly kind: 'bidder'; readonly bids: readonly BidOption[] }
  | { readonly kind: 'leader' }
  | { readonly kind: 'passed' }
  /** Seller of «Торги на площі», a spectator or a seat out of the match. */
  | { readonly kind: 'watching' };

function ceilBp(amount: number, bp: number): number {
  return Math.ceil((amount * bp) / 10000);
}

export function auctionRole(
  auction: Auction,
  config: Config,
  me: number | null,
  cash: number,
): AuctionRole {
  const seat = me as Auction['eligible'][number] | null;
  if (seat === null || !auction.eligible.includes(seat)) return { kind: 'watching' };
  if (auction.high?.seat === seat) return { kind: 'leader' };
  if (auction.passed?.includes(seat) === true) return { kind: 'passed' };

  const reserve = auction.mortgaged ? ceilBp(auction.nominal, config.mortgagedTakeFeeBp) : 0;
  const cap = auction.maxBid;
  const option = (amount: number, step: number | null): BidOption => {
    const affordable = amount + reserve <= cash;
    return { amount, step, enabled: affordable, noCash: !affordable };
  };
  const steps = config.auction.stepsBp.map((bp) => ceilBp(auction.nominal, bp));
  const high = auction.high?.bid ?? null;

  const bids: BidOption[] = [];
  const seen = new Set<number>();
  const base = high ?? auction.minBid;
  const add = (amount: number, opening: boolean): void => {
    // D235: a raise past the cap becomes a bid at the cap, once.
    const clamped = cap !== null && amount > cap ? cap : amount;
    if (high !== null && clamped <= high) return;
    if (seen.has(clamped)) return;
    seen.add(clamped);
    bids.push(option(clamped, opening ? null : clamped - base));
  };
  if (high === null) add(auction.minBid, true);
  for (const step of steps) add(base + step, false);
  return { kind: 'bidder', bids };
}

/** Seats still bidding, for the auctioneer's «ще в грі» marks (§7); null when the viewer cannot see passes. */
export function stillIn(auction: Auction): readonly number[] | null {
  const passed = auction.passed;
  if (passed === undefined) return null;
  return auction.eligible.filter((s) => !passed.includes(s));
}
