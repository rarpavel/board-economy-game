/** Round-3 audit u4 M2: a 13–17 player sees their own nick on their own seat; the others still see «Гравець N». */
import { describe, expect, it } from 'vitest';
import { createTranslator } from '../i18n/i18n.ts';
import { seatNamer } from './seatNames.ts';

const players: Parameters<typeof seatNamer>[0] = [
  { seat: 0, userId: 'u0', nick: 'Медуза', tag: null },
  { seat: 3, userId: 'u3', nick: null, tag: null },
];

describe('own seat name', () => {
  const uk = createTranslator('uk');

  it('the own nick on the own seat the room names to nobody (D191)', () => {
    const mine = seatNamer(players, new Map(), uk, { seat: 3, nick: 'Марко' });
    expect(mine(3)).toBe('Марко');
    expect(mine(0)).toBe('Медуза');
  });

  it('never on another seat: the others stay «Гравець N»', () => {
    const theirs = seatNamer(players, new Map(), uk, { seat: 0, nick: 'Медуза' });
    expect(theirs(3)).toBe('Гравець 4');
  });

  it('the room’s nick wins where it named the seat; without an own nick nothing changes', () => {
    expect(seatNamer(players, new Map(), uk, { seat: 0, nick: 'Інше' })(0)).toBe('Медуза');
    expect(seatNamer(players, new Map(), uk, null)(3)).toBe('Гравець 4');
  });
});
