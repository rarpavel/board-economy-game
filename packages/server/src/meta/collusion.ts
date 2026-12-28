/**
 * Pairs that play together against the rest (issue #830, spec §25 З690). Pure and read-only: it replays journals the
 * server already keeps for 30 days and answers «does this player let the partner have pieces that other people at the
 * table are refused at the same price or better?». Nothing here punishes, stores, or reaches a player.
 *
 * One-sided deals alone do not tell friends from colluders: somebody who sells to whoever asks hands an eager friend
 * as many pieces as a colluder does. So every seller is compared with itself, and only over people: refusing a bot
 * says nothing. What was tried and dropped, with numbers: docs/product/changes/z690-collusion-detector.md.
 */
import { reduce } from '@rollisle/engine';
import type { CellIndex, MatchState, OfferId, SeatId, TradeBundle } from '@rollisle/engine';
import type { JournalEntry } from '../match.ts';

/** One answer of the seller about a piece, in the order they came. */
export interface Answer {
  /** What the buyer gives, × the value of what it gets, in basis points. */
  readonly priceBp: number;
  /** `no` = the seller turned the buyer's offer down or let it run out; `offered` = the seller named the price. */
  readonly kind: 'no' | 'sold' | 'offered';
}

/**
 * One piece `buyer` could have from `seller` in one match: a cell of a group of which the buyer already held `held`
 * others, with nothing as useful to the seller in return.
 */
export interface PieceTalk {
  readonly seller: SeatId;
  readonly buyer: SeatId;
  readonly cell: CellIndex;
  readonly held: number;
  readonly answers: readonly Answer[];
}

/** One match of a pair: `players` are the same two people in the same order in every match, whatever their seats. */
export interface PairMatch {
  readonly players: readonly [SeatId, SeatId];
  /** The other people at the table; bots are left out. */
  readonly others: readonly SeatId[];
  readonly talks: readonly PieceTalk[];
}

export interface PairVerdict {
  /** Matches with at least one other person. */
  readonly matches: number;
  /** Pieces that went from one of the two to the other, and the matches in which that happened. */
  readonly given: number;
  readonly givenMatches: number;
  /** Pieces the partner could have at its usual price, and how many the seller agreed to let go. */
  readonly partnerAsked: number;
  readonly partnerGot: number;
  /** The same for other people who offered at least as much as the partner usually pays. */
  readonly othersAsked: number;
  readonly othersGot: number;
  /** How far the partner's share is above chance, in hundredths of a standard deviation. */
  readonly scoreCenti: number;
  readonly suspicious: boolean;
}

/** Calibrated in scripts/collusion-sim.ts; the numbers behind them are in the change note. */
export const COLLUSION = { minScoreCenti: 350, minGivenMatches: 4 } as const;

function cellValue(s: MatchState, c: CellIndex): number {
  const def = s.config.board[c];
  const nominal =
    def?.kind === 'property' ? s.config.groups[def.group].price : s.config.infra.price;
  const m = s.cells[c]?.mortgage ?? null;
  if (m === null) return nominal;
  // As the engine's redeemCost: a financier redeems without the fee.
  const owner = s.cells[c]?.owner ?? null;
  const free = m.feePaid || (owner !== null && s.seats[owner]?.role === 'financier');
  const fee = free ? 0 : Math.ceil((nominal * s.config.redeemFeeBp) / 10000);
  return nominal - m.principal - fee;
}

function bundleValue(s: MatchState, b: TradeBundle): number {
  return b.cells.reduce((v, c) => v + cellValue(s, c), b.cash + b.jailPass * s.config.jailFine);
}

/** The cell of `b` that helps `to` most towards a group, and how many others of that group `to` holds. */
function bestPiece(s: MatchState, b: TradeBundle, to: SeatId): { cell: CellIndex; held: number } {
  let best = { cell: -1 as CellIndex, held: 0 };
  for (const cell of b.cells) {
    const def = s.config.board[cell];
    if (def?.kind !== 'property') continue;
    const held = s.config.board.filter(
      (x, i) =>
        i !== cell && x.kind === 'property' && x.group === def.group && s.cells[i]?.owner === to,
    ).length;
    if (held > best.held) best = { cell, held };
  }
  return best;
}

