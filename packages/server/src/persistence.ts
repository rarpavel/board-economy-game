/**
 * Write-behind persistence of a match (spec #63; spec v9 §16 D81, D82, D91, D123, D167). The room answers and
 * broadcasts at once; each journaled step goes into this match's `MatchWriter`, which writes the journal rows and
 * the snapshot of the last of them in one transaction, strictly in seq order, one transaction at a time. A storage
 * outage is buffered; after STORAGE_PAUSE_MS the match pauses until the queue drains.
 */
import { reportOps } from './observability/sentry.ts';
import type { MatchState } from '@rollisle/engine';
import type { JournalEntry } from './match.ts';
import { metrics } from './metrics.ts';
import type { RoomSnapshot } from './room-snapshot.ts';
import type { AppendResult, SeatRow } from './db/matches-repo.ts';

/** D91, D123: unwritten entries older than this pause the match. */
export const STORAGE_PAUSE_MS = 5 * 60_000;
/** Unwritten entries older than this make the process «degraded»: no new matches (D91, #63 decision 6). */
export const STORAGE_DEGRADED_MS = 10_000;
/** Retry delays after a failed write, ms (cap 8 s). */
export const WRITE_BACKOFF_MS = [500, 1000, 2000, 4000, 8000] as const;

/** The storage a room writes to. Production: `PgMatchStore`; tests use fakes. */
export interface MatchStore {
  readonly machineId: string;
  /** Routing row of a new waiting room (#62 decision 4). */
  createWaiting(m: {
    id: string;
    code: string | null;
    seats: number;
    settings: unknown;
    /** D438: a rematch keeps the alias scope of the match it follows; omitted = the room's own id. */
    aliasScope?: string | null;
  }): Promise<void>;
  /**
   * `matches` → playing and `match_seats`, before the first journal row. Safe to repeat. `settings` = the effective
   * room settings at the start (#68 changes them in the waiting room); the restore (#64) rebuilds the setup from them.
   */
  start(matchId: string, seats: readonly SeatRow[], now: Date, settings?: unknown): Promise<void>;
  append(
    matchId: string,
    expectedSeq: number,
    entries: readonly JournalEntry[],
    snapshot: { seq: number; state: MatchState; room: RoomSnapshot },
  ): Promise<AppendResult>;
  /** `turns`: per human seat, turns played and turns the substitute played (#67, `match_seats`). */
  finish(matchId: string, now: Date, turns?: readonly SeatTurns[]): Promise<void>;
  /** A waiting room closed without a start (#62 decision 4). */
  abandon(matchId: string, now: Date): Promise<void>;
  /**
   * A fresh snapshot at the stored last seq, no journal row (shutdown, #64); false if not owner or not at `seq`.
   * Optional: a store without it keeps the snapshot of the last action.
   */
  snapshot?(
    matchId: string,
    snapshot: { seq: number; state: MatchState; room: RoomSnapshot },
  ): Promise<boolean>;
  /**
   * `matches.status` playing ⇄ paused by the owner (#68 «Пауза в соло»); false if not the owner or not live.
   * Optional: a store without it keeps `playing`.
   */
  setStatus?(matchId: string, status: 'playing' | 'paused'): Promise<boolean>;
  /**
   * #99 «Покликати друга»: a friend took a bot seat. `match_seats` of that seat gets the user and token hash (no bot
   * level, `joined_seq` = the last journal seq before) and `matches.call_friend` = true. Safe to repeat. Optional: a
   * store without it keeps the bot row (a restore would give the seat back to a bot).
   */
  callFriend?(matchId: string, seat: FriendSeat): Promise<void>;
  /** Health check: resolves when the storage answers. */
  ping(): Promise<void>;
}

/** #99: the bot seat a «Покликати друга» friend took. */
export interface FriendSeat {
  readonly seat: number;
  readonly userId: string | null;
  readonly tokenHash: string;
  /** The last journal seq before the friend took the seat (meta facts count rounds from it, M4). */
  readonly joinedSeq: number;
}

/** Turn counters of one human seat at the end (#67; D176, D263). */
export interface SeatTurns {
  readonly seat: number;
  readonly total: number;
  readonly substituted: number;
  /** D158, scenario audit r2 group 2 M-3: the person left with «Вийти»: the last journal seq before the leave. */
  readonly leftSeq?: number;
}

/** One room's step: journal entries applied together, the state and room snapshot after the last of them. */
export interface WriteGroup {
  readonly entries: readonly JournalEntry[];
  readonly state: MatchState;
  readonly room: RoomSnapshot;
}

export interface WriterHost {
  now(): number;
  setTimer(fn: () => void, ms: number): { clear(): void };
  /** Another machine owns the match now (D81): stop everything. */
  onConflict(): void;
  /** Unwritten entries are STORAGE_PAUSE_MS old: the match must stand. */
  onPause(): void;
  /** The queue drained after a pause. */
  onResume(): void;
}

interface Queued extends WriteGroup {
  readonly at: number;
}

