/**
 * Viewer projection (engine-draft v9 §7; spec v9 §16 D83–D85, К5; AGENTS.md): what one seat or a spectator may
 * see. Matches `ProjectedState` of @rollisle/protocol.
 *
 * Hidden: deck and mini-deck order (pile sizes only), `lastOfferId`, `auction.passed` (except for the
 * auctioneer), offers between other seats, role offers and picks of other seats. The config goes once in the
 * room's welcome message, not in every state.
 *
 * Visible to all: the whole interrupt stack (a debt or liquidation below the top auction is public, §7 lists only
 * `passed` as hidden). Known and accepted: offer ids count up across the match, so a seat that receives offer 9
 * can tell that 8 offers were opened before it; ids stay global because both sides refer to the same offer.
 */
import type { SeatId } from './types/config.ts';
import type {
  AuctionInterrupt,
  Interrupt,
  MatchState,
  RolePickState,
  TradeOffer,
} from './types/state.ts';

export type Viewer =
  { readonly kind: 'seat'; readonly seat: SeatId } | { readonly kind: 'spectator' };

export interface PileSizes {
  readonly drawPile: number;
  readonly discard: number;
}

export type ProjectedInterrupt =
  | Exclude<Interrupt, AuctionInterrupt>
  | (Omit<AuctionInterrupt, 'passed'> & { readonly passed?: readonly SeatId[] });

export type ProjectedState = Omit<
  MatchState,
  'config' | 'deck' | 'globalMiniDeck' | 'interrupts' | 'lastOfferId'
> & {
  readonly deck: PileSizes;
  readonly globalMiniDeck: PileSizes;
  readonly interrupts: readonly ProjectedInterrupt[];
};

function seatOf(viewer: Viewer): SeatId | null {
  return viewer.kind === 'seat' ? viewer.seat : null;
}

function sizes(d: MatchState['deck']): PileSizes {
  return { drawPile: d.drawPile.length, discard: d.discard.length };
}

/** The auctioneer sees who passed (§1.1 seesPassed); everyone else gets the auction without `passed`. */
function interrupt(x: Interrupt, seesPassed: boolean): ProjectedInterrupt {
  if (x.kind !== 'auction' || seesPassed) return x;
  return {
    kind: x.kind,
    cell: x.cell,
    reason: x.reason,
    ...(x.seller === undefined ? {} : { seller: x.seller }),
    nominal: x.nominal,
    minBid: x.minBid,
    maxBid: x.maxBid,
    high: x.high,
    eligible: x.eligible,
    mortgaged: x.mortgaged,
    proceedsTo: x.proceedsTo,
  };
}

function ownTrades(trades: MatchState['trades'], me: SeatId | null): Record<number, TradeOffer> {
  const out: Record<number, TradeOffer> = {};
  if (me === null) return out;
  for (const o of Object.values(trades)) if (o.from === me || o.to === me) out[o.id] = o;
  return out;
}

function ownRolePick(r: RolePickState | null, me: SeatId | null): RolePickState | null {
  if (r === null) return null;
  const offers: Partial<Record<SeatId, readonly [RoleRef, RoleRef]>> = {};
  const picks: Partial<Record<SeatId, RoleRef | null>> = {};
  if (me !== null) {
    const o = r.offers[me];
    if (o !== undefined) offers[me] = o;
    const p = r.picks[me];
    if (p !== undefined) picks[me] = p;
  }
  return { offers, picks };
}
type RoleRef = NonNullable<MatchState['seats'][number]['role']>;

/**
 * Builds the projection field by field (an allowlist), so a field added to MatchState stays hidden until it is
 * added here on purpose.
 */
export function project(s: MatchState, viewer: Viewer): ProjectedState {
  const me = seatOf(viewer);
  const seesPassed = me !== null && s.seats[me]?.role === 'auctioneer';
  return {
    seq: s.seq,
    settings: s.settings,
    status: s.status,
    seats: s.seats,
    cells: s.cells,
    turn: s.turn,
    interrupts: s.interrupts.map((x) => interrupt(x, seesPassed)),
    trades: ownTrades(s.trades, me),
    globalEvent: s.globalEvent,
    round: s.round,
    lastRound: s.lastRound,
    lastRoundEnds: s.lastRoundEnds,
    roundStart: s.roundStart,
    emergency: s.emergency,
    pendingSurrenders: s.pendingSurrenders,
    deck: sizes(s.deck),
    globalMiniDeck: sizes(s.globalMiniDeck),
    globalsThisRound: s.globalsThisRound,
    cardChoice: s.cardChoice,
    rolePick: ownRolePick(s.rolePick, me),
    result: s.result,
    globalTurn: s.globalTurn,
    pairTrades: s.pairTrades,
    tradeMoves: s.tradeMoves,
    eliminated: s.eliminated,
  };
}
