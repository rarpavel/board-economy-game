/**
 * Substitute bot (spec v9 §3 «Бот-підміна»; D97, D163, D249, Р6-К4; issue #67). It plays the seat of a human who
 * lost the connection or stopped acting, with a narrow, predictable strategy so the match goes on without deciding
 * for the player more than it must:
 *
 * - full: rolls (in jail too, for a double); pays; buys a free property at nominal when the cash covers it, else
 *   declines it to the auction; bids up to exactly the nominal (never above, D163); never trades, builds, sells
 *   upgrades, mortgages or redeems; in a debt it cannot pay the room applies the debt default at once; on a card
 *   choice takes the timeout option; picks a random role of its two.
 * - restricted (while the seat's disconnect budget lasts, D177): the same, but never buys or bids, and a debt it
 *   cannot pay waits (the debtor's timer stands).
 *
 * Trade offers to the seat are never answered: they run out by TTL.
 */
import { auction, bidUpTo, fallback, me, option } from './tactics.ts';
import { nominal } from './board.ts';
import type { Bot, BotInput, ClientIntent } from './types.ts';

/** What the substitute does with a decision: an intent, nothing (the decision waits), or the room's timeout default. */
export type SubstituteMove =
  | { readonly kind: 'act'; readonly intent: ClientIntent }
  | { readonly kind: 'wait' }
  | { readonly kind: 'timeout' };

export interface SubstituteBot extends Bot {
  readonly restricted: boolean;
  plan(input: BotInput): SubstituteMove;
}

const act = (intent: ClientIntent): SubstituteMove => ({ kind: 'act', intent });

export function createSubstituteBot(opts: { readonly restricted: boolean }): SubstituteBot {
  const { restricted } = opts;
  const plan = (input: BotInput): SubstituteMove => {
    const d = input.decision;
    switch (d.kind) {
      case 'rolePick':
        return act(input.legal[input.rng.int(input.legal.length)] ?? fallback(input));
      case 'turn': {
        if (d.phase === 'awaitBuy') {
          const buy = option(input, 'BUY');
          const price = nominal(input.config, me(input).position);
          if (!restricted && buy !== null && me(input).cash >= price) return act(buy);
          return act(option(input, 'DECLINE_BUY') ?? fallback(input));
        }
        // preRoll: roll (in jail for a double); postRoll: end the turn, or roll again after a double.
        return act(
          d.phase === 'preRoll' ? (option(input, 'ROLL') ?? fallback(input)) : fallback(input),
        );
      }
      case 'auction': {
        if (restricted) return act(option(input, 'AUCTION_PASS') ?? fallback(input));
        const au = auction(input);
        return act(bidUpTo(input, au === null ? 0 : au.nominal, 0));
      }
      case 'debt': {
        const pay = option(input, 'DEBT_PAY');
        if (pay !== null) return act(pay);
        return restricted ? { kind: 'wait' } : { kind: 'timeout' };
      }
      case 'cardChoice':
        // legalOptions puts the card's timeout option first, or the other one when it is disabled (D113).
        return act(fallback(input));
      case 'tradeReply':
        return { kind: 'wait' };
    }
  };
  return {
    level: 'easy',
    restricted,
    plan,
    decide(input: BotInput): ClientIntent {
      const m = plan(input);
      return m.kind === 'act' ? m.intent : fallback(input);
    },
  };
}
