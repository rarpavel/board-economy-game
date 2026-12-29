/**
 * Runs one bot match on the TS engine the way a room would: system actions with room randomness, then each
 * pending seat's bot answers with an intent that becomes a journaled action (spec §16, D108, D259).
 *
 * Time model (reference room, tools/reference-engine/room.py + golden-export/v9.py):
 * - Match clock (К8, D45, D236): per turn at most 12 s of decision time plus animations (roll 4 s, card 3 s, end of
 *   turn 1 s, camera 1 s); auctions 6 s + 2 s per bid + 1 s per pass, at most 20 s, lots of surrender and
 *   bankruptcy outside the clock (D237); a debt counts as the debtor's decision time, at most 12 s.
 * - «Запас» (D179, D221): reserve + bank in one pool; the first 12 s of decisions in a turn are free. When «Запас»
 *   is 0, the whole turn gets 12 s (24 s in calm and training tempo), counted from the moment it ran out (D219,
 *   D253). When a timed decision (roll, buy, card) does not fit, the room finishes the turn with SYS_TIMEOUT
 *   defaults (D219, D249). A timeout before the first roll is a «тайм-аут ходу» (D54, D114).
 * - Emergency (D220): at 2.5 × limit of real time every pool goes to 0 (SYS_EMERGENCY_TIME); not without timers.
 * - «Перша гра» (К6, D45, D133): no turn timer, bots take 2 s per decision, the match clock counts real time.
 */
import { createRulesetConfig, project, reduce } from '@rollisle/engine';
import type {
  Action,
  CellIndex,
  GlobalCardId,
  GroupId,
  MatchState,
  RoleId,
  RoomSettings,
  SeatId,
  SystemAction,
} from '@rollisle/engine';
import { groupCells, GROUP_IDS } from '../board.ts';
import { isLegal, legalOptions, pendingDecisions, toAction, type Pending } from '../legal.ts';
import type { Bot, BotInput, ClientIntent, Rng, Table } from '../types.ts';
import { botMoment, globalMoment, rollMoment } from '../moment.ts';
import { drawChance } from './chance.ts';
import { shuffle } from './rng.ts';

export const ROLE_IDS: readonly RoleId[] = [
  'builder',
  'negotiator',
  'auctioneer',
  'logist',
  'financier',
  'traveler',
];

const GLOBALS: readonly GlobalCardId[] = ['G1', 'G2', 'G3', 'G4', 'G5', 'G6'];

/** D236 animation durations, seconds. */
export const ANIM = { roll: 4, card: 3, endTurn: 1, camera: 1 } as const;
/** К8, D45: decision time the match clock takes from one turn. */
export const DECISION_CAP_SEC = 12;

/** Debt timer of the normal tempo (spec §10). */
const DEBT_TIMER_SEC = 45;

/** Room settings defaults (engine-draft §2). */
export function defaultSettings(matchLimitMin: number): RoomSettings {
  return {
    turnTimerSec: 30,
    reserveSec: 60,
    matchLimitMin,
    auctionSec: 10,
    rolePickSec: 10,
    tradeTtlSec: 30,
    tradeCooldownSec: 20,
    debtTimerSec: DEBT_TIMER_SEC,
    matchClockStepCapSec: DECISION_CAP_SEC,
    firstAuctionSec: 10,
  };
}

/**
 * `firstGame` = spec D45 (no turn timer, the clock counts real time). `firstGameRoom` = the room's «Перша гра»
 * preset (#95, #98): «Без таймерів» timing (D224), so the clock takes at most 12 s of decision time per turn like
 * every other tempo; bots take 2 s per decision in both.
 */
export type Tempo = 'normal' | 'calm' | 'training' | 'noTimers' | 'firstGame' | 'firstGameRoom';
export const TEMPOS: readonly Tempo[] = [
  'normal',
  'calm',
  'training',
  'noTimers',
  'firstGame',
  'firstGameRoom',
];

