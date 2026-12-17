/**
 * Draining machine of a deploy (spec #72 decision 4, D164): after `POST /internal/drain` it refuses new matches (the
 * routing sends them elsewhere), keeps its live matches and waiting rooms until each ends or expires, then exits 0.
 * A match gets at most `start + 3 × limit + 60 min`; once every match left has passed its deadline, the machine
 * takes the SIGTERM path of #64 (save, hand over, exit) and the new machine claims them.
 */

/** D194: up to 60 min of solo pause in total on top of D164's three limits. */
export const DRAIN_PAUSE_ALLOWANCE_MS = 60 * 60_000;
/** How often a draining machine looks at its rooms. */
export const DRAIN_TICK_MS = 5_000;

export function drainDeadline(startedAtMs: number, limitMin: number): number {
  return startedAtMs + 3 * limitMin * 60_000 + DRAIN_PAUSE_ALLOWANCE_MS;
}

export interface DrainingRoom {
  /** Epoch ms after which the match is handed over; null for a waiting room (it expires by itself, D86). */
  deadlineAt(): number | null;
}

export interface DrainDeps {
  readonly rooms: () => Iterable<DrainingRoom>;
  readonly now: () => number;
  readonly setDraining: (draining: boolean) => void;
  /** The SIGTERM path (#64 `shutdown`): saves and hands over what is left, then exits 0. */
  readonly exit: () => void | Promise<void>;
}

export class DeployDrain {
  private started = false;
  private done = false;
  private timer: NodeJS.Timeout | null = null;

  private readonly deps: DrainDeps;

  constructor(deps: DrainDeps) {
    this.deps = deps;
  }

  get active(): boolean {
    return this.started;
  }

  /** Starts draining; false when it already was. */
  begin(): boolean {
    if (this.started) return false;
    this.started = true;
    this.deps.setDraining(true);
    console.log('drain: no new matches here; waiting for the live ones to end');
    return true;
  }

  /** Starts the periodic check (main.ts); tests call `tick()` themselves. */
  startTicking(everyMs: number = DRAIN_TICK_MS): void {
    if (this.timer !== null) return;
    this.timer = setInterval(() => this.tick(), everyMs);
    this.timer.unref();
  }

  tick(): void {
    if (!this.started || this.done) return;
    const now = this.deps.now();
    let rooms = 0;
    let overdue = 0;
    for (const room of this.deps.rooms()) {
      rooms += 1;
      const deadline = room.deadlineAt();
      if (deadline !== null && now >= deadline) overdue += 1;
    }
    if (rooms > 0 && overdue < rooms) return;
    this.done = true;
    if (this.timer !== null) clearInterval(this.timer);
    console.log(
      rooms === 0
        ? 'drain: last match ended, exiting'
        : `drain: ${rooms} matches past their deadline, handing them over`,
    );
    void this.deps.exit();
  }
}
