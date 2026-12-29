/**
 * Expert bot (spec v9 §12, spec §25 З900, D1160): the level above the medium bot. It sees what every bot sees (the
 * seat's projection and the public config) and plays by the same rules; it is stronger because it asks what a deal is
 * worth to both sides, not what the cells cost:
 *
 * - a full group is worth the rent its levels will bring until the end of the match, as far as the owner can pay for
 *   the levels; a trade must gain more than the other side's gain costs us;
 * - it bids for a group (its own or a rival's) up to a share of that worth, not of the nominal;
 * - it mortgages spare cells to buy the last piece of a group and to build, and redeems them once the levels stand;
 * - it keeps a reserve that follows the dearest rent on the board, and sits in «Затримка» when the board is dear.
 *
 * Integer arithmetic, no search and no rollouts: a decision costs about what the medium bot's does.
 * The three characters (`BotStyle`, З901, D1161) are the same machine with other numbers: how it plays, never what
 * it may see or do.
 */
import type { CellIndex, GroupId, Money, ProjectedState, SeatId } from '@rollisle/engine';
import {
  bpCeil,
  bpFloor,
  cellValue,
  countInGroup,
  fullGroup,
  GROUP_IDS,
  groupCells,
  groupHasLevels,
  groupOf,
  infraCount,
  isActive,
  mortgageValue,
  nominal,
  owned,
  ownerOf,
  propertyRent,
  redeemCost,
  upgradePrice,
} from './board.ts';
import {
  auction,
  bidUpTo,
  bundleNominal,
  chooseCard,
  fallback,
  me,
  option,
  payDebt,
  valueFor,
} from './tactics.ts';
import { BOTS_CONFIG } from './config.ts';
import type { Bot, BotInput, BotStyle, ClientIntent } from './types.ts';

export interface ExpertParams {
  /** Cash kept after buying a free cell at nominal. */
  readonly buyReserve: Money;
  /** Cash kept after a level: this much plus `riskBp` of the dearest rent a rival can ask now. */
  readonly buildReserve: Money;
  readonly riskBp: number;
  /** Cash kept after a bid. */
  readonly bidReserve: Money;
  /** Cash kept after redeeming a mortgage. */
  readonly redeemReserve: Money;
  /** Cash kept after paying for a piece in a trade. */
  readonly tradeReserve: Money;
  /** Worth of two pieces of a group, as a share of the full group's worth: the third is often for sale. */
  readonly pairBp: number;
  /** Bid ceiling for a cell that completes nobody's group, × its group-aware value. */
  readonly bidCapBp: number;
  /** Share of a group's worth it bids for the piece that completes its own group, on top of the cell's nominal. */
  readonly ownGroupBp: number;
  /** Share of a group's worth it bids to keep the last piece from a rival, on top of the cell's nominal. */
  readonly blockBp: number;
  /** D41: ± noise of the ceiling, drawn once per auction. */
  readonly bidNoiseBp: number;
  /** Price it offers for the last piece of its own group, × value (К2 allows at most 1.49×). */
  readonly piecePriceBp: number;
  /** Price it offers for a second piece of a group, × value; 0 = never asks. */
  readonly secondPieceBp: number;
  /** Offers swaps of single cells that suit both sides, not only last piece for last piece. */
  readonly swaps: boolean;
  /** Weight of the other side's gain in a trade, as a share of an equal split among the rivals (10000 = 1 / rivals). */
  readonly rivalGainBp: number;
  /** Least net gain of a trade it takes or offers. */
  readonly tradeMargin: Money;
  /** Rounds between two offers to the same person, so the bot does not press; bots ask each other every turn. */
  readonly personPauseRounds: number;
  /** Mortgages spare cells to buy the last piece of a group and to build its levels. */
  readonly leverage: boolean;
  /** Pays the jail fine while no rival has levels, and up to this round when they do. */
  readonly jailPayUntilRound: number;
  /** Cash kept when paying a card instead of skipping a turn. */
  readonly cardReserve: Money;
}

