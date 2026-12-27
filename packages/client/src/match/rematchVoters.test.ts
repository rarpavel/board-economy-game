import { describe, expect, it } from 'vitest';
import { rematchVoters } from './rematchVoters.ts';

const seat = (s: number, control: string, connected: boolean) => ({ seat: s, control, connected });

// Network audit r7 L4 (spec §25 З427): «Чекаємо: …» names the one who dropped, not only those on the line.
describe('who the rematch waits for', () => {
  const seats = [seat(0, 'human', true), seat(1, 'substitute', false), seat(2, 'bot', true)];

  it('the room counts the dropped person too: they are named', () => {
    expect(rematchVoters(seats, new Set(), 2)).toEqual([0, 1]);
  });

  it('one who left with «Вийти» is not waited for', () => {
    expect(rematchVoters(seats, new Set([1]), 1)).toEqual([0]);
  });

  it('a count the client cannot match (one went home from the results): only those on the line', () => {
    expect(rematchVoters(seats, new Set(), 1)).toEqual([0]);
  });

  it('no vote yet: only those on the line, as before', () => {
    expect(rematchVoters(seats, new Set(), null)).toEqual([0]);
  });
});
