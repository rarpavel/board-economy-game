/**
 * Per-seat facts of a finished match, read from its journal (spec #111 decision 2; spec §12 «XP і досягнення
 * рахуються з журналу після партії»). Pure: replays the journal with the engine reducer and its domain events,
 * no I/O. The result is small integer-only JSON, stored in `match_results.facts` so later meta rules can be
 * recomputed after the journal is gone (#122).
 */
import { capitalOf, reduce } from '@rollisle/engine';
import type { CellIndex, GroupId, MatchState, Money, RoleId, SeatId } from '@rollisle/engine';
import type { JournalEntry } from '../match.ts';
import { runAll } from '../slices.ts';

/** How a seat's match ended (D150, D176). */
export type ExitKind = 'finished' | 'bankrupt' | 'bankruptLeft' | 'surrender' | 'leave';

/** One rent payment (`other` = who paid it or who got it). */
export interface RentFact {
  readonly round: number;
  readonly cell: CellIndex;
  readonly amount: Money;
  readonly other: SeatId;
}

/** Spec §25 З640: what the results' «Як складалася партія» shows about a seat. Integers and seats only. */
export interface SeatStory {
  /** Capital at the start (index 0) and at the end of each round; the last one is the match's end. */
  readonly capital: readonly Money[];
  /** The largest rent the seat got and paid. */
  readonly rentGot: RentFact | null;
  readonly rentPaid: RentFact | null;
  /** The whole group that brought the seat the most rent, the round it was first whole, and that rent. */
  readonly group: {
    readonly group: GroupId;
    readonly round: number;
    readonly rent: Money;
  } | null;
  /** The round the seat went bankrupt or surrendered. */
  readonly outRound: number | null;
}

export interface SeatFacts {
  readonly seat: SeatId;
  /** 1 = best (engine ranking, edge #20, D238). */
  readonly place: number;
  readonly role: RoleId | null;
  readonly cash: number;
  readonly exit: ExitKind;
  /** Rounds from joining (round 1, or the round a «Покликати друга» friend took the seat) to going out or the end. */
  readonly roundsPlayed: number;
  /** Turns the seat started (skipped turns are not turns). */
  readonly turnsTotal: number;
  /** Turns with at least one action journaled for this seat (D263: a timeout alone is not an action). */
  readonly turnsActive: number;
  readonly propertiesBought: number;
  readonly auctionsWon: number;
  /** Auctions this seat opened by declining a purchase and then won. */
  readonly declinedAuctionsWon: number;
  readonly tradesCompleted: number;
  /** Groups the seat owned completely at some moment. */
  readonly groupsCompleted: readonly GroupId[];
  readonly maxFullGroups: number;
  /** #113 G03: groups the seat owned completely with every object at level 3 at some moment. Absent in older facts. */
  readonly maxedGroups?: readonly GroupId[];
  /** #113 G13: groups the seat completed by a trade (the trade gave it the last cell). Absent in older facts. */
  readonly tradeCompletedGroups?: readonly GroupId[];
  readonly maxInfra: number;
  readonly levelsBuilt: number;
  /** Levels built while standing on «Ярмарок» with its discount (Р4-К8). */
  readonly fairLevelsBuilt: number;
  readonly rentReceived: number;
  readonly mortgages: number;
  /**
   * З751: the waiting-room slot of a person's seat, which is its colour in the match (З570); null = a bot to the end.
   * Absent in older facts.
   */
  readonly slot?: number | null;
  /** З640. Absent in older facts. */
  readonly story?: SeatStory;
}

export interface MatchFacts {
  /** Rounds of the match (the last round reached). */
  readonly rounds: number;
  readonly reason: 'time' | 'lastStanding' | 'noHumans';
  readonly seats: readonly SeatFacts[];
}

/**
 * What only the room knows: seats whose human left the match (a substitute plays on, #67) and seats a friend took
 * over from a bot by «Покликати друга» (M4), each with the seq of the last journal entry before it happened.
 */
export interface RoomEnd {
  readonly left: readonly { readonly seat: SeatId; readonly seq: number }[];
  readonly joined?: readonly { readonly seat: SeatId; readonly seq: number }[];
}

/**
 * З751: the waiting-room slot of each seat, as the room gave it: the people of SYS_START keep theirs, and a friend who
 * took a bot's seat got the lowest free one (`Lobby.takeBotSeat`), in the order they came. Two friends who came with no
 * action between them, or before a restart (`Lobby.restored` goes by seat), may have had each other's.
 */
