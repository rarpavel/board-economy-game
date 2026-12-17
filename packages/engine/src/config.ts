/**
 * Core ruleset 'core-v9': the 32-cell board and every balance number of spec v9 §2, §8, §9, §11.
 * Skin data (names, texts, art) is not here (F-31); it lives in @rollisle/skins.
 */
import type {
  CardDef,
  CellDef,
  GlobalCardId,
  GroupDef,
  GroupId,
  Money,
  RoleDef,
  RoleId,
  RulesetConfig,
} from './types/config.ts';

export const CORE_CONFIG_VERSION = 'core-v9';

export const MIN_SEATS = 2;
export const MAX_SEATS = 5;
/** D51: limit bounds, minutes. */
export const MIN_LIMIT_MIN = 15;
export const MAX_LIMIT_MIN = 90;

const p = (group: GroupId, indexInGroup: 0 | 1 | 2): CellDef => ({
  kind: 'property',
  group,
  indexInGroup,
});
const infra = (infraIndex: 0 | 1 | 2 | 3): CellDef => ({ kind: 'infra', infraIndex });
const EVENT: CellDef = { kind: 'event' };
const TAX: CellDef = { kind: 'tax' };

/** spec §2: every group whole on its own side; numbering from "Start". */
const BOARD: readonly CellDef[] = [
  { kind: 'start' },
  p('A', 0),
  EVENT,
  p('A', 1),
  p('A', 2),
  infra(0),
  TAX,
  EVENT,
  { kind: 'jail' },
  p('B', 0),
  p('B', 1),
  p('B', 2),
  infra(1),
  p('C', 0),
  p('C', 1),
  p('C', 2),
  { kind: 'fair' },
  p('D', 0),
  EVENT,
  p('D', 1),
  p('D', 2),
  infra(2),
  TAX,
  EVENT,
  { kind: 'goToJail' },
  p('E', 0),
  p('E', 1),
  p('E', 2),
  infra(3),
  p('F', 0),
  p('F', 1),
  p('F', 2),
];

/** spec §11: price, base rent, level price (F rent 29, D95). */
const GROUPS: Readonly<Record<GroupId, GroupDef>> = {
  A: { price: 70, baseRent: 6, levelPrice: 50 },
  B: { price: 110, baseRent: 9, levelPrice: 60 },
  C: { price: 150, baseRent: 12, levelPrice: 100 },
  D: { price: 190, baseRent: 16, levelPrice: 120 },
  E: { price: 240, baseRent: 20, levelPrice: 150 },
  F: { price: 300, baseRent: 29, levelPrice: 200 },
};

const card = (id: string, effect: CardDef['effect']): CardDef => ({
  id,
  scope: 'personal',
  effect,
});
const glob = (id: GlobalCardId, effect: CardDef['effect']): CardDef => ({
  id,
  scope: 'global',
  effect,
});

/** event-deck v7 effects (spec §8); texts are in the skin. Timeout picks per D113. */
const DECK: readonly CardDef[] = [
  card('1', { type: 'bankPays', amount: 100, scaleByRound: true }),
  card('2', {
    type: 'choice',
    options: [{ type: 'bankPays', amount: 50, scaleByRound: true }, { type: 'drawAnother' }],
    timeoutPick: 0,
  }),
  card('3', { type: 'bankPays', amount: 80, scaleByRound: true }),
  card('4', { type: 'payBank', amount: 30, scaleByRound: true }),
  card('5', {
    type: 'choice',
    options: [{ type: 'payBank', amount: 60, scaleByRound: true }, { type: 'skipNextTurn' }],
    timeoutPick: 1,
  }),
  card('6', { type: 'payBank', amount: 100, scaleByRound: true }),
  card('7', {
    type: 'choice',
    options: [{ type: 'auctionOwnWithBonus', bonusBp: 1000, maxBidBp: 14900 }, { type: 'nothing' }],
    timeoutPick: 1,
  }),
  card('8', { type: 'nextUpgradeDiscount', discountBp: 2500 }),
  card('9', { type: 'shift', steps: 8 }),
  card('10', { type: 'moveTo', cell: 29, passStartBonus: true }),
  card('11', {
    type: 'choice',
    options: [
      { type: 'moveTo', cell: 0, passStartBonus: true },
      { type: 'bankPays', amount: 120, scaleByRound: true },
    ],
    timeoutPick: 1,
  }),
  card('12', { type: 'skipNextTurn' }),
  card('13', { type: 'extraDie' }),
  card('14', {
    type: 'choice',
    options: [{ type: 'jailPass' }, { type: 'bankPays', amount: 40, scaleByRound: true }],
    timeoutPick: 1,
  }),
  glob('G1', { type: 'globalLasting', mod: { kind: 'infraRentMult', multBp: 20000 } }),
  glob('G2', { type: 'globalLasting', mod: { kind: 'upgradePriceMult', multBp: 7500 } }),
  glob('G3', { type: 'globalInstant', op: 'eachPaysPctCash', pctBp: 300, cap: 100 }),
  glob('G4', { type: 'globalLasting', mod: { kind: 'propertyRentMult', multBp: 12500 } }),
  glob('G5', { type: 'globalLasting', mod: { kind: 'propertyRentMult', multBp: 7500 } }),
  glob('G6', { type: 'globalInstant', op: 'eachReceives', amount: 50 }),
];