interface Deal {
  readonly seller: SeatId;
  readonly buyer: SeatId;
  readonly cell: CellIndex;
  readonly held: number;
  readonly priceBp: number;
}

/** The offer read as a sale of a group piece; null when neither side, or both, get closer to a group (a swap). */
function asDeal(
  s: MatchState,
  o: { from: SeatId; to: SeatId; give: TradeBundle; get: TradeBundle },
): Deal | null {
  const toBuyer = bestPiece(s, o.get, o.from);
  const toSeller = bestPiece(s, o.give, o.to);
  if (toBuyer.held > 0 === toSeller.held > 0) return null;
  const offererBuys = toBuyer.held > 0;
  const [sold, paid] = offererBuys ? [o.get, o.give] : [o.give, o.get];
  const value = bundleValue(s, sold);
  if (value <= 0) return null;
  return {
    seller: offererBuys ? o.to : o.from,
    buyer: offererBuys ? o.from : o.to,
    ...(offererBuys ? toBuyer : toSeller),
    priceBp: Math.floor((bundleValue(s, paid) * 10000) / value),
  };
}

/** The receiver could accept the offer at this moment (cash, deal limits, no auction or foreign debt on top). */
function couldTake(s: MatchState, id: OfferId): boolean {
  const o = s.trades[id];
  if (o === undefined) return false;
  return reduce(s, {
    type: 'TRADE_ACCEPT',
    offerId: id,
    expectedVersion: o.version,
    by: o.to,
    seq: s.seq + 1,
  }).ok;
}

/**
 * Every piece asked for or offered in a match, one row per seller, buyer, cell and pieces held. `present` tells whether
 * the seat's own person was at the table at that seq: what a bot did before a friend took its seat, or a substitute
 * after the person left, is not theirs. Throws if the journal does not replay.
 */
export function pieceTalks(
  entries: readonly JournalEntry[],
  present: (seat: SeatId, seq: number) => boolean = () => true,
): PieceTalk[] {
  const rows = new Map<string, PieceTalk & { answers: Answer[] }>();
  const add = (d: Deal | null, kind: Answer['kind'], seq: number): void => {
    if (d === null || !present(d.seller, seq) || !present(d.buyer, seq)) return;
    const key = `${d.seller}:${d.buyer}:${d.cell}:${d.held}`;
    let row = rows.get(key);
    if (row === undefined) {
      row = { seller: d.seller, buyer: d.buyer, cell: d.cell, held: d.held, answers: [] };
      rows.set(key, row);
    }
    row.answers.push({ priceBp: d.priceBp, kind });
  };
  let state: MatchState | null = null;
  for (const e of entries) {
    const prev: MatchState | null = state;
    const r = reduce(prev as MatchState, e.action);
    if (!r.ok) throw new Error(`journal seq ${e.seq} rejected on replay: ${r.error}`);
    state = r.state;
    if (prev === null) continue;
    const dealOf = (s: MatchState, id: OfferId): (Deal & { readonly offeredBy: SeatId }) | null => {
      const o = s.trades[id];
      const d = o === undefined ? null : asDeal(s, o);
      return o === undefined || d === null ? null : { ...d, offeredBy: o.from };
    };
    if (e.action.type === 'TRADE_ACCEPT') add(dealOf(prev, e.action.offerId), 'sold', e.seq);
    for (const ev of r.events) {
      if (
        ev.type === 'TRADE_REJECTED' ||
        ev.type === 'TRADE_EXPIRED' ||
        ev.type === 'TRADE_COUNTERED'
      ) {
        // A buyer that turns the seller's offer down says nothing about the seller, and neither does an offer the
        // seller could not take (the buyer's cash is gone, the pair is out of deals) or got before it sat down.
        const id = ev.type === 'TRADE_COUNTERED' ? ev.payload.replaces : ev.payload.offerId;
        const d = dealOf(prev, id);
        if (d !== null && d.buyer === d.offeredBy && couldTake(prev, id)) add(d, 'no', e.seq);
      }
      if (ev.type === 'TRADE_OFFERED' || ev.type === 'TRADE_COUNTERED') {
        const d = dealOf(r.state, ev.payload.offerId);
        if (d !== null && d.seller === d.offeredBy) add(d, 'offered', e.seq);
      }
    }
  }
  return [...rows.values()];
}

