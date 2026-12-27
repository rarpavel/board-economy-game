/**
 * Who plays a human seat (spec v9 §3 «Обрив зв'язку», «Бот-підміна»; D97, D157, D161, D177, D223, D263, Р6-К4;
 * issue #67, docs/specs/67-bot-substitution.md). Pure model with an injected `now` (ms), like RoomTimers: the room
 * reports sockets, player actions and states, and asks who controls a seat, in which mode, and when to wake.
 *
 * - A human seat is substituted after 30 s with no open socket (D161), or after two own turns in a row with no
 *   action of the player (D263). «Я тут» or any action returns it; a reconnect returns a seat taken for the drop.
 * - «Вийти» (D243, spec §25 З150): the substitute takes the seat at once, unrestricted, its budget spent.
 * - Disconnect budget: 90 s of disconnected time per seat per match, spent only while another active human is
 *   connected (D177). While it lasts the seat's «Запас» and debt timer stand and the substitute is restricted.
 * - The first 30 s after a restore (#64) spend no budget.
 * - No active human left → SYS_NO_HUMANS at once; every active human of a room that had ≥2 humans disconnected for
 *   2 min → SYS_NO_HUMANS (D157, D223). A solo match is #68's «Пауза в соло»: no budget, no drop substitute.
 */
import { metrics } from './metrics.ts';
import type { MatchState, SeatId } from '@rollisle/engine';

/** D161: a seat without a socket this long gets the substitute. */
export const SUBSTITUTE_AFTER_MS = 30_000;
/** D177, D223: disconnected time per seat per match with the restricted substitute and frozen timers. */
export const DISCONNECT_BUDGET_MS = 90_000;
/** D263: own turns in a row without a player action before the substitute takes over. */
export const IDLE_TURNS = 2;
/** D157, D223: all humans of a multi-human room disconnected this long → the match ends. */
export const ALL_GONE_MS = 2 * 60_000;
/** #64: after a restore people need time to rejoin; this long spends no budget. */
export const RESTORE_GRACE_MS = 30_000;

export type SubstituteReason = 'disconnect' | 'inactive';
export type SeatControl = 'human' | 'substitute' | 'bot';

/** Per human seat, kept in RoomSnapshot so a restore keeps budgets and counters. */
export interface SeatPresenceSnapshot {
  readonly seat: number;
  readonly budgetMs: number;
  readonly idleTurns: number;
  readonly turnsTotal: number;
  readonly turnsSubstituted: number;
  readonly substituted: SubstituteReason | null;
}

interface Seat {
  connected: boolean;
  /** When the socket went, while disconnected. */
  downSince: number | null;
  budgetMs: number;
  substituted: SubstituteReason | null;
  idleTurns: number;
  turnsTotal: number;
  turnsSubstituted: number;
}

interface TurnSeen {
  readonly turnId: number;
  readonly seat: SeatId;
  acted: boolean;
  substituted: boolean;
}

export class SeatPresence {
  private readonly seats = new Map<SeatId, Seat>();
  private multiHuman: boolean;
  private graceUntil: number;
  private last: number;
  /** З405: the room stands; see `hold`. */
  private held = false;
  private turn: TurnSeen | null = null;
  /** Statuses of the last observed state: only active seats count as humans in play. */
  private active = new Set<SeatId>();

  constructor(
    humans: readonly SeatId[],
    now: number,
    restored: readonly SeatPresenceSnapshot[] | null = null,
  ) {
    this.multiHuman = humans.length >= 2;
    this.last = now;
    // A restored match: every member is disconnected until it rejoins, and the first 30 s are free.
    this.graceUntil = restored === null ? now : now + RESTORE_GRACE_MS;
    for (const h of humans) {
      const r = restored?.find((x) => x.seat === h);
      this.seats.set(h, {
        connected: restored === null,
        downSince: restored === null ? null : now,
        budgetMs: r?.budgetMs ?? 0,
        // After a restore everyone is disconnected: a seat taken for a drop waits the 30 s again (spec 67 Risks).
        substituted: r?.substituted === 'inactive' ? 'inactive' : null,
        idleTurns: r?.idleTurns ?? 0,
        turnsTotal: r?.turnsTotal ?? 0,
        turnsSubstituted: r?.turnsSubstituted ?? 0,
      });
      this.active.add(h);
    }
  }

  /**
   * #99 «Покликати друга»: a friend took the bot of `seat`, connected, with a fresh budget. A solo match becomes a
   * room with people (budgets, the 30 s drop substitute and the 2 min all-gone end apply from now).
   */
  addHuman(seat: SeatId, now: number): void {
    if (this.seats.has(seat)) return;
    this.advance(now);
    this.seats.set(seat, {
      connected: true,
      downSince: null,
      budgetMs: 0,
      substituted: null,
      idleTurns: 0,
      turnsTotal: 0,
      turnsSubstituted: 0,
    });
    this.active.add(seat);
    this.multiHuman = this.seats.size >= 2;
  }

