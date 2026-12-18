/**
 * #99 part 2 «Покликати друга» (decisions 4–5; D19, D65): the pure models a friend's seat goes through. The lobby
 * gives the bot seat to a member (and a restore finds it again from `match_seats`), the bot goes quiet, the seat is a
 * person's for #67, the step and the turn's free time are doubled for the first 2 own turns, and the friend seat is
 * written after the start row and in order with the journal.
 */
import type { MatchState, SeatId } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import { dealStart, matchSetup } from './deal.ts';
import { hashToken, Lobby } from './lobby.ts';
import { Match } from './match.ts';
import { MatchWriter, StorageHealth, type FriendSeat, type MatchStore } from './persistence.ts';
import { seededRng } from './rng.test-util.ts';
import { createBot, RoomBots } from './room-bots.ts';
import { RoomSnapshot, roomSnapshot } from './room-snapshot.ts';
import { SeatPresence } from './substitutes.ts';
import { FRIEND_DOUBLE_TURNS, RoomTimers } from './timers.ts';
import { DECISION_CAP_SEC } from '@rollisle/bots';

const s = (n: number): SeatId => n as SeatId;

describe('Lobby.takeBotSeat and the restore (#99 decision 4)', () => {
  it('a friend takes a bot seat in the lowest free slot; seatOrder stays as journaled', () => {
    const lobby = new Lobby(3);
    const host = lobby.join({ id: 'host', finishedMatches: 2 });
    expect(host?.slot).toBe(0);
    const table = lobby.start(0, seededRng(1));
    if (typeof table === 'string') throw new Error(table);
    const botSeat = table.participants.findIndex((p) => p.kind === 'bot') as SeatId;
    const hostSeat = lobby.seatOf(0);

    expect(lobby.takeBotSeat(hostSeat ?? s(0), { id: 'x', finishedMatches: 0 })).toBeNull();
    const taken = lobby.takeBotSeat(botSeat, { id: 'friend', finishedMatches: 0 });
    expect(taken?.slot).toBe(1);
    expect(lobby.seatOf(1)).toBe(botSeat);
    expect(lobby.slotOfUser('friend')).toBe(1);
    expect(lobby.slotOfToken(taken?.seatToken ?? '')).toBe(1);
    expect(lobby.host).toBe(0);
    expect(lobby.startedTable?.seatOrder).toEqual(table.seatOrder);
    // One seat per user; a seat that is no bot's any more.
    const other = table.participants.findIndex((p, i) => p.kind === 'bot' && i !== botSeat);
    expect(lobby.takeBotSeat(other as SeatId, { id: 'friend', finishedMatches: 0 })).toBeNull();
    expect(lobby.takeBotSeat(botSeat, { id: 'late', finishedMatches: 0 })).toBeNull();
  });

  it('nothing to take before the start', () => {
    const lobby = new Lobby(3);
    lobby.join({ id: 'host', finishedMatches: 1 });
    expect(lobby.takeBotSeat(s(1), { id: 'friend', finishedMatches: 0 })).toBeNull();
  });

  it('a restore makes a bot-N seat with a stored token a human seat with its user', () => {
    const order = ['bot-0', 'human-0', 'bot-1'];
    const lobby = Lobby.restored(
      3,
      order,
      new Map([
        [1, hashToken('host-token')],
        [2, hashToken('friend-token')],
      ]),
      new Map([
        [1, 'host'],
        [2, 'friend'],
      ]),
    );
    expect(lobby.startedTable?.participants).toEqual([
      { kind: 'bot', index: 0 },
      { kind: 'human', slot: 0 },
      { kind: 'human', slot: 1 },
    ]);
    expect(lobby.slotOfToken('friend-token')).toBe(1);
    expect(lobby.seatOf(1)).toBe(2);
    expect(lobby.member(1)?.userId).toBe('friend');
    expect(lobby.startedTable?.seatOrder).toEqual(order);
  });
});