/** Process-wide view of storage health: may a new match start (D91, #63 decision 6)? */
export class StorageHealth {
  private readonly writers = new Set<MatchWriter>();
  /** Result of the last health check (`MatchStore.ping`). */
  healthy = true;

  register(w: MatchWriter): void {
    this.writers.add(w);
  }

  unregister(w: MatchWriter): void {
    this.writers.delete(w);
    this.refresh(Date.now());
  }

  canStartMatches(now: number): boolean {
    if (!this.healthy) return false;
    for (const w of this.writers) if (w.oldestAgeMs(now) > STORAGE_DEGRADED_MS) return false;
    return true;
  }

  /** Updates the queue gauges over every writer of this process. */
  refresh(now: number): void {
    let depth = 0;
    let oldest = 0;
    let paused = 0;
    for (const w of this.writers) {
      depth += w.depth;
      oldest = Math.max(oldest, w.oldestAgeMs(now));
      if (w.paused) paused += 1;
    }
    metrics.journalQueueDepth.set(depth);
    metrics.journalOldestUnwrittenMs.set(oldest);
    metrics.storagePausedMatches.set(paused);
  }
}

export class MatchWriter {
  private readonly queue: Queued[] = [];
  /** #99: friend seats to write, in order, after the start and before the next journal batch. */
  private readonly friends: FriendSeat[] = [];
  private started: boolean;
  private finishing = false;
  private turns: readonly SeatTurns[] = [];
  private finished = false;
  private inFlight = false;
  private stopped = false;
  private failures = 0;
  private retry: { clear(): void } | null = null;
  private watchdog: { clear(): void } | null = null;
  private idle: (() => void)[] = [];
  private written: number;
  private isPaused = false;

  private readonly store: MatchStore;
  private readonly matchId: string;
  private readonly seats: readonly SeatRow[];
  private host: WriterHost;
  private readonly health: StorageHealth;

  /**
   * `seats`: written by `MatchStore.start` before the first entry; `writtenSeq` is the seq already in storage
   * (0 for a new match, `matches.last_seq` after a recovery, where `start` is not repeated).
   */
  private readonly startSettings: unknown;

  constructor(
    store: MatchStore,
    matchId: string,
    seats: readonly SeatRow[] | null,
    writtenSeq: number,
    host: WriterHost,
    health: StorageHealth,
    startSettings?: unknown,
  ) {
    this.startSettings = startSettings;
    this.store = store;
    this.matchId = matchId;
    this.seats = seats ?? [];
    this.started = seats === null;
    this.written = writtenSeq;
    this.host = host;
    this.health = health;
    health.register(this);
  }

  get paused(): boolean {
    return this.isPaused;
  }

  get depth(): number {
    return this.queue.reduce((n, g) => n + g.entries.length, 0);
  }

  /** Last seq known to be in storage. */
  get writtenSeq(): number {
    return this.written;
  }

  oldestAgeMs(now: number): number {
    const first = this.queue[0];
    return first === undefined ? 0 : Math.max(0, now - first.at);
  }

  enqueue(group: WriteGroup): void {
    if (this.stopped || group.entries.length === 0) return;
    this.queue.push({ ...group, at: this.host.now() });
    if (this.queue.length === 1) this.armWatchdog();
    this.health.refresh(this.host.now());
    this.pump();
  }

  /** #99: a friend took a bot seat; written in order with the journal (after the start row, before `finish`). */
  seatTaken(seat: FriendSeat): void {
    if (this.stopped) return;
    this.friends.push(seat);
    this.pump();
  }

  /** After the last entry: `matches.status = finished` (or `abandoned` when no person played a turn), with the seats' turn counters (#67). */
  finish(turns: readonly SeatTurns[] = []): void {
    if (this.stopped || this.finishing) return;
    this.finishing = true;
    this.turns = turns;
    this.pump();
  }

  /** Resolves once everything queued so far is written (or the writer stopped). */
  flush(): Promise<void> {
    if (this.isIdle()) return Promise.resolve();
    return new Promise((r) => this.idle.push(r));
  }

  /** Something queued (journal, friend seat, finish) is not in storage yet. */
  get pending(): boolean {
    return !this.isIdle();
  }

  /**
   * Network audit r1 H2: the room is gone but its queue is not written (storage down at the end of a match). Keeps
   * writing with `host`'s timers, with the usual backoff, until everything has landed; then stops. The lease stays
   * this machine's meanwhile, so no restore plays the match again from an older seq. Gives up after `giveUpMs` (a
   * write that never succeeds must not hold the process's storage health). Resolves true once it all landed.
   */
  handOver(host: WriterHost, giveUpMs: number): Promise<boolean> {
    this.host = host;
    // Timers of the old host (the room's clock) died with the room: arm them again on the new one.
    this.retry?.clear();
    this.retry = null;
    this.watchdog?.clear();
    this.watchdog = null;
    this.armWatchdog();
    const giveUp = host.setTimer(() => {
      console.error(`match ${this.matchId}: closed room's journal not written, giving up`);
      this.stop();
    }, giveUpMs);
    const done = this.flush().then(() => {
      giveUp.clear();
      // Stopped meanwhile = a conflict (another machine owns it) or the give-up: nothing more landed.
      const landed = !this.stopped;
      this.stop();
      return landed;
    });
    this.pump();
    return done;
  }

