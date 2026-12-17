import { legalOptions, pendingDecisions } from '@rollisle/bots';
import type { MatchState, SeatId } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import { dealStart, matchSetup } from './deal.ts';
import { Match, replay } from './match.ts';
import { seededRng } from './rng.test-util.ts';
import { BOT_DELAY_MS, botSeats, createBot, RoomBots, roomBotLevel } from './room-bots.ts';

const uuid = (n: number): string => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;

/** Seat 0..n-1 dealt from `human-0` plus bots `bot-0..`, in a seeded order. */
function newMatch(seats: number, seed: number): Match {
  const rng = seededRng(seed);
  const order = ['human-0', ...Array.from({ length: seats - 1 }, (_, i) => `bot-${i}`)];
  return Match.start(dealStart(matchSetup(seats), order, rng), rng);
}

function roomBots(m: Match, delayMs: number): { bots: RoomBots; human: SeatId } {
  const seats = botSeats(m.state);
  const human = m.state.seats.find((s) => !seats.includes(s.seat))?.seat;
  if (human === undefined) throw new Error('no human');
  return {
    bots: new RoomBots(new Map(seats.map((s) => [s, createBot('easy')])), [human], delayMs),
    human,
  };
}

describe('room bot level (D120)', () => {
  it('weakest human ladder level; a human without a level counts as easy', () => {
    expect(roomBotLevel([])).toBe('easy');
    expect(roomBotLevel([null])).toBe('easy');
    expect(roomBotLevel(['medium'])).toBe('medium');
    expect(roomBotLevel(['medium', 'intermediate'])).toBe('intermediate');
    expect(roomBotLevel(['medium', null])).toBe('easy');
  });

  it('creates a bot of the level', () => {
    for (const l of ['easy', 'intermediate', 'medium'] as const) expect(createBot(l).level).toBe(l);
  });
});

describe('RoomBots (#43)', () => {
  it('a bot acts 2 s after the decision reaches it (D133)', () => {
    const m = newMatch(3, 1);
    const { bots, human } = roomBots(m, BOT_DELAY_MS);
    const t0 = 1_000_000;
    bots.sync(m.state, t0);
    expect(bots.nextWake()).toBe(t0 + BOT_DELAY_MS);
    expect(bots.due(m.state, t0 + BOT_DELAY_MS - 1, seededRng(2))).toBeNull();
    const move = bots.due(m.state, t0 + BOT_DELAY_MS, seededRng(2));
    expect(move?.seat).not.toBe(human);
    expect(move?.intent.type).toBe('PICK_ROLE');
    // A later sync of the same state keeps the moment; a new state restarts it.
    bots.sync(m.state, t0 + 500);
    expect(bots.nextWake()).toBe(t0 + BOT_DELAY_MS);
    if (move === null) throw new Error('no move');
    expect(m.submit(move.seat, uuid(1), move.intent).ok).toBe(true);
    bots.sync(m.state, t0 + 3000);
    expect(bots.nextWake()).toBe(t0 + 3000 + BOT_DELAY_MS);
  });

  it('no bot is waited for: no wake-up', () => {
    const m = newMatch(2, 3);
    const { bots, human } = roomBots(m, BOT_DELAY_MS);
    // Pick roles for everyone; then the waits are the room's or the human's.
    for (const p of pendingDecisions(m.state)) {
      const role = m.state.rolePick?.offers[p.seat]?.[0];
      if (role === undefined) throw new Error('no offer');
      m.submit(p.seat, uuid(p.seat + 1), { type: 'PICK_ROLE', role });
    }
    m.advance();
    const waits = pendingDecisions(m.state);
    bots.sync(m.state, 0);
    if (waits.every((p) => p.seat === human)) expect(bots.nextWake()).toBeNull();
    else expect(bots.nextWake()).toBe(BOT_DELAY_MS);
  });

  it.each([2, 5])(
    '%i seats, 1 human and the rest bots: a whole match, bot moves through Match.submit',
    (n) => {
      const m = newMatch(n, n * 13);
      const { bots, human } = roomBots(m, 0);
      const rng = seededRng(n);
      let id = 0;
      let now = 0;
      for (let step = 0; step < 20_000 && m.state.status !== 'finished'; step++) {
        m.advance();
        const s: MatchState = m.state;
        if (s.status === 'finished') break;
        if (step === 800 && !s.lastRound && !s.roundStart && s.status === 'playing') {
          expect(m.applySystem({ type: 'SYS_TIME_LIMIT_REACHED' }).ok).toBe(true);
          continue;
        }
        bots.sync(s, ++now);
        const move = bots.due(s, now, rng);
        if (move !== null) {
          expect(m.submit(move.seat, uuid(++id), move.intent)).toMatchObject({ ok: true });
          continue;
        }
        const p = pendingDecisions(s).find((x) => x.seat === human);
        if (p === undefined) throw new Error(`stuck at seq ${s.seq}`);
        const intent = legalOptions(s, human, p.decision)[0];
        if (intent === undefined) throw new Error('no legal option');
        expect(m.submit(human, uuid(++id), intent)).toMatchObject({ ok: true });
      }
      expect(m.state.status).toBe('finished');
      const botActs = m.journal.filter((e) => e.actor !== 'system' && e.actor !== human);
      expect(botActs.length).toBeGreaterThan(10);
      expect(replay(m.journal)).toEqual(m.state);
    },
  );
});