export function roomSlots(
  seatOrder: readonly string[],
  joined: NonNullable<RoomEnd['joined']>,
): (number | null)[] {
  const slots = seatOrder.map((ref) => {
    const human = /^human-(\d+)$/.exec(ref);
    return human === null ? null : Number(human[1]);
  });
  for (const { seat } of [...joined].sort((a, b) => a.seq - b.seq || a.seat - b.seat)) {
    if (slots[seat] !== null) continue;
    let slot = 0;
    while (slots.includes(slot)) slot++;
    slots[seat] = slot;
  }
  return slots;
}

interface Acc {
  turnsTotal: number;
  turnsActive: number;
  propertiesBought: number;
  auctionsWon: number;
  declinedAuctionsWon: number;
  tradesCompleted: number;
  groupsCompleted: Set<GroupId>;
  maxedGroups: Set<GroupId>;
  tradeCompletedGroups: Set<GroupId>;
  /** Groups the seat owns completely now (to see which ones an action completed). */
  fullNow: Set<GroupId>;
  maxFullGroups: number;
  maxInfra: number;
  levelsBuilt: number;
  fairLevelsBuilt: number;
  rentReceived: number;
  mortgages: number;
  capital: Money[];
  rentGot: RentFact | null;
  rentPaid: RentFact | null;
  /** Per group once whole: the round it first was, and the rent it brought while whole. */
  groupRent: Map<GroupId, { readonly round: number; rent: Money }>;
  /** seq and round of BANKRUPT / SURRENDERED. */
  out: {
    readonly kind: 'bankrupt' | 'surrender';
    readonly seq: number;
    readonly round: number;
    /** The round it happened in: going out can itself open the next one. */
    readonly during: number;
  } | null;
}

const newAcc = (): Acc => ({
  turnsTotal: 0,
  turnsActive: 0,
  propertiesBought: 0,
  auctionsWon: 0,
  declinedAuctionsWon: 0,
  tradesCompleted: 0,
  groupsCompleted: new Set(),
  maxedGroups: new Set(),
  tradeCompletedGroups: new Set(),
  fullNow: new Set(),
  maxFullGroups: 0,
  maxInfra: 0,
  levelsBuilt: 0,
  fairLevelsBuilt: 0,
  rentReceived: 0,
  mortgages: 0,
  capital: [],
  rentGot: null,
  rentPaid: null,
  groupRent: new Map(),
  out: null,
});

function at<T>(xs: readonly T[], i: number): T {
  const x = xs[i];
  if (x === undefined) throw new Error(`index ${i} out of range`);
  return x;
}

/** Full groups and infrastructure count of every seat after an action; `traded` = seats of a trade in it. */
function holdings(s: MatchState, acc: readonly Acc[], traded: ReadonlySet<SeatId>): void {
  const groupCells = new Map<GroupId, CellIndex[]>();
  s.config.board.forEach((c, i) => {
    if (c.kind === 'property') groupCells.set(c.group, [...(groupCells.get(c.group) ?? []), i]);
  });
  acc.forEach((a, seat) => {
    let full = 0;
    const fullNow = new Set<GroupId>();
    for (const [g, cells] of groupCells) {
      if (cells.every((i) => at(s.cells, i).owner === seat)) {
        full++;
        fullNow.add(g);
        a.groupsCompleted.add(g);
        if (!a.groupRent.has(g)) a.groupRent.set(g, { round: s.round, rent: 0 });
        if (!a.fullNow.has(g) && traded.has(seat as SeatId)) a.tradeCompletedGroups.add(g);
        if (cells.every((i) => at(s.cells, i).level === 3)) a.maxedGroups.add(g);
      }
    }
    a.fullNow = fullNow;
    a.maxFullGroups = Math.max(a.maxFullGroups, full);
    const infra = s.config.board.filter(
      (c, i) => c.kind === 'infra' && at(s.cells, i).owner === seat,
    ).length;
    a.maxInfra = Math.max(a.maxInfra, infra);
  });
}