/** Chance, in basis points, that one turn of one rival ends a roll on a given cell (1.17 rolls a turn, 32 cells). */
const LAND_BP = 360;
/** What a seat saves for levels a round on average (the «Старт» bonus every fourth round or so, less the taxes). */
const EARN_PER_ROUND = 40;
/** Rounds a match is expected to last: a 40-minute match of 4 plays about 60 in the room (spec §25 З362). */
const TURNS_PER_MINUTE = 6;

export function roundsLeft(input: BotInput): number {
  const total = Math.floor((input.config.limitMin * TURNS_PER_MINUTE) / input.view.seats.length);
  return Math.max(3, total - input.view.round);
}

function rivals(view: ProjectedState, seat: SeatId): number {
  return view.seats.filter((x) => x.seat !== seat && x.status === 'active').length;
}

/**
 * What the full group `g` is worth to `who` beyond its cells: the rent of the levels it can pay for from `cash` and later (doubled rent
 * without levels), over the rounds left, minus the half of their price the bank keeps.
 */
export function groupWorth(input: BotInput, g: GroupId, who: SeatId, cash: Money): Money {
  const { view, config } = input;
  const price = upgradePrice(view, config, who, g);
  const cells = groupCells(config, g).length;
  const base = config.groups[g].baseRent;
  // What the seat has now buys the first levels, what it earns on the way («Старт») the later ones.
  const funds = Math.max(0, cash) + EARN_PER_ROUND * roundsLeft(input);
  const levels = Math.min(3 * cells, Math.floor(funds / price));
  let rent = 0;
  for (let i = 0; i < cells; i++) {
    const level = Math.floor(levels / cells) + (i < levels % cells ? 1 : 0);
    rent += propertyRent(config, g, level) - base;
  }
  const visits = rivals(view, who) * roundsLeft(input);
  const income = Math.floor((rent * visits * LAND_BP) / 10000);
  // Levels go up one per round and cell, and some rent is never paid (jail, bankruptcies).
  return Math.max(0, bpFloor(income, 7500) - Math.floor((levels * price) / 2));
}

/** What `n` infrastructure cells earn `who` until the end of the match (the rent grows with the set). */
function infraWorth(input: BotInput, who: SeatId, n: number): Money {
  if (n <= 0) return 0;
  const { view, config } = input;
  const rent = config.infra.rentByCount[Math.min(n, config.infra.rentByCount.length) - 1] ?? 0;
  const visits = rivals(view, who) * roundsLeft(input);
  return bpFloor(Math.floor((n * rent * visits * LAND_BP) / 10000), 7500);
}

/** Cash plus what the seat's spare cells (not of a group in `keep`) bring as mortgages. */
function reach(input: BotInput, who: SeatId, keep: GroupId): Money {
  const { view, config } = input;
  let v = view.seats[who]?.cash ?? 0;
  for (const c of owned(view, config, who)) {
    if (groupOf(config, c) !== keep && view.cells[c]?.mortgage === null)
      v += Math.floor(mortgageValue(view, config, who, c) / 2);
  }
  return v;
}

/** The change of a seat's prospects when `gets` arrives and `gives` leaves and its cash moves by `cashDelta`. */
function prospects(
  input: BotInput,
  who: SeatId,
  gives: readonly CellIndex[],
  gets: readonly CellIndex[],
  cashDelta: Money,
  p: ExpertParams,
): Money {
  const { view, config } = input;
  let v = cashDelta;
  let infra = infraCount(view, config, who);
  const infraBefore = infra;
  for (const c of gets) {
    v += cellValue(view, config, c);
    if (view.cells[c]?.mortgage) v -= bpCeil(nominal(config, c), config.mortgagedTakeFeeBp);
  }
  for (const c of gives) v -= cellValue(view, config, c);
  const touched = new Set<GroupId>();
  for (const c of [...gives, ...gets]) {
    const g = groupOf(config, c);
    if (g !== null) touched.add(g);
    else infra += gets.includes(c) ? 1 : -1;
  }
  if (infra !== infraBefore)
    v += infraWorth(input, who, infra) - infraWorth(input, who, infraBefore);
  for (const g of touched) {
    const size = groupCells(config, g).length;
    const before = countInGroup(view, config, g, who);
    const after =
      before +
      gets.filter((c) => groupOf(config, c) === g).length -
      gives.filter((c) => groupOf(config, c) === g).length;
    if (before === after) continue;
    const worth = groupWorth(input, g, who, reach(input, who, g) + cashDelta);
    const part = (n: number): Money =>
      n === size ? worth : n === size - 1 ? bpFloor(worth, p.pairBp) : 0;
    v += part(after) - part(before);
  }
  return v;
}

