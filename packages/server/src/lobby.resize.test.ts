/** Scenario audit r2 group 1 M-4 (З111): the host changes the seats of a waiting room. */
import { describe, expect, it } from 'vitest';
import { Lobby } from './lobby.ts';
import { seededRng } from './rng.test-util.ts';

describe('Lobby.resize', () => {
  it('the host grows and shrinks the room; others and a started room are refused', () => {
    const lobby = new Lobby(2);
    lobby.join();
    lobby.join();
    expect(lobby.join()).toBeNull();
    expect(lobby.resize(1, 3)).toBe('NOT_HOST');
    expect(lobby.resize(0, 3)).toBeNull();
    expect(lobby.seats).toBe(3);
    expect(lobby.join()).not.toBeNull();
    expect(lobby.resize(0, 2)).toBe('INVALID_MESSAGE');
    lobby.start(0, seededRng(1));
    expect(lobby.resize(0, 4)).toBe('WRONG_PHASE');
  });

  it('never below a taken slot, even with fewer people than seats', () => {
    const lobby = new Lobby(4);
    lobby.join();
    lobby.join();
    lobby.join();
    lobby.leave(1);
    // Slots 0 and 2 are taken: 2 seats would drop the member on slot 2.
    expect(lobby.resize(0, 2)).toBe('INVALID_MESSAGE');
    expect(lobby.resize(0, 3)).toBeNull();
    expect(lobby.seats).toBe(3);
  });
});
