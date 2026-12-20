import {
  isLegal,
  legalOptions,
  pendingDecisions,
  type Bot,
  type ClientIntent,
} from '@rollisle/bots';
import type { CellIndex, MatchState, SeatId } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import { dealStart, matchSetup } from './deal.ts';
import { Match } from './match.ts';
import { seededRng } from './rng.test-util.ts';
import { BOT_DELAY_MS, BOT_ROUTINE_DELAY_MS, createBot, RoomBots } from './room-bots.ts';

const uuid = (n: number): string => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;

/** Seat 0..n-1 dealt from `human-0` plus bots `bot-0..`, in a seeded order. */
function newMatch(seats: number, seed: number): { m: Match; human: SeatId; bots: SeatId[] } {
  const rng = seededRng(seed);
  const order = ['human-0', ...Array.from({ length: seats - 1 }, (_, i) => `bot-${i}`)];
  const m = Match.start(dealStart(matchSetup(seats), order, rng), rng);
  const human = m.state.seats.find((s) => s.playerRef === 'human-0')?.seat;
  if (human === undefined) throw new Error('no human');
  return { m, human, bots: m.state.seats.filter((s) => s.seat !== human).map((s) => s.seat) };
}

/** Plays the match with instant bots (the human buys what it can) until `stop` holds for the state. */
function playUntil(
  seed: number,
  stop: (s: MatchState, bots: readonly SeatId[]) => boolean,
): MatchState {
  const { m, human, bots } = newMatch(3, seed);
  const rb = new RoomBots(new Map(bots.map((s) => [s, createBot('medium')])), [human], 0);
  const rng = seededRng(seed + 100);
  let id = 0;
  for (let step = 0; step < 5000 && m.state.status !== 'finished'; step++) {
    m.advance();
    const s = m.state;
    if (stop(s, bots)) return s;
    rb.sync(s, step);
    const move = rb.due(s, step, rng);
    if (move !== null) {
      m.submit(move.seat, uuid(++id), move.intent);
      continue;
    }
    const p = pendingDecisions(s).find((x) => x.seat === human);
    if (p === undefined) throw new Error(`stuck at seq ${s.seq}`);
    const legal = legalOptions(s, human, p.decision);
    const intent = legal.find((x) => x.type === 'BUY') ?? legal[0];
    if (intent === undefined) throw new Error('no legal option');
    m.submit(human, uuid(++id), intent);
  }
  throw new Error('state not reached');
}

const ownTurn =
  (phase: 'preRoll' | 'postRoll') =>
  (s: MatchState, bots: readonly SeatId[]): boolean =>
    s.turn !== null &&
    s.turn.phase === phase &&
    bots.includes(s.turn.seat) &&
    pendingDecisions(s).length === 1 &&
    pendingDecisions(s)[0]?.decision.kind === 'turn';

/** A bot cell it may mortgage now. */
function mortgageable(s: MatchState, seat: SeatId): CellIndex | null {
  for (const c of s.cells)
    if (c.owner === seat && isLegal(s, seat, { type: 'MORTGAGE', cell: c.index })) return c.index;
  return null;
}

/** Mortgages one cell the first time it can, otherwise takes the safe default (roll, end the turn). */
function mortgagingBot(): Bot {
  let done = false;
  return {
    level: 'easy',
    decide(input) {
      if (!done && input.decision.kind === 'turn') {
        for (const c of input.view.cells) {
          const intent: ClientIntent = { type: 'MORTGAGE', cell: c.index };
          if (c.owner === input.seat && input.isLegal(intent)) {
            done = true;
            return intent;
          }
        }
      }
      return input.legal[0] as ClientIntent;
    },
  };
}

describe('routine bot moves are quicker (D133 ✎ 20.12)', () => {
  it('a bot rolls 0.7 s after its turn reaches it', () => {
    const s = playUntil(1, ownTurn('preRoll'));
    const seat = s.turn?.seat as SeatId;
    const rb = new RoomBots(
      new Map([[seat, createBot('easy')]]),
      [],
      BOT_DELAY_MS,
      undefined,
      BOT_ROUTINE_DELAY_MS,
    );
    const t0 = 1_000_000;
    rb.sync(s, t0);
    expect(rb.nextWake()).toBe(t0 + BOT_ROUTINE_DELAY_MS);
    expect(rb.due(s, t0 + BOT_ROUTINE_DELAY_MS - 1, seededRng(1))).toBeNull();
    expect(rb.due(s, t0 + BOT_ROUTINE_DELAY_MS, seededRng(1))).toEqual({
      seat,
      intent: { type: 'ROLL' },
    });
  });

  it('after the roll the end of the turn also comes 0.7 s later', () => {
    const s = playUntil(2, ownTurn('postRoll'));
    const seat = s.turn?.seat as SeatId;
    const rb = new RoomBots(
      new Map([[seat, createBot('easy')]]),
      [],
      BOT_DELAY_MS,
      undefined,
      BOT_ROUTINE_DELAY_MS,
    );
    rb.sync(s, 0);
    expect(rb.nextWake()).toBe(BOT_ROUTINE_DELAY_MS);
    expect(rb.due(s, BOT_ROUTINE_DELAY_MS, seededRng(1))?.intent.type).toBe('END_TURN');
  });

  it('anything else a bot does in its turn still waits the full 2 s; the end of the turn then 0.7 s', () => {
    const s0 = playUntil(
      3,
      (x, bots) => ownTurn('postRoll')(x, bots) && mortgageable(x, x.turn?.seat as SeatId) !== null,
    );
    const seat = s0.turn?.seat as SeatId;
    const rb = new RoomBots(
      new Map([[seat, mortgagingBot()]]),
      [],
      BOT_DELAY_MS,
      undefined,
      BOT_ROUTINE_DELAY_MS,
    );
    rb.sync(s0, 0);
    expect(rb.nextWake()).toBe(BOT_ROUTINE_DELAY_MS);
    // The bot has chosen at 0.7 s, but a mortgage is not routine: it is held until 2 s.
    expect(rb.due(s0, BOT_ROUTINE_DELAY_MS, seededRng(1))).toBeNull();
    rb.sync(s0, BOT_ROUTINE_DELAY_MS + 10);
    expect(rb.nextWake()).toBe(BOT_DELAY_MS);
    expect(rb.due(s0, BOT_DELAY_MS - 1, seededRng(1))).toBeNull();
    const move = rb.due(s0, BOT_DELAY_MS, seededRng(1));
    expect(move?.intent.type).toBe('MORTGAGE');
    // The next answer of the same phase counts from the bot's own move.
    rb.sync(s0, BOT_DELAY_MS);
    expect(rb.nextWake()).toBe(BOT_DELAY_MS + BOT_ROUTINE_DELAY_MS);
  });

  it('decisions outside the routine phases keep 2 s (role pick)', () => {
    const { m, bots } = newMatch(3, 1);
    const rb = new RoomBots(
      new Map(bots.map((s) => [s, createBot('easy')])),
      [],
      BOT_DELAY_MS,
      undefined,
      BOT_ROUTINE_DELAY_MS,
    );
    rb.sync(m.state, 0);
    expect(rb.nextWake()).toBe(BOT_DELAY_MS);
  });

  it('without a routine delay every move waits the one delay, as before', () => {
    const s = playUntil(1, ownTurn('preRoll'));
    const rb = new RoomBots(
      new Map([[s.turn?.seat as SeatId, createBot('easy')]]),
      [],
      BOT_DELAY_MS,
    );
    rb.sync(s, 0);
    expect(rb.nextWake()).toBe(BOT_DELAY_MS);
  });
});