interface Bundle {
  readonly cash: Money;
  readonly cells: readonly CellIndex[];
  readonly jailPass: 0 | 1;
}

/** Our gain from a trade minus the weighted gain of the other side (rivals win what we lose). */
export function tradeNet(
  input: BotInput,
  other: SeatId,
  give: Bundle,
  get: Bundle,
  p: ExpertParams,
): Money {
  const pass = (get.jailPass - give.jailPass) * input.config.jailFine;
  const cash = get.cash - give.cash + pass;
  const mine = prospects(input, input.seat, give.cells, get.cells, cash, p);
  const theirs = prospects(input, other, get.cells, give.cells, -cash, p);
  const weight = Math.floor(p.rivalGainBp / Math.max(1, rivals(input.view, input.seat)));
  return mine - Math.floor((Math.max(0, theirs) * weight) / 10000);
}

/** Would the other side, thinking as we do, take it? A guess from public facts: it may be a person or another level. */
function likelyFor(
  input: BotInput,
  other: SeatId,
  give: Bundle,
  get: Bundle,
  p: ExpertParams,
): boolean {
  return tradeNet({ ...input, seat: other }, input.seat, get, give, p) >= p.tradeMargin;
}

/** The bot's answer to an offer; it draws nothing, so the L04 button can quote it (`quote.ts`). */
export function expertAccepts(input: BotInput, offerId: number, p: ExpertParams): boolean {
  const o = input.view.trades[offerId];
  if (o === undefined) return false;
  // Never less than the cells' plain value, whatever the prospects say.
  if (bundleNominal(input, o.give, true) <= 0) return false;
  const left = me(input).cash - o.get.cash;
  const completes = o.give.cells.some((c) => lastPieceOf(input, c, input.seat) !== null);
  if (o.get.cash > 0 && left < (completes ? 0 : p.buyReserve)) return false;
  return tradeNet(input, o.from, o.get, o.give, p) >= p.tradeMargin;
}

/** The group that `c` completes for `who`, or null. */
function lastPieceOf(input: BotInput, c: CellIndex, who: SeatId): GroupId | null {
  const { view, config } = input;
  const g = groupOf(config, c);
  if (g === null || ownerOf(view, c) === who) return null;
  return countInGroup(view, config, g, who) === groupCells(config, g).length - 1 ? g : null;
}

interface Memory {
  readonly caps: Map<string, Money>;
  offeredInTurn: number | null;
  /** Offers made, by cell and round: a refused one waits some rounds. */
  readonly asked: Map<string, number>;
  /** Round of the last offer to each person. */
  readonly askedPerson: Map<SeatId, number>;
  /** Round in which it mortgaged to raise cash: no redeeming in that round. */
  fundedRound: number;
}

/** Rounds before the same cell is asked for again. */
const ASK_AGAIN_ROUNDS = 3;

function auctionCap(input: BotInput, p: ExpertParams, mem: Memory): Money {
  const au = auction(input);
  if (au === null) return 0;
  const { view, config, seat } = input;
  const key = `${au.cell}:${view.turn?.turnId ?? -1}:${view.interrupts.length}`;
  const known = mem.caps.get(key);
  if (known !== undefined) return known;
  let cap = bpFloor(valueFor(input, seat, au.cell), p.bidCapBp);
  // What the cell adds to our own prospects (a set of infrastructure, a pair, a full group).
  const adds = prospects(input, seat, [], [au.cell], 0, p) - cellValue(view, config, au.cell);
  if (adds > 0) cap = Math.max(cap, au.nominal + bpFloor(adds, p.ownGroupBp));
  for (const x of view.seats) {
    if (x.seat === seat || x.status !== 'active') continue;
    const g = lastPieceOf(input, au.cell, x.seat);
    if (g === null) continue;
    const worth = groupWorth(input, g, x.seat, reach(input, x.seat, g));
    cap = Math.max(cap, au.nominal + bpFloor(worth, p.blockBp));
  }
  cap = bpFloor(cap, 10000 + input.rng.int(2 * p.bidNoiseBp + 1) - p.bidNoiseBp);
  if (au.maxBid !== null) cap = Math.min(cap, au.maxBid);
  mem.caps.set(key, cap);
  return cap;
}