  /** Who decides for `seat` now. A seat that is not a human seat is a lobby bot. */
  control(seat: SeatId): SeatControl {
    const s = this.seats.get(seat);
    if (s === undefined) return 'bot';
    return s.substituted === null ? 'human' : 'substitute';
  }

  isHuman(seat: SeatId): boolean {
    return this.seats.has(seat);
  }

  connected(seat: SeatId): boolean {
    return this.seats.get(seat)?.connected ?? true;
  }

  /** The substitute plays restricted (and the seat's timers stand) while its disconnect budget lasts (D177). */
  restricted(seat: SeatId): boolean {
    return this.frozen(seat);
  }

  /** The seat's «Запас» and debt timer stand: disconnected, in a multi-human room, budget left. */
  frozen(seat: SeatId): boolean {
    const s = this.seats.get(seat);
    return s !== undefined && !s.connected && this.multiHuman && s.budgetMs < DISCONNECT_BUDGET_MS;
  }

  /** A socket of the seat opened or closed. A reconnect returns a seat taken for the drop (rule 4). */
  setConnected(seat: SeatId, connected: boolean, now: number): void {
    const s = this.seats.get(seat);
    if (s === undefined || s.connected === connected) return;
    this.advance(now);
    s.connected = connected;
    s.downSince = connected ? null : now;
    if (connected && s.substituted === 'disconnect') s.substituted = null;
  }

  /**
   * D243 «Вийти», scenario audit r2 group 2 H-2 (spec §25 З150): the person left on purpose and is not waited for.
   * The substitute plays the seat at once and unrestricted, and its timers run (the budget is spent), so the table does
   * not stand for 30 s as for a drop. Coming back (a new socket) returns the seat as after a drop.
   */
  leave(seat: SeatId, now: number): void {
    const s = this.seats.get(seat);
    if (s === undefined || !this.multiHuman || !this.active.has(seat)) return;
    this.advance(now);
    s.connected = false;
    s.downSince ??= now;
    s.budgetMs = DISCONNECT_BUDGET_MS;
    if (s.substituted === null) {
      s.substituted = 'disconnect';
      metrics.substitutions.inc('disconnect');
    }
  }

  /** «Я тут» or an accepted action of the player: the seat is the player's again at once (rule 4). */
  playerBack(seat: SeatId): void {
    const s = this.seats.get(seat);
    if (s === undefined) return;
    s.substituted = null;
    s.idleTurns = 0;
  }

  /**
   * An action the player made (not the substitute), with the state before it: it counts for the turn it was made
   * in when that turn is the player's own (D263).
   */
  playerActed(seat: SeatId, before: MatchState): void {
    this.playerBack(seat);
    const t = this.turn;
    if (t !== null && t.seat === seat && before.turn?.turnId === t.turnId) t.acted = true;
  }

  /**
   * Call after every applied step with the new state: a finished turn of a human seat updates its counters and its
   * idle count (D263). A turn is the player's own if they made at least one action in it, also when the server ended
   * it (D219); the auto-end after the roll (#66 rule 7) follows a roll, so it is never an idle turn.
   */
  observe(state: MatchState, now: number): void {
    this.advance(now);
    this.active = new Set(state.seats.filter((p) => p.status === 'active').map((p) => p.seat));
    const cur = state.status === 'playing' && state.turn !== null ? state.turn : null;
    const prev = this.turn;
    if (prev !== null && (cur === null || cur.turnId !== prev.turnId)) this.finishTurn(prev);
    if (cur !== null && (prev === null || prev.turnId !== cur.turnId)) {
      this.turn = {
        turnId: cur.turnId,
        seat: cur.seat,
        acted: false,
        substituted: this.control(cur.seat) === 'substitute',
      };
    } else if (cur === null) this.turn = null;
    if (this.turn !== null && this.control(this.turn.seat) === 'substitute')
      this.turn.substituted = true;
  }

  private finishTurn(t: TurnSeen): void {
    const s = this.seats.get(t.seat);
    if (s === undefined) return;
    s.turnsTotal += 1;
    if (t.substituted || s.substituted !== null) {
      s.turnsSubstituted += 1;
      return;
    }
    s.idleTurns = t.acted ? 0 : s.idleTurns + 1;
    if (s.idleTurns >= IDLE_TURNS) {
      s.substituted = 'inactive';
      metrics.substitutions.inc('inactive');
    }
  }

  /**
   * Time passed: budgets are spent, seats dropped for 30 s get the substitute. Returns the seats whose control or
   * mode changed, so the room can tell the clients and refreeze timers.
   */
  tick(now: number): SeatId[] {
    const before = new Map([...this.seats.keys()].map((k) => [k, this.key(k)]));
    this.advance(now);
    if (this.multiHuman) {
      for (const [k, s] of this.seats) {
        if (
          !s.connected &&
          s.substituted === null &&
          this.active.has(k) &&
          s.downSince !== null &&
          now - s.downSince >= SUBSTITUTE_AFTER_MS
        ) {
          s.substituted = 'disconnect';
          metrics.substitutions.inc('disconnect');
        }
      }
    }
    return [...this.seats.keys()].filter((k) => before.get(k) !== this.key(k));
  }

