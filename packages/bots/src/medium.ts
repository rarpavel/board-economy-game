/**
 * Medium bot (spec v9 §12 «Середній бот», D4, D41, D163; reference: audit-round5/sim/r5_v5.py `Medium`):
 * group-aware valuation, a cash reserve, no overpaying at auctions with ±10% noise in the bid ceiling, buys the
 * missing third of a group at 1.45× (Р4-К1) or swaps for it, accepts only trades that pay it, builds where a level
 * earns most per unit of cost. The same machine with other parameters is the intermediate bot (#38).
 */
import type { CellIndex, GroupId, Money, SeatId } from '@rollisle/engine';
import {
  bpCeil,
  bpFloor,
  cellValue,
  countInGroup,
  fullGroup,
  GROUP_IDS,
  groupCells,
  groupOf,
  infraCount,
  isActive,
  nominal,
  owned,
  ownerOf,
  propertyRent,
  redeemCost,
  roleDef,
  upgradePrice,
} from './board.ts';
import {
  auction,
  bidUpTo,
  bundleNominal,
  buyOrDecline,
  chooseCard,
  fallback,
  me,
  option,
  payDebt,
  valueFor,
} from './tactics.ts';
import type { Bot, BotInput, BotLevel, ClientIntent } from './types.ts';

export interface MediumParams {
  /** Cash kept after buying at nominal. */
  readonly buyReserve: Money;
  /** Cash kept after a level. */
  readonly buildReserve: Money;
  /** Cash kept after a bid. */
  readonly bidReserve: Money;
  /** Cash kept after redeeming a mortgage. */
  readonly redeemReserve: Money;
  /** Cash kept after buying a piece of a group by trade. */
  readonly tradeReserve: Money;
  /** Bid ceiling as a share of the group-aware value (9000 = 0.9). */
  readonly bidCapBp: number;
  /** D41: ± noise of the ceiling, drawn once per auction (1000 = ±10%). */
  readonly bidNoiseBp: number;
  /** The ceiling never goes above the nominal (intermediate bot). */
  readonly capAtNominal: boolean;
  /** Price of a group piece, both to buy and to sell (Р4-К1: 1.45×). */
  readonly piecePriceBp: number;
  /** Offers trades to human seats first (the intermediate bot does not). */
  readonly offersToHumans: boolean;
  /** Pays the jail fine up to this round when the buy reserve stays. */
  readonly jailPayUntilRound: number;
  /** Cash kept when paying a card instead of skipping a turn. */
  readonly cardReserve: Money;
}

export const MEDIUM_DEFAULTS: MediumParams = {
  buyReserve: 100,
  buildReserve: 150,
  bidReserve: 60,
  redeemReserve: 300,
  tradeReserve: 200,
  bidCapBp: 9000,
  bidNoiseBp: 1000,
  capAtNominal: false,
  piecePriceBp: 14500,
  offersToHumans: true,
  jailPayUntilRound: 10,
  cardReserve: 300,
};

interface Memory {
  /** Ceiling per auction (cell + turn), so the noise is drawn once (D41). */
  readonly caps: Map<string, Money>;
  /** Turn in which the bot already made its trade offer. */
  offeredInTurn: number | null;
}

function auctionCap(input: BotInput, p: MediumParams, mem: Memory): Money {
  const au = auction(input);
  if (au === null) return 0;
  const key = `${au.cell}:${input.view.turn?.turnId ?? -1}:${input.view.interrupts.length}`;
  const known = mem.caps.get(key);
  if (known !== undefined) return known;
  let cap = bpFloor(valueFor(input, input.seat, au.cell), p.bidCapBp);
  if (me(input).role === 'auctioneer' && au.reason !== 'liquidation') {
    // The auctioneer pays 90%, so the same price allows a higher bid.
    const disc = roleDef(input.config, 'auctioneer').auctionPayDiscountBp;
    cap = Math.floor((cap * 10000) / (10000 - disc));
  }
  const noise = input.rng.int(2 * p.bidNoiseBp + 1) - p.bidNoiseBp;
  cap = bpFloor(cap, 10000 + noise);
  if (p.capAtNominal) cap = Math.min(cap, au.nominal);
  if (au.maxBid !== null) cap = Math.min(cap, au.maxBid);
  mem.caps.set(key, cap);
  return cap;
}

/** Redeem a mortgage, then the level with the best rent gain per cost, keeping the reserves. */
function manage(input: BotInput, p: MediumParams): ClientIntent | null {
  const { view, config, seat } = input;
  if (view.lastRound) return null;
  const mine = owned(view, config, seat);
  const cashNow = me(input).cash;
  for (const c of mine) {
    if (view.cells[c]?.mortgage === null) continue;
    const intent: ClientIntent = { type: 'REDEEM', cell: c };
    if (cashNow - redeemCost(view, config, c) >= p.redeemReserve && input.isLegal(intent))
      return intent;
  }
  let best: { gain: number; cell: CellIndex } | null = null;
  for (const c of mine) {
    const g = groupOf(config, c);
    const x = view.cells[c];
    if (g === null || x === undefined || x.level >= 3 || !fullGroup(view, config, g, seat))
      continue;
    const cost = upgradePrice(view, config, seat, g);
    if (cashNow - cost < p.buildReserve) continue;
    const gain =
      ((propertyRent(config, g, x.level + 1) - propertyRent(config, g, x.level)) * 1000) / cost;
    if (best !== null && gain <= best.gain) continue;
    if (!input.isLegal({ type: 'BUILD', cell: c })) continue;
    best = { gain, cell: c };
  }
  return best === null ? null : { type: 'BUILD', cell: best.cell };
}