export interface MatchSetup {
  readonly players: number;
  readonly limitMin: number;
  /** One bot per seat, in seat order. */
  readonly bots: readonly Bot[];
  readonly table?: Table;
  /** Forced role per seat (offered first and picked); null = the bot picks from two random offers. */
  readonly roles?: readonly (RoleId | null)[];
  /** Seconds a bot takes per decision. Default 8 (reference simulations), 2 in both «Перша гра» tempos (D133). */
  readonly decisionSec?: number;
  /** Per-seat override of `decisionSec` (a slow human, a fast bot). */
  readonly thinkSec?: readonly number[];
  readonly tempo?: Tempo;
  readonly maxSteps?: number;
  /**
   * Share of the decision time per timed decision (reference room.py `time2`: people roll in 0.4 of it, read a card
   * in 0.75, decide a purchase in full). Default 1 for every kind.
   */
  readonly decisionScale?: Readonly<Partial<Record<TimedKind, number>>>;
  /** Animation table for the clock, seconds; default D236 (`ANIM`). Calibration compares other tables (D4-M6). */
  readonly anim?: AnimTable;
  /** A prepared table (spec §25 З950): applied once, after the role pick, before the first move. */
  readonly lay?: (state: MatchState) => MatchState;
  /** Stops the run early (a challenge is decided); the state is returned as it stands. */
  readonly stop?: (state: MatchState) => boolean;
}

export interface AnimTable {
  readonly roll: number;
  readonly card: number;
  readonly endTurn: number;
  readonly camera: number;
}

export interface SeatTime {
  readonly turns: number;
  /** Turns ended by the room's defaults because «Запас» ran out (D219). */
  readonly defaultTurns: number;
  /** Timeouts before the first roll (D54, D114). */
  readonly timeoutTurns: number;
  /** «Запас» left at the end, seconds (Infinity without timers). */
  readonly zapasLeftSec: number;
}

export interface MatchRun {
  readonly journal: readonly Action[];
  readonly state: MatchState;
  /** Intents a bot returned that the engine would reject; the room replaced them with the safe default. */
  readonly botErrors: readonly string[];
  /** Actions the engine rejected (must stay empty: the room only sends legal actions). */
  readonly rejections: readonly string[];
  /** Match clock at the end, seconds. */
  readonly clockSec: number;
  /** Real time at the end, seconds (decisions in full, no cap). */
  readonly realSec: number;
  readonly seats: readonly SeatTime[];
  /** Round in which the time limit arrived, or null. */
  readonly limitRound: number | null;
}

type SystemPayload = SystemAction extends infer A
  ? A extends SystemAction
    ? Omit<A, 'seq' | 'by'>
    : never
  : never;

/** Calls per decision in a row before the room stops a bot that keeps managing instead of moving on. */
const MAX_REPEAT = 40;

export type TimedKind = 'roll' | 'buy' | 'card';

