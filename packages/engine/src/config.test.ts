import { describe, expect, it } from 'vitest';
import { CORE_CONFIG_VERSION, createRulesetConfig, startCashStepPerSeat } from './config.ts';
import type { CellDef, GroupId } from './types/config.ts';

const cfg = createRulesetConfig(40, 4);

describe('core-v9 config (spec v9 §2, §8, §11)', () => {
  it('has a version id and is deep-frozen', () => {
    expect(cfg.version).toBe(CORE_CONFIG_VERSION);
    expect(Object.isFrozen(cfg)).toBe(true);
    expect(Object.isFrozen(cfg.groups.F)).toBe(true);
    expect(Object.isFrozen(cfg.board[1])).toBe(true);
    expect(Object.isFrozen(cfg.deck[6])).toBe(true);
    expect(() => {
      (cfg.groups.A as { price: number }).price = 1;
    }).toThrow(TypeError);
  });

  it('board layout matches spec §2', () => {
    const code = (c: CellDef): string =>
      c.kind === 'property'
        ? `${c.group}${c.indexInGroup + 1}`
        : c.kind === 'infra'
          ? `I${c.infraIndex + 1}`
          : c.kind;
    expect(cfg.board.map(code)).toEqual([
      'start',
      'A1',
      'event',
      'A2',
      'A3',
      'I1',
      'tax',
      'event',
      'jail',
      'B1',
      'B2',
      'B3',
      'I2',
      'C1',
      'C2',
      'C3',
      'fair',
      'D1',
      'event',
      'D2',
      'D3',
      'I3',
      'tax',
      'event',
      'goToJail',
      'E1',
      'E2',
      'E3',
      'I4',
      'F1',
      'F2',
      'F3',
    ]);
  });

  it('group prices, rents per level and level prices match spec §11', () => {
    // Group: price, base rent, level 1, level 2, level 3, level price.
    const table: Record<GroupId, [number, number, number, number, number, number]> = {
      A: [70, 6, 30, 72, 144, 50],
      B: [110, 9, 45, 108, 216, 60],
      C: [150, 12, 60, 144, 288, 100],
      D: [190, 16, 80, 192, 384, 120],
      E: [240, 20, 100, 240, 480, 150],
      F: [300, 29, 145, 348, 696, 200],
    };
    for (const [g, [price, base, l1, l2, l3, levelPrice]] of Object.entries(table) as [
      GroupId,
      number[],
    ][]) {
      const def = cfg.groups[g];
      expect([def.price, def.baseRent, def.levelPrice], g).toEqual([price, base, levelPrice]);
      expect(
        cfg.levelRentMultipliers.map((m) => def.baseRent * m),
        g,
      ).toEqual([l1, l2, l3]);
    }
    expect(cfg.groupRentMultiplier).toBe(2);
    const board = cfg.board.reduce(
      (sum, c) =>
        sum +
        (c.kind === 'property'
          ? cfg.groups[c.group].price
          : c.kind === 'infra'
            ? cfg.infra.price
            : 0),
      0,
    );
    expect(board).toBe(3900);
  });

  it('infrastructure, start, jail, tax, mortgage and upgrade numbers', () => {
    expect(cfg.infra).toEqual({ price: 180, rentByCount: [30, 60, 100, 160] });
    expect(cfg.passStartBonus).toBe(240);
    expect(cfg.jailFine).toBe(40);
    expect(cfg.tax).toEqual({ flat: 100, pctOfCashBp: 1000 });
    expect(cfg.mortgageBp).toBe(5000);
    expect(cfg.redeemFeeBp).toBe(1000);
    expect(cfg.mortgagedTakeFeeBp).toBe(1000);
    expect(cfg.upgradeSaleBp).toBe(5000);
    expect(cfg.upgradePriceFloorBp).toBe(5000);
    expect(cfg.fairUpgradeDiscountBp).toBe(2500);
    expect(cfg.auction).toEqual({ minBidBp: 5000, stepsBp: [500, 1000, 2500] });
    expect(cfg.trade.minReceiveBp).toBe(6700);
    expect(cfg.globalMiniDeckEveryRounds).toBe(6);
  });

  it('start capital: 1800 + K per seat, K = 140 on 40 min (D192), duel at most 60 (D200)', () => {
    expect(cfg.startCash).toBe(1800);
    expect(cfg.startCashStepPerSeat).toBe(140);
    const k = (limit: number, seats: number): number =>
      createRulesetConfig(limit, seats).startCashStepPerSeat;
    expect([0, 1, 2, 3, 4].map((i) => 1800 + 140 * i)).toEqual([1800, 1940, 2080, 2220, 2360]);
    expect([k(25, 4), k(20, 4), k(15, 4), k(40, 2), k(90, 5), k(90, 2)]).toEqual([
      80, 60, 40, 60, 150, 60,
    ]);
    expect(startCashStepPerSeat(15, 2)).toBe(40);
  });

  it('roles (spec §9)', () => {
    expect(cfg.roles.builder).toEqual({ id: 'builder', upgradeDiscountBp: 1500 });
    expect(cfg.roles.negotiator).toMatchObject({ maxTradesPerPair: 3, offerTtlSec: 60 });
    expect(cfg.roles.auctioneer).toMatchObject({ auctionPayDiscountBp: 1000 });
    expect(cfg.roles.logist).toMatchObject({ infraRentBonusBp: 2500 });
    expect(cfg.roles.financier).toMatchObject({ mortgageBp: 6000, redeemFeeBp: 0 });
    expect(cfg.roles.traveler).toMatchObject({ passStartExtra: 30 });
    expect(createRulesetConfig(15, 3).roles.traveler).toMatchObject({ passStartExtra: 15 });
  });

  it('deck: 14 personal + G1–G6, choice timeouts per D113', () => {
    expect(cfg.deck.map((c) => c.id)).toEqual([
      ...Array.from({ length: 14 }, (_, i) => String(i + 1)),
      'G1',
      'G2',
      'G3',
      'G4',
      'G5',
      'G6',
    ]);
    const picks = Object.fromEntries(
      cfg.deck.flatMap((c) => (c.effect.type === 'choice' ? [[c.id, c.effect.timeoutPick]] : [])),
    );
    expect(picks).toEqual({ '2': 0, '5': 1, '7': 1, '11': 1, '14': 1 });
    expect(cfg.globalMiniDeck).toEqual(['G1', 'G2', 'G3', 'G4', 'G5', 'G6']);
  });

  it('holds no skin data (F-31) and only integers', () => {
    const numbers: number[] = [];
    const keys = new Set<string>();
    const walk = (v: unknown): void => {
      if (typeof v === 'number') numbers.push(v);
      else if (typeof v === 'object' && v !== null) {
        Object.keys(v).forEach((k) => keys.add(k));
        Object.values(v).forEach(walk);
      }
    };
    walk(cfg);
    expect(numbers.every(Number.isSafeInteger)).toBe(true);
    const skinKeys = [...keys].filter((k) =>
      /^(name|title|text|label|color|asset|icon|image|locale|art)s?$/i.test(k),
    );
    expect(skinKeys).toEqual([]);
  });

  it('rejects settings outside the room bounds', () => {
    expect(() => createRulesetConfig(14, 4)).toThrow(RangeError);
    expect(() => createRulesetConfig(40, 6)).toThrow(RangeError);
    expect(() => createRulesetConfig(40.5, 4)).toThrow(RangeError);
  });
});
