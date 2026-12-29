/**
 * Advice after a match (spec §25 З970, D1230–D1234): where the expert bot would have played otherwise, and it matters.
 * Works on the replay the player already has (З790): the frames of one seat, so nothing the player could not see then.
 * Pure and small enough for a phone; loaded only when the player asks (`@rollisle/bots/advice`).
 *
 * A single move that differs from the bot's is worth almost nothing (measured, docs/specs/970-match-advice.md), and
 * «you should not have sold» turned out no better than a coin. What holds is a habit over several turns, so advice is
 * only given for three of them, and only where all three characters of the expert bot agree:
 * - `build`: turn after turn ended with a full group, cash to spare and no level built;
 * - `offer`: turn after turn without asking for the last piece of an own group, with the cash for it;
 * - `lots`: free cells passed over that then went to a rival well below their price.
 */
import type {
  CellIndex,
  GroupId,
  MatchState,
  Money,
  ProjectedInterrupt,
  ProjectedState,
  RulesetConfig,
  SeatId,
} from '@rollisle/engine';
import {
  countInGroup,
  groupCells,
  groupOf,
  isOwnable,
  mortgageValue,
  nominal,
  propertyRent,
} from './board.ts';
import { BOT_STYLES } from './config.ts';
import { createExpertBot } from './expert.ts';
import { isLegal, legalOptions } from './legal.ts';
import type { BotInput, ClientIntent, Decision } from './types.ts';

export interface AdviceEvent {
  readonly type: string;
  readonly payload?: Readonly<Record<string, unknown>> | undefined;
}

/** A turn of the replay: its events by journal seq, and the state after its last action. */
export interface AdviceFrame {
  readonly batches: readonly { readonly seq: number; readonly events: readonly AdviceEvent[] }[];
  readonly state: ProjectedState;
}

export interface AdviceInput {
  readonly seat: SeatId;
  readonly config: RulesetConfig;
  readonly frames: readonly AdviceFrame[];
  /** Seqs of the moves the player made; what the room or a stand-in did for them is never held against them. */
  readonly own: readonly number[];
}

interface Common {
  /** The frame of the first turn it is about, and its round. */
  readonly frame: number;
  readonly round: number;
}

export type Advice =
  | (Common & {
      readonly kind: 'build';
      /** Turns in a row that ended so. */
      readonly turns: number;
      readonly group: GroupId;
      readonly cell: CellIndex;
      readonly cash: Money;
      /** Rent of the cell then, and with the level the bot would have built. */
      readonly rent: Money;
      readonly rentNext: Money;
    })
  | (Common & {
      readonly kind: 'offer';
      readonly turns: number;
      readonly group: GroupId;
      readonly cell: CellIndex;
      readonly owner: SeatId;
      /** What the bot would have offered. */
      readonly price: Money;
    })
  | (Common & {
      readonly kind: 'lots';
      /** In the order they went. */
      readonly lots: readonly {
        readonly cell: CellIndex;
        readonly price: Money;
        readonly nominal: Money;
      }[];
    });

/** From these on the advice holds (docs/specs/970-match-advice.md); below them the bot may just as well be wrong. */
export const ADVICE_MIN = { buildTurns: 3, offerTurns: 4, lots: 2, lotsSaved: 60 } as const;
export const ADVICE_MAX = 4;
/** Frames between two pauses: a phone draws in between. */
export const FRAMES_PER_STEP = 6;

/** The bot's own draw (± of a bid) at its middle: the same match gives the same advice. */
const MIDDLE = { int: (n: number): number => Math.floor(n / 2) };

/** The seat's view as a state the engine can check a move of that seat against; hidden parts are placeholders. */
function asState(view: ProjectedState, config: RulesetConfig): MatchState {
  return {
    ...view,
    config,
    deck: { drawPile: config.deck.map((c) => c.id), discard: [] },
    globalMiniDeck: { drawPile: [], discard: [] },
    interrupts: view.interrupts.map((x) =>
      x.kind === 'auction' ? { ...x, passed: x.passed ?? [] } : x,
    ),
    lastOfferId: 0,
  };
}

/** What each character of the expert bot would do here; borrowing to build is left out: it did not prove itself. */
function expertMoves(
  view: ProjectedState,
  config: RulesetConfig,
  seat: SeatId,
  decision: Decision,
): ClientIntent[] {
  const state = asState(view, config);
  const legal = legalOptions(state, seat, decision);
  if (legal.length === 0) return [];
  const input: BotInput = {
    view,
    config,
    seat,
    decision,
    legal,
    isLegal: (i) => isLegal(state, seat, i),
    table: { humans: [], newcomers: [] },
    rng: MIDDLE,
  };
  return BOT_STYLES.map((style) => createExpertBot(style, { leverage: false }).decide(input));
}

