/** The substitute plays a human seat through RoomBots (#67): same delay and pipeline as the lobby bots. */
import { pendingDecisions } from '@rollisle/bots';
import type { MatchState, SeatId } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import { dealStart, matchSetup } from './deal.ts';
import { Match, replay } from './match.ts';
import { seededRng } from './rng.test-util.ts';
import { BOT_DELAY_MS, botSeats, createBot, RoomBots } from './room-bots.ts';
import type { Participant } from './lobby.ts';

const uuid = (n: number): string => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;

function setup(seats: number, seed: number, mode: { restricted: boolean }) {
  const rng = seededRng(seed);
  const order = ['human-0', ...Array.from({ length: seats - 1 }, (_, i) => `bot-${i}`)];
  const m = Match.start(dealStart(matchSetup(seats), order, rng), rng);
  const participants: Participant[] = m.state.seats.map((s, i) =>
    s.playerRef.startsWith('bot-') ? { kind: 'bot', index: i } : { kind: 'human', slot: 0 },
  );
  const bs = botSeats(participants);
  const human = m.state.seats.find((s) => !bs.includes(s.seat))?.seat as SeatId;
  const bots = new RoomBots(new Map(bs.map((s) => [s, createBot('easy')])), [human], 0, (s) =>
    s === human ? mode : null,
  );
  return { m, bots, human };
}

describe('substitute through RoomBots (#67)', () => {
  it('waits the bot delay like a lobby bot (D133)', () => {
    const { m, human } = setup(2, 3, { restricted: false });
    const slow = new RoomBots(new Map(), [human], BOT_DELAY_MS, (s) =>
      s === human ? { restricted: false } : null,
    );
    slow.sync(m.state, 0);
    expect(slow.nextWake()).toBe(BOT_DELAY_MS);
    expect(slow.next(m.state, BOT_DELAY_MS - 1, seededRng(1))).toBeNull();
    expect(slow.next(m.state, BOT_DELAY_MS, seededRng(1))?.seat).toBe(human);
  });

  it.each([2, 4])(
    '%i seats: the full substitute plays a whole match without trades, building or bids above nominal',
    (n) => {
      const { m, bots, human } = setup(n, n * 7, { restricted: false });
      const rng = seededRng(n);
      let id = 0;
      for (let step = 0; step < 20_000 && m.state.status !== 'finished'; step++) {
        m.advance();
        const s: MatchState = m.state;
        if (s.status === 'finished') break;
        if (step === 800 && !s.lastRound && !s.roundStart && s.status === 'playing') {
          expect(m.applySystem({ type: 'SYS_TIME_LIMIT_REACHED' }).ok).toBe(true);
          continue;
        }
        bots.sync(s, step);
        const move = bots.next(s, step, rng);
        if (move === null) {
          // Only the room can move on: a trade offer to the substitute runs out (TTL), as the timers would do.
          const offer = Object.values(s.trades).find((o) => o.to === human);
          if (offer === undefined)
            throw new Error(`stuck at seq ${s.seq}: ${JSON.stringify(pendingDecisions(s))}`);
          expect(m.applySystem({ type: 'SYS_TRADE_EXPIRE', offerId: offer.id }).ok).toBe(true);
          continue;
        }
        if ('debtDefault' in move) {
          expect(move.seat).toBe(human);
          const r = m.applySystem({
            type: 'SYS_TIMEOUT',
            scope: 'debt',
            turnId: s.turn?.turnId ?? -1,
          });
          expect(r.ok).toBe(true);
          continue;
        }
        if (move.seat === human && move.intent.type === 'BID') {
          const au = s.interrupts[s.interrupts.length - 1];
          expect(au?.kind === 'auction' && move.intent.amount <= au.nominal).toBe(true);
        }
        expect(m.submit(move.seat, uuid(++id), move.intent)).toMatchObject({ ok: true });
      }
      expect(m.state.status).toBe('finished');
      const own = m.journal.filter((e) => e.actor === human).map((e) => e.action.type);
      expect(own.length).toBeGreaterThan(10);
      for (const t of [
        'TRADE_OFFER',
        'TRADE_ACCEPT',
        'TRADE_REJECT',
        'BUILD_BASKET',
        'SELL_UPGRADE',
        'MORTGAGE',
        'REDEEM',
      ])
        expect(own).not.toContain(t);
      expect(replay(m.journal)).toEqual(m.state);
    },
  );

  it('the restricted substitute never buys or bids, and leaves an unpayable debt waiting', () => {
    const { m, bots, human } = setup(3, 5, { restricted: true });
    const rng = seededRng(5);
    let id = 0;
    for (let step = 0; step < 3000 && m.state.status !== 'finished'; step++) {
      m.advance();
      const s = m.state;
      bots.sync(s, step);
      const move = bots.next(s, step, rng);
      if (move === null) break; // a restricted debtor waits (its timer stands), or a trade reply
      expect('debtDefault' in move).toBe(false);
      if ('debtDefault' in move) break;
      expect(m.submit(move.seat, uuid(++id), move.intent)).toMatchObject({ ok: true });
    }
    const own = m.journal.filter((e) => e.actor === human).map((e) => e.action.type);
    expect(own.length).toBeGreaterThan(10);
    expect(own).not.toContain('BUY');
    expect(own).not.toContain('BID');
  });
});