  /** Stops writing for good (room disposed or match moved); queued entries are dropped. */
  stop(): void {
    this.stopped = true;
    this.retry?.clear();
    this.watchdog?.clear();
    this.retry = null;
    this.watchdog = null;
    this.queue.length = 0;
    this.friends.length = 0;
    this.health.unregister(this);
    this.settle();
  }

  private isIdle(): boolean {
    return (
      this.stopped ||
      (!this.inFlight &&
        this.queue.length === 0 &&
        this.friends.length === 0 &&
        (!this.finishing || this.finished))
    );
  }

  private settle(): void {
    if (!this.isIdle()) return;
    const waiting = this.idle;
    this.idle = [];
    for (const r of waiting) r();
  }

  private pump(): void {
    if (this.stopped || this.inFlight || this.retry !== null) return;
    if (!this.started) return void this.run(() => this.writeStart());
    if (this.friends.length > 0) return void this.run(() => this.writeFriend());
    if (this.queue.length > 0) return void this.run(() => this.writeBatch());
    if (this.finishing && !this.finished) return void this.run(() => this.writeFinish());
    this.settle();
  }

  private async run(step: () => Promise<boolean>): Promise<void> {
    this.inFlight = true;
    let ok = false;
    try {
      ok = await step();
    } catch (e) {
      metrics.journalWriteErrors.inc();
      console.error(`match ${this.matchId}: storage write failed`, (e as Error).message);
    }
    this.inFlight = false;
    if (this.stopped) return;
    if (ok) {
      this.failures = 0;
      this.afterSuccess();
      this.pump();
    } else {
      this.scheduleRetry();
    }
  }

  private async writeStart(): Promise<boolean> {
    await this.store.start(this.matchId, this.seats, new Date(this.host.now()), this.startSettings);
    this.started = true;
    return true;
  }

  private async writeFriend(): Promise<boolean> {
    const f = this.friends[0];
    if (f !== undefined) await this.store.callFriend?.(this.matchId, f);
    this.friends.shift();
    return true;
  }

  private async writeFinish(): Promise<boolean> {
    await this.store.finish(this.matchId, new Date(this.host.now()), this.turns);
    this.finished = true;
    return true;
  }

  private async writeBatch(): Promise<boolean> {
    const batch = [...this.queue];
    const entries = batch.flatMap((g) => g.entries);
    const last = batch[batch.length - 1];
    const lastEntry = entries[entries.length - 1];
    if (last === undefined || lastEntry === undefined) return true;
    const t0 = performance.now();
    const r = await this.store.append(this.matchId, this.written, entries, {
      seq: lastEntry.seq,
      state: last.state,
      room: last.room,
    });
    if (!r.ok) {
      metrics.journalConflicts.inc();
      reportOps('journal.conflict');
      console.error(`match ${this.matchId}: journal conflict at seq ${this.written + 1}`);
      this.stop();
      this.host.onConflict();
      return false;
    }
    metrics.journalWriteMs.observe(performance.now() - t0);
    metrics.journalWrites.inc();
    this.queue.splice(0, batch.length);
    this.written = lastEntry.seq;
    return true;
  }

  private afterSuccess(): void {
    const now = this.host.now();
    this.health.refresh(now);
    this.armWatchdog();
    if (this.isPaused && this.queue.length === 0) {
      this.isPaused = false;
      this.health.refresh(now);
      this.host.onResume();
    }
  }

  private scheduleRetry(): void {
    if (this.stopped) return;
    const delay = WRITE_BACKOFF_MS[Math.min(this.failures, WRITE_BACKOFF_MS.length - 1)] ?? 8000;
    this.failures += 1;
    this.retry = this.host.setTimer(() => {
      this.retry = null;
      this.pump();
    }, delay);
  }

  /** Pauses the match when its oldest unwritten entry reaches STORAGE_PAUSE_MS, whatever the writes do. */
  private armWatchdog(): void {
    this.watchdog?.clear();
    this.watchdog = null;
    const first = this.queue[0];
    if (first === undefined || this.isPaused) return;
    const left = Math.max(0, first.at + STORAGE_PAUSE_MS - this.host.now());
    this.watchdog = this.host.setTimer(() => {
      this.watchdog = null;
      if (this.stopped || this.isPaused || this.queue.length === 0) return;
      if (this.oldestAgeMs(this.host.now()) < STORAGE_PAUSE_MS) return this.armWatchdog();
      this.isPaused = true;
      reportOps('storage.paused');
      this.health.refresh(this.host.now());
      this.host.onPause();
    }, left);
  }
}