const num = (e: AdviceEvent, key: string): number | null => {
  const v = e.payload?.[key];
  return typeof v === 'number' ? v : null;
};

/** `view` after `e`, as far as buying, bidding and offering need it: cash, places, owners, levels, pledges, the turn. */
export function follow(
  view: ProjectedState,
  e: AdviceEvent,
  config: RulesetConfig,
): ProjectedState {
  const seat = num(e, 'seat');
  const cell = num(e, 'cell');
  const seats = (
    who: number | null,
    change: (s: ProjectedState['seats'][number]) => Partial<ProjectedState['seats'][number]>,
  ): ProjectedState => ({
    ...view,
    seats: view.seats.map((s) => (s.seat === who ? { ...s, ...change(s) } : s)),
  });
  const cells = (change: Partial<ProjectedState['cells'][number]>): ProjectedState => ({
    ...view,
    cells: view.cells.map((c) => (c.index === cell ? { ...c, ...change } : c)),
  });
  switch (e.type) {
    case 'MONEY': {
      const [from, to, amount] = [num(e, 'from'), num(e, 'to'), num(e, 'amount') ?? 0];
      // A creditor who buys a lot of the bankrupt pays themself.
      const change = (s: SeatId): number => (s === to ? amount : 0) - (s === from ? amount : 0);
      return {
        ...view,
        seats: view.seats.map((s) => ({ ...s, cash: s.cash + change(s.seat) })),
      };
    }
    case 'ROUND_STARTED':
      return { ...view, round: num(e, 'round') ?? view.round, roundStart: false };
    case 'TURN_STARTED': {
      const turnId = num(e, 'turnId') ?? view.globalTurn;
      return {
        ...view,
        roundStart: false,
        globalTurn: turnId,
        turn: {
          seat: (seat ?? 0) as SeatId,
          phase: 'preRoll',
          rollsThisTurn: 0,
          lastRoll: null,
          pendingExtraRoll: false,
          turnId,
        },
      };
    }
    case 'MOVED':
      return seats(seat, () => ({ position: num(e, 'to') ?? 0 }));
    case 'JAILED':
      return seats(seat, () => ({
        position: config.board.findIndex((d) => d.kind === 'jail'),
        jail: { turnsServed: 0 },
      }));
    case 'RELEASED':
      return seats(seat, () => ({ jail: null }));
    case 'BANKRUPT':
      return seats(seat, () => ({ status: 'bankrupt' }));
    case 'SURRENDERED':
      return seats(seat, () => ({ status: 'surrendered' }));
    case 'PROPERTY_BOUGHT':
      return cells({ owner: seat as SeatId | null });
    case 'AUCTION_CLOSED':
      return cells({ owner: num(e, 'winner') as SeatId | null });
    case 'UPGRADE_BUILT':
      return cells({
        level: (num(e, 'level') ?? 0) as 0 | 1 | 2 | 3,
        builtAtGlobalTurn: view.globalTurn,
      });
    case 'UPGRADE_SOLD':
      return cells({ level: (num(e, 'level') ?? 0) as 0 | 1 | 2 | 3 });
    case 'MORTGAGED':
      return seat === null || cell === null
        ? view
        : cells({
            mortgage: {
              principal: mortgageValue(view, config, seat as SeatId, cell),
              feePaid: false,
            },
          });
    case 'REDEEMED':
      return cells({ mortgage: null });
    default:
      return view;
  }
}

/** The lot as the player saw it, just before the pass; only lots the bank sells after a declined purchase. */
function lotView(view: ProjectedState, lot: Lot, config: RulesetConfig): ProjectedState {
  const auction: ProjectedInterrupt = {
    kind: 'auction',
    cell: lot.cell,
    reason: 'declined',
    nominal: nominal(config, lot.cell),
    minBid: lot.minBid,
    maxBid: null,
    high: lot.high,
    eligible: view.seats.filter((s) => s.status === 'active').map((s) => s.seat),
    mortgaged: false,
    proceedsTo: { kind: 'bank' },
  };
  return { ...view, interrupts: [auction] };
}

interface Lot {
  readonly cell: CellIndex;
  readonly minBid: Money;
  high: { readonly seat: SeatId; readonly bid: Money } | null;
  /** The player let it go though every character would have taken it. */
  missed: boolean;
}

/** A habit over turns in a row; it ends when the player does the thing, or the bot would not either. */
interface Run<A extends Advice> {
  advice: A;
}
type Turns = Extract<Advice, { turns: number }>;

class Finder {
  private readonly input: AdviceInput;
  private readonly own: ReadonlySet<number>;
  private build: Run<Extract<Advice, { kind: 'build' }>> | null = null;
  private offer: Run<Extract<Advice, { kind: 'offer' }>> | null = null;
  private readonly runs: Turns[] = [];
  /** The player's turns (`turnId`) that last had a roll, a new level and an offer of theirs. */
  private rolledIn = -1;
  private builtIn = -1;
  private offeredIn = -1;
  private readonly lots: {
    frame: number;
    round: number;
    cell: CellIndex;
    price: Money;
    nominal: Money;
  }[] = [];

