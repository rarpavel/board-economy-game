/**
 * Scenario audit r1 group 4 M1: when a called friend took a bot's seat the others saw the bot's name turn into a nick
 * with no word. The seats a person took over from a bot are found so the match can tell them.
 */
import { describe, expect, it } from 'vitest';
import { newFriendSeats } from './presence.ts';

type Presence = NonNullable<Parameters<typeof newFriendSeats>[0]>;

const presence = (controls: readonly string[]): Presence =>
  ({
    seats: controls.map((control, seat) => ({ seat, control, connected: true })),
  }) as unknown as Presence;

describe('newFriendSeats (M1)', () => {
  it('a bot seat that a person now plays, not the own seat', () => {
    const before = presence(['human', 'bot', 'bot']);
    expect(newFriendSeats(before, presence(['human', 'human', 'bot']), 0)).toEqual([1]);
    expect(newFriendSeats(before, presence(['human', 'human', 'bot']), 1)).toEqual([]);
  });

  it('not a person coming back from a substitute, not the first presence', () => {
    expect(
      newFriendSeats(presence(['human', 'substitute']), presence(['human', 'human']), 0),
    ).toEqual([]);
    expect(newFriendSeats(null, presence(['human', 'human']), 0)).toEqual([]);
  });
});
