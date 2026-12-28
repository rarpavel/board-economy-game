/**
 * D730: the role a person picked stays theirs. Seats settle from the last to the first (D104); a bot whose two cards
 * were both gone took a random free role, which could be the person's own pick at an earlier place. On the live site a
 * first game said «Твоя роль: Будівельник» while the person played the Logist and a bot had the Builder.
 */
import type { RoleId, SeatId } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import { dealStart, matchSetup } from './deal.ts';
import { Match, replay } from './match.ts';
import { seededRng } from './rng.test-util.ts';
import { RoomTimers } from './timers.ts';

const uuid = (n: number): string => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;

interface Table {
  readonly seats: number;
  readonly seed: number;
  readonly people: readonly SeatId[];
  /** «Перша гра»: the first person is dealt the Builder. */
  readonly preset?: boolean;
  /** People that let the time run out; the room picks one of their cards. */
  readonly silent?: boolean;
}

/**
 * The picks and roles of one table: everyone takes the first card. With every pick in, the room settles the
 * roles at once (`advance`); with a silent person, its timer does.
 */
function settle({ seats, seed, people, preset = false, silent = false }: Table) {
  const rng = seededRng(seed);
  const setup = matchSetup(seats, { limitMin: 20 });
  const order = Array.from({ length: seats }, (_, i) => `p${i}`);
  const person = people[0] ?? null;
  const m = Match.start(
    dealStart(setup, order, rng),
    rng,
    preset ? person : null,
    preset || person === null ? [] : [person],
    people,
  );
  const timers = new RoomTimers(setup.settings, 0, setup.timing);
  timers.setPeople(people);
  const offers = m.state.rolePick?.offers ?? {};
  for (let i = 0; i < seats; i++) {
    const seat = i as SeatId;
    if (silent && people.includes(seat)) continue;
    const role = offers[seat]?.[0];
    if (role === undefined) throw new Error(`no offer for seat ${i}`);
    expect(m.submit(seat, uuid(i + 1), { type: 'PICK_ROLE', role }).ok).toBe(true);
  }
  if (silent) {
    timers.sync(m.state, 0);
    const wake = timers.nextWake(m.state, 0) ?? 0;
    timers.sync(m.state, wake);
    const due = timers.due(m.state, wake, rng);
    if (due?.type !== 'SYS_ROLE_RESOLVE') throw new Error(`due ${due?.type ?? 'nothing'}`);
    expect(m.applySystem(due).ok).toBe(true);
  } else m.advance(people);
  const resolve = m.journal.find((e) => e.action.type === 'SYS_ROLE_RESOLVE')?.action;
  if (resolve?.type !== 'SYS_ROLE_RESOLVE') throw new Error('roles not settled');
  expect(replay(m.journal)).toEqual(m.state);
  const wanted = new Map<SeatId, RoleId | undefined>(
    people.map((seat) => [seat, silent ? resolve.randomPicks[seat] : offers[seat]?.[0]]),
  );
  return { wanted, freeOrder: resolve.freeOrder, roles: m.state.seats.map((s) => s.role) };
}

describe('the role a person picked is not taken by a bot (D730)', () => {
  it('«Перша гра»: the person is the Builder at every place, 2 000 deals', () => {
    for (let seed = 1; seed <= 2000; seed++) {
      const seat = (seed % 4) as SeatId;
      const { roles } = settle({ seats: 4, seed, people: [seat], preset: true });
      expect(roles[seat], `seed ${seed}`).toBe('builder');
      expect(new Set(roles).size).toBe(4);
    }
  });

  it('one person with 1–4 bots keeps the picked card', () => {
    for (const seats of [2, 3, 4, 5]) {
      for (let seed = 1; seed <= 500; seed++) {
        const seat = (seed % seats) as SeatId;
        const { roles, wanted } = settle({ seats, seed, people: [seat] });
        expect(roles[seat], `seats ${seats} seed ${seed}`).toBe(wanted.get(seat));
      }
    }
  });

  it('two people with bots: a role goes to someone else only when both people picked it', () => {
    for (let seed = 1; seed <= 1000; seed++) {
      const { roles, wanted } = settle({ seats: 5, seed, people: [0, 1] });
      const [a, b] = [wanted.get(0), wanted.get(1)];
      expect(roles[1], `seed ${seed}`).toBe(b);
      if (a !== b) expect(roles[0], `seed ${seed}`).toBe(a);
    }
  });

  it('two people out of time keep the cards the room picked for them', () => {
    for (let seed = 1; seed <= 500; seed++) {
      const { roles, wanted } = settle({ seats: 5, seed, people: [0, 1], silent: true });
      expect(roles[1], `seed ${seed}`).toBe(wanted.get(1));
      if (wanted.get(0) !== wanted.get(1)) expect(roles[0], `seed ${seed}`).toBe(wanted.get(0));
    }
  });

  it('every role is in the free order once', () => {
    const { freeOrder } = settle({ seats: 4, seed: 3, people: [0], preset: true });
    expect(new Set(freeOrder).size).toBe(6);
    expect(freeOrder.at(-1)).toBe('builder');
  });
});
