/**
 * «Swapfit» stand-in for benchmarks only (code audit r2 H2, spec §25 З100): plays like the medium bot, never sells,
 * and on its turn asks a bot for the third piece of a group it holds two of, giving its cheapest spare cell worth at
 * least 67% of the bot's price (1.45×) plus the rest in cash: «a decent cell and a bit of money».
 */
import {
  bpCeil,
  cellValue,
  countInGroup,
  GROUP_IDS,
  groupCells,
  groupOf,
  isActive,
  nominal,
  owned,
  ownerOf,
} from '../board.ts';
import { createMediumLikeBot, MEDIUM_DEFAULTS } from '../medium.ts';
import { option, valueFor } from '../tactics.ts';
import type { Bot, BotInput, ClientIntent } from '../types.ts';

/** The share of the bot's price the offered cell covers at least (the D270 threshold the stand-in aims at). */
const FIT_COVER_BP = 6700;

export function createSwapfitBot(): Bot {
  const base = createMediumLikeBot('medium', MEDIUM_DEFAULTS);
  const offered = new Set<string>();
  const ask = (input: BotInput): ClientIntent | null => {
    const { view, config, seat } = input;
    const cash = view.seats[seat]?.cash ?? 0;
    for (const g of [...GROUP_IDS].reverse()) {
      if (countInGroup(view, config, g, seat) !== 2) continue;
      for (const c of groupCells(config, g)) {
        const q = ownerOf(view, c);
        if (q === null || q === seat || !isActive(view, q)) continue;
        const key = `${view.round}:${c}`;
        if (offered.has(key)) continue;
        const price = bpCeil(cellValue(view, config, c), MEDIUM_DEFAULTS.sellPriceBp);
        const spare = owned(view, config, seat)
          .filter((x) => {
            const xg = groupOf(config, x);
            if (xg === g || view.cells[x]?.mortgage !== null) return false;
            if (xg !== null && countInGroup(view, config, xg, seat) >= 2) return false;
            // Never completes a bot's group with it.
            if (xg !== null && countInGroup(view, config, xg, q) === 2) return false;
            return 10000 * nominal(config, x) >= FIT_COVER_BP * price;
          })
          .sort((a, b) => nominal(config, a) - nominal(config, b));
        for (const x of spare) {
          const pay = Math.max(0, price - valueFor({ ...input, seat: q }, q, x));
          const offer: ClientIntent = {
            type: 'TRADE_OFFER',
            to: q,
            give: { cash: pay, cells: [x], jailPass: 0 },
            get: { cash: 0, cells: [c], jailPass: 0 },
          };
          if (cash >= pay + 50 && input.isLegal(offer)) {
            offered.add(key);
            return offer;
          }
        }
      }
    }
    return null;
  };
  return {
    level: 'medium',
    decide(input: BotInput): ClientIntent {
      const d = input.decision;
      if (d.kind === 'tradeReply') return option(input, 'TRADE_REJECT') ?? base.decide(input);
      if (d.kind === 'turn' && d.phase === 'preRoll' && !input.view.lastRound) {
        const t = ask(input);
        if (t !== null) return t;
      }
      return base.decide(input);
    },
  };
}
