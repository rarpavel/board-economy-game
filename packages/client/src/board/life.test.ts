// @vitest-environment jsdom
import { Container } from 'pixi.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  breath,
  flagSway,
  gullGap,
  LIFE_FPS,
  LIFE_FPS_ECONOMY,
  LifeClock,
  LifeLayer,
  rippleAt,
  rippleSpots,
} from './life.ts';
import type { Point } from './path.ts';

const COLORS = { ripple: 0x8899aa, smoke: 0xffffff, gull: 0x222222 };
const ISLAND: Point[] = [
  { x: 150, y: 100 },
  { x: 450, y: 100 },
  { x: 450, y: 300 },
  { x: 150, y: 300 },
];

describe('island life (island plan I-M5)', () => {
  it('ripples drift a few px both ways with alpha between 0.25 and 0.5, opposite in the two layers', () => {
    for (let t = 0; t < 14000; t += 250) {
      for (const layer of [0, 1] as const) {
        const r = rippleAt(t, layer);
        expect(Math.abs(r.dx)).toBeLessThanOrEqual(6);
        expect(r.alpha).toBeGreaterThanOrEqual(0.25);
        expect(r.alpha).toBeLessThanOrEqual(0.5);
      }
    }
    expect(Math.sign(rippleAt(1000, 0).dx)).toBe(-Math.sign(rippleAt(1000 * (6 / 7), 1).dx));
  });

  it('flags sway within ±0.12 with a phase of their own per cell', () => {
    for (let t = 0; t < 3600; t += 100) {
      const f = flagSway(t, 5);
      expect(Math.abs(f.skew)).toBeLessThanOrEqual(0.12);
      expect(f.scaleX).toBeGreaterThanOrEqual(0.9);
      expect(f.scaleX).toBeLessThanOrEqual(1);
    }
    expect(flagSway(400, 3).skew).not.toBeCloseTo(flagSway(400, 4).skew, 3);
  });

  it('the active token breathes from 1 to 1.04 every 1.2 s', () => {
    expect(breath(0)).toBe(1);
    expect(breath(600)).toBeCloseTo(1.04, 6);
    expect(breath(1200)).toBeCloseTo(1, 6);
  });

  it('a gull comes once every 20–30 s, the first after 9 s', () => {
    expect(gullGap(0)).toBe(9000);
    for (let k = 1; k < 20; k++) {
      expect(gullGap(k)).toBeGreaterThanOrEqual(20000);
      expect(gullGap(k)).toBeLessThanOrEqual(30000);
    }
  });

  it('puts ripples on open water only, inside the canvas, the same every time', () => {
    const spots = rippleSpots(ISLAND, 600, 390, 7, 0, 16);
    expect(spots).toHaveLength(7);
    for (const p of spots) {
      expect(p.x >= 16 && p.x <= 584 && p.y >= 16 && p.y <= 374).toBe(true);
      expect(p.x > 150 && p.x < 450 && p.y > 100 && p.y < 300).toBe(false);
    }
    expect(rippleSpots(ISLAND, 600, 390, 7, 0, 16)).toEqual(spots);
    expect(rippleSpots(ISLAND, 600, 390, 7, 1, 16)).not.toEqual(spots);
  });

  it('moves only transforms and alpha, and puts everything back at rest', () => {
    const life = new LifeLayer();
    life.setWater(ISLAND, 600, 390, 1, COLORS);
    const flag = new Container();
    const token = new Container();
    life.setFlags(new Map([[7, flag]]));
    life.setToken(token);
    life.step(300, true);
    expect(flag.skew.x).not.toBe(0);
    expect(token.scale.y).toBeGreaterThan(1);
    const [a, b] = life.water.children;
    expect(a?.x).not.toBe(0);
    expect(a?.x).not.toBe(b?.x);
    life.rest();
    expect(flag.skew.x).toBe(0);
    expect(flag.scale.x).toBe(1);
    expect(token.scale.y).toBe(1);
    expect(a?.x).toBe(0);
  });

  it('leaves the token to the hops while the motion queue plays, and stands the last one up on a new turn', () => {
    const life = new LifeLayer();
    const token = new Container();
    life.setToken(token);
    life.step(600, false);
    expect(token.scale.y).toBe(1);
    life.step(300, true);
    expect(token.scale.y).toBeGreaterThan(1);
    life.setToken(new Container());
    expect(token.scale.y).toBe(1);
  });

  it('stands a breathing token up once when the camera or the queue takes the frames over', () => {
    const life = new LifeLayer();
    const token = new Container();
    life.setToken(token);
    life.step(300, true);
    expect(token.scale.y).toBeGreaterThan(1);
    life.step(33, false);
    expect(token.scale.y).toBe(1);
    // A hop owns the scale now: life leaves it alone.
    token.scale.y = 0.8;
    life.step(33, false);
    expect(token.scale.y).toBe(0.8);
  });

  it('smoke rises from at most 3 roofs and fades within the pool cap; a gull crosses and leaves', () => {
    const life = new LifeLayer(true);
    life.setWater(ISLAND, 600, 390, 1, COLORS);
    const roofs = [1, 2, 3, 4, 5].map((k) => ({ x: k * 50, y: 120 }));
    life.setRoofs(() => roofs);
    const live = (): number =>
      life.sky.children.filter((c) => c.label === 'life-smoke' && c.visible).length;
    let most = 0;
    let gullSeen = false;
    for (let t = 0; t < 20000; t += 33) {
      life.step(33, true);
      most = Math.max(most, live());
      if (life.sky.children.some((c) => c.label !== 'life-smoke' && c.visible)) gullSeen = true;
    }
    expect(most).toBeGreaterThan(0);
    expect(most).toBeLessThanOrEqual(4);
    expect(gullSeen).toBe(true);
    life.rest();
    expect(life.sky.children.every((c) => !c.visible)).toBe(true);
  });
});

describe('life clock (ADR 0004, amendment of 20.12.2026)', () => {
  afterEach(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  });

  it('runs only while on and the tab is shown, at 30 fps or 15 in «Економія»', () => {
    const clock = new LifeClock(vi.fn());
    expect(clock.running).toBe(false);
    clock.set(true, false);
    expect(clock.running).toBe(true);
    expect(clock.rate).toBe(LIFE_FPS);
    clock.set(true, true);
    expect(clock.rate).toBe(LIFE_FPS_ECONOMY);
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(clock.running).toBe(false);
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(clock.running).toBe(true);
    clock.set(false, false);
    expect(clock.running).toBe(false);
    clock.destroy();
  });

  it('draws about 30 frames a second (15 in «Економія»), each stepping the time since the last', () => {
    vi.useFakeTimers({
      toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'],
    });
    try {
      const steps: number[] = [];
      const clock = new LifeClock((dt) => steps.push(dt));
      clock.set(true, false);
      vi.advanceTimersByTime(1000);
      expect(steps.length).toBeGreaterThanOrEqual(27);
      expect(steps.length).toBeLessThanOrEqual(31);
      expect(steps.reduce((a, b) => a + b, 0)).toBeGreaterThan(900);
      steps.length = 0;
      clock.set(true, true);
      vi.advanceTimersByTime(1000);
      expect(steps.length).toBeGreaterThanOrEqual(13);
      expect(steps.length).toBeLessThanOrEqual(16);
      clock.destroy();
      steps.length = 0;
      vi.advanceTimersByTime(500);
      expect(steps).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
