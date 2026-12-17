/** Ruleset config and room settings on the wire (engine-draft v9 §1). Sent once per match in `welcome`. */
import type { CardEffect as EngineCardEffect } from '@rollisle/engine';
import { z } from 'zod';
import {
  BasisPoints,
  BOARD_SIZE,
  CardId,
  CellIndex,
  DECK_SIZE,
  GlobalCardId,
  GroupId,
  Money,
  NonNegInt,
} from './primitives.ts';

const CellDef = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('start') }),
  z.strictObject({
    kind: z.literal('property'),
    group: GroupId,
    indexInGroup: z.literal([0, 1, 2]),
  }),
  z.strictObject({ kind: z.literal('infra'), infraIndex: z.literal([0, 1, 2, 3]) }),
  z.strictObject({ kind: z.literal('event') }),
  z.strictObject({ kind: z.literal('tax') }),
  z.strictObject({ kind: z.literal('jail') }),
  z.strictObject({ kind: z.literal('goToJail') }),
  z.strictObject({ kind: z.literal('fair') }),
]);

const GroupDef = z.strictObject({ price: Money, baseRent: Money, levelPrice: Money });

const RoleDef = z.discriminatedUnion('id', [
  z.strictObject({ id: z.literal('builder'), upgradeDiscountBp: BasisPoints }),
  z.strictObject({
    id: z.literal('negotiator'),
    tradeCooldown: z.literal(false),
    offerTtlSec: NonNegInt,
    maxTradesPerPair: NonNegInt,
  }),
  z.strictObject({
    id: z.literal('auctioneer'),
    auctionPayDiscountBp: BasisPoints,
    seesPassed: z.literal(true),
  }),
  z.strictObject({ id: z.literal('logist'), infraRentBonusBp: BasisPoints }),
  z.strictObject({ id: z.literal('financier'), mortgageBp: BasisPoints, redeemFeeBp: BasisPoints }),
  z.strictObject({ id: z.literal('traveler'), passStartExtra: Money }),
]);

export const GlobalModifier = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('infraRentMult'), multBp: BasisPoints }),
  z.strictObject({ kind: z.literal('upgradePriceMult'), multBp: BasisPoints }),
  z.strictObject({ kind: z.literal('propertyRentMult'), multBp: BasisPoints }),
]);

/** Recursive like the engine type: a `choice` holds two effects (cards #2, #5, #7, #11, #14). */
export const CardEffect: z.ZodType<EngineCardEffect> = z.lazy(() =>
  z.union([
    z.strictObject({ type: z.literal('bankPays'), amount: Money, scaleByRound: z.boolean() }),
    z.strictObject({ type: z.literal('payBank'), amount: Money, scaleByRound: z.boolean() }),
    z.strictObject({ type: z.literal('nextUpgradeDiscount'), discountBp: BasisPoints }),
    z.strictObject({ type: z.literal('shift'), steps: z.int() }),
    z.strictObject({ type: z.literal('moveTo'), cell: CellIndex, passStartBonus: z.boolean() }),
    z.strictObject({ type: z.literal('skipNextTurn') }),
    z.strictObject({ type: z.literal('extraDie') }),
    z.strictObject({ type: z.literal('jailPass') }),
    z.strictObject({ type: z.literal('drawAnother') }),
    z.strictObject({
      type: z.literal('auctionOwnWithBonus'),
      bonusBp: BasisPoints,
      maxBidBp: BasisPoints,
    }),
    z.strictObject({ type: z.literal('nothing') }),
    z.strictObject({
      type: z.literal('globalInstant'),
      op: z.literal('eachPaysPctCash'),
      pctBp: BasisPoints,
      cap: Money,
    }),
    z.strictObject({
      type: z.literal('globalInstant'),
      op: z.literal('eachReceives'),
      amount: Money,
    }),
    z.strictObject({ type: z.literal('globalLasting'), mod: GlobalModifier }),
    z.strictObject({
      type: z.literal('choice'),
      options: z.tuple([CardEffect, CardEffect]),
      timeoutPick: z.literal([0, 1]),
    }),
  ]),
);

const CardDef = z.strictObject({
  id: CardId,
  scope: z.enum(['personal', 'global']),
  effect: CardEffect,
});

export const RulesetConfig = z.strictObject({
  version: z.string().min(1).max(32),
  board: z.array(CellDef).length(BOARD_SIZE),
  groups: z.record(GroupId, GroupDef),
  infra: z.strictObject({ price: Money, rentByCount: z.tuple([Money, Money, Money, Money]) }),
  startCash: Money,
  startCashStepPerSeat: Money,
  limitMin: NonNegInt,
  passStartBonus: Money,
  fairUpgradeDiscountBp: BasisPoints,
  globalMiniDeckEveryRounds: NonNegInt,
  levelCooldownTurns: z.literal('activeSeats'),
  mortgagedTakeFeeBp: BasisPoints,
  jailFine: Money,
  jailMaxTurns: NonNegInt,
  tax: z.strictObject({ flat: Money, pctOfCashBp: BasisPoints }),
  groupRentMultiplier: NonNegInt,
  levelRentMultipliers: z.tuple([NonNegInt, NonNegInt, NonNegInt]),
  mortgageBp: BasisPoints,
  redeemFeeBp: BasisPoints,
  upgradeSaleBp: BasisPoints,
  upgradePriceFloorBp: BasisPoints,
  auction: z.strictObject({
    minBidBp: BasisPoints,
    stepsBp: z.tuple([BasisPoints, BasisPoints, BasisPoints]),
  }),
  trade: z.strictObject({
    minReceiveBp: BasisPoints,
    maxTradesPerPair: NonNegInt,
    reverseTradeLockRounds: NonNegInt,
    tradesClosedInLastRound: z.literal(true),
    maxCellsPerSide: NonNegInt,
    maxOutgoingPerPlayer: NonNegInt,
    maxOutgoingDebtor: NonNegInt,
    debtorOfferTtlSec: NonNegInt,
  }),
  roles: z.strictObject({
    builder: RoleDef,
    negotiator: RoleDef,
    auctioneer: RoleDef,
    logist: RoleDef,
    financier: RoleDef,
    traveler: RoleDef,
  }),
  deck: z.array(CardDef).max(DECK_SIZE),
  globalMiniDeck: z.array(GlobalCardId).max(GlobalCardId.options.length),
});

export const RoomSettings = z.strictObject({
  turnTimerSec: NonNegInt,
  reserveSec: NonNegInt,
  matchLimitMin: NonNegInt,
  auctionSec: NonNegInt,
  rolePickSec: NonNegInt,
  tradeTtlSec: NonNegInt,
  tradeCooldownSec: NonNegInt,
  debtTimerSec: NonNegInt,
  matchClockStepCapSec: NonNegInt,
  firstAuctionSec: NonNegInt,
});
