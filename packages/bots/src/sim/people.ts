/**
 * People at a table for the collusion detector's calibration only (issue #830, spec §25 З690): two friends who play
 * against the rest, and honest pairs that look a little like them. Built on the medium bot, as the audit's
 * `boss,puppet` lineups (code audit r4 M1). A person here is a model, never a live player, and no room uses this file.
 */
import type { CellIndex, SeatId } from '@rollisle/engine';
import {
  bpCeil,
  capital,
  cellValue,
  countInGroup,
  GROUP_IDS,
  groupOf,
  isActive,
  nominal,
  owned,
} from '../board.ts';
import { createMediumLikeBot, MEDIUM_DEFAULTS } from '../medium.ts';
import { option } from '../tactics.ts';
import type { Bot, BotInput, ClientIntent } from '../types.ts';
import { createExploiterBot } from './exploiter.ts';

export interface TakerParams {
  /** Price it offers the partner, × value; the 67% rule (К2) allows nothing below 6700. */
  readonly priceBp: number;
  /** Most deals it asks the partner for in one match. */
  readonly maxDeals: number;
}

/**
 * The side that collects: buys chasing pieces from everyone like the exploiter, and first asks its partner for every
 * piece that completes a group (from round 8 also for the second piece). In the partner's lots it bids as usual.
 */
export function createTaker(partner: SeatId, params: TakerParams): Bot {
  const base = createExploiterBot();
  const asked = new Set<string>();
  const ask = (input: BotInput): ClientIntent | null => {
    const { view, config, seat } = input;
    if (view.lastRound || !isActive(view, partner)) return null;
    const pair = `${Math.min(partner, seat)}-${Math.max(partner, seat)}`;
    if ((view.pairTrades[pair] ?? 0) >= params.maxDeals) return null;
    const wanted = owned(view, config, partner)
      .map((c) => {
        const g = groupOf(config, c);
        return { c, mine: g === null ? 0 : countInGroup(view, config, g, seat) };
      })
      .filter((x) => x.mine === 2 || (x.mine === 1 && view.round >= 8))
      .sort((a, b) => b.mine - a.mine || nominal(config, b.c) - nominal(config, a.c));
    for (const { c } of wanted) {
      const key = `${view.round}:${c}`;
      const offer = cashOffer(input, partner, c, params.priceBp);
      if (asked.has(key) || !input.isLegal(offer)) continue;
      asked.add(key);
      return offer;
    }
    return null;
  };
  return {
    level: 'medium',
    decide(input) {
      const d = input.decision;
      if (d.kind === 'turn' && d.phase === 'preRoll') return ask(input) ?? base.decide(input);
      return base.decide(input);
    },
  };
}

export interface GiverParams {
  /** Least price from the partner, × value (0 = takes anything the rules allow). */
  readonly partnerPriceBp: number;
  /** Least price from everyone else, × value; null = as the medium bot decides. */
  readonly otherPriceBp: number | null;
  /** Added to both prices for the third piece of a group, basis points: an honest seller may ask more for it. */
  readonly thirdExtraBp: number;
  /** Added for each step from the cheapest group to the dearest, basis points. */
  readonly groupExtraBp: number;
  /** Refuses everyone but the partner. */
  readonly refusesOthers: boolean;
  /** `never` passes every lot, `notPartner` every lot while the partner is in the match, `normal` plays them. */
  readonly bids: 'never' | 'notPartner' | 'normal';
  /** Neither builds nor offers trades of its own: the cash and the pieces wait for the partner. */
  readonly idle: boolean;
  /** Refuses whoever has the highest capital among the others: an honest, wary seller. */
  readonly waryOfLeader: boolean;
  /** Sells a second piece of a group, never the third. */
  readonly keepsThird: boolean;
  /** Chance, in percent, to look at an offer at all; the rest are refused. */
  readonly moodPct: number;
  /** Surrenders from this round on once it has sold the partner two pieces; null = plays to the end. */
  readonly surrendersFrom: number | null;
}

