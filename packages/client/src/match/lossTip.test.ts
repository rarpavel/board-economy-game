/** Retention audit M5: one tip after a loss from the player's own capital. */
import { describe, expect, it } from 'vitest';
import { lossTip } from './results.ts';

const row = (place: number, holdings: number, levels: number, out = false) => ({
  place,
  out,
  capital: { cash: 100, holdings, levels, pass: 0, total: 100 + holdings + levels },
});

describe('lossTip', () => {
  it('no tip for the winner or without a seat', () => {
    expect(lossTip(row(1, 0, 0))).toBeNull();
    expect(lossTip(undefined)).toBeNull();
  });
  it('no property: buy; property without levels: complete a set; else trade', () => {
    expect(lossTip(row(4, 0, 0))).toBe('buy');
    expect(lossTip(row(3, 400, 0))).toBe('group');
    expect(lossTip(row(2, 400, 200))).toBe('trade');
  });
  it('no tip for a seat that went out: its cells are gone, not never bought', () => {
    expect(lossTip(row(4, 0, 0, true))).toBeNull();
  });
});
