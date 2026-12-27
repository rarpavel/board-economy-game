/**
 * Easy bot (spec v9 §12 «Легкий бот», К6, D133, D152; tuning variant J of audit v3): never offers trades and never
 * builds; buys selectively, keeping a reserve of 250, so groups still form; bids up to the nominal with the same
 * reserve; accepts a trade that gives it at least 1.2× the nominal of what it hands over. A newcomer gets a given
 * cell only with a 55% chance, drawn once per cell (calibrated to D133 with `sim/newbie.ts`: newcomer wins ≈40%).
 * In «Перша гра» (spec §25 З5) it leaves the cheapest group to the newcomer: it does not buy those cells, passes
 * their auctions and takes none of them in a trade, so the newcomer completes the group and builds.
 * At a table with two or more people outside «Перша гра» it trades by the intermediate bot's rules (spec §25 З190):
 * with the 1.2× rule one person who knew it bought a group from the bots and won 82–89% of friends' matches.
 */
import {
  bundleNominal,
  buyOrDecline,
  bidUpTo,
  auction,
  chooseCard,
  fallback,
  me,
  option,
  payDebt,
} from './tactics.ts';
import type { CellIndex, TradeOffer } from '@rollisle/engine';
import { cheapestGroup, groupOf } from './board.ts';
import { BOTS_CONFIG } from './config.ts';
import { tradeIsProfitable } from './medium.ts';
import type { Bot, BotInput, ClientIntent } from './types.ts';

/** З190: a table with two or more people, outside «Перша гра». */
export function peopleTable(input: BotInput): boolean {
  return input.table.firstGame !== true && input.table.humans.length >= 2;
}

export interface EasyParams {
  /** Cash kept after a purchase, a bid or the jail fine. */
  readonly reserve: number;
  /** Minimum received ÷ given, in basis points, to accept a trade (12 000 = 1.2×). */
  readonly acceptTradeBp: number;
  /**
   * Chance, in percent, that it sells a given cell to a newcomer at all; drawn once per cell, so a refused newcomer
   * does not win it by asking again (D133 target: the newcomer wins 35–45% of «Перша гра»).
   */
  readonly newcomerSalePct: number;
  /**
   * Spec §25 З190 (D450): at a table with two or more people (a friends' room, D120) the easy bot is no market for the
   * one who knows its price rule. 'medium' = it trades by the intermediate bot's rules (D96, D242, D270, З100);
   * 'nominal' = by `acceptTradeBp` as everywhere else. Alone with one person it stays a market (the ladder moves a
   * winner up, D120), and «Перша гра» is untouched (З5).
   */
  readonly peopleSale: 'nominal' | 'medium';
}

/** Frozen in config.ts (#98). */
export const EASY_DEFAULTS: EasyParams = BOTS_CONFIG.easy;

export function createEasyBot(params: Partial<EasyParams> = {}): Bot {
  const p: EasyParams = { ...EASY_DEFAULTS, ...params };
  const willSell = new Map<CellIndex, boolean>();
  const sellsToNewcomer = (input: BotInput, cells: readonly CellIndex[]): boolean =>
    cells.every((c) => {
      let w = willSell.get(c);
      if (w === undefined) {
        w = input.rng.int(100) < p.newcomerSalePct;
        willSell.set(c, w);
      }
      return w;
    });
  return {
    level: 'easy',
    decide(input: BotInput): ClientIntent {
      const d = input.decision;
      switch (d.kind) {
        case 'rolePick':
          return input.legal[input.rng.int(input.legal.length)] ?? fallback(input);
        case 'turn': {
          if (d.phase === 'awaitBuy') {
            if (leftToNewcomer(input, me(input).position))
              return option(input, 'DECLINE_BUY') ?? fallback(input);
            return buyOrDecline(input, p.reserve);
          }
          if (d.phase === 'preRoll') {
            const pass = option(input, 'JAIL_USE_PASS');
            if (pass !== null) return pass;
            const pay = option(input, 'JAIL_PAY');
            if (pay !== null && me(input).cash - input.config.jailFine >= p.reserve) return pay;
          }
          return option(input, 'ROLL') ?? fallback(input);
        }
        case 'auction': {
          const au = auction(input);
          const cap = au === null || leftToNewcomer(input, au.cell) ? 0 : au.nominal;
          return bidUpTo(input, cap, p.reserve);
        }
        case 'debt':
          return payDebt(input);
        case 'cardChoice':
          return chooseCard(input, 600);
        case 'tradeReply': {
          const o = input.view.trades[d.offerId];
          const accept = option(input, 'TRADE_ACCEPT');
          if (o !== undefined && accept !== null) {
            const newcomer = input.table.newcomers.includes(o.from);
            const takesReserved = o.give.cells.some((c) => leftToNewcomer(input, c));
            if (
              easyAccepts(input, o, p) &&
              !takesReserved &&
              (!newcomer || sellsToNewcomer(input, o.get.cells))
            )
              return accept;
          }
          return option(input, 'TRADE_REJECT') ?? fallback(input);
        }
      }
    },
  };
}

/**
 * «Перша гра» (spec §25 З5): a cell of the cheapest group, which the easy bot leaves to the newcomer while one is
 * still in the match.
 */
export function leftToNewcomer(input: BotInput, c: CellIndex): boolean {
  if (input.table.firstGame !== true) return false;
  const inPlay = input.table.newcomers.some((n) => input.view.seats[n]?.status === 'active');
  return inPlay && groupOf(input.config, c) === cheapestGroup(input.config);
}

/**
 * The easy bot's price rule: it gets at least `acceptTradeBp` of what it hands over, at nominal (#96 quotes it for
 * the L04 button); at a table with two or more people the intermediate bot's rules instead (З190). `o` must be in
 * `input.view.trades` under its id. The newcomer draw (D133) is separate: `sellsToNewcomer` in the bot's own memory.
 */
export function easyAccepts(input: BotInput, o: TradeOffer, p: EasyParams): boolean {
  // З190 (D450): at a table with two or more people, by the intermediate bot's rules.
  if (p.peopleSale === 'medium' && peopleTable(input))
    return tradeIsProfitable(input, o.id, BOTS_CONFIG.intermediate);
  const give = bundleNominal(input, o.get, false);
  const get = bundleNominal(input, o.give, true);
  return get > 0 && 10000 * get >= p.acceptTradeBp * give;
}