/** The price that three quarters of the sales stay at or under. */
function upperQuartile(xs: readonly number[]): number {
  return [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * 0.75) - 1] ?? 0;
}

/**
 * Refusals before the piece was let go. The more often somebody asks, the likelier a yes, so the test below compares
 * first asks with first asks, second with second.
 */
interface Tries {
  readonly refused: number;
  readonly got: boolean;
}

function triesOf(answers: readonly Answer[]): Tries {
  const yes = answers.findIndex((a) => a.kind !== 'no');
  return yes < 0 ? { refused: answers.length, got: false } : { refused: yes, got: true };
}

/**
 * Judges a pair over the matches it shared. Each player is compared with itself: the partner against other people as
 * buyers, separately for the second and the third piece of a group and for the first, second … ask (a log-rank test,
 * the comparisons added up as Mantel and Haenszel do). Friends who take turns collecting add up the same way.
 */
export function judgePair(history: readonly PairMatch[]): PairVerdict {
  const shared = history.filter((m) => m.others.length > 0);
  const handedOver = shared.map(
    (m) =>
      m.talks.filter(
        (t) =>
          m.players.includes(t.seller) &&
          m.players.includes(t.buyer) &&
          t.answers.some((a) => a.kind === 'sold'),
      ).length,
  );
  let partnerAsked = 0;
  let partnerGot = 0;
  let othersAsked = 0;
  let othersGot = 0;
  let above = 0;
  let variance = 0;
  for (const who of [0, 1] as const) {
    const sales = shared.flatMap((m) =>
      m.talks
        .filter((t) => t.seller === m.players[who])
        .map((t) => ({
          ...t,
          partner: t.buyer === m.players[1 - who],
          person: m.others.includes(t.buyer),
        })),
    );
    for (const held of [1, 2]) {
      const talks = sales.filter((t) => t.held === held);
      const paid = talks
        .filter((t) => t.partner)
        .flatMap((t) => t.answers.filter((a) => a.kind === 'sold').map((a) => a.priceBp));
      if (paid.length === 0) continue;
      // Offers below what the partner pays, from anybody, are no comparison; neither is a price above it that the
      // seller names. Near the top of the partner's prices, not in the middle: a seller may ask more for dear groups.
      const usual = upperQuartile(paid);
      const compared = (who: readonly PieceTalk[]): Tries[] =>
        who
          .map((t) =>
            t.answers.filter(
              (a) =>
                a.kind === 'sold' || (a.kind === 'no' ? a.priceBp >= usual : a.priceBp <= usual),
            ),
          )
          .filter((answers) => answers.length > 0)
          .map(triesOf);
      const partner = compared(talks.filter((t) => t.partner));
      const others = compared(talks.filter((t) => t.person));
      partnerAsked += partner.length;
      partnerGot += partner.filter((t) => t.got).length;
      othersAsked += others.length;
      othersGot += others.filter((t) => t.got).length;
      for (let i = 0; ; i++) {
        const asked = (t: Tries): boolean => t.refused + (t.got ? 1 : 0) > i;
        const yes = (t: Tries): boolean => t.got && t.refused === i;
        const p = partner.filter(asked);
        const o = others.filter(asked);
        if (p.length === 0 || o.length === 0) break;
        const n = p.length + o.length;
        const got = p.filter(yes).length + o.filter(yes).length;
        above += p.filter(yes).length - (p.length * got) / n;
        variance += (p.length * o.length * got * (n - got)) / (n * n * (n - 1));
      }
    }
  }
  const score = variance > 0 ? Math.max(0, above - 0.5) / Math.sqrt(variance) : 0;
  const scoreCenti = Math.floor(score * 100);
  const givenMatches = handedOver.filter((n) => n > 0).length;
  return {
    matches: shared.length,
    given: handedOver.reduce((a, b) => a + b, 0),
    givenMatches,
    partnerAsked,
    partnerGot,
    othersAsked,
    othersGot,
    scoreCenti,
    suspicious: scoreCenti >= COLLUSION.minScoreCenti && givenMatches >= COLLUSION.minGivenMatches,
  };
}
