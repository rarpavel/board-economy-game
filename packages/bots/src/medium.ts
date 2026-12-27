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
  capital,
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
import { BOTS_CONFIG } from './config.ts';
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
  /** Price it offers for the missing piece of its group (Р4-К1: 1.45×). */
  readonly piecePriceBp: number;
  /** Least price it sells a group piece for, × value (a sale that completes someone's group). */
  readonly sellPriceBp: number;
  /**
   * Extra sell guards of the reference (r5_v5.py `bot_guard` «L», «G»): no sale to the capital leader, or to a seat
   * with a full group. The frozen config has «G» on since spec §25 З100 (D360), «L» off.
   */
  readonly noSaleToLeader: boolean;
  readonly noSaleToGroupOwner: boolean;
  /**
   * Issue #163: when it gives a group piece for cash alone (a swap, object for object, is always fine; D96 in a duel).
   * `parityWithHumans`: at a table with humans only while it holds more full groups than the buyer (the sale must
   * not hand the buyer more groups than it has); bot-only tables as before. `parity` always so, `always` never limits
   * (the frozen config since spec §25 З100, D360: the parity also stopped bots selling to each other once a person sat).
   */
  readonly groupCashSale: 'always' | 'parity' | 'parityWithHumans';
  /**
   * D270: an offer counts as a swap (object for object, past `groupCashSale` and D96) only when the buyer's cell
   * completes one of the bot's groups (at least as dear as the buyer's) or covers at least this share of the bot's price for its piece (6700 = 67%);
   * a junk cell plus cash is a cash sale. The frozen config asks 10000 (D360): a decent cell plus cash is a cash sale too.
   */
  readonly swapCoverBp: number;
  /** Offers trades to human seats first (the intermediate bot does not). */
  readonly offersToHumans: boolean;
  /** Pays the jail fine up to this round when the buy reserve stays. */
  readonly jailPayUntilRound: number;
  /** Cash kept when paying a card instead of skipping a turn. */
  readonly cardReserve: Money;
}

/** Frozen in config.ts (#98). */
export const MEDIUM_DEFAULTS: MediumParams = BOTS_CONFIG.medium;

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
 * Only trades that pay (spec §6, Р4-К1, D96, D242): never gives a piece of a group it holds two of; sells a group
 * piece for at least 1.45× only to the seat that holds the other two, in a duel only for another object; sells
 * infrastructure only to a seat without any; values what it gets group-aware (D4).
 */
export function tradeIsProfitable(input: BotInput, offerId: number, p: MediumParams): boolean {
  const o = input.view.trades[offerId];
  if (o === undefined) return false;
  const { view, config, seat } = input;
  const other = o.from;
  const activeSeats = view.seats.filter((x) => x.status === 'active').length;
  let required = o.get.cash + o.get.jailPass * config.jailFine;
  // Spec §25 З192 (D452): it keeps the buy reserve after paying cash, unless a cell it gets completes its own group.
  if (
    o.get.cash > 0 &&
    (view.seats[seat]?.cash ?? 0) - o.get.cash < p.buyReserve &&
    !o.give.cells.some((x) => completesOwnGroup(input, x, null))
  )
    return false;
  for (const c of o.get.cells) {
    const g = groupOf(config, c);
    const v = cellValue(view, config, c);
    if (g === null) {
      // D242, D262: no infrastructure to a seat that already holds some.
      if (infraCount(view, config, other) > 0) return false;
      required += bpCeil(v, p.sellPriceBp);
    } else {
      if (countInGroup(view, config, g, seat) >= 2) return false;
      // D96: a group piece goes only to a buyer that holds the other two; in a duel only object for object.
      // D270: a swap is a cell that completes one of our groups, at least as dear as the one we hand over, or pays
      // most of the price; not a junk cell on top of cash.
      // A mortgaged piece goes for 1.45× its value less the redeem, near the most cash the 67% rule (К2) lets a
      // buyer pay for it (code audit r3 L2: not a bot discount).
      const price = bpCeil(v, p.sellPriceBp);
      const cover = o.give.cells.reduce((sum, x) => sum + cellValue(view, config, x), 0);
      const swap =
        o.give.cells.some((x) => completesOwnGroup(input, x, g)) ||
        (o.give.cells.length > 0 && 10000 * cover >= p.swapCoverBp * price);
      if (countInGroup(view, config, g, other) !== 2 || (activeSeats <= 2 && !swap)) return false;
      if (!swap && !cashSaleAllowed(input, other, p)) return false;
      if (p.noSaleToLeader && isLeader(input, other)) return false;
      if (p.noSaleToGroupOwner && GROUP_IDS.some((x) => fullGroup(view, config, x, other)))
        return false;
      required += price;
    }
  }
  let received = bundleNominal(input, { ...o.give, cells: [] }, true);
  for (const c of o.give.cells) {
    // A mortgaged cell costs its redeem amount and the 10% fee on top of what it is worth to us (D50, D232).
    // The transfer marks the redeem fee as paid (D103), so the cost is the principal plus the take fee.
    const m = view.cells[c]?.mortgage;
    received += valueFor(input, seat, c);
    if (m) received -= m.principal + bpCeil(nominal(config, c), config.mortgagedTakeFeeBp);
  }
  return received > 0 && received >= required;
}

/**
 * The cell is the last piece of one of our groups, priced at least as `given` (the group we complete for the buyer;
 * null = any group).
 */
function completesOwnGroup(input: BotInput, c: CellIndex, given: GroupId | null): boolean {
  const { view, config, seat } = input;
  const g = groupOf(config, c);
  return (
    g !== null &&
    countInGroup(view, config, g, seat) === groupCells(config, g).length - 1 &&
    (given === null || config.groups[g].price >= config.groups[given].price)
  );
}

/**
 * Issue #163: may it complete `buyer`'s group for cash? Sim (exploiter as a human, 40 min): a seat that never sells
 * won 48 / 36 / 25% on 3 / 4 / 5 players with free cash sales, 38 / 25 / 20% with `parityWithHumans`.
 */
function cashSaleAllowed(input: BotInput, buyer: SeatId, p: MediumParams): boolean {
  const { view, config, seat } = input;
  const groups = (q: SeatId): number =>
    GROUP_IDS.filter((g) => fullGroup(view, config, g, q)).length;
  switch (p.groupCashSale) {
    case 'always':
      return true;
    case 'parityWithHumans':
      if (input.table.humans.length === 0) return true;
      return groups(seat) > groups(buyer);
    case 'parity':
      return groups(seat) > groups(buyer);
  }
}

/** The seat has the highest capital among active seats (spec §10 capital). */
function isLeader(input: BotInput, who: SeatId): boolean {
  const { view, config } = input;
  const mine = capital(view, config, who);
  return view.seats.every(
    (x) => x.seat === who || x.status !== 'active' || capital(view, config, x.seat) <= mine,
  );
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
