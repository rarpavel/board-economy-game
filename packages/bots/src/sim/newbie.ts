/**
 * Newcomer stand-in for benchmarks only (spec §12 «Легкий бот», D133: the newcomer should win 35–45% of «Перша
 * гра»). Model of the reference persona «Новачок» with the first-game hints (audit/playtest/pt.py `newbie`,
 * audit-v3/tune_first_game.py variants G–J): buys any free property while 150 stays in cash, accepts a trade that
 * gives it 1.2× the nominal of what it hands over, offers to buy the missing piece of a group on 60% of its turns
 * («запропонуй обмін» hint) and builds on 70% of them («Будувати» hint); auctions up to the nominal.
 */
import { nominal } from '../board.ts';
import { createMediumLikeBot, MEDIUM_DEFAULTS, type MediumParams } from '../medium.ts';
import { bundleNominal, fallback, me, option } from '../tactics.ts';
import type { Bot, BotInput, ClientIntent } from '../types.ts';

export interface NewbieParams {
  readonly buyReserve: number;
  /** Minimum received ÷ given, in basis points, to accept a trade. */
  readonly acceptTradeBp: number;
  /** Chance per turn, in percent, to offer a trade for a missing piece. */
  readonly offerPct: number;
  /** Chance per turn, in percent, to build when it can. */
  readonly buildPct: number;
}

export const NEWBIE_DEFAULTS: NewbieParams = {
  buyReserve: 150,
  acceptTradeBp: 12000,
  offerPct: 60,
  buildPct: 70,
};

/**
 * #98: «player after the first game» stand-in, benchmark only. Follows the trade and build hints more often (80/85%)
 * and takes a trade from 1.1× the nominal.
 */
export const POST_FIRST_GAME: NewbieParams = {
  ...NEWBIE_DEFAULTS,
  acceptTradeBp: 11000,
  offerPct: 80,
  buildPct: 85,
};

export function createNewbieBot(params: Partial<NewbieParams> = {}): Bot {
  const p: NewbieParams = { ...NEWBIE_DEFAULTS, ...params };
  const medium: MediumParams = {
    ...MEDIUM_DEFAULTS,
    buyReserve: p.buyReserve,
    buildReserve: 300,
    bidReserve: p.buyReserve,
    capAtNominal: true,
    bidNoiseBp: 0,
  };
  const base = createMediumLikeBot('easy', medium);
  let turnId = -2;
  let mayOffer = false;
  let mayBuild = false;
  return {
    level: 'easy',
    decide(input: BotInput): ClientIntent {
      const d = input.decision;
      if (d.kind === 'turn' && d.phase === 'awaitBuy') {
        const buy = option(input, 'BUY');
        const price = nominal(input.config, me(input).position);
        if (buy !== null && me(input).cash - price >= p.buyReserve) return buy;
        return option(input, 'DECLINE_BUY') ?? fallback(input);
      }
      if (d.kind === 'tradeReply') {
        const o = input.view.trades[d.offerId];
        const accept = option(input, 'TRADE_ACCEPT');
        if (o !== undefined && accept !== null) {
          const give = bundleNominal(input, o.get, false);
          const get = bundleNominal(input, o.give, true);
          if (get > 0 && 10000 * get >= p.acceptTradeBp * give) return accept;
        }
        return option(input, 'TRADE_REJECT') ?? fallback(input);
      }
      if (d.kind !== 'turn') return base.decide(input);
      const id = input.view.turn?.turnId ?? -1;
      if (id !== turnId) {
        turnId = id;
        mayOffer = input.rng.int(100) < p.offerPct;
        mayBuild = input.rng.int(100) < p.buildPct;
      }
      let intent = base.decide(input);
      // The base offers at most once per turn, so asking again moves on to the rest of the turn.
      if (intent.type === 'TRADE_OFFER' && !mayOffer) intent = base.decide(input);
      if (intent.type === 'BUILD' && !mayBuild) return fallback(input);
      return intent;
    },
  };
}
