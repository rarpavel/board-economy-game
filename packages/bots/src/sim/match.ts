/**
 * Runs one bot match on the TS engine the way a room would: system actions with room randomness, then each
 * pending seat's bot answers with an intent that becomes a journaled action (spec §16, D108, D259). The match
 * clock follows D45 and D236: per turn at most 12 s of decision time plus animations (roll 4 s, card 3 s, end of
 * turn 1 s, camera 1 s); auctions count 6 s + 2 s per bid + 1 s per pass, at most 20 s (reference room model).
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
    debtTimerSec: 45,
    matchClockStepCapSec: DECISION_CAP_SEC,
    firstAuctionSec: 10,
  };
}

export interface MatchSetup {
  readonly players: number;
  readonly limitMin: number;
  /** One bot per seat, in seat order. */
  readonly bots: readonly Bot[];
  readonly table?: Table;
  /** Forced role per seat (offered first and picked); null = the bot picks from two random offers. */
  readonly roles?: readonly (RoleId | null)[];
  /** Seconds a bot takes per decision, for the match clock. Default 8 (reference simulations). */
  readonly decisionSec?: number;
  readonly maxSteps?: number;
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
}

type SystemPayload = SystemAction extends infer A
  ? A extends SystemAction
    ? Omit<A, 'seq' | 'by'>
    : never
  : never;

/** Calls per decision in a row before the room stops a bot that keeps managing instead of moving on. */
const MAX_REPEAT = 40;

export function runMatch(setup: MatchSetup, rng: Rng): MatchRun {
  const n = setup.players;
  if (setup.bots.length !== n) throw new Error(`need ${n} bots, got ${setup.bots.length}`);
  const config = createRulesetConfig(setup.limitMin, n);
  const table: Table = setup.table ?? { humans: [], newcomers: [] };
  const decisionSec = setup.decisionSec ?? 8;
  const journal: Action[] = [];
  const botErrors: string[] = [];
  const rejections: string[] = [];
  let state = null as MatchState | null;
  let clock = 0;
  let turnDecision = 0;
  let turnId: number | null = null;
  let auctionCost = 0;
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
  const sys = (a: SystemPayload): void => {
    const s: MatchState | null = state;
    apply({ ...a, seq: (s?.seq ?? 0) + 1, by: 'system' } as SystemAction);
  };

  // ---- start (SYS_START, SYS_ROLE_OFFERS) ----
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

  const ask = (p: Pending): ClientIntent => {
    const s = state as MatchState;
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
    clock += Math.min(turnDecision, DECISION_CAP_SEC) + ANIM.endTurn + ANIM.camera;
    turnDecision = 0;
  };

  const maxSteps = setup.maxSteps ?? 200_000;
  for (let step = 0; ; step++) {
    if (step >= maxSteps) throw new Error(`match did not finish in ${maxSteps} steps`);
    const s = state as MatchState;
    if (s.status === 'finished') break;
    if (s.status === 'rolePick') {
      const pending = pendingDecisions(s);
      const p = pending[0];
      if (p !== undefined) {
        apply(toAction(ask(p), p.seat, s.seq + 1, drawChance(rng, config)));
        continue;
      }
      sys({ type: 'SYS_ROLE_RESOLVE', randomPicks: {}, freeOrder: shuffle(rng, ROLE_IDS) });
      continue;
    }
    if (s.roundStart) {
      sys({ type: 'SYS_GLOBAL_DRAW', order: shuffle(rng, GLOBALS) });
      clock += ANIM.card;
      continue;
    }
    // К8, D45: the clock ends the match; the room never sends the limit during the reveal (D261).
    if (!s.lastRound && clock + Math.min(turnDecision, DECISION_CAP_SEC) >= setup.limitMin * 60) {
      sys({ type: 'SYS_TIME_LIMIT_REACHED' });
      continue;
    }
    const t = s.turn;
    if (t !== null && t.turnId !== turnId) {
      closeTurn();
      turnId = t.turnId;
    }
    const pending = pendingDecisions(s);
    const top = s.interrupts[s.interrupts.length - 1];
    if (pending.length === 0) {
      if (top?.kind === 'auction') {
        sys({ type: 'SYS_AUCTION_CLOSE' });
        continue;
      }
      if (top?.kind === 'debt') {
        sys({ type: 'SYS_TIMEOUT', scope: 'debt', turnId: t?.turnId ?? -1 });
        continue;
      }
      throw new Error(`stuck at seq ${s.seq}: nobody to act`);
    }
    // Trade replies first; several bidders in an auction answer in random order.
    const auctionSeats = pending.filter((p) => p.decision.kind === 'auction');
    const p =
      pending[0]?.decision.kind === 'tradeReply' || auctionSeats.length === 0
        ? (pending[0] as Pending)
        : (auctionSeats[rng.int(auctionSeats.length)] as Pending);
    const intent = ask(p);
    const before = s;
    const ok = apply(toAction(intent, p.seat, s.seq + 1, drawChance(rng, config)));
    if (!ok) continue;
    // ---- match clock ----
    if (p.decision.kind === 'auction') {
      if (auctionCost === 0) auctionCost = 6;
      auctionCost += intent.type === 'BID' ? 2 : 1;
    } else if (
      p.decision.kind === 'turn' ||
      p.decision.kind === 'debt' ||
      p.decision.kind === 'cardChoice'
    ) {
      turnDecision += decisionSec;
    }
    if (intent.type === 'ROLL') clock += ANIM.roll;
    const after = state as MatchState;
    if (after.deck.drawPile.length !== before.deck.drawPile.length) clock += ANIM.card;
    const au = before.interrupts[before.interrupts.length - 1];
    const next = after.interrupts[after.interrupts.length - 1];
    const sameAuction =
      next?.kind === 'auction' &&
      au?.kind === 'auction' &&
      next.cell === au.cell &&
      after.interrupts.length === before.interrupts.length;
    if (
      au?.kind === 'auction' &&
      !sameAuction &&
      after.interrupts.length <= before.interrupts.length
    ) {
      // D237: auctions of surrender and bankruptcy lots are outside the clock.
      if (au.reason !== 'liquidation') clock += Math.min(20, auctionCost);
      auctionCost = 0;
    }
  }
  closeTurn();
  return { journal, state: state as MatchState, botErrors, rejections, clockSec: clock };
}