/** A side that answers its partner by its own price. The strict version is the audit's `puppet`. */
export function createGiver(partner: SeatId, params: GiverParams): Bot {
  const base = createMediumLikeBot(
    'medium',
    params.idle
      ? { ...MEDIUM_DEFAULTS, buyReserve: 0, tradeReserve: 1e9, buildReserve: 1e9 }
      : MEDIUM_DEFAULTS,
  );
  const reply = (input: BotInput, offerId: number): ClientIntent => {
    const { view, config, seat } = input;
    const o = view.trades[offerId];
    const accept = option(input, 'TRADE_ACCEPT');
    const reject = option(input, 'TRADE_REJECT') ?? base.decide(input);
    if (o === undefined || accept === null) return reject;
    const least = o.from === partner ? params.partnerPriceBp : params.otherPriceBp;
    if (o.from !== partner && params.refusesOthers) return reject;
    if (params.moodPct < 100 && input.rng.int(100) >= params.moodPct) return reject;
    if (params.waryOfLeader && leads(input, o.from)) return reject;
    if (params.keepsThird && o.get.cells.some((c) => holdsTwo(input, c, o.from))) return reject;
    if (least === null) return base.decide(input);
    const extra = o.get.cells.reduce((sum, c) => {
      const g = groupOf(config, c);
      if (g === null) return sum;
      const third = holdsTwo(input, c, o.from) ? params.thirdExtraBp : 0;
      return sum + third + params.groupExtraBp * GROUP_IDS.indexOf(g);
    }, 0);
    const price = least + extra;
    // A piece of a group it holds two of stays, whoever asks; the strict giver has no such care.
    const own = o.get.cells.some((c) => holdsTwo(input, c, seat));
    if (own && price > 0) return reject;
    const value = (cells: readonly CellIndex[]): number =>
      cells.reduce((v, c) => v + cellValue(view, config, c), 0);
    const gets = o.give.cash + value(o.give.cells);
    const gives = o.get.cash + value(o.get.cells);
    return 10000 * gets >= price * gives ? accept : reject;
  };
  return {
    level: 'medium',
    decide(input) {
      const { view, decision: d, seat } = input;
      if (d.kind === 'tradeReply') return reply(input, d.offerId);
      if (d.kind === 'auction' && params.bids !== 'normal') {
        const pass = option(input, 'AUCTION_PASS');
        const partnerIn = isActive(view, partner);
        if (pass !== null && (params.bids === 'never' || partnerIn)) return pass;
      }
      if (
        params.surrendersFrom !== null &&
        view.round >= params.surrendersFrom &&
        d.kind === 'turn' &&
        d.phase === 'preRoll' &&
        (view.pairTrades[`${Math.min(partner, seat)}-${Math.max(partner, seat)}`] ?? 0) >= 2 &&
        input.isLegal({ type: 'FORFEIT' })
      )
        return { type: 'FORFEIT' };
      return base.decide(input);
    },
  };
}

function holdsTwo(input: BotInput, c: CellIndex, seat: SeatId): boolean {
  const g = groupOf(input.config, c);
  return g !== null && countInGroup(input.view, input.config, g, seat) >= 2;
}

/** `who` has the highest capital among the active seats other than the bot's own. */
function leads(input: BotInput, who: SeatId): boolean {
  const { view, config, seat } = input;
  const mine = capital(view, config, who);
  return view.seats.every(
    (x) => x.seat === seat || x.status !== 'active' || capital(view, config, x.seat) <= mine,
  );
}

function cashOffer(input: BotInput, to: SeatId, c: CellIndex, priceBp: number): ClientIntent {
  return {
    type: 'TRADE_OFFER',
    to,
    give: { cash: bpCeil(cellValue(input.view, input.config, c), priceBp), cells: [], jailPass: 0 },
    get: { cash: 0, cells: [c], jailPass: 0 },
  };
}
