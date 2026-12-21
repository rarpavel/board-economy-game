import { describe, expect, it } from 'vitest';
import { CashTarget } from './cashTarget.ts';
import { createMoneyFeed } from './moneyFeed.ts';

describe('the HUD cash target (redesign G1)', () => {
  it('shows money that leaves at once', () => {
    const t = new CashTarget(1000);
    expect(t.setCash(850)).toBe(-150);
    expect(t.target).toBe(850);
    expect(t.waiting).toBe(false);
  });

  it('holds money that arrives until its coins land', () => {
    const t = new CashTarget(1000);
    expect(t.setCash(1030)).toBe(0);
    expect(t.target).toBe(1000);
    expect(t.waiting).toBe(true);
    expect(t.landed(30)).toBe(30);
    expect(t.target).toBe(1030);
    expect(t.waiting).toBe(false);
  });

  it('keeps coins that land before the state as credit', () => {
    const t = new CashTarget(1000);
    expect(t.landed(40)).toBe(0);
    expect(t.waiting).toBe(true);
    expect(t.setCash(1040)).toBe(40);
    expect(t.waiting).toBe(false);
  });

  it('counts two payments as each lands', () => {
    const t = new CashTarget(500);
    t.setCash(700);
    expect(t.landed(50)).toBe(50);
    expect(t.landed(150)).toBe(150);
    expect(t.target).toBe(700);
  });

  it('settles to the state when no coins land, dropping credit', () => {
    const t = new CashTarget(500);
    t.setCash(600);
    expect(t.settle()).toBe(100);
    t.landed(20);
    expect(t.settle()).toBe(0);
    expect(t.waiting).toBe(false);
  });

  it('drops credit when the cash goes down', () => {
    const t = new CashTarget(500);
    t.landed(30);
    expect(t.setCash(450)).toBe(-50);
    expect(t.waiting).toBe(false);
    expect(t.setCash(480)).toBe(0);
  });
});

describe('the money feed (redesign G1)', () => {
  it('passes landings to the seat listeners and ignores the bank and empty amounts', () => {
    const feed = createMoneyFeed();
    const got: number[] = [];
    const off = feed.subscribe(2, (a) => got.push(a));
    feed.landed(2, 30);
    feed.landed(1, 99);
    feed.landed(null, 50);
    feed.landed(2, 0);
    off();
    feed.landed(2, 10);
    expect(got).toEqual([30]);
  });
});
