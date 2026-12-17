/**
 * Bots in the room (spec v9 §12; D120, D133; issue #43). Bot seats answer what the room waits for from them with a
 * human-like delay: a bot notices a decision when the match reaches it and acts `delayMs` later (2 s per action,
 * the «Перша гра» tempo of D133). The intent goes through the same pipeline as a human's (`Match.submit`: dedup,
 * the room's dice and spare randomness, the engine); nothing about it is decided outside the engine.
 *
 * Pure model with an injected `now` (ms), like RoomTimers: the room calls `sync` after every change and `due` when
 * a bot's moment comes.
 */
import {
  createEasyBot,
  createIntermediateBot,
  createMediumBot,
  isLegal,
  legalOptions,
  pendingDecisions,
  type Bot,
  type BotLevel,
  type ClientIntent,
  type Rng,
  type Table,
} from '@rollisle/bots';
import { project, type MatchState, type SeatId } from '@rollisle/engine';

/** D133: bots act 2 s after the decision reaches them. */
export const BOT_DELAY_MS = 2000;
/** The same answer to one decision of one turn this many times means a bot loop: it takes the safe default. */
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

/** Bot seats are the ones the lobby dealt to `bot-<i>` refs. */
export function botSeats(state: MatchState): SeatId[] {
  return state.seats.filter((s) => s.playerRef.startsWith('bot-')).map((s) => s.seat);
}

export interface BotMove {
  readonly seat: SeatId;
  readonly intent: ClientIntent;
}

export class RoomBots {
  private readonly table: Table;
  /** When each waiting bot decision becomes due, by decision key. */
  private readyAt = new Map<string, number>();
  private lastKey = '';
  private repeat = 0;

  constructor(
    private readonly bots: ReadonlyMap<SeatId, Bot>,
    humans: readonly SeatId[],
    private readonly delayMs: number,
  ) {
    // No accounts yet, so nobody is known as a newcomer (К6 needs the match history).
    this.table = { humans, newcomers: [] };
  }

  /** A decision restarts its delay when the match changes, like a person reacting to the new state. */
  private waiting(state: MatchState): { key: string; seat: SeatId; i: number }[] {
    const out: { key: string; seat: SeatId; i: number }[] = [];
    pendingDecisions(state).forEach((p, i) => {
      if (this.bots.has(p.seat))
        out.push({ key: `${state.seq}:${p.seat}:${JSON.stringify(p.decision)}`, seat: p.seat, i });
    });
    return out;
  }

  /** Notes the bot decisions the match waits for now; forgets the ones it no longer waits for. */
  sync(state: MatchState, now: number): void {
    const next = new Map<string, number>();
    for (const w of this.waiting(state))
      next.set(w.key, this.readyAt.get(w.key) ?? now + this.delayMs);
    this.readyAt = next;
  }

  /** The earliest moment a bot acts, or null when no bot is waited for. */
  nextWake(): number | null {
    let at: number | null = null;
    for (const t of this.readyAt.values()) at = at === null ? t : Math.min(at, t);
    return at;
  }

  /** The move of the first bot whose moment has come, in the order the room asks seats; null if none is due. */
  due(state: MatchState, now: number, rng: Rng): BotMove | null {
    const pending = pendingDecisions(state);
    for (const w of this.waiting(state)) {
      const at = this.readyAt.get(w.key);
      if (at === undefined || at > now) continue;
      const p = pending[w.i];
      const bot = this.bots.get(w.seat);
      if (p === undefined || bot === undefined) continue;
      const legal = legalOptions(state, p.seat, p.decision);
      const safe = legal[0];
      if (safe === undefined) continue;
      const loopKey = `${state.turn?.turnId ?? -1}:${p.seat}:${JSON.stringify(p.decision)}`;
      this.repeat = loopKey === this.lastKey ? this.repeat + 1 : 0;
      this.lastKey = loopKey;
      if (this.repeat >= BOT_MAX_REPEAT) return { seat: p.seat, intent: safe };
      let intent: ClientIntent;
      try {
        intent = bot.decide({
          view: project(state, { kind: 'seat', seat: p.seat }),
          config: state.config,
          seat: p.seat,
          decision: p.decision,
          legal,
          isLegal: (x) => isLegal(state, p.seat, x),
          table: this.table,
          rng,
        });
      } catch (e) {
        console.error(`bot of seat ${p.seat} failed`, e);
        return { seat: p.seat, intent: safe };
      }
      if (!isLegal(state, p.seat, intent)) {
        console.error(`bot of seat ${p.seat}: illegal ${JSON.stringify(intent)}`);
        return { seat: p.seat, intent: safe };
      }
      return { seat: p.seat, intent };
    }
    return null;
  }
}
