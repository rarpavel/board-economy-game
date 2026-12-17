/**
 * Easy bot (spec v9 §12 «Легкий бот», К6, D133, D152; tuning variant J of audit v3): never offers trades and never
 * builds; buys selectively, keeping a reserve of 250, so groups still form; bids up to the nominal with the same
 * reserve; accepts a trade that gives it at least 1.2× the nominal of what it hands over.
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
import type { Bot, BotInput, ClientIntent } from './types.ts';
import { bpFloor } from './board.ts';

export interface EasyParams {
  /** Cash kept after a purchase, a bid or the jail fine. */
  readonly reserve: number;
  /** Minimum received ÷ given, in basis points, to accept a trade (12 000 = 1.2×). */
  readonly acceptTradeBp: number;
}

export const EASY_DEFAULTS: EasyParams = { reserve: 250, acceptTradeBp: 12000 };

export function createEasyBot(params: Partial<EasyParams> = {}): Bot {
  const p: EasyParams = { ...EASY_DEFAULTS, ...params };
  return {
    level: 'easy',
    decide(input: BotInput): ClientIntent {
      const d = input.decision;
      switch (d.kind) {
        case 'rolePick':
          return input.legal[input.rng.int(input.legal.length)] ?? fallback(input);
        case 'turn': {
          if (d.phase === 'awaitBuy') return buyOrDecline(input, p.reserve);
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
          return bidUpTo(input, au === null ? 0 : au.nominal, p.reserve);
        }
        case 'debt':
          return payDebt(input);
        case 'cardChoice':
          return chooseCard(input, 600);
        case 'tradeReply': {
          const o = input.view.trades[d.offerId];
          const accept = option(input, 'TRADE_ACCEPT');
          if (o !== undefined && accept !== null) {
            const give = bundleNominal(input, o.get);
            const get = bundleNominal(input, o.give);
            if (get >= bpFloor(give, p.acceptTradeBp) && get > 0) return accept;
          }
          return option(input, 'TRADE_REJECT') ?? fallback(input);
        }
      }
    },
  };
}
