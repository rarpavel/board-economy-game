/**
 * «Пауза в соло» and the idle prompt of «Без таймерів» (spec v9 §3; Р6-К4, Р6-К5, D107, D144, D194, D223, D224;
 * issue #68, docs/specs/68-room-settings.md rules 2–3). Pure model with an injected `now` (ms), like RoomTimers and
 * SeatPresence: the room reports the player's tab, socket, actions and whether the match waits for the player, and
 * asks whether the match stands, what to tell the player and when to wake.
 *
 * - For a match with one person (solo with bots), and in a room with people while nobody at the table is connected or
 *   looking (spec §25 З405; no idle pause there). Otherwise D157 and #67 apply.
 * - The match stands while any reason holds: the tab is in the background, the socket is gone (D223), or the player
 *   was idle for 10 min in «Без таймерів». One pause lasts at most 30 min, all pauses together at most 60 min; past
 *   either the match ends (SYS_NO_HUMANS, results by capital).
 * - «Без таймерів»: 3 min of waiting for the player without an action → «Продовжити?» once; 10 min → pause.
 */

/** D144: «Продовжити?» after this long without an action while the match waits for the player. */
export const STILL_THERE_MS = 3 * 60_000;
/** D144: then the match pauses. */
export const IDLE_PAUSE_MS = 10 * 60_000;
/** D107: one solo pause at most. */
export const SOLO_PAUSE_MAX_MS = 30 * 60_000;
/** D194: all solo pauses of a match together at most. */
export const SOLO_PAUSE_TOTAL_MS = 60 * 60_000;

export type PauseReason = 'background' | 'disconnected' | 'idle';
export type PauseChange = 'paused' | 'resumed' | null;

/** Kept in RoomSnapshot so a restart during a pause keeps the totals (spec 68 decisions). */
export interface SoloPauseSnapshot {
  /** Finished pauses, ms. */
  readonly pauseMsTotal: number;
  /** Start of the running pause (room time, ms), or null. */
  readonly pauseStartedAt: number | null;
}

export class SoloPause {
  private readonly noTimers: boolean;
  private readonly reasons = new Set<PauseReason>();
  /** Start of the running pause. */
  private since: number | null = null;
  /** A pause that was running when the match was saved; the next pause continues it. */
  private carried: number | null;
  private totalMs: number;
  /** Since when the match waits for the player without an action («Без таймерів» only). */
  private idleSince: number | null = null;
  private asked = false;
  private done = false;

  constructor(noTimers: boolean, restored: SoloPauseSnapshot | null = null) {
    this.noTimers = noTimers;
    this.totalMs = restored?.pauseMsTotal ?? 0;
    this.carried = restored?.pauseStartedAt ?? null;
  }

  get paused(): boolean {
    return this.since !== null;
  }

  /** The pause ran past its limit (`end`): the match ends by capital as soon as the engine allows it. */
  get ended(): boolean {
    return this.done;
  }

  /** The pause is over for good (past 30 min or 60 min in all); nothing pauses again. */
  end(now: number): void {
    if (this.since !== null) this.totalMs += Math.max(0, now - this.since);
    this.since = null;
    this.reasons.clear();
    this.idleSince = null;
    this.done = true;
  }

  /** All pause time of the match up to `now`, ms. */
  pausedMs(now: number): number {
    return this.totalMs + (this.since === null ? 0 : Math.max(0, now - this.since));
  }

  /** A reason starts or stops; returns whether the match paused or resumed because of it. */
  set(reason: PauseReason, on: boolean, now: number): PauseChange {
    if (this.done) return null;
    const was = this.paused;
    if (on) this.reasons.add(reason);
    else this.reasons.delete(reason);
    return this.settle(was, now);
  }

  /**
   * The player acted (an accepted action or «Продовжити»): an action comes from a visible tab, so the background and
   * idle reasons end, and the idle count starts again.
   */
  activity(now: number): PauseChange {
    if (this.done) return null;
    const was = this.paused;
    this.reasons.delete('background');
    this.reasons.delete('idle');
    this.asked = false;
    if (this.idleSince !== null) this.idleSince = now;
    return this.settle(was, now);
  }

  /** After every applied step: does the match wait for the player's own decision now (the idle count runs)? */
  observe(waitsForPlayer: boolean, now: number): void {
    if (!this.noTimers || !waitsForPlayer || this.paused || this.done) {
      this.idleSince = null;
      this.asked = false;
    } else if (this.idleSince === null) this.idleSince = now;
  }

  /**
   * Time passed: `stillThere` = tell the player «Продовжити?» now (once per idle stretch); `change` = the match paused
   * for inactivity.
   */
  tick(now: number): { stillThere: boolean; change: PauseChange } {
    if (this.paused || this.idleSince === null) return { stillThere: false, change: null };
    const idle = now - this.idleSince;
    if (idle >= IDLE_PAUSE_MS) return { stillThere: false, change: this.set('idle', true, now) };
    if (idle >= STILL_THERE_MS && !this.asked) {
      this.asked = true;
      return { stillThere: true, change: null };
    }
    return { stillThere: false, change: null };
  }

  /** The running pause passed 30 min, or all pauses 60 min: the match ends (SYS_NO_HUMANS). */
  over(now: number): boolean {
    const since = this.since;
    if (since === null) return false;
    return now - since >= SOLO_PAUSE_MAX_MS || this.pausedMs(now) >= SOLO_PAUSE_TOTAL_MS;
  }

  /** The earliest moment something changes by time alone; null = nothing pending. */
  nextWake(now: number): number | null {
    const since = this.since;
    if (since !== null) {
      return Math.max(
        now,
        Math.min(since + SOLO_PAUSE_MAX_MS, now + SOLO_PAUSE_TOTAL_MS - this.pausedMs(now)),
      );
    }
    if (this.idleSince === null) return null;
    return Math.max(now, this.idleSince + (this.asked ? IDLE_PAUSE_MS : STILL_THERE_MS));
  }

  /** A pause saved before a restart that has not stood again yet. */
  get carriesPause(): boolean {
    return this.carried !== null;
  }

  snapshot(): SoloPauseSnapshot {
    return { pauseMsTotal: Math.floor(this.totalMs), pauseStartedAt: this.since };
  }

  private settle(was: boolean, now: number): PauseChange {
    const want = this.reasons.size > 0;
    if (want === was) return null;
    if (want) {
      // A pause saved before a restart goes on from its own start; the restart time counts as pause.
      this.since = this.carried !== null && this.carried <= now ? this.carried : now;
      this.carried = null;
      this.idleSince = null;
      this.asked = false;
      return 'paused';
    }
    this.totalMs += Math.max(0, now - (this.since ?? now));
    this.since = null;
    this.carried = null;
    return 'resumed';
  }
}