/** Notes a rent payment for both sides. The payer stands on the cell it pays for, a debt paid later included. */
function rentPaid(s: MatchState, acc: readonly Acc[], from: SeatId, to: SeatId, amount: Money) {
  const cell = at(s.seats, from).position;
  const payer = at(acc, from);
  const owner = at(acc, to);
  if (amount > (payer.rentPaid?.amount ?? 0))
    payer.rentPaid = { round: s.round, cell, amount, other: to };
  if (amount > (owner.rentGot?.amount ?? 0))
    owner.rentGot = { round: s.round, cell, amount, other: from };
  const def = at(s.config.board, cell);
  if (def.kind !== 'property' || !owner.fullNow.has(def.group)) return;
  const g = owner.groupRent.get(def.group);
  if (g !== undefined) g.rent += amount;
}

/** The whole group with the most rent; null when no whole group brought any. */
function bestGroup(a: Acc): SeatStory['group'] {
  let best: SeatStory['group'] = null;
  for (const [group, g] of a.groupRent)
    if (g.rent > (best?.rent ?? 0)) best = { group, round: g.round, rent: g.rent };
  return best;
}

/** Throws if the journal does not replay or the match did not finish. */
export function extractFacts(entries: readonly JournalEntry[], room: RoomEnd): MatchFacts {
  return runAll(factSteps(entries, room));
}

