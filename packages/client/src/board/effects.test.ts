import { Container } from 'pixi.js';
import { ProjectedEvent } from '@rollisle/protocol';
import { describe, expect, it } from 'vitest';
import { durationMs } from '../motion/durations.ts';
import {
  COIN_FLIGHT_MIN_MS,
  COIN_FLIGHT_MS,
  COIN_STAGGER_MS,
  LEAVE_MS,
  TIMING,
} from '../motion/timing.ts';
import { arcPoint, backOut, BoardEffects, coinCount, coinFlightMs } from './effects.ts';
import { PARTICLE_CAP, PARTICLE_CAP_LOW_POWER } from './particles.ts';

const A = { x: 0, y: 100 };
const B = { x: 200, y: 100 };

describe('board effects (island plan I-M1)', () => {
  // Re-audit r2 island 3 M2 (Pasha approved changing this test, 21.12): fewer, bigger coins; was 6 / 10 / 4.
  it('sends 4 coins up to 100, 6 from 200, in between by the amount; at most 3 in «Швидкі»', () => {
    expect(coinCount(40, false)).toBe(4);
    expect(coinCount(100, false)).toBe(4);
    expect(coinCount(150, false)).toBe(5);
    expect(coinCount(200, false)).toBe(6);
    expect(coinCount(5000, false)).toBe(6);
    expect(coinCount(5000, true)).toBe(3);
  });

  it('fits the last coin into the rent slot: 450 ms flights in 700 ms, shorter in «Швидкі», never under the floor', () => {
    const last = (n: number, budget: number): number =>
      (n - 1) * COIN_STAGGER_MS + coinFlightMs(n, budget);
    expect(coinFlightMs(6, TIMING.normal.rent)).toBe(COIN_FLIGHT_MS);
    expect(last(10, TIMING.normal.rent)).toBeLessThanOrEqual(TIMING.normal.rent);
    expect(last(4, TIMING.fast.rent)).toBeLessThanOrEqual(TIMING.fast.rent);
    expect(coinFlightMs(10, 50)).toBe(COIN_FLIGHT_MIN_MS);
  });

  it('flies along an arc above the chord, from the payer to the payee', () => {
    expect(arcPoint(A, B, 40, 0)).toEqual(A);
    expect(arcPoint(A, B, 40, 1)).toEqual(B);
    const top = arcPoint(A, B, 40, 0.5);
    expect(top.x).toBe(100);
    expect(top.y).toBeCloseTo(60);
  });

  it('back.out overshoots and settles on 1', () => {
    expect(backOut(0, 2.2)).toBeCloseTo(0);
    expect(backOut(1, 2.2)).toBe(1);
    expect(Math.max(...[0.5, 0.6, 0.7, 0.8].map((t) => backOut(t, 2.2)))).toBeGreaterThan(1.05);
  });

  it('lands once after the last coin, then frees every pooled object', () => {
    const fx = new BoardEffects();
    let landed = 0;
    fx.coins(A, B, 6, TIMING.normal.rent, () => (landed += 1));
    expect(fx.busy).toBe(true);
    expect(fx.particles).toBe(6);
    // The last of 6 coins leaves 5 × 35 ms after the first and flies 450 ms: it lands at 625 ms.
    const lands = 5 * COIN_STAGGER_MS + COIN_FLIGHT_MS;
    for (let t = 0; t < lands - 20; t += 20) fx.step(20);
    expect(landed).toBe(0);
    fx.step(40);
    expect(landed).toBe(1);
    // The ring where the coins land fades out after them.
    for (let t = 0; t < 400; t += 20) fx.step(20);
    expect(landed).toBe(1);
    expect(fx.busy).toBe(false);
    expect(fx.particles).toBe(0);
  });

  it('stays within the particle cap (16 in economy) and still lands when no coin fits', () => {
    const fx = new BoardEffects();
    for (let i = 0; i < 10; i++) fx.coins(A, B, 10, 700);
    expect(fx.particles).toBe(PARTICLE_CAP);
    let landed = false;
    fx.coins(A, B, 10, 700, () => (landed = true));
    expect(landed).toBe(true);
    fx.clear();
    expect(fx.particles).toBe(0);
    const low = new BoardEffects(true);
    for (let i = 0; i < 10; i++) low.coins(A, B, 10, 700);
    expect(low.particles).toBe(PARTICLE_CAP_LOW_POWER);
  });

  it('a skip ends everything at once: landings run, tokens are hidden with scale and alpha restored', () => {
    const fx = new BoardEffects();
    const token = new Container();
    let landed = 0;
    fx.coins(A, B, 6, 700, () => (landed += 1));
    fx.dust(A, 5, 0);
    fx.flash([A, B, { x: 100, y: 150 }], 0, 0, 200);
    fx.melt(token, LEAVE_MS.normal);
    fx.step(100);
    expect(token.scale.y).toBeLessThan(1);
    fx.clear();
    expect(fx.busy).toBe(false);
    expect(fx.particles).toBe(0);
    expect(landed).toBe(1);
    expect(token.visible).toBe(false);
    expect(token.scale.y).toBe(1);
    expect(token.alpha).toBe(1);
  });

  it('«Менше руху» melts a token by alpha alone', () => {
    const fx = new BoardEffects();
    const token = new Container();
    fx.melt(token, LEAVE_MS.reduced, false);
    fx.step(LEAVE_MS.reduced / 2);
    expect(token.scale.y).toBe(1);
    expect(token.alpha).toBeCloseTo(0.5);
    fx.step(LEAVE_MS.reduced);
    expect(token.visible).toBe(false);
  });

  it('a bankruptcy or surrender gets a queue slot of its own, none in «Без анімацій»', () => {
    const bankrupt = ProjectedEvent.parse({
      type: 'BANKRUPT',
      payload: { seat: 1, creditor: null },
    });
    const surrendered = ProjectedEvent.parse({ type: 'SURRENDERED', payload: { seat: 1 } });
    expect(durationMs(bankrupt, 'normal')).toBe(LEAVE_MS.normal);
    expect(durationMs(surrendered, 'fast')).toBe(LEAVE_MS.fast);
    expect(durationMs(bankrupt, 'none')).toBe(0);
  });
});

describe('board effects landings (island plan I-M1)', () => {
  it('a full state drops in-flight landings; a landing may clear the effects', () => {
    const fx = new BoardEffects();
    let landed = 0;
    fx.coins(A, B, 6, 700, () => (landed += 1));
    fx.clear(false);
    expect(landed).toBe(0);
    expect(fx.particles).toBe(0);
    fx.coins(A, B, 1, 200, () => fx.clear());
    fx.coins(A, B, 6, 700);
    expect(() => fx.step(1000)).not.toThrow();
    expect(fx.busy).toBe(false);
  });
});
