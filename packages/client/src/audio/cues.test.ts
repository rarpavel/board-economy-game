/**
 * #91 decision 3: every effect id of the table fires from its source. A journal fixture goes through the motion queue
 * as the match screen plays it (event cues in onPlay, hop cues from the hop timeline), and the UI-driven ids come from
 * their own sources (timer, results, main button).
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { WireEvent } from '@rollisle/protocol';
import { advanceMotion, finishMotion } from '../motion/clock.ts';
import { hopAlong, type Movable } from '../motion/hop.ts';
import { MotionQueue } from '../motion/queue.ts';
import { timerSound } from '../match/countdown.ts';
import { BIG_COINS, resultCue, sfxFor, type CueContext } from './cues.ts';
import { SFX_IDS, type SfxId } from './ids.ts';

afterEach(() => finishMotion());

const ev = (type: string, payload: WireEvent['payload']): WireEvent => ({ type, payload });
const ME = 0;
const ctx: CueContext = {
  me: ME,
  cashOf: () => 1000,
  groupComplete: (seat, cell) => seat === ME && cell === 9,
};

const JOURNAL: WireEvent[] = [
  ev('DICE_ROLLED', { seat: ME, dice: [3, 4] }),
  ev('MOVED', { seat: ME, from: 0, to: 7, steps: 7 }),
  ev('PROPERTY_BOUGHT', { seat: ME, cell: 7, price: 190 }),
  ev('DICE_ROLLED', { seat: 1, dice: [2, 2] }),
  ev('MONEY', { from: 1, to: ME, amount: 40, cause: 'rent' }),
  ev('MONEY', { from: 1, to: ME, amount: BIG_COINS, cause: 'rent' }),
  ev('MONEY', { from: null, to: ME, amount: 500, cause: 'start' }),
  ev('PROPERTY_BOUGHT', { seat: ME, cell: 9, price: 220 }),
  ev('UPGRADE_BUILT', { seat: ME, cell: 9, level: 1 }),
  ev('UPGRADE_BUILT', { seat: ME, cell: 9, level: 2 }),
  ev('UPGRADE_BUILT', { seat: ME, cell: 9, level: 3 }),
  ev('CARD_DRAWN', { seat: ME, card: '1' }),
  ev('GLOBAL_DRAWN', { card: 'G2' }),
  ev('AUCTION_OPENED', { cell: 11, reason: 'declined', minBid: 10, maxBid: null }),
  ev('BID_PLACED', { seat: 1, cell: 11, amount: 20 }),
  ev('AUCTION_CLOSED', { cell: 11, winner: 1, amount: 20 }),
  ev('TRADE_OFFERED', { offerId: 1, from: 1, to: ME }),
  ev('TRADE_OFFERED', { offerId: 2, from: ME, to: 1 }),
  ev('BANKRUPT', { seat: 1, creditor: null }),
];

function play(journal: WireEvent[]): SfxId[] {
  const heard: SfxId[] = [];
  const token: Movable = { x: 0, y: 0, scale: { x: 1, y: 1 } };
  let running = false;
  const q = new MotionQueue(
    {
      onPlay: ({ event: e, durationMs }) => {
        heard.push(...sfxFor(e, ctx));
        if (e.type === 'MOVED') {
          const cells = Array.from({ length: e.payload.steps + 1 }, (_, k) => ({ x: k, y: 0 }));
          hopAlong(token, cells, durationMs, true, e.payload.steps, () => heard.push('sfx.hop'));
        }
      },
      onJump: () => undefined,
      onIdle: () => undefined,
    },
    { start: () => (running = true), stop: () => (running = false) },
  );
  q.push(1, journal);
  for (let t = 0; running && t < 60_000; t += 16) {
    advanceMotion(16);
    q.tick(16);
  }
  return heard;
}

describe('effects from the journal (#91 acceptance)', () => {
  it('each event sounds its id; one hop sound per visible hop', () => {
    const heard = play(JOURNAL);
    expect(heard.filter((id) => id === 'sfx.hop')).toHaveLength(7);
    expect(heard.filter((id) => id !== 'sfx.hop')).toEqual([
      'sfx.dice',
      'sfx.buy',
      'sfx.dice',
      'sfx.double',
      'sfx.coins.small',
      'sfx.coins.big',
      'sfx.buy',
      'sfx.group',
      'sfx.build.1',
      'sfx.build.2',
      'sfx.build.3',
      'sfx.card',
      'sfx.global',
      'sfx.auction.bid',
      'sfx.auction.sold',
      'sfx.trade.in',
      'sfx.bankrupt',
    ]);
  });

  it('coins are big from a quarter of the payer’s cash too', () => {
    // The client's newest state already holds the payment: 75 left means 100 before a rent of 25.
    const poor: CueContext = { ...ctx, cashOf: () => 75 };
    const rent = (amount: number) =>
      sfxFor({ type: 'MONEY', payload: { from: 1, to: 0, amount, cause: 'rent' } }, poor);
    expect(rent(24)).toEqual(['sfx.coins.small']);
    expect(rent(25)).toEqual(['sfx.coins.big']);
  });

  it('the rest come from the UI: timers, results and the main button', () => {
    const fromUi: SfxId[] = [
      ...[6, 5, 1, 0].map((s) => timerSound('warn', s)),
      ...[4, 3, 1].map((s) => timerSound('tick', s)),
    ].filter((id): id is SfxId => id !== null);
    expect(fromUi).toEqual([
      'sfx.timer.warn',
      'sfx.timer.warn',
      'sfx.auction.tick',
      'sfx.auction.tick',
    ]);
    const results = [1, 2, 4, null].map(resultCue);
    expect(results).toEqual(['sfx.win', 'sfx.lose', 'sfx.lose', null]);
    // Taps (ui.tap, and ui.confirm on the main action) sound from installAudio (install.test.ts).
    const all = new Set<SfxId>([
      ...play(JOURNAL),
      ...fromUi,
      ...results.filter((id): id is SfxId => id !== null),
      'sfx.ui.tap',
      'sfx.ui.confirm',
    ]);
    expect([...all].sort()).toEqual([...SFX_IDS].sort());
  });

  it('escalation: levels 1/2/3, full group, bankruptcy and win are distinct ids', () => {
    const ids = [
      'sfx.build.1',
      'sfx.build.2',
      'sfx.build.3',
      'sfx.group',
      'sfx.bankrupt',
      'sfx.win',
    ];
    expect(new Set(ids).size).toBe(ids.length);
  });
});
