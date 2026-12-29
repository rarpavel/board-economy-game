/** Spec §25 З622: the boiler of «Мідна гавань» swells and shakes, its red foot and the houses round it stand still. */
import { describe, expect, it } from 'vitest';
import { boilerAt, clockTurns } from './steam.ts';

describe('«Мідна гавань»', () => {
  it('the boiler breathes out to both sides and is at rest between breaths', () => {
    expect(boilerAt(180, 185, 1, 0, 0).x).toBeLessThan(0);
    expect(boilerAt(340, 185, 1, 0, 0).x).toBeGreaterThan(0);
    expect(boilerAt(340, 185, 0, 0, 0).x).toBeCloseTo(0);
  });

  it('letting off steam it swells more and the key shakes', () => {
    expect(boilerAt(340, 185, 1, 1, 0).x).toBeGreaterThan(boilerAt(340, 185, 1, 0, 0).x);
    expect(Math.abs(boilerAt(260, 30, 0, 1, 42).x)).toBeGreaterThan(2);
    expect(boilerAt(260, 30, 0, 0, 42).x).toBeCloseTo(0);
  });

  it('the clock only goes on: the hands do not jump when a blow begins or ends', () => {
    expect(clockTurns(5000, 0, 0)).toBeCloseTo(clockTurns(5000, 0, null));
    expect(clockTurns(9000, 0, 1)).toBeCloseTo(clockTurns(9000, 1, null));
    expect(clockTurns(9000, 0, 0.5)).toBeGreaterThan(clockTurns(9000, 0, 0.2));
  });

  it('the foot, the houses and the street do not move', () => {
    for (const x of [100, 260, 410])
      for (const y of [280, 320, 390]) expect(boilerAt(x, y, 1, 1, 42)).toEqual({ x: 0, y: 0 });
  });
});