/** `extractFacts` as steps, one per journal entry, for `runInSlices` (#127). */
export function* factSteps(
  entries: Iterable<JournalEntry>,
  room: RoomEnd,
): Generator<void, MatchFacts> {
  let state: MatchState | null = null;
  let acc: Acc[] = [];
  let slots: readonly (number | null)[] = [];
  /** turnId → seat, and whether the turn already counts as active. */
  let turn: { seat: SeatId; turnId: number; active: boolean } | null = null;
  /** Cell of an open auction → seat that declined to buy it. */
  const declined = new Map<CellIndex, SeatId>();
  /** Round after each seq, for the rounds a late joiner played. */
  const roundAt = new Map<number, number>();

  for (const e of entries) {
    if (e.action.type === 'SYS_START') slots = roomSlots(e.action.seatOrder, room.joined ?? []);
    const prev: MatchState | null = state;
    const r = reduce(prev as MatchState, e.action);
    if (!r.ok) throw new Error(`journal seq ${e.seq} rejected on replay: ${r.error}`);
    const next = r.state;
    if (acc.length === 0)
      acc = next.seats.map((s) => ({ ...newAcc(), capital: [capitalOf(next, s.seat)] }));

    // D263: an action of the seat whose turn is running makes that turn its own.
    if (
      turn !== null &&
      !turn.active &&
      e.actor === turn.seat &&
      prev?.turn?.turnId === turn.turnId
    ) {
      turn.active = true;
      at(acc, turn.seat).turnsActive++;
    }

    const traded = new Set<SeatId>();
    for (const ev of r.events) {
      switch (ev.type) {
        case 'TURN_STARTED':
          at(acc, ev.payload.seat).turnsTotal++;
          turn = { seat: ev.payload.seat, turnId: ev.payload.turnId, active: false };
          break;
        case 'PROPERTY_BOUGHT':
          at(acc, ev.payload.seat).propertiesBought++;
          break;
        case 'AUCTION_OPENED':
          if (ev.payload.reason === 'declined' && prev?.turn != null) {
            declined.set(ev.payload.cell, prev.turn.seat);
          }
          break;
        case 'AUCTION_CLOSED': {
          const w = ev.payload.winner;
          if (w !== null) {
            at(acc, w).auctionsWon++;
            if (declined.get(ev.payload.cell) === w) at(acc, w).declinedAuctionsWon++;
          }
          declined.delete(ev.payload.cell);
          break;
        }
        case 'TRADE_ACCEPTED':
          traded.add(ev.payload.from);
          traded.add(ev.payload.to);
          at(acc, ev.payload.from).tradesCompleted++;
          at(acc, ev.payload.to).tradesCompleted++;
          break;
        case 'UPGRADE_BUILT': {
          const a = at(acc, ev.payload.seat);
          a.levelsBuilt++;
          if (prev !== null && at(prev.seats, ev.payload.seat).fairDiscountThisTurn)
            a.fairLevelsBuilt++;
          break;
        }
        case 'MONEY':
          if (ev.payload.cause === 'rent' && ev.payload.to !== null) {
            at(acc, ev.payload.to).rentReceived++;
            if (ev.payload.from !== null)
              rentPaid(next, acc, ev.payload.from, ev.payload.to, ev.payload.amount);
          }
          break;
        case 'MORTGAGED':
          at(acc, ev.payload.seat).mortgages++;
          break;
        // The first way out counts: lots of a surrendered seat can still end in a BANKRUPT event later.
        case 'BANKRUPT':
          at(acc, ev.payload.seat).out ??= {
            kind: 'bankrupt',
            seq: e.seq,
            round: next.round,
            during: (prev ?? next).round,
          };
          break;
        case 'SURRENDERED':
          at(acc, ev.payload.seat).out ??= {
            kind: 'surrender',
            seq: e.seq,
            round: next.round,
            during: (prev ?? next).round,
          };
          break;
        default:
          break;
      }
    }
    holdings(next, acc, traded);
    roundAt.set(e.seq, next.round);
    // З640: a round is over once the next one starts, the last one when the match ends.
    // One action can pass a whole skipped round, so a value goes in for each round that is over.
    const over = prev === null ? 0 : next.round - prev.round + (next.status === 'finished' ? 1 : 0);
    for (let i = 0; i < over; i++)
      acc.forEach((a, seat) => a.capital.push(capitalOf(next, seat as SeatId)));
    // A friend who took the seat over from a bot did not pay or get the bot's rents.
    for (const j of room.joined ?? [])
      if (j.seq === e.seq) {
        at(acc, j.seat).rentGot = null;
        at(acc, j.seat).rentPaid = null;
      }
    state = next;
    yield;
  }

  if (state === null || state.status !== 'finished' || state.result === null) {
    throw new Error('the journal does not end a match');
  }
  const final: MatchState = state;
  const result = final.result;
  if (result === null) throw new Error('unreachable');
  const leftAt = new Map(room.left.map((l) => [l.seat, l.seq]));
  const joinedAt = new Map((room.joined ?? []).map((j) => [j.seat, j.seq]));
  const seats = final.seats.map((s) => {
    const seat = s.seat;
    const a = at(acc, seat);
    const left = leftAt.get(seat);
    let exit: ExitKind;
    if (a.out === null) exit = left === undefined ? 'finished' : 'leave';
    // Leaving before (or by) the way out is a leave (0 XP, D176): the substitute's later bankruptcy or the
    // surrender the leave caused is not the player's. Leaving after a bankruptcy is «bankrupt who left».
    else if (left !== undefined && left <= a.out.seq) exit = 'leave';
    else if (a.out.kind === 'bankrupt') exit = left === undefined ? 'bankrupt' : 'bankruptLeft';
    else exit = 'surrender';
    const lastRound = a.out === null ? final.round : a.out.round;
    const joined = joinedAt.get(seat);
    const fromRound = joined === undefined ? 1 : (roundAt.get(joined) ?? 1);
    return {
      seat,
      place: result.ranking.indexOf(seat) + 1,
      role: s.role,
      cash: s.cash,
      exit,
      roundsPlayed: Math.max(1, lastRound - fromRound + 1),
      turnsTotal: a.turnsTotal,
      turnsActive: a.turnsActive,
      propertiesBought: a.propertiesBought,
      auctionsWon: a.auctionsWon,
      declinedAuctionsWon: a.declinedAuctionsWon,
      tradesCompleted: a.tradesCompleted,
      groupsCompleted: [...a.groupsCompleted].sort(),
      maxFullGroups: a.maxFullGroups,
      maxedGroups: [...a.maxedGroups].sort(),
      tradeCompletedGroups: [...a.tradeCompletedGroups].sort(),
      maxInfra: a.maxInfra,
      levelsBuilt: a.levelsBuilt,
      fairLevelsBuilt: a.fairLevelsBuilt,
      rentReceived: a.rentReceived,
      mortgages: a.mortgages,
      slot: slots[seat] ?? null,
      story: {
        capital: a.capital,
        rentGot: a.rentGot,
        rentPaid: a.rentPaid,
        group: bestGroup(a),
        outRound: a.out?.during ?? null,
      },
    };
  });
  // D158, scenario audit r2 group 2 M-3: who left with «Вийти» is last in the statistics, below everyone who played
  // on (the substitute's capital does not lift them); between themselves they keep the engine's order.
  const leavers = new Set(seats.filter((s) => s.exit === 'leave').map((s) => s.seat));
  const order = [
    ...result.ranking.filter((x) => !leavers.has(x)),
    ...result.ranking.filter((x) => leavers.has(x)),
  ];
  return {
    rounds: final.round,
    reason: result.reason,
    seats: seats.map((s) => ({ ...s, place: order.indexOf(s.seat) + 1 })),
  };
}
