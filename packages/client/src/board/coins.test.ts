// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { COIN_FLIGHT_MS, COIN_OVERLAP_MS, COIN_STAGGER_MS } from '../motion/timing.ts';
import { BoardEffects, coinCount } from './effects.ts';

const A = { x: 0, y: 100 };
const B = { x: 200, y: 100 };

describe('coins on a phone (re-audit r2 island 3 M2, L2, L3)', () => {
  it('a small payment sends fewer coins: 2 up to 10, 3 up to 20; «Швидкі» never more than for normal', () => {
    expect(coinCount(6, false)).toBe(2);
    expect(coinCount(10, false)).toBe(2);
    expect(coinCount(12, false)).toBe(3);
    expect(coinCount(20, false)).toBe(3);
    expect(coinCount(21, false)).toBe(6);
    expect(coinCount(6, true)).toBe(2);
  });

  it('coins fly at their size and flip only across, then come back to scale 1 in the pool', () => {
    const fx = new BoardEffects();
    fx.coins(A, B, 2, 700, undefined, 2);
    fx.step(100);
    const coin = fx.layer.children.find((c) => c.visible);
    expect(coin?.scale.y).toBe(2);
    expect(coin?.scale.x ?? 0).toBeLessThanOrEqual(2);
    for (let t = 0; t < 1200; t += 20) fx.step(20);
    expect(fx.busy).toBe(false);
    for (const c of fx.layer.children) expect(c.scale.y).toBe(1);
  });

  it('a delayed payment lands that much later', () => {
    const fx = new BoardEffects();
    let landed = false;
    fx.coins(A, B, 2, 700, () => (landed = true), 1, COIN_OVERLAP_MS);
    const lands = COIN_OVERLAP_MS + COIN_STAGGER_MS + COIN_FLIGHT_MS;
    for (let t = 0; t < lands - 20; t += 20) fx.step(20);
    expect(landed).toBe(false);
    fx.step(40);
    expect(landed).toBe(true);
  });
});
