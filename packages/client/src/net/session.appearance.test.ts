/** Issue 112 decision 5: the session keeps what the members (by slot) and the seats wear. */
import { describe, expect, it } from 'vitest';
import { applyMessage, emptySession } from './session.ts';

describe('appearance', () => {
  it('none until the room sends it; each message replaces the list', () => {
    let s = emptySession('m1');
    expect(s.lobbyAppearance).toEqual([]);
    expect(s.appearance).toEqual([]);
    const members = [{ slot: 1, appearance: { title: 'title.housewarming' } }];
    s = applyMessage(s, { type: 'lobbyAppearance', members });
    expect(s.lobbyAppearance).toEqual(members);
    const seats = [{ seat: 2 as const, appearance: { frame: 'frame.rope' } }];
    s = applyMessage(s, { type: 'appearance', seats });
    expect(s.appearance).toEqual(seats);
    expect(applyMessage(s, { type: 'appearance', seats: [] }).appearance).toEqual([]);
  });
});
