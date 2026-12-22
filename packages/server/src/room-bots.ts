/**
 * Bots in the room (spec v9 §12; D120, D133; issue #43). Bot seats answer what the room waits for from them with a
 * human-like delay: a bot notices a decision when the match reaches it and acts `delayMs` later (2 s per action,
 * D133). A routine move of its own turn, the roll or the end of the turn, comes `routineDelayMs` after it instead
 * (0.7 s, D133 ✎ 20.12); anything else the bot does in those phases (build, mortgage, offer a trade, leave jail by
 * paying) still waits the full delay. The intent goes through the same pipeline as a human's (`Match.submit`: dedup,
 * the room's dice and spare randomness, the engine); nothing about it is decided outside the engine.
 *
 * Pure model with an injected `now` (ms), like RoomTimers: the room calls `sync` after every change and `due` when
 * a bot's moment comes.
 */
import {
  createEasyBot,
  createSubstituteBot,
  createIntermediateBot,
  createMediumBot,
  isLegal,
  legalOptions,
  pendingDecisions,
  type Bot,
  type BotInput,
  type SubstituteMove,
  type BotLevel,
  type ClientIntent,
  type Rng,
  type Decision,
  type Table,
} from '@rollisle/bots';
import { project, type MatchState, type SeatId } from '@rollisle/engine';
import type { Participant } from './lobby.ts';

/** D133: bots act 2 s after the decision reaches them. */
export const BOT_DELAY_MS = 2000;
/** D133 ✎ 20.12: a bot's roll or end of turn comes 0.7 s after the decision reaches it. */
export const BOT_ROUTINE_DELAY_MS = 700;
/** One decision of one turn answered this many times in a row means a bot loop: it takes the safe default. */
export const BOT_MAX_REPEAT = 40;

const LEVEL_ORDER: readonly BotLevel[] = ['easy', 'intermediate', 'medium'];

/**
 * D120: with several humans, bots play at the weakest human's ladder level. A human without a ladder level (no
 * accounts or ladder yet) counts as easy, so the default is easy.
 */
export function roomBotLevel(humanLevels: readonly (BotLevel | null)[]): BotLevel {
  let weakest = LEVEL_ORDER.length - 1;
  if (humanLevels.length === 0) return 'easy';
  for (const l of humanLevels) weakest = Math.min(weakest, l === null ? 0 : LEVEL_ORDER.indexOf(l));
  return LEVEL_ORDER[weakest] ?? 'easy';
}

export function createBot(level: BotLevel): Bot {
  if (level === 'medium') return createMediumBot();
  if (level === 'intermediate') return createIntermediateBot();
  return createEasyBot();
}

/** Engine seat i = participants[i]: the seats the lobby filled with bots. */
export function botSeats(participants: readonly Participant[]): SeatId[] {
  const out: SeatId[] = [];
  participants.forEach((p, i) => {
    if (p.kind === 'bot') out.push(i as SeatId);
  });
  return out;
}

export interface BotMove {
  readonly seat: SeatId;
  readonly intent: ClientIntent;
}

/** A bot's intent, or (substitute only, #67) the room's own default for the seat's debt (`SYS_TIMEOUT{debt}`). */
export type RoomBotMove = BotMove | { readonly seat: SeatId; readonly debtDefault: true };

/** #67: who plays a human seat now. `null` = the player; otherwise the substitute, restricted or full. */
export type SubstituteOf = (seat: SeatId) => { readonly restricted: boolean } | null;

const SUBSTITUTE = createSubstituteBot({ restricted: false });
const RESTRICTED = createSubstituteBot({ restricted: true });

/** The seat's own turn before or after the roll: the decision a routine move answers. */
function routinePhase(d: Decision): boolean {
  return d.kind === 'turn' && (d.phase === 'preRoll' || d.phase === 'postRoll');
}

/** The routine moves of D133 ✎: roll, end the turn. */
function routineIntent(i: ClientIntent): boolean {
  return i.type === 'ROLL' || i.type === 'END_TURN';
}

interface Waiting {
  readonly key: string;
  readonly seat: SeatId;
  readonly decision: Decision;
}

