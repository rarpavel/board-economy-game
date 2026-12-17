/**
 * Ruleset config types (engine-draft v9 §1, §1.1, §1.2).
 *
 * AGENTS.md: all game arithmetic is integer. Where the draft writes a fraction (0.25, 1.49 …), the type holds
 * basis points (1 bp = 0.01%, 10 000 bp = ×1): `fairUpgradeDiscountBp: 2500` is the draft's 0.25.
 */

/** Integer amount of money. Invariant: `Number.isSafeInteger(x)`; balances are `>= 0` (see `isMoney`). */
export type Money = number;
/** Basis points: 10 000 = 100%. Integer. */
export type BasisPoints = number;
/** Board cell, 0..31. */
export type CellIndex = number;
export type SeatId = 0 | 1 | 2 | 3 | 4;
export type GroupId = 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
export type RoleId = 'builder' | 'negotiator' | 'auctioneer' | 'logist' | 'financier' | 'traveler';
/** Event card id: personal '1'..'14', global 'G1'..'G6'. */
export type CardId = string;
export type GlobalCardId = 'G1' | 'G2' | 'G3' | 'G4' | 'G5' | 'G6';

export type CellDef =
  | { readonly kind: 'start' }
  | { readonly kind: 'property'; readonly group: GroupId; readonly indexInGroup: 0 | 1 | 2 }
  | { readonly kind: 'infra'; readonly infraIndex: 0 | 1 | 2 | 3 }
  | { readonly kind: 'event' }
  | { readonly kind: 'tax' }
  /** "Zatrymka": visit or hold. */
  | { readonly kind: 'jail' }
  | { readonly kind: 'goToJail' }
  /** "Yarmarok" corner (Р4-К8). */
  | { readonly kind: 'fair' };

export interface GroupDef {
  /** Nominal of each property of the group. */
  readonly price: Money;
  readonly baseRent: Money;
  /** Price of one upgrade level. */
  readonly levelPrice: Money;
}

/** Role modifiers (§1.1). */
export type RoleDef =
  | { readonly id: 'builder'; readonly upgradeDiscountBp: BasisPoints }
  | {
      readonly id: 'negotiator';
      readonly tradeCooldown: false;
      readonly offerTtlSec: number;
      readonly maxTradesPerPair: number;
    }
  | {
      readonly id: 'auctioneer';
      readonly auctionPayDiscountBp: BasisPoints;
      readonly seesPassed: true;
    }
  | { readonly id: 'logist'; readonly infraRentBonusBp: BasisPoints }
  | {
      readonly id: 'financier';
      readonly mortgageBp: BasisPoints;
      readonly redeemFeeBp: BasisPoints;
    }
  /** passStartExtra = min(30, limitMin) (Р6-К8). */
  | { readonly id: 'traveler'; readonly passStartExtra: Money };

/** Lasting global modifiers G1, G2, G4, G5 (§1.2). */
export type GlobalModifier =
  | { readonly kind: 'infraRentMult'; readonly multBp: BasisPoints }
  | { readonly kind: 'upgradePriceMult'; readonly multBp: BasisPoints }
  | { readonly kind: 'propertyRentMult'; readonly multBp: BasisPoints };

export type CardEffect =
  /** #1 +100×R, #3 +80×R. */
  | { readonly type: 'bankPays'; readonly amount: Money; readonly scaleByRound: boolean }
  /** #4 30×R, #6 100×R. */
  | { readonly type: 'payBank'; readonly amount: Money; readonly scaleByRound: boolean }
  /** #8 "Susidska toloka": token, max 1. */
  | { readonly type: 'nextUpgradeDiscount'; readonly discountBp: BasisPoints }
  /** #9 ferry +8. */
  | { readonly type: 'shift'; readonly steps: number }
  /** #10 -> 29 (D95), #11 -> 0. */
  | { readonly type: 'moveTo'; readonly cell: CellIndex; readonly passStartBonus: boolean }
  /** #12, and #5 option: skipTurns += 1 (D197). */
  | { readonly type: 'skipNextTurn' }
  /** #13: move by spare.dice of the current action (D141, D230), no double. */
  | { readonly type: 'extraDie' }
  | { readonly type: 'jailPass' }
  /** #2 option "draw one more card"; not listed in §1.2, needed by §4.7. The drawn card goes first, #2 to the discard. */
  | { readonly type: 'drawAnother' }
  /** #7 "Torhy na ploshchi" (Р5-К1, D101): bonus = floor(bonusBp × min(bid, nominal)), maxBid = floor(maxBidBp × nominal). */
  | {
      readonly type: 'auctionOwnWithBonus';
      readonly bonusBp: BasisPoints;
      readonly maxBidBp: BasisPoints;
    }
  /** #2, #5, #7, #11, #14 (D52); timeoutPick per D113. */
  | {
      readonly type: 'choice';
      readonly options: readonly [CardEffect, CardEffect];
      readonly timeoutPick: 0 | 1;
    }
  | { readonly type: 'nothing' }
  /** G3 "Novi taryfy": each pays min(cap, ceil(pct × cash)). */
  | {
      readonly type: 'globalInstant';
      readonly op: 'eachPaysPctCash';
      readonly pctBp: BasisPoints;
      readonly cap: Money;
    }
  /** G6: each receives amount, without ×R (D110). */
  | { readonly type: 'globalInstant'; readonly op: 'eachReceives'; readonly amount: Money }
  | { readonly type: 'globalLasting'; readonly mod: GlobalModifier };

