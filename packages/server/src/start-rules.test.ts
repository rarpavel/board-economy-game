/**
 * Р6-К7: a newcomer gets a simple role among its two. D12: a rematch moves the turn order by 1.
 */
import type { SeatId } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import { dealStart, matchSetup } from './deal.ts';
import { Lobby } from './lobby.ts';
import { Match, SIMPLE_ROLES } from './match.ts';
import { seededRng } from './rng.test-util.ts';

const REFS = ['a', 'b', 'c', 'd', 'e'];

function offersOf(seats: number, seed: number, newcomers: readonly SeatId[]) {
  const rng = seededRng(seed);
  const setup = matchSetup(seats, { limitMin: 20 });
  const m = Match.start(dealStart(setup, REFS.slice(0, seats), rng), rng, null, newcomers);
  return m.state.rolePick?.offers ?? {};
}

describe('simple role for newcomers (Р6-К7)', () => {
  it('each newcomer is offered a simple role, a different one each, beside another role', () => {
    for (let seed = 1; seed <= 500; seed++) {
      const newcomers = [0, 2, 3] as SeatId[];
      const offers = offersOf(4, seed, newcomers);
      const own = newcomers.map((seat) => offers[seat]?.[0]);
      for (const role of own) expect(SIMPLE_ROLES).toContain(role);
      expect(new Set(own).size).toBe(3);
      for (const seat of newcomers) expect(offers[seat]?.[1]).not.toBe(offers[seat]?.[0]);
      expect(offers[1]).toHaveLength(2);
    }
  });

  it('with five newcomers three get a simple role and the others the usual draw', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const offers = offersOf(5, seed, [0, 1, 2, 3, 4] as SeatId[]);
      const firsts = ([0, 1, 2, 3, 4] as const).map((seat) => offers[seat]?.[0]);
      for (const role of SIMPLE_ROLES) expect(firsts).toContain(role);
      for (const seat of [0, 1, 2, 3, 4] as const)
        expect(offers[seat]?.[0]).not.toBe(offers[seat]?.[1]);
    }
  });

  it('without newcomers the draw is the one it was', () => {
    for (const seed of [1, 7, 42]) {
      const rng = seededRng(seed);
      const setup = matchSetup(4, { limitMin: 20 });
      const before = Match.start(dealStart(setup, REFS.slice(0, 4), rng), rng);
      expect(offersOf(4, seed, [])).toEqual(before.state.rolePick?.offers);
    }
  });
});

describe('rematch turn order (D12)', () => {
  const user = (id: string) => ({ id, finishedMatches: 3 });
  const refs = (l: Lobby, previous: readonly (string | null)[]): readonly string[] => {
    const t = l.start(0, seededRng(5), previous);
    if (typeof t === 'string') throw new Error(t);
    return t.seatOrder;
  };

  it('moves the previous order by one: the second seat goes first', () => {
    const l = new Lobby(4);
    for (const id of ['u0', 'u1', 'u2']) l.join(user(id));
    // Finished match: u2, a bot, u0, u1.
    expect(refs(l, ['u2', null, 'u0', 'u1'])).toEqual(['bot-0', 'human-0', 'human-1', 'human-2']);
  });

  it('a place whose person left goes to an invited friend, then to a bot', () => {
    const l = new Lobby(4);
    l.join(user('u0'));
    l.join(user('friend'));
    // u1 and u2 did not come: the friend takes the first free place, a bot the next.
    expect(refs(l, ['u0', 'u1', 'u2', null])).toEqual(['human-1', 'bot-0', 'bot-1', 'human-0']);
  });

  it('an order of another size is ignored: the usual random draw', () => {
    const a = new Lobby(3);
    const b = new Lobby(3);
    for (const l of [a, b]) for (const id of ['u0', 'u1']) l.join(user(id));
    const drawn = b.start(0, seededRng(5));
    expect(refs(a, ['u0', 'u1'])).toEqual(typeof drawn === 'string' ? [] : drawn.seatOrder);
  });
});