export class RoomBots {
  private table: Table;
  private readonly bots: Map<SeatId, Bot>;
  private readonly delayMs: number;
  private readonly routineDelayMs: number;
  /** When each waiting bot decision becomes due, by decision key. */
  private readyAt = new Map<string, number>();
  /** When each waiting bot decision reached the bot (its delay counts from here), by decision key. */
  private since = new Map<string, number>();
  /** A non-routine move chosen in a routine phase, kept until the full delay has passed, by decision key. */
  private held = new Map<string, RoomBotMove>();
  /** Per bot seat: the same decision of one turn answered this many times in a row. */
  private readonly repeats = new Map<SeatId, { key: string; count: number }>();
  private readonly substituteOf: SubstituteOf;

  /**
   * `substituteOf`: human seats a substitute plays now (#67), through the same delay and pipeline as bots.
   * `routineDelayMs`: the delay of a roll or an end of turn (D133 ✎); the same as `delayMs` when left out.
   * `firstGame`: «Перша гра»; its one person is the newcomer the easy bots play for (D133, spec §25 З5).
   */
  constructor(
    bots: ReadonlyMap<SeatId, Bot>,
    humans: readonly SeatId[],
    delayMs: number,
    substituteOf: SubstituteOf = () => null,
    routineDelayMs: number = delayMs,
    firstGame = false,
  ) {
    this.bots = new Map(bots);
    this.delayMs = delayMs;
    this.routineDelayMs = Math.min(routineDelayMs, delayMs);
    this.substituteOf = substituteOf;
    // Elsewhere nobody is known as a newcomer to the bots (К6 needs the match history).
    this.table = firstGame ? { humans, newcomers: humans, firstGame } : { humans, newcomers: [] };
  }

  /**
   * #99 «Покликати друга»: the bot of `seat` stops playing; the seat is a human's from now on (the substitute rules of
   * #67 apply to it). A decision the bot was waiting to answer is forgotten at the next `sync`.
   */
  release(seat: SeatId): void {
    if (!this.bots.delete(seat)) return;
    this.repeats.delete(seat);
    // A friend at the table: the match is no newcomer's solo match any more, its bots play as usual (spec §25 З5).
    this.table = { humans: [...this.table.humans, seat], newcomers: [] };
  }

  /**
   * A seat's decision keeps its moment while other seats act; it starts again after the bot's own move (D133) or
   * when the seat is asked something else.
   */
  private waiting(state: MatchState): Waiting[] {
    const turn = state.turn?.turnId ?? -1;
    return pendingDecisions(state)
      .filter((p) => this.bots.has(p.seat) || this.substituteOf(p.seat) !== null)
      .map((p) => ({
        key: `${turn}:${p.seat}:${JSON.stringify(p.decision)}`,
        seat: p.seat,
        decision: p.decision,
      }));
  }

  /**
   * Notes the bot decisions the match waits for now and forgets the rest. A new one is due `delayMs` (a routine
   * phase: `routineDelayMs`) after `startAt`: the end of the server's animation window (D154), or now.
   */
  sync(state: MatchState, now: number, startAt = now): void {
    const ready = new Map<string, number>();
    const since = new Map<string, number>();
    const held = new Map<string, RoomBotMove>();
    for (const w of this.waiting(state)) {
      const from = this.since.get(w.key) ?? Math.max(now, startAt);
      since.set(w.key, from);
      const delay = routinePhase(w.decision) ? this.routineDelayMs : this.delayMs;
      ready.set(w.key, this.readyAt.get(w.key) ?? from + delay);
      const h = this.held.get(w.key);
      if (h !== undefined) held.set(w.key, h);
    }
    this.readyAt = ready;
    this.since = since;
    this.held = held;
  }

  /** The decision is answered: its next one waits its delay again. */
  private answered(key: string): void {
    this.readyAt.delete(key);
    this.since.delete(key);
    this.held.delete(key);
  }

  /**
   * D133 ✎: in a routine phase a roll or an end of turn goes now; any other move waits until the full delay since
   * the decision reached the bot. Returns the move to make now, or null when it is held.
   */
  private settle(key: string, decision: Decision, m: RoomBotMove, now: number): RoomBotMove | null {
    const at = (this.since.get(key) ?? now) + this.delayMs;
    if (routinePhase(decision) && 'intent' in m && !routineIntent(m.intent) && now < at) {
      this.held.set(key, m);
      this.readyAt.set(key, at);
      return null;
    }
    this.answered(key);
    return m;
  }