/** Owning two of a group: buy the third for 1.45× its value, or swap it for the piece the other owner lacks. */
function offerTrade(input: BotInput, p: MediumParams, mem: Memory): ClientIntent | null {
  const { view, config, seat } = input;
  const turnId = view.turn?.turnId ?? -1;
  if (view.lastRound || mem.offeredInTurn === turnId) return null;
  for (const g of GROUP_IDS) {
    if (countInGroup(view, config, g, seat) !== 2) continue;
    const miss = groupCells(config, g).find((c) => ownerOf(view, c) !== seat);
    if (miss === undefined) continue;
    const q = ownerOf(view, miss);
    if (q === null || !isActive(view, q)) continue;
    if (!p.offersToHumans && input.table.humans.includes(q)) continue;
    const tries: ClientIntent[] = [];
    const swap = swapPiece(input, q, g);
    if (swap !== null) {
      const diff = Math.max(0, cellValue(view, config, miss) - cellValue(view, config, swap));
      if (me(input).cash - diff >= p.tradeReserve) {
        tries.push({
          type: 'TRADE_OFFER',
          to: q,
          give: { cash: diff, cells: [swap], jailPass: 0 },
          get: { cash: 0, cells: [miss], jailPass: 0 },
        });
      }
    }
    const ask = bpCeil(cellValue(view, config, miss), p.piecePriceBp);
    if (me(input).cash - ask >= p.tradeReserve) {
      tries.push({
        type: 'TRADE_OFFER',
        to: q,
        give: { cash: ask, cells: [], jailPass: 0 },
        get: { cash: 0, cells: [miss], jailPass: 0 },
      });
    }
    const t = tries.find((i) => input.isLegal(i));
    if (t !== undefined) {
      mem.offeredInTurn = turnId;
      return t;
    }
  }
  return null;
}

/** A piece of a group where `q` holds two and we hold the third. */
function swapPiece(input: BotInput, q: SeatId, skip: GroupId): CellIndex | null {
  const { view, config, seat } = input;
  for (const g of GROUP_IDS) {
    if (g === skip || countInGroup(view, config, g, q) !== 2) continue;
    const c = groupCells(config, g).find((x) => ownerOf(view, x) === seat);
    if (c !== undefined) return c;
  }
  return null;
}

/**
 * Only trades that pay: never gives a piece of a group it holds two of; sells a group piece at 1.45× only to the
 * seat it completes and not in a duel; for infrastructure asks more the bigger the receiver's set (D4); values
 * what it gets group-aware.
 */
export function tradeIsProfitable(input: BotInput, offerId: number, p: MediumParams): boolean {
  const o = input.view.trades[offerId];
  if (o === undefined) return false;
  const { view, config, seat } = input;
  const other = o.from;
  const activeSeats = view.seats.filter((x) => x.status === 'active').length;
  let required = o.get.cash + o.get.jailPass * config.jailFine;
  for (const c of o.get.cells) {
    const g = groupOf(config, c);
    const v = cellValue(view, config, c);
    if (g === null) required += bpCeil(v, 12000 + 1500 * infraCount(view, config, other));
    else {
      if (countInGroup(view, config, g, seat) >= 2) return false;
      // Guards «TD» of the v5 reference (r5_v5.py V5): a group piece goes only to a buyer it completes, never in a
      // duel, so an exploiter cannot assemble groups from the bots' single pieces.
      if (countInGroup(view, config, g, other) !== 2 || activeSeats <= 2) return false;
      required += bpCeil(v, p.piecePriceBp);
    }
  }
  let received = bundleNominal(input, { ...o.give, cells: [] }, true);
  for (const c of o.give.cells) {
    // A mortgaged cell costs its redeem amount and the 10% fee on top of what it is worth to us (D50, D232).
    received += valueFor(input, seat, c) - redeemCost(view, config, c);
    if (view.cells[c]?.mortgage) received -= bpCeil(nominal(config, c), config.mortgagedTakeFeeBp);
  }
  return received > 0 && received >= required;
}

export function createMediumLikeBot(level: BotLevel, params: MediumParams): Bot {
  const p = params;
  const mem: Memory = { caps: new Map(), offeredInTurn: null };
  return {
    level,
    decide(input: BotInput): ClientIntent {
      const d = input.decision;
      switch (d.kind) {
        case 'rolePick':
          return input.legal[input.rng.int(input.legal.length)] ?? fallback(input);
        case 'turn': {
          if (d.phase === 'awaitBuy') return buyOrDecline(input, p.buyReserve);
          if (d.phase === 'preRoll') {
            const t = offerTrade(input, p, mem);
            if (t !== null) return t;
          }
          const m = manage(input, p);
          if (m !== null) return m;
          if (d.phase === 'preRoll') {
            const pass = option(input, 'JAIL_USE_PASS');
            if (pass !== null) return pass;
            const pay = option(input, 'JAIL_PAY');
            const left = me(input).cash - input.config.jailFine;
            if (pay !== null && input.view.round <= p.jailPayUntilRound && left >= p.buyReserve)
              return pay;
          }
          return fallback(input);
        }
        case 'auction':
          return bidUpTo(input, auctionCap(input, p, mem), p.bidReserve);
        case 'debt':
          return payDebt(input);
        case 'cardChoice':
          return chooseCard(input, p.cardReserve);
        case 'tradeReply': {
          const accept = option(input, 'TRADE_ACCEPT');
          if (accept !== null && tradeIsProfitable(input, d.offerId, p)) return accept;
          return option(input, 'TRADE_REJECT') ?? fallback(input);
        }
      }
    },
  };
}

export function createMediumBot(params: Partial<MediumParams> = {}): Bot {
  return createMediumLikeBot('medium', { ...MEDIUM_DEFAULTS, ...params });
}
