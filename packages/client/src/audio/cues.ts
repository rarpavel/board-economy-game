/**
 * Which effects a played server event sounds (#91 decision 3). Called from the same `onPlay` that starts the event's
 * motion timeline, so a sound starts with its motion; hops sound from the hop timeline itself (one per visible hop).
 */
import type { GameEvent } from '../events/eventQueue.ts';
import type { AnySfxId, SfxId } from './ids.ts';
import { BUY_HAPTIC_MS, RENT_HAPTIC_MS } from './engine.ts';

/** Coins are «big» from this amount or this share of the payer's cash (basis points). */
export const BIG_COINS = 200;
export const BIG_COINS_SHARE_BP = 2500;

export interface CueContext {
  /** The viewer's seat, or null for a spectator. */
  readonly me: number | null;
  /** Cash of a seat in the newest state the client holds (after the event's batch). */
  readonly cashOf: (seat: number) => number;
  /** True when `seat` owns every cell of the group of `cell` (after the event). */
  readonly groupComplete: (seat: number, cell: number) => boolean;
}

export function sfxFor(e: GameEvent, c: CueContext): SfxId[] {
  switch (e.type) {
    case 'DICE_ROLLED':
      return e.payload.dice[0] === e.payload.dice[1] ? ['sfx.dice', 'sfx.double'] : ['sfx.dice'];
    case 'PROPERTY_BOUGHT':
      return c.groupComplete(e.payload.seat, e.payload.cell)
        ? ['sfx.buy', 'sfx.group']
        : ['sfx.buy'];
    case 'MONEY': {
      const { from, to, amount } = e.payload;
      if (from === null || to === null) return [];
      // The newest state already holds this payment: the payer had that cash plus the amount before it.
      const share = (amount * 10_000) / Math.max(1, c.cashOf(from) + amount);
      return [
        amount >= BIG_COINS || share >= BIG_COINS_SHARE_BP ? 'sfx.coins.big' : 'sfx.coins.small',
      ];
    }
    case 'UPGRADE_BUILT':
      return [
        e.payload.level >= 3
          ? 'sfx.build.3'
          : e.payload.level === 2
            ? 'sfx.build.2'
            : 'sfx.build.1',
      ];
    case 'CARD_DRAWN':
      return ['sfx.card'];
    case 'GLOBAL_DRAWN':
      return ['sfx.global'];
    case 'BID_PLACED':
      return ['sfx.auction.bid'];
    case 'AUCTION_CLOSED': {
      const { winner, cell } = e.payload;
      return winner !== null && c.groupComplete(winner, cell)
        ? ['sfx.auction.sold', 'sfx.group']
        : ['sfx.auction.sold'];
    }
    case 'TRADE_OFFERED':
    case 'TRADE_COUNTERED':
      return e.payload.to === c.me ? ['sfx.trade.in'] : [];
    case 'BANKRUPT':
      return ['sfx.bankrupt'];
    default:
      return [];
  }
}

/**
 * Island plan I-M8 (island audit 3 H6): money that reaches the viewer and money that leaves the viewer are opposite
 * feelings, so their coins sound apart (higher with a bell, lower and shorter). This covers every MONEY event with a coin
 * cue (rent, salary, taxes), small or big alike: for the viewer the direction matters more than the size. Other cues,
 * and coins between others (which keep the small/big escalation), stay as they are.
 */
export function islandCue(id: SfxId, e: GameEvent, me: number | null): AnySfxId {
  // Sound audit M5 (D318): an auction I won does not sound like one I lost.
  if (me !== null && e.type === 'AUCTION_CLOSED' && id === 'sfx.auction.sold') {
    return e.payload.winner === me ? 'sfx.island.won' : id;
  }
  if (me === null || e.type !== 'MONEY' || (id !== 'sfx.coins.small' && id !== 'sfx.coins.big')) {
    return id;
  }
  if (e.payload.to === me) return 'sfx.island.coins.in';
  if (e.payload.from === me) return 'sfx.island.coins.out';
  return id;
}

/**
 * Redesign G1: the buzz of a played event for the viewer `me`, ms; null = none. Only the viewer's own money moves buzz:
 * a cell the viewer bought or won at auction, and rent the viewer pays (others' money stays silent in the hand).
 */
export function hapticFor(e: GameEvent, me: number | null): number | null {
  if (me === null) return null;
  if (e.type === 'PROPERTY_BOUGHT') return e.payload.seat === me ? BUY_HAPTIC_MS : null;
  if (e.type === 'AUCTION_CLOSED') return e.payload.winner === me ? BUY_HAPTIC_MS : null;
  if (e.type === 'MONEY') {
    return e.payload.cause === 'rent' && e.payload.from === me ? RENT_HAPTIC_MS : null;
  }
  return null;
}

/** The results screen: first place wins, any other place loses; a spectator (no place) hears nothing. */
export function resultCue(place: number | null): SfxId | null {
  if (place === null) return null;
  return place === 1 ? 'sfx.win' : 'sfx.lose';
}

/**
 * Sound audit M4/M5 (D318): the viewer's moments `sfxFor` leaves silent, played beside its cues. Money between the
 * viewer and the bank (salary on «Старт», tax, a card's payment, a fine) sounds as coins to or from the viewer; others'
 * bank money stays silent (it is most of a match's money). `lastBidder` is the seat of the auction's standing bid
 * before this event, for «перебили».
 */
export function viewerCue(
  e: GameEvent,
  me: number | null,
  lastBidder: number | null,
  /** The viewer is still in the match (not bankrupt or surrendered): only then can it bid. */
  inMatch = true,
): AnySfxId | null {
  if (me === null) return null;
  switch (e.type) {
    case 'MONEY': {
      const { from, to } = e.payload;
      if (from !== null && to !== null) return null;
      if (to === me) return 'sfx.island.coins.in';
      if (from === me) return 'sfx.island.coins.out';
      return null;
    }
    case 'TRADE_ACCEPTED':
      return e.payload.from === me || e.payload.to === me ? 'sfx.island.trade.done' : null;
    case 'TRADE_REJECTED':
    case 'TRADE_EXPIRED':
    case 'TRADE_CLOSED':
      return e.payload.from === me ? 'sfx.island.trade.no' : null;
    case 'TRADE_CANCELLED':
      return e.payload.to === me ? 'sfx.island.trade.no' : null;
    case 'DEBT_OPENED':
      return e.payload.debtor === me ? 'sfx.island.debt' : null;
    case 'JAILED':
      return e.payload.seat === me ? 'sfx.island.jail' : null;
    case 'LAST_ROUND':
      return 'sfx.island.lastround';
    // Sound audit r2 M4 (D398): the auction's 10 s start without a bid; every seat still in the match may bid (D225).
    case 'AUCTION_OPENED':
      return inMatch ? 'sfx.island.auction' : null;
    case 'BID_PLACED':
      return lastBidder === me && e.payload.seat !== me ? 'sfx.island.outbid' : null;
    default:
      return null;
  }
}