export interface CardDef {
  readonly id: CardId;
  readonly scope: 'personal' | 'global';
  readonly effect: CardEffect;
}

/**
 * Fixed at match start and copied into the state (§1). Skins never change rules (F-31).
 * Fields derived from the room settings (start cash step, traveler bonus) are already resolved here.
 */
export interface RulesetConfig {
  /** Version id, e.g. 'core-v9'. Golden journals reference it. */
  readonly version: string;
  /** Exactly 32 cells. */
  readonly board: readonly CellDef[];
  readonly groups: Readonly<Record<GroupId, GroupDef>>;
  /** 180; rent 30/60/100/160 by infra count (D4). */
  readonly infra: {
    readonly price: Money;
    readonly rentByCount: readonly [Money, Money, Money, Money];
  };
  /** 1800. */
  readonly startCash: Money;
  /** min(150, 4 × (limitMin − 5)), duel min(60, …) (D192, D200). */
  readonly startCashStepPerSeat: Money;
  /** From RoomSettings at start (D51: 15–90). */
  readonly limitMin: number;
  /** 240. */
  readonly passStartBonus: Money;
  /** "Yarmarok" discount, 25% (Р4-К8). */
  readonly fairUpgradeDiscountBp: BasisPoints;
  /** Mini-deck draw on rounds 6, 12, 18 … (Р4-К8). */
  readonly globalMiniDeckEveryRounds: number;
  /** D56: next level after N turns, N = active seats. */
  readonly levelCooldownTurns: 'activeSeats';
  /** D50: receiver of a mortgaged property pays 10% of nominal. */
  readonly mortgagedTakeFeeBp: BasisPoints;
  /** 40. */
  readonly jailFine: Money;
  readonly jailMaxTurns: number;
  /** min(flat, ceil(pct × cash)). */
  readonly tax: { readonly flat: Money; readonly pctOfCashBp: BasisPoints };
  /** ×2 for a full group without upgrades. */
  readonly groupRentMultiplier: number;
  /** ×5, ×12, ×24 of base rent. */
  readonly levelRentMultipliers: readonly [number, number, number];
  readonly mortgageBp: BasisPoints;
  readonly redeemFeeBp: BasisPoints;
  readonly upgradeSaleBp: BasisPoints;
  /** Upgrade price floor, 50% (D100). */
  readonly upgradePriceFloorBp: BasisPoints;
  readonly auction: {
    readonly minBidBp: BasisPoints;
    /** UX buttons +5/+10/+25%; the minimum raise is the first step (§4.4). */
    readonly stepsBp: readonly [BasisPoints, BasisPoints, BasisPoints];
  };
  readonly trade: {
    /** 67% rule (К2). */
    readonly minReceiveBp: BasisPoints;
    /** 2; 3 when either side is the negotiator (D58). */
    readonly maxTradesPerPair: number;
    readonly reverseTradeLockRounds: number;
    readonly tradesClosedInLastRound: true;
    /** One cell per side (Р5-К2). */
    readonly maxCellsPerSide: number;
    readonly maxOutgoingPerPlayer: number;
    /** Debtor in own DEBT: up to 2 outgoing (D48). */
    readonly maxOutgoingDebtor: number;
    readonly debtorOfferTtlSec: number;
  };
  readonly roles: Readonly<Record<RoleId, RoleDef>>;
  /** 20 cards: 14 personal + 6 global (deck v5). */
  readonly deck: readonly CardDef[];
  /** G1–G6. */
  readonly globalMiniDeck: readonly GlobalCardId[];
}