/** A started 3-seat match with seat 0 a person and seats 1, 2 bots. */
function match(seed = 7): Match {
  const rng = seededRng(seed);
  return Match.start(dealStart(matchSetup(3, {}), ['human-0', 'bot-0', 'bot-1'], rng), rng);
}

describe('RoomBots.release (#99: the bot goes quiet)', () => {
  it('a released seat is never answered by its bot again', () => {
    const m = match();
    const bots = new RoomBots(
      new Map([
        [s(1), createBot('easy')],
        [s(2), createBot('easy')],
      ]),
      [s(0)],
      0,
    );
    bots.release(s(1));
    const rng = seededRng(3);
    // Every role pick waits for all seats: only seat 2 is a bot's now.
    bots.sync(m.state, 0);
    const seats = new Set<SeatId>();
    for (let move = bots.next(m.state, 10, rng); move !== null; move = bots.next(m.state, 10, rng))
      seats.add(move.seat);
    expect(m.state.status).toBe('rolePick');
    expect([...seats]).toEqual([s(2)]);
  });
});

describe('SeatPresence.addHuman (#99: the seat is a person’s, #67 applies)', () => {
  it('a solo match becomes a room with people: a drop of 30 s gets the substitute', () => {
    const p = new SeatPresence([s(0)], 0);
    expect(p.control(s(1))).toBe('bot');
    p.addHuman(s(1), 0);
    expect(p.control(s(1))).toBe('human');
    expect(p.connected(s(1))).toBe(true);
    p.setConnected(s(0), false, 1_000);
    expect(p.tick(31_000)).toEqual([s(0)]);
    expect(p.control(s(0))).toBe('substitute');
    expect(p.turns().map((t) => t.seat)).toEqual([s(0), s(1)]);
  });
});

/** Plays a 2-seat match with instant bot moves (no time passes, so «Запас» stays) and records each turn's free time. */
function freeTimeByTurn(double: readonly SeatId[]): { seat: SeatId; freeMs: number }[] {
  const rng = seededRng(11);
  const setup = matchSetup(2, {});
  const m = Match.start(dealStart(setup, ['human-0', 'human-1'], rng), rng);
  const now = 1_000_000;
  const t = new RoomTimers(setup.settings, now, setup.timing);
  for (const x of double) t.doubleSteps(x);
  const bots = new RoomBots(
    new Map([
      [s(0), createBot('easy')],
      [s(1), createBot('easy')],
    ]),
    [],
    0,
  );
  t.sync(m.state, now);
  const seen = new Map<number, { seat: SeatId; freeMs: number }>();
  let n = 0;
  for (let guard = 0; guard < 2000 && seen.size < 8 && m.state.status !== 'finished'; guard++) {
    bots.sync(m.state, now);
    const move = bots.due(m.state, now, rng);
    if (move === null) throw new Error('no bot move');
    const r = m.submit(
      move.seat,
      `00000000-0000-4000-8000-${(++n).toString(16).padStart(12, '0')}`,
      move.intent,
    );
    if (!r.ok) throw new Error(r.code);
    const more = m.advance().flatMap((x) => (x.ok ? x.events : []));
    t.sync(m.state, now, [...r.events, ...more]);
    const z = t.snapshot().turnZapas;
    if (z !== null && z !== undefined && !seen.has(z.turnId))
      seen.set(z.turnId, { seat: z.seat as SeatId, freeMs: z.freeLeft });
  }
  return [...seen.values()];
}