export function runMatch(setup: MatchSetup, rng: Rng): MatchRun {
  const n = setup.players;
  if (setup.bots.length !== n) throw new Error(`need ${n} bots, got ${setup.bots.length}`);
  const config = createRulesetConfig(setup.limitMin, n);
  const table: Table = setup.table ?? { humans: [], newcomers: [] };
  const tempo: Tempo = setup.tempo ?? 'normal';
  const firstGame = tempo === 'firstGame';
  const untimed = tempo === 'noTimers' || firstGame || tempo === 'firstGameRoom';
  const think = (i: number): number =>
    setup.thinkSec?.[i] ?? setup.decisionSec ?? (firstGame || tempo === 'firstGameRoom' ? 2 : 8);
  /**
   * Debt timer of the room (server deal.ts, timers.ts): 45 s, ×2 in calm, at least 60 s in training, none without
   * timers. The sim still plays the decisions after it; only their time is bounded.
   */
  const debtTimerSec = untimed
    ? null
    : tempo === 'calm'
      ? 2 * DEBT_TIMER_SEC
      : tempo === 'training'
        ? Math.max(DEBT_TIMER_SEC, 60)
        : DEBT_TIMER_SEC;
  /** D45: decision time the clock takes from one turn or debt; «Перша гра» counts real time. */
  const capped = (sec: number): number => (firstGame ? sec : Math.min(sec, DECISION_CAP_SEC));
  /** D219, D178: turn budget once «Запас» is 0. */
  const graceSec = tempo === 'calm' || tempo === 'training' ? 24 : DECISION_CAP_SEC;
  const anim: AnimTable = setup.anim ?? ANIM;
  const limitSec = setup.limitMin * 60;
  const journal: Action[] = [];
  const botErrors: string[] = [];
  const rejections: string[] = [];
  let state = null as MatchState | null;

  // ---- time ----
  const bankSec = (limitSec / (2 * n)) * (tempo === 'calm' || tempo === 'training' ? 2 : 1);
  const zapas: number[] = Array.from({ length: n }, () =>
    untimed ? Infinity : defaultSettings(setup.limitMin).reserveSec + bankSec,
  );
  const turns = Array.from({ length: n }, () => 0);
  const defaultTurns = Array.from({ length: n }, () => 0);
  const timeoutTurns = Array.from({ length: n }, () => 0);
  let clock = 0;
  let real = 0;
  let turnDecision = 0;
  let turnDefault = false;
  /** D219, D253: seconds left of the turn budget after «Запас» ran out; null while «Запас» lasts. */
  let grace: number | null = null;
  let turnId: number | null = null;
  let turnSeat = 0;
  let timedKey = '';
  let auctionCost = 0;
  let debtCost = 0;
  let emergency = untimed;
  let limitRound: number | null = null;
  let repeat = 0;
  let lastKey = '';

  const apply = (a: Action): boolean => {
    const r = reduce(state as MatchState, a);
    if (!r.ok) {
      rejections.push(`${a.type} by ${String(a.by)}: ${r.error}`);
      return false;
    }
    state = r.state;
    journal.push(a);
    return true;
  };
  /** The room only sends legal system actions: a rejected one is a harness bug, not a statistic. */
  const sys = (a: SystemPayload): void => {
    const s: MatchState | null = state;
    if (!apply({ ...a, seq: (s?.seq ?? 0) + 1, by: 'system' } as SystemAction))
      throw new Error(`room action rejected: ${rejections[rejections.length - 1] ?? a.type}`);
  };

  /**
   * D221, D219, D253: can the seat take this decision itself? The first 12 s of a turn are free, then «Запас»;
   * once it is 0 the rest of the turn has `graceSec` from that moment.
   */
  const decide = (i: SeatId, kind: TimedKind): boolean => {
    if (turnDefault) return false;
    const want = think(i) * (setup.decisionScale?.[kind] ?? 1);
    let free = Math.max(0, DECISION_CAP_SEC - turnDecision);
    if (grace === null) {
      const pool = free + (zapas[i] as number);
      if (want <= pool) {
        zapas[i] = (zapas[i] as number) - Math.max(0, want - free);
        turnDecision += want;
        return true;
      }
      // «Запас» runs out during this decision: the turn budget starts now (D253).
      zapas[i] = 0;
      free = pool;
      grace = graceSec;
    }
    if (want <= free + grace) {
      grace -= Math.max(0, want - free);
      turnDecision += want;
      return true;
    }
    turnDecision += free + grace;
    grace = 0;
    turnDefault = true;
    defaultTurns[i] = (defaultTurns[i] as number) + 1;
    return false;
  };

  // ---- start (SYS_START, SYS_ROLE_OFFERS) ----
  rng.at?.('start');
  let startObjects: Partial<Record<SeatId, CellIndex>> | undefined;
  if (n === 5) {
    // К4, D53: one property per seat from 5 different groups.
    const groups = shuffle(rng, GROUP_IDS).slice(0, 5) as GroupId[];
    startObjects = {};
    groups.forEach((g, i) => {
      const cells = groupCells(config, g);
      (startObjects as Record<number, CellIndex>)[i] = cells[rng.int(cells.length)] as CellIndex;
    });
  }
  sys({
    type: 'SYS_START',
    config,
    settings: defaultSettings(setup.limitMin),
    seatOrder: setup.bots.map((b, i) => `bot-${b.level}-${i}`),
    deckOrder: shuffle(
      rng,
      config.deck.map((c) => c.id),
    ),
    globalMiniOrder: shuffle(rng, GLOBALS),
    ...(startObjects === undefined ? {} : { startObjects }),
  });
  const offers: Partial<Record<SeatId, readonly [RoleId, RoleId]>> = {};
  for (let i = 0; i < n; i++) {
    const forced = setup.roles?.[i] ?? null;
    const pool = shuffle(
      rng,
      ROLE_IDS.filter((r) => r !== forced),
    );
    offers[i as SeatId] =
      forced === null ? [pool[0] as RoleId, pool[1] as RoleId] : [forced, pool[0] as RoleId];
  }
  sys({ type: 'SYS_ROLE_OFFERS', offers });

  const chance = (): ReturnType<typeof drawChance> => {
    rng.at?.(rollMoment(state as MatchState));
    return drawChance(rng, config);
  };

  const ask = (p: Pending): ClientIntent => {
    const s = state as MatchState;
    rng.at?.(botMoment(s, p.seat));
    const forced = setup.roles?.[p.seat] ?? null;
    if (p.decision.kind === 'rolePick' && forced !== null)
      return { type: 'PICK_ROLE', role: forced };
    const bot = setup.bots[p.seat] as Bot;
    const legal = legalOptions(s, p.seat, p.decision);
    if (legal.length === 0)
      throw new Error(`no legal option: seat ${p.seat} ${JSON.stringify(p.decision)}`);
    const input: BotInput = {
      view: project(s, { kind: 'seat', seat: p.seat }),
      config,
      seat: p.seat,
      decision: p.decision,
      legal,
      isLegal: (i) => isLegal(s, p.seat, i),
      table,
      rng,
    };
    const key = `${s.turn?.turnId ?? -1}:${p.seat}:${JSON.stringify(p.decision)}`;
    repeat = key === lastKey ? repeat + 1 : 0;
    lastKey = key;
    let intent = bot.decide(input);
    if (repeat >= MAX_REPEAT) {
      botErrors.push(`seat ${p.seat} repeated ${p.decision.kind} ${repeat} times`);
      intent = legal[0] as ClientIntent;
    } else if (!isLegal(s, p.seat, intent)) {
      botErrors.push(`seat ${p.seat} ${p.decision.kind}: illegal ${JSON.stringify(intent)}`);
      intent = legal[0] as ClientIntent;
    }
    return intent;
  };

  const closeTurn = (): void => {
    if (turnId === null) return;
    turns[turnSeat] = (turns[turnSeat] as number) + 1;
    clock += capped(turnDecision) + anim.endTurn + anim.camera;
    real += turnDecision + anim.endTurn + anim.camera;
    turnDecision = 0;
    turnDefault = false;
    grace = null;
  };

  /** Time of an auction or a debt that just ended, by a seat's answer or closed by the room. */
  const settle = (before: MatchState, after: MatchState): void => {
    const au = before.interrupts[before.interrupts.length - 1];
    const next = after.interrupts[after.interrupts.length - 1];
    const same = after.interrupts.length === before.interrupts.length;
    if (au?.kind === 'auction') {
      const sameAuction = same && next?.kind === 'auction' && next.cell === au.cell;
      if (!sameAuction && after.interrupts.length <= before.interrupts.length) {
        const cost = Math.min(20, Math.max(6, auctionCost));
        // D237: auctions of surrender and bankruptcy lots are outside the clock.
        if (au.reason !== 'liquidation') clock += cost;
        real += cost;
        auctionCost = 0;
      }
    }
    if (au?.kind === 'debt') {
      const sameDebt = same && next?.kind === 'debt' && next.debtor === au.debtor;
      if (!sameDebt) {
        // Code audit r1 L3: time in a debt phase is bounded by its timer (spec §10), as the server sets it.
        const spent = debtTimerSec === null ? debtCost : Math.min(debtCost, debtTimerSec);
        clock += capped(spent);
        real += spent;
        debtCost = 0;
      }
    }
  };

  /** The timed decision a turn-seat decision point stands for (reference room: roll, buy, card). */
  const timedKind = (s: MatchState, p: Pending): TimedKind | null => {
    const t = s.turn;
    if (t === null || p.seat !== t.seat) return null;
    if (p.decision.kind === 'cardChoice') return 'card';
    if (p.decision.kind !== 'turn') return null;
    if (p.decision.phase === 'awaitBuy') return 'buy';
    if (p.decision.phase === 'preRoll' || t.pendingExtraRoll) return 'roll';
    return null;
  };

  /** SYS_TIMEOUT of a turn step: the room rolls for the seat (D54, D114). */
  const timeoutStep = (
    s: MatchState,
    t: NonNullable<MatchState['turn']>,
    c: ReturnType<typeof drawChance>,
  ): void => {
    const jailed = s.seats[t.seat]?.jail !== null;
    const scope = jailed && t.phase === 'preRoll' ? 'jailDecision' : 'turnStep';
    if (t.phase === 'preRoll' || t.pendingExtraRoll) {
      if (t.rollsThisTurn === 0 && t.phase === 'preRoll') {
        timeoutTurns[t.seat] = (timeoutTurns[t.seat] as number) + 1;
      }
      clock += anim.roll;
      real += anim.roll;
    }
    sys({ type: 'SYS_TIMEOUT', scope, turnId: t.turnId, dice: c.dice, spare: c.spare });
  };

  /** Room default for a decision the seat did not take in time (SYS_TIMEOUT, D113, D219, D249). */
  const timeout = (s: MatchState, p: Pending): void => {
    const t = s.turn as NonNullable<MatchState['turn']>;
    const c = chance();
    if (p.decision.kind === 'cardChoice') {
      sys({ type: 'SYS_TIMEOUT', scope: 'cardChoice', turnId: t.turnId });
    } else if (p.decision.kind === 'turn' && p.decision.phase === 'awaitBuy') {
      sys({ type: 'SYS_TIMEOUT', scope: 'awaitBuy', turnId: t.turnId });
    } else {
      timeoutStep(s, t, c);
    }
    const after = state as MatchState;
    if (after.deck.drawPile.length !== s.deck.drawPile.length) {
      clock += anim.card;
      real += anim.card;
    }
    settle(s, after);
  };

  const maxSteps = setup.maxSteps ?? 200_000;
  for (let step = 0; ; step++) {
    if (step >= maxSteps) throw new Error(`match did not finish in ${maxSteps} steps`);
    const s = state as MatchState;
    if (s.status === 'finished' || setup.stop?.(s) === true) break;
    if (s.status === 'rolePick') {
      const pending = pendingDecisions(s);
      const p = pending[0];
      if (p !== undefined) {
        apply(toAction(ask(p), p.seat, s.seq + 1, chance()));
        continue;
      }
      sys({ type: 'SYS_ROLE_RESOLVE', randomPicks: {}, freeOrder: shuffle(rng, ROLE_IDS) });
      if (setup.lay !== undefined) state = setup.lay(state as MatchState);
      continue;
    }
    if (s.roundStart) {
      rng.at?.(globalMoment(s));
      sys({ type: 'SYS_GLOBAL_DRAW', order: shuffle(rng, GLOBALS) });
      clock += anim.card;
      real += anim.card;
      continue;
    }
    // К8, D45: the clock ends the match; the room never sends the limit during the reveal (D261).
    if (!s.lastRound && clock + capped(turnDecision) >= limitSec) {
      sys({ type: 'SYS_TIME_LIMIT_REACHED' });
      limitRound = s.round;
      continue;
    }
    if (!emergency && real >= 2.5 * limitSec) {
      emergency = true;
      zapas.fill(0);
      sys({ type: 'SYS_EMERGENCY_TIME' });
      continue;
    }
    const t = s.turn;
    if (t !== null && t.turnId !== turnId) {
      closeTurn();
      turnId = t.turnId;
      turnSeat = t.seat;
      // D219: a turn that starts with «Запас» = 0 has the whole budget, the free 12 s included.
      if (zapas[t.seat] === 0) grace = Math.max(0, graceSec - DECISION_CAP_SEC);
    }
    const pending = pendingDecisions(s);
    const top = s.interrupts[s.interrupts.length - 1];
    if (pending.length === 0) {
      if (top?.kind === 'auction') {
        sys({ type: 'SYS_AUCTION_CLOSE' });
        settle(s, state as MatchState);
        continue;
      }
      if (top?.kind === 'debt') {
        sys({ type: 'SYS_TIMEOUT', scope: 'debt', turnId: t?.turnId ?? -1 });
        settle(s, state as MatchState);
        continue;
      }
      throw new Error(`stuck at seq ${s.seq}: nobody to act`);
    }
    // Trade replies first; several bidders in an auction answer in random order.
    const auctionSeats = pending.filter((x) => x.decision.kind === 'auction');
    const p =
      pending[0]?.decision.kind === 'tradeReply' || auctionSeats.length === 0
        ? (pending[0] as Pending)
        : (auctionSeats[rng.int(auctionSeats.length)] as Pending);

    // ---- «Запас»: a timed decision is charged once; without time the room plays the default ----
    if (
      t !== null &&
      p.seat === t.seat &&
      p.decision.kind !== 'tradeReply' &&
      p.decision.kind !== 'auction' &&
      p.decision.kind !== 'debt'
    ) {
      if (turnDefault) {
        timeout(s, p);
        continue;
      }
      const kind = timedKind(s, p);
      // A card choice is charged per card: the draw pile shrinks with every drawn card.
      const key = `${t.turnId}:${t.rollsThisTurn}:${t.phase}:${p.decision.kind}:${s.deck.drawPile.length}`;
      if (kind !== null && key !== timedKey) {
        timedKey = key;
        if (!decide(p.seat, kind)) {
          timeout(s, p);
          continue;
        }
      }
    }

    const intent = ask(p);
    const before = s;
    const ok = apply(toAction(intent, p.seat, s.seq + 1, chance()));
    if (!ok) continue;
    if (p.decision.kind === 'auction') {
      if (auctionCost === 0) auctionCost = 6;
      auctionCost += intent.type === 'BID' ? 2 : 1;
    } else if (p.decision.kind === 'debt') {
      debtCost += think(p.seat);
    }
    if (intent.type === 'ROLL') {
      clock += anim.roll;
      real += anim.roll;
    }
    const after = state as MatchState;
    if (after.deck.drawPile.length !== before.deck.drawPile.length) {
      clock += anim.card;
      real += anim.card;
    }
    settle(before, after);
  }
  closeTurn();
  return {
    journal,
    state: state as MatchState,
    botErrors,
    rejections,
    clockSec: clock,
    realSec: real,
    seats: turns.map((k, i) => ({
      turns: k,
      defaultTurns: defaultTurns[i] as number,
      timeoutTurns: timeoutTurns[i] as number,
      zapasLeftSec: zapas[i] as number,
    })),
    limitRound,
  };
}

/**
 * Re-runs a recorded journal on the engine alone, without a seed or bots (spec §16: replaying the journal
 * reproduces the match). Throws on the first rejected action.
 */
export function replayJournal(journal: readonly Action[]): MatchState {
  let s = null as MatchState | null;
  for (const a of journal) {
    const r = reduce(s as MatchState, a);
    if (!r.ok) throw new Error(`replay: seq ${a.seq} ${a.type} rejected: ${r.error}`);
    s = r.state;
  }
  if (s === null) throw new Error('replay: empty journal');
  return s;
}
