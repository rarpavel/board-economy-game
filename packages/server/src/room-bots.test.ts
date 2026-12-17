import { legalOptions, pendingDecisions } from '@rollisle/bots';
import type { MatchState, SeatId } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import { dealStart, matchSetup } from './deal.ts';
import { Match, replay } from './match.ts';
import { seededRng } from './rng.test-util.ts';
import { BOT_DELAY_MS, botSeats, createBot, RoomBots, roomBotLevel } from './room-bots.ts';
import type { Participant } from './lobby.ts';

const uuid = (n: number): string => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;

/** Seat 0..n-1 dealt from `human-0` plus bots `bot-0..`, in a seeded order. */
function newMatch(seats: number, seed: number): Match {
  const rng = seededRng(seed);
  const order = ['human-0', ...Array.from({ length: seats - 1 }, (_, i) => `bot-${i}`)];
  return Match.start(dealStart(matchSetup(seats), order, rng), rng);
}

function roomBots(m: Match, delayMs: number): { bots: RoomBots; human: SeatId } {
  const participants: Participant[] = m.state.seats.map((s, i) =>
    s.playerRef.startsWith('bot-') ? { kind: 'bot', index: i } : { kind: 'human', slot: 0 },
  );
  const seats = botSeats(participants);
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
    if (move === null) throw new Error('no move');
    expect(m.submit(move.seat, uuid(1), move.intent).ok).toBe(true);
    // The other bots keep their moment; nothing of the acted seat is waited for any more.
    bots.sync(m.state, t0 + 3000);
    expect(bots.nextWake()).toBe(t0 + BOT_DELAY_MS);
  });

  it('only the human is waited for: no wake-up; a bot asked again waits its delay again', () => {
    // A seed whose first turn is the human's.
    let m: Match | null = null;
    let human: SeatId = 0;
    let bots: RoomBots | null = null;
    for (let seed = 1; seed < 50 && m === null; seed++) {
      const c = newMatch(2, seed);
      const rb = roomBots(c, BOT_DELAY_MS);
      for (const p of pendingDecisions(c.state)) {
        const role = c.state.rolePick?.offers[p.seat]?.[0];
        if (role === undefined) throw new Error('no offer');
        c.submit(p.seat, uuid(p.seat + 1), { type: 'PICK_ROLE', role });
      }
      c.advance();
      if (c.state.turn?.seat === rb.human) {
        m = c;
        human = rb.human;
        bots = rb.bots;
      }
    }
    if (m === null || bots === null) throw new Error('no seed with the human first');
    expect(pendingDecisions(m.state).every((p) => p.seat === human)).toBe(true);
    bots.sync(m.state, 0);
    expect(bots.nextWake()).toBeNull();
  });

  it('several bots due at once act in a random order; each answered decision waits again', () => {
    const m = newMatch(5, 4);
    const { bots } = roomBots(m, BOT_DELAY_MS);
    bots.sync(m.state, 0);
    const first = new Set<number>();
    for (let seed = 0; seed < 20; seed++) {
      const copy = roomBots(m, BOT_DELAY_MS).bots;
      copy.sync(m.state, 0);
      first.add(copy.due(m.state, BOT_DELAY_MS, seededRng(seed))?.seat ?? -1);
    }
    expect(first.size).toBeGreaterThan(1);
    // Other seats keep their moment when one bot acts; the bot's own next decision waits the delay again.
    const move = bots.due(m.state, BOT_DELAY_MS, seededRng(1));
    if (move === null) throw new Error('no move');
    expect(m.submit(move.seat, uuid(9), move.intent).ok).toBe(true);
    bots.sync(m.state, BOT_DELAY_MS + 10);
    expect(bots.nextWake()).toBe(BOT_DELAY_MS);
  });

  it('a decision that arrives during an animation waits for its end, then the delay (D154)', () => {
    const m = newMatch(3, 1);
    const { bots } = roomBots(m, BOT_DELAY_MS);
    bots.sync(m.state, 1000, 5000);
    expect(bots.nextWake()).toBe(5000 + BOT_DELAY_MS);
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