  constructor(input: AdviceInput) {
    this.input = input;
    this.own = new Set(input.own);
  }

  private endBuild(): void {
    if (this.build !== null) this.runs.push(this.build.advice);
    this.build = null;
  }

  private endOffer(): void {
    if (this.offer !== null) this.runs.push(this.offer.advice);
    this.offer = null;
  }

  /** The player asked somebody for something: the run is over, and this turn was not a quiet one either. */
  private asked(view: ProjectedState): void {
    const { seat } = this.input;
    if (view.turn?.seat === seat) {
      this.offeredIn = view.turn.turnId;
      const run = this.offer;
      if (run !== null && this.rolledIn === this.offeredIn)
        run.advice = { ...run.advice, turns: run.advice.turns - 1 };
    }
    this.endOffer();
  }

  frame(i: number): void {
    const { frames, seat, config } = this.input;
    const f = frames[i];
    const before = frames[i - 1];
    if (f === undefined || before === undefined || before.state.status !== 'playing') return;
    this.events(i, f, before.state);
    const { state } = f;
    const held = this.build?.advice.group;
    if (
      held !== undefined &&
      countInGroup(state, config, held, seat) < groupCells(config, held).length
    )
      this.endBuild();
    // The frame stops where the player ends the turn: that move is the first of the next frame.
    if (state.turn?.seat !== seat || state.turn.phase !== 'postRoll' || state.lastRound) return;
    if (this.builtIn === state.turn.turnId) return;
    const chose = this.own.has(state.seq + 1);
    const moves = chose
      ? expertMoves(state, config, seat, { kind: 'turn', phase: 'postRoll' })
      : [];
    const first = moves[0];
    if (first?.type !== 'BUILD' || !moves.every((m) => m.type === 'BUILD')) return this.endBuild();
    const run = this.build;
    if (run !== null) {
      run.advice = { ...run.advice, turns: run.advice.turns + 1 };
      return;
    }
    const group = groupOf(config, first.cell);
    const level = state.cells[first.cell]?.level ?? 0;
    if (group === null) return;
    this.build = {
      advice: {
        kind: 'build',
        frame: i,
        round: state.round,
        turns: 1,
        group,
        cell: first.cell,
        cash: state.seats[seat]?.cash ?? 0,
        rent: propertyRent(config, group, level),
        rentNext: propertyRent(config, group, level + 1),
      },
    };
  }

  /** Goes through the frame's events with the state each of them found. */
  private events(i: number, f: AdviceFrame, from: ProjectedState): void {
    const { seat, config } = this.input;
    let view = from;
    let traded = false;
    let lot: Lot | null = null;
    // A global drawn before the turn holds in it; the frame's end knows its terms, the event only names the card.
    const early = f.batches
      .flatMap((b) => b.events)
      .find((e) => e.type === 'GLOBAL_DRAWN' || e.type === 'DICE_ROLLED');
    if (early?.type === 'GLOBAL_DRAWN') view = { ...view, globalEvent: f.state.globalEvent };
    for (const b of f.batches) {
      const mine = this.own.has(b.seq);
      for (const e of b.events) {
        const by = num(e, 'seat');
        if (e.type === 'TRADE_ACCEPTED') traded = true;
        if ((e.type === 'TRADE_OFFERED' || e.type === 'TRADE_COUNTERED') && num(e, 'from') === seat)
          this.asked(view);
        if (e.type === 'UPGRADE_BUILT' && by === seat) {
          this.builtIn = view.turn?.turnId ?? -1;
          this.endBuild();
        }
        // By the turn, not the frame: a roll that ends the turn is journaled with the next one's start.
        if (e.type === 'DICE_ROLLED' && by === seat && view.turn?.turnId !== this.rolledIn) {
          this.rolledIn = view.turn?.turnId ?? -1;
          const at = f.state.turn?.turnId === this.rolledIn ? i : i - 1;
          this.beforeRoll(at, view, mine && !traded);
        }
        // Which cells a trade moved is not in its event: the lots after it in this turn are left alone.
        if (!traded) lot = this.auction(i, e, view, lot, mine);
        view = follow(view, e, config);
      }
    }
  }