const GLOBAL_MINI_DECK: readonly GlobalCardId[] = ['G1', 'G2', 'G3', 'G4', 'G5', 'G6'];

/** spec §11: K = 4 × (limit − 5), at most 150; duel at most 60 (Р6-К2, D192, D200). */
export function startCashStepPerSeat(limitMin: number, seatCount: number): Money {
  const k = Math.min(150, 4 * (limitMin - 5));
  return seatCount === 2 ? Math.min(60, k) : k;
}

function roles(limitMin: number): Readonly<Record<RoleId, RoleDef>> {
  return {
    builder: { id: 'builder', upgradeDiscountBp: 1500 },
    negotiator: { id: 'negotiator', tradeCooldown: false, offerTtlSec: 60, maxTradesPerPair: 3 },
    auctioneer: { id: 'auctioneer', auctionPayDiscountBp: 1000, seesPassed: true },
    logist: { id: 'logist', infraRentBonusBp: 2500 },
    financier: { id: 'financier', mortgageBp: 6000, redeemFeeBp: 0 },
    // Р6-К8: min(30, limitMin).
    traveler: { id: 'traveler', passStartExtra: Math.min(30, limitMin) },
  };
}

/** Plain-data copy (the config holds only JSON values). */
function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

/**
 * The 'core-v9' ruleset for a room. The limit and the seat count resolve the start cash step and the traveler
 * bonus; everything else is fixed. Returns a new deep-frozen object. Throws on settings the room must never send
 * (integer limit 15–90, 2–5 seats): this runs at room setup, not inside the reducer.
 */
export function createRulesetConfig(limitMin: number, seatCount: number): RulesetConfig {
  if (!Number.isInteger(limitMin) || limitMin < MIN_LIMIT_MIN || limitMin > MAX_LIMIT_MIN) {
    throw new RangeError(
      `limitMin must be an integer ${MIN_LIMIT_MIN}-${MAX_LIMIT_MIN}, got ${limitMin}`,
    );
  }
  if (!Number.isInteger(seatCount) || seatCount < MIN_SEATS || seatCount > MAX_SEATS) {
    throw new RangeError(`seatCount must be ${MIN_SEATS}-${MAX_SEATS}, got ${seatCount}`);
  }
  const config: RulesetConfig = {
    version: CORE_CONFIG_VERSION,
    board: BOARD.map((c) => ({ ...c })),
    groups: clone(GROUPS),
    infra: { price: 180, rentByCount: [30, 60, 100, 160] },
    startCash: 1800,
    startCashStepPerSeat: startCashStepPerSeat(limitMin, seatCount),
    limitMin,
    passStartBonus: 240,
    fairUpgradeDiscountBp: 2500,
    globalMiniDeckEveryRounds: 6,
    levelCooldownTurns: 'activeSeats',
    mortgagedTakeFeeBp: 1000,
    jailFine: 40,
    jailMaxTurns: 3,
    tax: { flat: 100, pctOfCashBp: 1000 },
    groupRentMultiplier: 2,
    levelRentMultipliers: [5, 12, 24],
    mortgageBp: 5000,
    redeemFeeBp: 1000,
    upgradeSaleBp: 5000,
    upgradePriceFloorBp: 5000,
    auction: { minBidBp: 5000, stepsBp: [500, 1000, 2500] },
    trade: {
      minReceiveBp: 6700,
      maxTradesPerPair: 2,
      reverseTradeLockRounds: 3,
      tradesClosedInLastRound: true,
      maxCellsPerSide: 1,
      maxOutgoingPerPlayer: 1,
      maxOutgoingDebtor: 2,
      debtorOfferTtlSec: 15,
    },
    roles: roles(limitMin),
    deck: clone(DECK),
    globalMiniDeck: [...GLOBAL_MINI_DECK],
  };
  return deepFreeze(config);
}