describe('RoomTimers.doubleSteps (#99 decision 5, D65)', () => {
  it('a friend’s first 2 own turns have double free time; later turns and other seats do not', () => {
    const turns = freeTimeByTurn([s(1)]);
    const free = DECISION_CAP_SEC * 1000;
    const friend = turns.filter((x) => x.seat === s(1)).map((x) => x.freeMs);
    const other = turns.filter((x) => x.seat === s(0)).map((x) => x.freeMs);
    expect(friend.length).toBeGreaterThanOrEqual(3);
    expect(friend.slice(0, FRIEND_DOUBLE_TURNS)).toEqual([2 * free, 2 * free]);
    expect(friend.slice(FRIEND_DOUBLE_TURNS).every((ms) => ms === free)).toBe(true);
    expect(other.every((ms) => ms === free)).toBe(true);
  });

  it('the doubled step timer: twice the step of the other seat on the friend’s first turn', () => {
    const rng = seededRng(5);
    const setup = matchSetup(2, {});
    const m = Match.start(dealStart(setup, ['human-0', 'human-1'], rng), rng);
    let now = 0;
    const t = new RoomTimers(setup.settings, now);
    t.sync(m.state, now);
    // Role pick by timeout; the first turn's seat becomes the friend's before its step starts.
    now = t.nextWake(m.state, now) ?? 0;
    t.sync(m.state, now);
    const p = t.due(m.state, now, rng);
    if (p === null) throw new Error('no role pick timeout');
    const r = m.applySystem(p);
    if (!r.ok) throw new Error(r.code);
    m.advance();
    const seat = (m.state as MatchState).turn?.seat;
    if (seat === undefined) throw new Error('no turn');
    t.doubleSteps(seat);
    t.sync(m.state, now);
    const step = t.deadlines().find((d) => d.seat === seat && d.scope !== 'rolePick');
    expect(step).toBeDefined();
    expect((step?.at ?? 0) - Math.max(now, t.animationEndsAt)).toBe(
      2 * setup.settings.turnTimerSec * 1000,
    );
  });

  it('the friend’s counted turns survive a restore through RoomSnapshot', () => {
    const setup = matchSetup(2, {});
    const t = new RoomTimers(setup.settings, 0, setup.timing);
    t.doubleSteps(s(1));
    const snap = RoomSnapshot.parse(JSON.parse(JSON.stringify(roomSnapshot(t.snapshot()))));
    expect(snap.friendTurns).toEqual([[1, []]]);
    const back = RoomTimers.restore(setup.settings, 0, snap, setup.timing);
    expect(back.snapshot().friendTurns).toEqual([[1, []]]);
    // An older snapshot has none.
    expect(RoomSnapshot.parse({ v: 1, clockMs: 0 }).friendTurns).toEqual([]);
  });
});

describe('MatchWriter.seatTaken (#99: match_seats and matches.call_friend)', () => {
  it('writes the friend seat after the start row and before the next journal batch', async () => {
    const calls: string[] = [];
    const store: MatchStore = {
      machineId: 'm',
      createWaiting: async () => {},
      start: async () => {
        calls.push('start');
      },
      append: async () => {
        calls.push('append');
        return { ok: true };
      },
      finish: async () => {},
      abandon: async () => {},
      callFriend: async (_id: string, f: FriendSeat) => {
        calls.push(`friend:${f.seat}:${f.joinedSeq}`);
      },
      ping: async () => {},
    };
    const w = new MatchWriter(
      store,
      'match',
      [],
      0,
      {
        now: () => 0,
        setTimer: () => ({ clear: () => {} }),
        onConflict: () => {},
        onPause: () => {},
        onResume: () => {},
      },
      new StorageHealth(),
    );
    w.seatTaken({ seat: 2, userId: 'friend', tokenHash: 'h', joinedSeq: 9 });
    await w.flush();
    const m = match();
    w.enqueue({
      entries: [{ seq: 1, actor: null, clientActionId: null, action: { type: 'SYS_NO_HUMANS' } }],
      state: m.state,
      room: roomSnapshot(new RoomTimers(m.state.settings, 0).snapshot()),
    } as unknown as Parameters<MatchWriter['enqueue']>[0]);
    w.seatTaken({ seat: 1, userId: null, tokenHash: 'h2', joinedSeq: 10 });
    await w.flush();
    expect(calls).toEqual(['start', 'friend:2:9', 'append', 'friend:1:10']);
    w.stop();
  });
});
