/**
 * Viewer projection of domain events (engine-draft v9 §7; spec v9 D84): an event reaches a viewer only if the state
 * projection (`project`) would show the same fact. Hidden, as in `project`:
 * - AUCTION_PASSED: only the passing seat and the auctioneer (`auction.passed`).
 * - ROLE_OFFERED, ROLE_PICKED: only the seat itself (`rolePick`).
 * - TRADE_OFFERED / COUNTERED / REJECTED / CANCELLED / EXPIRED / CLOSED: only the two sides (`trades`). An
 *   accepted trade is public without its offer id: the cells and cash it moves are in everyone's state.
 * Events never carry the deck order or a reshuffle, so there is nothing to reduce for the deck.
 */
import type { Viewer } from './project.ts';
import type { DomainEvent } from './types/events.ts';
import type { MatchState } from './types/state.ts';

/** `state` = the state after the action; it tells whether the viewer is the auctioneer. */
export function projectEvents(
  events: readonly DomainEvent[],
  state: MatchState,
  viewer: Viewer,
): DomainEvent[] {
  const me = viewer.kind === 'seat' ? viewer.seat : null;
  const auctioneer = me !== null && state.seats[me]?.role === 'auctioneer';
  return events.filter((e) => {
    switch (e.type) {
      case 'AUCTION_PASSED':
        return auctioneer || e.payload.seat === me;
      case 'ROLE_OFFERED':
      case 'ROLE_PICKED':
        return e.payload.seat === me;
      case 'TRADE_OFFERED':
      case 'TRADE_COUNTERED':
      case 'TRADE_REJECTED':
      case 'TRADE_CANCELLED':
      case 'TRADE_EXPIRED':
      case 'TRADE_CLOSED':
        return me !== null && (e.payload.from === me || e.payload.to === me);
      default:
        return true;
    }
  });
}
