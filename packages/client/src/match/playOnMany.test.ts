/**
 * Scenario audit r5 group 2 L-8 (spec §25 З421): «Суперник вийшов», though two people had left. The card counts the
 * others who left with «Вийти» or surrendered.
 */
import { describe, expect, it } from 'vitest';
import { goneOthers } from './presence.ts';

const people = [{ seat: 0 }, { seat: 1 }, { seat: 2 }];
const seats = (surrendered: number[]): { seat: number; status: string }[] =>
  [0, 1, 2, 3].map((seat) => ({
    seat,
    status: surrendered.includes(seat) ? 'surrendered' : 'active',
  }));

describe('goneOthers', () => {
  it('counts one who left and one who surrendered, not the viewer nor a bot seat', () => {
    expect(goneOthers(people, seats([2, 3]), new Set([1]), 0)).toBe(2);
  });
  it('is one when one person left', () => {
    expect(goneOthers(people, seats([]), new Set([1]), 0)).toBe(1);
  });
  it('does not count the viewer', () => {
    expect(goneOthers(people, seats([0]), new Set([0]), 0)).toBe(0);
  });
});