  /** The earliest moment a bot acts, or null when no bot is waited for. */
  nextWake(): number | null {
    let at: number | null = null;
    for (const t of this.readyAt.values()) at = at === null ? t : Math.min(at, t);
    return at;
  }

  /**
   * The move of a bot whose moment has come, or null. Several due at once (an auction) are served in a random
   * order, so no seat always bids first. The answered decision is forgotten, so its next one waits again.
   */
  due(state: MatchState, now: number, rng: Rng): BotMove | null {
    const m = this.next(state, now, rng);
    return m === null || 'debtDefault' in m ? null : m;
  }

  /** Like `due`, with the substitute's request for the room's debt default (#67). */
  next(state: MatchState, now: number, rng: Rng): RoomBotMove | null {
    const ready = this.waiting(state).filter((w) => (this.readyAt.get(w.key) ?? now + 1) <= now);
    while (ready.length > 0) {
      const i = ready.length === 1 ? 0 : rng.int(ready.length);
      const w = ready[i];
      if (w === undefined) return null;
      ready.splice(i, 1);
      const kept = this.held.get(w.key);
      this.held.delete(w.key);
      if (kept !== undefined && 'intent' in kept && isLegal(state, w.seat, kept.intent)) {
        this.answered(w.key);
        return kept;
      }
      const sub = this.bots.has(w.seat) ? null : this.substituteOf(w.seat);
      if (sub === null) {
        const m = this.botMove(state, w, rng);
        if (m === null) {
          this.answered(w.key);
          return null;
        }
        const out = this.settle(w.key, w.decision, m, now);
        if (out !== null) return out;
        continue;
      }
      // #67: the substitute may leave a decision alone (a trade reply runs out by TTL; a restricted debtor's timer
      // stands); it is asked again after its delay, when the mode may have changed.
      const legal = legalOptions(state, w.seat, w.decision);
      if (legal.length === 0) {
        this.answered(w.key);
        continue;
      }
      let m: SubstituteMove;
      try {
        m = (sub.restricted ? RESTRICTED : SUBSTITUTE).plan(this.input(state, w, legal, rng));
      } catch (e) {
        console.error(`substitute of seat ${w.seat} failed`, e);
        m = { kind: 'act', intent: legal[0] as ClientIntent };
      }
      if (m.kind === 'act') {
        let intent = m.intent;
        if (!isLegal(state, w.seat, intent)) {
          console.error(`substitute of seat ${w.seat}: illegal ${JSON.stringify(intent)}`);
          intent = legal[0] as ClientIntent;
        }
        const out = this.settle(w.key, w.decision, { seat: w.seat, intent }, now);
        if (out !== null) return out;
        continue;
      }
      if (m.kind === 'timeout') {
        this.answered(w.key);
        return { seat: w.seat, debtDefault: true };
      }
      this.since.set(w.key, now);
      this.readyAt.set(w.key, now + this.delayMs);
    }
    return null;
  }

  private input(state: MatchState, w: Waiting, legal: readonly ClientIntent[], rng: Rng): BotInput {
    return {
      view: project(state, { kind: 'seat', seat: w.seat }),
      config: state.config,
      seat: w.seat,
      decision: w.decision,
      legal,
      isLegal: (x) => isLegal(state, w.seat, x),
      table: this.table,
      rng,
    };
  }

  private botMove(state: MatchState, w: Waiting, rng: Rng): BotMove | null {
    const bot = this.bots.get(w.seat);
    const legal = legalOptions(state, w.seat, w.decision);
    const safe = legal[0];
    if (bot === undefined || safe === undefined) return null;
    const r = this.repeats.get(w.seat);
    const count = r?.key === w.key ? r.count + 1 : 0;
    this.repeats.set(w.seat, { key: w.key, count });
    let intent: ClientIntent;
    try {
      intent = bot.decide(this.input(state, w, legal, rng));
    } catch (e) {
      console.error(`bot of seat ${w.seat} failed`, e);
      return { seat: w.seat, intent: safe };
    }
    if (count >= BOT_MAX_REPEAT) return { seat: w.seat, intent: safe };
    if (!isLegal(state, w.seat, intent)) {
      console.error(`bot of seat ${w.seat}: illegal ${JSON.stringify(intent)}`);
      return { seat: w.seat, intent: safe };
    }
    return { seat: w.seat, intent };
  }
}