  private key(seat: SeatId): string {
    return `${this.control(seat)}:${this.frozen(seat)}`;
  }

  /** The end of the reconnect grace after a restore (the creation time otherwise). */
  get graceEnd(): number {
    return this.graceUntil;
  }

  /**
   * Scenario audit r7 group 3 (spec §25 З405): while the room stands (a pause of the people at the table) no budget is
   * spent, also when one of them is connected with the tab hidden: the time up to the pause is charged, the paused span
   * is skipped.
   */
  hold(now: number, held: boolean): void {
    if (held === this.held) return;
    if (held) this.advance(now);
    this.held = held;
    this.last = Math.max(this.last, now);
  }

  /** Spends the budget of disconnected seats for the time since the last call. */
  private advance(now: number): void {
    if (this.held) {
      this.last = Math.max(this.last, now);
      return;
    }
    const from = Math.max(this.last, this.graceUntil);
    if (now > from && this.multiHuman) {
      for (const [seat, s] of this.seats) {
        if (s.connected || !this.active.has(seat) || !this.otherConnected(seat)) continue;
        s.budgetMs = Math.min(DISCONNECT_BUDGET_MS, s.budgetMs + (now - from));
      }
    }
    this.last = Math.max(this.last, now);
  }

  private otherConnected(seat: SeatId): boolean {
    for (const [k, s] of this.seats)
      if (k !== seat && s.connected && this.active.has(k)) return true;
    return false;
  }

  /**
   * Scenario audit r6 g3 C-1 (spec §25 З401, D661, refines D157): in a room with people, the one person still at the
   * table when every other active human is away for good (dropped with the budget spent, or left with «Вийти»). That
   * person gets the solo rules: the room pauses the match up to 30 min (D223) instead of the 2 min all-gone end of
   * noHumansDue. Null when two or more are still at the table (З401; since З405 the room pauses by its own rule and only tests read this), or nobody is.
   */
  loneHuman(): SeatId | null {
    if (!this.multiHuman) return null;
    let lone: SeatId | null = null;
    for (const [k, s] of this.seats) {
      if (!this.active.has(k) || this.awayForGood(s)) continue;
      if (lone !== null) return null;
      lone = k;
    }
    return lone;
  }

  private awayForGood(s: Seat): boolean {
    return !s.connected && s.budgetMs >= DISCONNECT_BUDGET_MS;
  }

  /** D157, D223: SYS_NO_HUMANS is due (no active human, or all of a multi-human room gone for 2 min). */
  noHumansDue(now: number): boolean {
    const humans = [...this.seats.entries()].filter(([k]) => this.active.has(k));
    if (humans.length === 0) return true;
    const since = this.allGoneSince(humans.map(([, s]) => s));
    return since !== null && now - since >= ALL_GONE_MS;
  }

  private allGoneSince(humans: readonly Seat[]): number | null {
    if (!this.multiHuman || humans.length === 0) return null;
    let since = Number.NEGATIVE_INFINITY;
    for (const s of humans) {
      if (s.connected || s.downSince === null) return null;
      since = Math.max(since, s.downSince);
    }
    return since;
  }

  /** The earliest moment something changes by time alone; null = nothing pending. */
  nextWake(now: number): number | null {
    let t = Number.POSITIVE_INFINITY;
    const humans = [...this.seats.entries()].filter(([k]) => this.active.has(k));
    if (humans.length === 0) return now;
    if (!this.multiHuman) return null;
    const gone = this.allGoneSince(humans.map(([, s]) => s));
    if (gone !== null) t = Math.min(t, gone + ALL_GONE_MS);
    for (const [seat, s] of humans) {
      if (s.connected || s.downSince === null) continue;
      if (s.substituted === null) t = Math.min(t, s.downSince + SUBSTITUTE_AFTER_MS);
      if (s.budgetMs < DISCONNECT_BUDGET_MS && this.otherConnected(seat)) {
        t = Math.min(t, Math.max(now, this.graceUntil) + (DISCONNECT_BUDGET_MS - s.budgetMs));
      }
    }
    return Number.isFinite(t) ? Math.max(t, now) : null;
  }

  /** Turns of `seat` the substitute played so far (0 for a seat that is not a human seat). */
  substitutedTurns(seat: SeatId): number {
    return this.seats.get(seat)?.turnsSubstituted ?? 0;
  }

  /** Counters for `match_seats` at the end (#62, D176, D263). */
  turns(): { seat: number; total: number; substituted: number }[] {
    return [...this.seats].map(([seat, s]) => ({
      seat,
      total: s.turnsTotal,
      substituted: s.turnsSubstituted,
    }));
  }

  snapshot(): SeatPresenceSnapshot[] {
    return [...this.seats].map(([seat, s]) => ({
      seat,
      budgetMs: Math.floor(s.budgetMs),
      idleTurns: s.idleTurns,
      turnsTotal: s.turnsTotal,
      turnsSubstituted: s.turnsSubstituted,
      substituted: s.substituted,
    }));
  }
}
