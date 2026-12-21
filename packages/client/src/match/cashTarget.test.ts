import { describe, expect, it } from 'vitest';
import { CashTarget } from './cashTarget.ts';
import { createMoneyFeed } from './moneyFeed.ts';

describe('the HUD cash target (redesign G1)', () => {
  it('waits for the board: the state alone moves nothing', () => {
    const t = new CashTarget(1000);
    t.setCash(850);
    expect(t.target).toBe(1000);
    expect(t.waiting).toBe(true);
  });

  it('follows the money the board moves, each payment apart', () => {
    const t = new CashTarget(1000);
    t.setCash(1100);
    // Rent in of 200 and a tax out of 100 in one batch: shown as −100 and +200, not a net +100.
    expect(t.moved(-100)).toBe(-100);
    expect(t.moved(200)).toBe(200);
    expect(t.target).toBe(1100);
    expect(t.waiting).toBe(false);
    expect(t.settle()).toBe(0);
  });

  it('shows what no coins carry when the board ends', () => {
    const t = new CashTarget(1000);
    t.setCash(810);
    expect(t.settle()).toBe(-190);
    expect(t.target).toBe(810);
  });

  it('settles to the state even when the board moved something the state does not hold', () => {
    const t = new CashTarget(500);
    t.moved(30);
    t.setCash(500);
    expect(t.settle()).toBe(-30);
  });
});

describe('the money feed (redesign G1)', () => {
  it('passes signed moves to the seat listeners and ignores the bank and empty amounts', () => {
    const feed = createMoneyFeed();
    const got: number[] = [];
    const off = feed.subscribe(2, (d) => got.push(d));
    feed.landed(2, 30);
    feed.paid(2, 40);
    feed.landed(1, 99);
    feed.landed(null, 50);
    feed.landed(2, 0);
    off();
    feed.landed(2, 10);
    expect(got).toEqual([30, -40]);
  });

  it('tells when the board starts and ends, once each', () => {
    const feed = createMoneyFeed();
    const got: boolean[] = [];
    feed.onBusy((b) => got.push(b));
    feed.busy(true);
    feed.busy(true);
    expect(feed.playing).toBe(true);
    feed.busy(false);
    expect(got).toEqual([true, false]);
  });
});