/** The dearest rent a rival can ask for one landing now. */
export function dearestRent(input: BotInput): Money {
  const { view, config, seat } = input;
  let top = 0;
  for (const x of view.cells) {
    if (x.owner === null || x.owner === seat || x.mortgage !== null || !isActive(view, x.owner))
      continue;
    const g = groupOf(config, x.index);
    if (g === null) continue;
    top = Math.max(
      top,
      fullGroup(view, config, g, x.owner)
        ? propertyRent(config, g, x.level)
        : config.groups[g].baseRent,
    );
  }
  return top;
}

/**
 * A spare cell to mortgage towards `lacking`, or null when all of them together would not cover it: a pledge that pays
 * for nothing only costs the redeem fee. Never of a full group of ours; single pieces first, then pairs, then
 * infrastructure.
 */
function spareMortgage(input: BotInput, keep: GroupId | null, lacking: Money): ClientIntent | null {
  const { view, config, seat } = input;
  const spare = owned(view, config, seat)
    .filter((c) => view.cells[c]?.mortgage === null)
    .map((c) => {
      const g = groupOf(config, c);
      const held = g === null ? 0 : countInGroup(view, config, g, seat);
      return { c, g, rank: g === null ? 2 : held === 1 ? 0 : 1 };
    })
    .filter((x) => x.g === null || (x.g !== keep && !fullGroup(view, config, x.g, seat)))
    .sort((a, b) => a.rank - b.rank || nominal(config, b.c) - nominal(config, a.c) || a.c - b.c);
  const pledges = spare
    .map((x) => ({ type: 'MORTGAGE', cell: x.c }) as const)
    .filter((m) => input.isLegal(m));
  const sum = pledges.reduce((v, m) => v + mortgageValue(view, config, seat, m.cell), 0);
  return sum >= lacking ? (pledges[0] ?? null) : null;
}

/** The level that earns most per unit of cost; a mortgaged group is redeemed first; spare cells pay for it. */
function build(input: BotInput, p: ExpertParams, mem: Memory): ClientIntent | null {
  const { view, config, seat } = input;
  if (view.lastRound) return null;
  const cash = me(input).cash;
  const reserve = p.buildReserve + bpFloor(dearestRent(input), p.riskBp);
  let best: { gain: number; cell: CellIndex; cost: Money } | null = null;
  for (const g of GROUP_IDS) {
    if (!fullGroup(view, config, g, seat)) continue;
    const pledged = groupCells(config, g).find((c) => view.cells[c]?.mortgage !== null);
    if (pledged !== undefined) {
      const r: ClientIntent = { type: 'REDEEM', cell: pledged };
      if (cash - redeemCost(view, config, pledged) >= p.buildReserve && input.isLegal(r)) return r;
      continue;
    }
    const cost = upgradePrice(view, config, seat, g);
    for (const c of groupCells(config, g)) {
      const x = view.cells[c];
      if (x === undefined || x.level >= 3) continue;
      const more = propertyRent(config, g, x.level + 1) - propertyRent(config, g, x.level);
      const income = more * rivals(view, seat) * roundsLeft(input) * LAND_BP;
      // The bank keeps half of the price (the capital counts a level at its sale value).
      if (income < 5000 * cost) continue;
      const gain = (more * 1000) / cost;
      if (best !== null && gain <= best.gain) continue;
      if (
        x.builtAtGlobalTurn !== null &&
        view.globalTurn - x.builtAtGlobalTurn < rivals(view, seat) + 1
      )
        continue;
      best = { gain, cell: c, cost };
    }
  }
  if (best === null) return null;
  if (cash - best.cost >= reserve) {
    const b: ClientIntent = { type: 'BUILD', cell: best.cell };
    return input.isLegal(b) ? b : null;
  }
  if (!p.leverage) return null;
  const m = spareMortgage(input, null, best.cost + reserve - cash);
  if (m !== null) mem.fundedRound = view.round;
  return m;
}

