/**
 * EN catalogue (spec §12 «Мови», D129). Strings with a texts-v1 key are copied from its EN column. Keys texts-v1 has no
 * EN for yet are left out and fall back to UK; texts-v1 §9 owners add them.
 */
import type { MessageKey } from './uk.ts';

export const en: Partial<Record<MessageKey, string>> = {
  'ui.banner.lastRound': 'Final round · trades closed',
  'ui.banner.lastRoundMore': 'One more final round',
  'ui.banner.reconnecting': 'Reconnecting…',
  'ui.banner.serverRestore': 'Server updating, clock paused',
  'ui.banner.botPlays': "A bot is playing for you · I'm back",
  'ui.banner.calmTempo': 'Relaxed pace: all timers ×2',
  'ui.banner.learnTempo': 'Learning pace is on',
  'ui.banner.bankLow': 'Spare time low: {sec} s per turn next',
  'ui.banner.spareOut': 'Spare time gone: {sec} s this turn',
  'ui.banner.emergency': 'Running long · {sec} s a turn',
  'ui.chip.doubles': 'Doubles in a row: {n}',

  'ui.toast.timeout.roll': "Time's up: dice rolled",
  'ui.toast.timeout.buy': "Time's up: {cell} to auction",
  'ui.toast.timeout.buy.others': 'Auction: {cell}',
  'ui.toast.timeout.card': 'Time\'s up: "{option}" chosen',
  'ui.toast.timeout.jail': "Time's up: rolling for a double",
  'ui.toast.timeout.end': 'Turn ended',
  'ui.toast.timeout.debt': 'Debt settled automatically',
  'ui.toast.timeout.debt.others': 'Debt settled: {nick}',
  'ui.toast.timeout.auction': 'Auction closed',
  'ui.toast.timeout.auction.others': 'Auction closed',
  'ui.toast.timeout.offer': 'Offer expired: {nick}',
  'ui.toast.botTakeover': "A bot is playing for you · I'm back",
  'ui.toast.botTakeover.others': 'Bot stand-in: {nick}',
  'ui.toast.emergency': 'Game running long: {sec} s a turn',
  'ui.toast.emergency.others': 'Game running long: {sec} s a turn',
  'ui.toast.threeDoubles': 'Three doubles: {term.jail}',
  'ui.toast.threeDoubles.others': 'Three doubles: {nick} · {term.jail}',

  'ui.tempo.normal.name': 'Normal pace',
  'ui.tempo.normal.desc': '{limit} min on the clock · about {room.realMin} min of play',
  'ui.tempo.learn.name': 'Learning pace',
  'ui.tempo.learn.desc': 'More time per turn · about {room.realMin} min of play',
  'ui.tempo.calm.name': 'Relaxed pace',
  'ui.tempo.calm.desc': 'All timers ×2 · about {room.realMin} min of play',
  'ui.tempo.notimers.desc': 'No timers · the game takes as long as it takes',
  'ui.tempo.realNote': 'The clock skips long thinking, so play runs past the limit',

  'role.builder.name': 'Builder',
  'role.negotiator.name': 'Negotiator',
  'role.auctioneer.name': 'Auctioneer',
  'role.logist.name': 'Logistician',
  'role.financier.name': 'Financier',
  'role.traveler.name': 'Traveller',

  'role.builder.desc': 'Levels cost you {rules.builderDiscount} less.',
  'role.negotiator.desc':
    'Up to {rules.negotiatorTradesPerPair} trades with each player, no wait between offers, offers last {rules.negotiatorOfferSec} s.',
  'role.auctioneer.desc':
    "Auctions you win cost {rules.auctioneerDiscount} less; you see who hasn't passed.",
  'role.logist.desc': 'Your infrastructure rent +{rules.logistInfraBonus}.',
  'role.financier.desc':
    'Mortgages pay {rules.financierMortgagePct} of the price; redeem with no fee.',
  'role.traveler.desc': 'Each pass or stop on {cell.0} pays +{amount} more.',
  'term.start': 'Crossroads',
  'ui.auction.title': 'Auction',
  'ui.auction.cap': 'Cap {amount}',
  'ui.auction.ownerOut': "Owner can't bid",
  'ui.trade.rejected': 'Declined: {nick}',
  'ui.turn.roll': 'Roll',
};
