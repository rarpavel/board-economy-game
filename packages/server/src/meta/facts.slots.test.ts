/** Spec §25 З751: the facts keep each person's waiting-room slot, the one the room gave them. */
import { expect, it } from 'vitest';
import type { SeatId } from '@rollisle/engine';
import { Lobby } from '../lobby.ts';
import { playOut } from '../play-out.test-util.ts';
import { seededRng } from '../rng.test-util.ts';
import { extractFacts, roomSlots } from './facts.ts';

const person = (id: string) => ({ id, finishedMatches: 1 });

it('agrees with the room, also for friends who took the bots’ seats one after another', () => {
  const lobby = new Lobby(5);
  for (const id of ['a', 'b', 'c']) lobby.join(person(id));
  // The second member left before the start: slot 1 is free.
  lobby.leave(1);
  const table = lobby.start(0, seededRng(7));
  if (typeof table === 'string') throw new Error(table);
  const bots = table.participants.flatMap((p, seat) => (p.kind === 'bot' ? [seat as SeatId] : []));
  const [first, , last] = bots;
  if (first === undefined || last === undefined) throw new Error('three bots expected');
  // The later seat is taken first.
  lobby.takeBotSeat(last, person('d'));
  lobby.takeBotSeat(first, person('e'));
  const room = lobby.startedTable?.participants.map((p) => (p.kind === 'human' ? p.slot : null));
  expect(room?.filter((x) => x === null)).toHaveLength(1);
  expect(
    roomSlots(table.seatOrder, [
      { seat: first, seq: 90 },
      { seat: last, seq: 40 },
    ]),
  ).toEqual(room);
});

it('are read from the start of the journal', () => {
  const m = playOut(31);
  const seatOrder = ['human-2', 'bot-0', 'human-0', 'bot-1'];
  const journal = m.journal.map((e) =>
    e.action.type === 'SYS_START' ? { ...e, action: { ...e.action, seatOrder } } : e,
  );
  expect(extractFacts(journal, { left: [] }).seats.map((s) => s.slot)).toEqual([2, null, 0, null]);
});