/** Redeems the dearest pledge that leaves the reserve, once there is nothing better to do with the cash. */
function redeem(input: BotInput, p: ExpertParams, mem: Memory): ClientIntent | null {
  const { view, config, seat } = input;
  if (view.lastRound || mem.fundedRound === view.round) return null;
  const cash = me(input).cash;
  const keep = p.redeemReserve + bpFloor(dearestRent(input), p.riskBp);
  for (const c of owned(view, config, seat).sort(
    (a, b) => nominal(config, b) - nominal(config, a),
  )) {
    if (view.cells[c]?.mortgage === null) continue;
    const r: ClientIntent = { type: 'REDEEM', cell: c };
    if (cash - redeemCost(view, config, c) >= keep && input.isLegal(r)) return r;
  }
  return null;
}

/**
 * The best offer it can make this turn: for the last piece of a group of its own (cash, or a cell the other side
 * needs), and for a second piece when `secondPieceBp` is set. The best net gain first; a cell asked for lately waits.
 */
function offerTrade(input: BotInput, p: ExpertParams, mem: Memory): ClientIntent | null {
  const { view, config, seat } = input;
  const turnId = view.turn?.turnId ?? -1;
  if (view.lastRound || mem.offeredInTurn === turnId) return null;
  const cash = me(input).cash;
  const none = { cash: 0, cells: [] as CellIndex[], jailPass: 0 as const };
  const found: { sure: boolean; net: Money; key: string; to: SeatId; intent: ClientIntent }[] = [];
  const paused = (q: SeatId): boolean =>
    input.table.humans.includes(q) &&
    view.round < (mem.askedPerson.get(q) ?? -99) + p.personPauseRounds;
  const askedLately = (key: string): boolean =>
    view.round < (mem.asked.get(key) ?? -99) + ASK_AGAIN_ROUNDS;
  let want: { g: GroupId; ask: Money } | null = null;
  const consider = (
    q: SeatId,
    miss: CellIndex,
    give: CellIndex | null,
    pay: Money,
    sure: boolean,
  ): void => {
    const key = `${miss}:${give ?? '-'}`;
    if (askedLately(key)) return;
    // A negative sum = the other side adds the cash.
    const g = { cash: Math.max(0, pay), cells: give === null ? [] : [give], jailPass: 0 as const };
    const t = { ...none, cash: Math.max(0, -pay), cells: [miss] };
    if (cash - g.cash < p.tradeReserve || t.cash > (view.seats[q]?.cash ?? 0)) return;
    const net = tradeNet(input, q, g, t, p);
    if (net < p.tradeMargin) return;
    // Any level may take the bots' price for a last piece or a swap of last pieces; the rest only when it suits both.
    if (!sure && !likelyFor(input, q, g, t, p)) return;
    found.push({ sure, net, key, to: q, intent: { type: 'TRADE_OFFER', to: q, give: g, get: t } });
  };
  // What it can part with: single pieces and infrastructure, never of a pair or a group with levels.
  const spare = owned(view, config, seat).filter((c) => {
    const g = groupOf(config, c);
    if (g === null) return p.swaps;
    return !groupHasLevels(view, config, g) && countInGroup(view, config, g, seat) < 2;
  });
  for (const g of GROUP_IDS) {
    if (groupHasLevels(view, config, g)) continue;
    const mine = countInGroup(view, config, g, seat);
    const size = groupCells(config, g).length;
    if (mine === 0 || mine === size) continue;
    const last = mine === size - 1;
    for (const miss of groupCells(config, g)) {
      const q = ownerOf(view, miss);
      if (q === null || q === seat || !isActive(view, q) || paused(q)) continue;
      const value = cellValue(view, config, miss);
      if (last) {
        const ask = bpCeil(value, p.piecePriceBp);
        // Worth a pledge only if the offer would go out: not asked lately, and a gain at this price.
        if (
          cash - ask < p.tradeReserve &&
          (want === null || ask > want.ask) &&
          !askedLately(`${miss}:-`) &&
          tradeNet(input, q, { ...none, cash: ask }, { ...none, cells: [miss] }, p) >= p.tradeMargin
        )
          want = { g, ask };
        consider(q, miss, null, ask, true);
      } else if (p.secondPieceBp > 0 && countInGroup(view, config, g, q) === 1)
        consider(q, miss, null, bpCeil(value, p.secondPieceBp), false);
      for (const c of spare) {
        if (groupOf(config, c) === g) continue;
        const completes = lastPieceOf(input, c, q) !== null;
        if (!(last && completes) && !p.swaps) continue;
        consider(q, miss, c, value - cellValue(view, config, c), last && completes);
      }
    }
  }
  found.sort((a, b) => Number(b.sure) - Number(a.sure) || b.net - a.net);
  for (const f of found) {
    mem.asked.set(f.key, view.round);
    if (!input.isLegal(f.intent)) continue;
    mem.offeredInTurn = turnId;
    mem.askedPerson.set(f.to, view.round);
    return f.intent;
  }
  // Short of cash for the last piece of a group: a spare cell pays for it.
  if (p.leverage && want !== null) {
    const m = spareMortgage(input, want.g, want.ask + p.tradeReserve - cash);
    if (m !== null) {
      mem.fundedRound = view.round;
      return m;
    }
  }
  return null;
}