  private beforeRoll(i: number, view: ProjectedState, chose: boolean): void {
    const { seat, config } = this.input;
    if (this.offeredIn === view.turn?.turnId) return;
    const active = view.seats.filter((s) => s.status === 'active').length;
    // In a duel nobody sells the last piece for cash (D96).
    const moves =
      chose && active > 2 && !view.lastRound
        ? expertMoves(view, config, seat, { kind: 'turn', phase: 'preRoll' })
        : [];
    const first = moves[0];
    const cell = first?.type === 'TRADE_OFFER' ? first.get.cells[0] : undefined;
    const same = moves.every(
      (m) => m.type === 'TRADE_OFFER' && m.give.cells.length === 0 && m.get.cells[0] === cell,
    );
    const group = cell === undefined ? null : groupOf(config, cell);
    if (first?.type !== 'TRADE_OFFER' || cell === undefined || !same || group === null)
      return this.endOffer();
    const run = this.offer;
    if (run !== null && run.advice.cell === cell && run.advice.owner === first.to) {
      run.advice = { ...run.advice, turns: run.advice.turns + 1 };
      return;
    }
    this.endOffer();
    if (countInGroup(view, config, group, seat) !== groupCells(config, group).length - 1) return;
    this.offer = {
      advice: {
        kind: 'offer',
        frame: i,
        round: view.round,
        turns: 1,
        group,
        cell,
        owner: first.to,
        price: first.give.cash,
      },
    };
  }

  /** Follows the lot of a declined purchase; `view` is what stood before `e`. */
  private auction(
    i: number,
    e: AdviceEvent,
    view: ProjectedState,
    lot: Lot | null,
    mine: boolean,
  ): Lot | null {
    const { seat, config } = this.input;
    const cell = num(e, 'cell');
    if (e.type === 'AUCTION_OPENED') {
      const reason = e.payload?.['reason'];
      if (cell === null || !isOwnable(config, cell)) return null;
      if (reason !== 'declined' && reason !== 'timeout') return null;
      const next: Lot = { cell, minBid: num(e, 'minBid') ?? 0, high: null, missed: false };
      if (reason === 'declined' && mine && view.turn?.seat === seat && !view.lastRound) {
        const at = { ...view, turn: { ...view.turn, phase: 'awaitBuy' as const } };
        const moves = expertMoves(at, config, seat, { kind: 'turn', phase: 'awaitBuy' });
        next.missed = moves.length > 0 && moves.every((m) => m.type === 'BUY');
      }
      return next;
    }
    if (lot === null || lot.cell !== cell) return lot;
    if (e.type === 'BID_PLACED') {
      const by = num(e, 'seat') as SeatId;
      lot.high = { seat: by, bid: num(e, 'amount') ?? 0 };
    } else if (e.type === 'AUCTION_PASSED' && num(e, 'seat') === seat && mine && !view.lastRound) {
      const moves = expertMoves(lotView(view, lot, config), config, seat, { kind: 'auction' });
      if (moves.length > 0 && moves.every((m) => m.type === 'BID')) lot.missed = true;
    } else if (e.type === 'AUCTION_CLOSED') {
      const winner = num(e, 'winner');
      const price = num(e, 'amount') ?? 0;
      const full = nominal(config, lot.cell);
      if (lot.missed && winner !== null && winner !== seat && price < full)
        this.lots.push({ frame: i, round: view.round, cell: lot.cell, price, nominal: full });
      return null;
    }
    return lot;
  }

  /** The strongest first when there are too many, then as they happened. */
  result(): Advice[] {
    this.endBuild();
    this.endOffer();
    const longest = (kind: Turns['kind'], min: number): Turns[] => {
      const best = new Map<GroupId, Turns>();
      for (const r of this.runs) {
        if (r.kind !== kind || r.turns < min) continue;
        if (r.turns > (best.get(r.group)?.turns ?? 0)) best.set(r.group, r);
      }
      return [...best.values()].sort((a, b) => b.turns - a.turns);
    };
    const out: Advice[] = [...longest('build', ADVICE_MIN.buildTurns)];
    const first = this.lots[0];
    const saved = this.lots.reduce((sum, l) => sum + l.nominal - l.price, 0);
    if (first !== undefined && this.lots.length >= ADVICE_MIN.lots && saved >= ADVICE_MIN.lotsSaved)
      out.push({
        kind: 'lots',
        frame: first.frame,
        round: first.round,
        lots: this.lots.map(({ cell, price, nominal: n }) => ({ cell, price, nominal: n })),
      });
    out.push(...longest('offer', ADVICE_MIN.offerTurns));
    return out.slice(0, ADVICE_MAX).sort((a, b) => a.frame - b.frame);
  }
}

/** `pause` lets the screen draw between steps; without it everything runs at once. */
export async function findAdvice(
  input: AdviceInput,
  pause: () => Promise<void> = () => Promise.resolve(),
): Promise<readonly Advice[]> {
  const finder = new Finder(input);
  for (let i = 1; i < input.frames.length; i++) {
    if (i % FRAMES_PER_STEP === 0) await pause();
    finder.frame(i);
  }
  return finder.result();
}
