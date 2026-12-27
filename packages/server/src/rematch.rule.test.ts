/**
 * Tech-lead audit r4 M4 (spec §25 З356): every combination of vote × place (here, just dropped, away, left) for 2 and
 * 3 people, against the one rule. Whoever agreed and did not leave gets a seat; whoever did not leave and did not
 * agree keeps the rematch from starting before the deadline; nothing starts without a ready seat present.
 */
import type { SeatId } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import { REMATCH_WINDOW_MS, RematchVote, rematchSets, type RematchPlace } from './rematch.ts';

const PLACES: readonly RematchPlace[] = ['here', 'dropped', 'away', 'left'];
interface Person {
  readonly voted: boolean;
  readonly place: RematchPlace;
}
const STATES: readonly Person[] = PLACES.flatMap((place) => [
  { voted: true, place },
  { voted: false, place },
]);

function* tables(n: number): Generator<Person[]> {
  if (n === 0) {
    yield [];
    return;
  }
  for (const rest of tables(n - 1)) for (const p of STATES) yield [...rest, p];
}

const VOTE_AT = 1_000;
const DEADLINE = VOTE_AT + REMATCH_WINDOW_MS;

function decideAt(people: readonly Person[], now: number) {
  const seats = people.map((_, i) => i as SeatId);
  const v = new RematchVote(seats, 0);
  // The votes are given while everyone is still there; places are where they are now.
  people.forEach((p, i) => p.voted && v.vote(i as SeatId, VOTE_AT));
  const { counted, present } = rematchSets(new Map(people.map((p, i) => [i as SeatId, p.place])));
  return v.decide(now, counted, present);
}

describe('the one rematch rule (tech-lead audit r4 M4)', () => {
  for (const n of [2, 3]) {
    it(`${n} people: every combination`, () => {
      let checked = 0;
      for (const people of tables(n)) {
        const agreed = people.flatMap((p, i) => (p.voted && p.place !== 'left' ? [i] : []));
        const waitedFor = people.some((p) => !p.voted && p.place !== 'left');
        const someoneThere = people.some(
          (p) => p.voted && (p.place === 'here' || p.place === 'dropped'),
        );
        const anyVote = people.some((p) => p.voted);
        const early = decideAt(people, VOTE_AT + 1);
        const what = JSON.stringify(people);
        const counted = people.some((p) => p.place !== 'left');
        // Everyone went home: nothing to wait for.
        if (!counted) {
          expect(early, what).toEqual({ kind: 'none' });
          continue;
        }
        if (!anyVote) {
          expect(early, what).toEqual({ kind: 'wait' });
          continue;
        }
        // Early: only when everyone counted agreed and one of them is present.
        if (waitedFor || !someoneThere || agreed.length === 0)
          expect(early.kind, what).toBe('wait');
        else expect(early, what).toEqual({ kind: 'start', ready: agreed });
        // At the deadline: with everyone who agreed and did not leave, if one of them is present.
        const late = decideAt(people, DEADLINE);
        if (agreed.length > 0 && someoneThere)
          expect(late, what).toEqual({ kind: 'start', ready: agreed });
        else expect(late, what).toEqual({ kind: 'none' });
        checked += 1;
      }
      expect(checked).toBeGreaterThan(0);
    });
  }
});