function buy(input: BotInput, p: ExpertParams): ClientIntent {
  const yes = option(input, 'BUY');
  const c = me(input).position;
  const price = nominal(input.config, c);
  const cash = me(input).cash;
  const needed =
    lastPieceOf(input, c, input.seat) !== null ||
    input.view.seats.some(
      (x) =>
        x.seat !== input.seat && x.status === 'active' && lastPieceOf(input, c, x.seat) !== null,
    );
  if (yes !== null && (needed || cash - price >= p.buyReserve)) return yes;
  if (yes === null && needed && p.leverage) {
    const m = spareMortgage(input, groupOf(input.config, c), price - cash);
    if (m !== null) return m;
  }
  return option(input, 'DECLINE_BUY') ?? fallback(input);
}

export function createExpertBot(
  style: BotStyle = 'builder',
  params: Partial<ExpertParams> = {},
): Bot {
  const p: ExpertParams = { ...BOTS_CONFIG.expert[style], ...params };
  const mem: Memory = {
    caps: new Map(),
    offeredInTurn: null,
    asked: new Map(),
    askedPerson: new Map(),
    fundedRound: -1,
  };
  return {
    level: 'expert',
    style,
    decide(input: BotInput): ClientIntent {
      const d = input.decision;
      switch (d.kind) {
        case 'rolePick':
          return input.legal[input.rng.int(input.legal.length)] ?? fallback(input);
        case 'turn': {
          if (d.phase === 'awaitBuy') return buy(input, p);
          if (d.phase === 'preRoll') {
            const t = offerTrade(input, p, mem);
            if (t !== null) return t;
          }
          const m = build(input, p, mem) ?? redeem(input, p, mem);
          if (m !== null) return m;
          if (d.phase === 'preRoll') return leaveJail(input, p) ?? fallback(input);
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
          if (accept !== null && expertAccepts(input, d.offerId, p)) return accept;
          return option(input, 'TRADE_REJECT') ?? fallback(input);
        }
      }
    },
  };
}

/** Out of «Затримка» while the board is cheap; once rivals have levels it is the safest cell there is. */
function leaveJail(input: BotInput, p: ExpertParams): ClientIntent | null {
  const dear = dearestRent(input) >= 3 * input.config.jailFine;
  if (dear && input.view.round > p.jailPayUntilRound) return null;
  const pass = option(input, 'JAIL_USE_PASS');
  if (pass !== null) return pass;
  const pay = option(input, 'JAIL_PAY');
  return pay !== null && me(input).cash - input.config.jailFine >= p.buyReserve ? pay : null;
}
