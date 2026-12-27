/**
 * Results screen and «Реванш» (spec #93 decision 4). Pure model: the room owns sockets and timers. After the match
 * ends the room stays open `resultsMs` (60 s); the first vote opens a `windowMs` (45 s) window. The rematch starts
 * when every connected human is ready, or when the window ends with at least one ready human; nobody ready = no
 * rematch. Bot seats never vote and are not counted.
 * Scenario audit r1 group 2 C1 (spec §25 З11): 45 s, not 20 s, so a person still reading the results is not left out;
 * whoever has decided waits no longer than that, and a full table starts at once.
 */
import type { SeatId } from '@rollisle/engine';

export const RESULTS_WINDOW_MS = 60_000;
export const REMATCH_WINDOW_MS = 45_000;

/**
 * Tech-lead audit r4 M4 (spec §25 З356): where a person of the match is for the vote. `here` = on the results screen;
 * `dropped` = lost the connection less than a reconnect window ago; `away` = longer; `left` = went to the hub on
 * purpose («На головну», or «Вийти» during the match).
 */
export type RematchPlace = 'here' | 'dropped' | 'away' | 'left';

/**
 * The one rule of the vote (tech-lead audit r4 M4): every person counts except those who left on purpose; the
 * rematch starts early only when all of them agreed, otherwise at the deadline with those who agreed. `present`
 * (here or just dropped) is who must include a ready seat for any start: a rematch nobody present asked for does not
 * start (З345).
 */
export function rematchSets(places: ReadonlyMap<SeatId, RematchPlace>): {
  readonly counted: Set<SeatId>;
  readonly present: Set<SeatId>;
} {
  const counted = new Set<SeatId>();
  const present = new Set<SeatId>();
  for (const [seat, place] of places) {
    if (place !== 'left') counted.add(seat);
    if (place === 'here' || place === 'dropped') present.add(seat);
  }
  return { counted, present };
}

export type RematchOutcome =
  | { readonly kind: 'wait' }
  /** No rematch: the window ended with nobody ready, or nobody is left to vote. */
  | { readonly kind: 'none' }
  | { readonly kind: 'start'; readonly ready: readonly SeatId[] };

export class RematchVote {
  private readonly humans: readonly SeatId[];
  private readonly closesAt: number;
  private readonly windowMs: number;
  private readonly ready = new Set<SeatId>();
  private deadline: number | null = null;
  private resolved = false;
  private nobody = false;

  constructor(
    humans: readonly SeatId[],
    finishedAt: number,
    resultsMs: number = RESULTS_WINDOW_MS,
    windowMs: number = REMATCH_WINDOW_MS,
  ) {
    this.humans = humans;
    this.closesAt = finishedAt + resultsMs;
    this.windowMs = windowMs;
  }

  /** Epoch ms when the vote window ends; null until the first vote. */
  get deadlineAt(): number | null {
    return this.deadline;
  }

  /** When the results room may close: 60 s after the end, or later while a window opened in time still runs. */
  get closeAt(): number {
    return this.deadline === null ? this.closesAt : Math.max(this.closesAt, this.deadline);
  }

  get done(): boolean {
    return this.resolved;
  }

  /**
   * Backlog C05 (spec §25 З481): the vote was decided with no rematch although someone had voted (nobody who voted was
   * present at the deadline). The count then names no ready seat, so the others do not read «Реванш почався без тебе».
   */
  get lapsed(): boolean {
    return this.nobody;
  }

  /** A human's vote; false = too late (after the 60 s or after the rematch was decided) or not a human seat. */
  vote(seat: SeatId, now: number): boolean {
    if (this.resolved || !this.humans.includes(seat)) return false;
    if (this.deadline === null) {
      if (now >= this.closesAt) return false;
      this.deadline = now + this.windowMs;
    } else if (now >= this.deadline) return false;
    this.ready.add(seat);
    return true;
  }

  /** Code security r4 L1 (D641): this seat voted for the rematch (connected or not). */
  hasVoted(seat: SeatId): boolean {
    return this.ready.has(seat);
  }

  /** Ready seats among the connected ones, in seat order. */
  readyOf(connected: ReadonlySet<SeatId>): SeatId[] {
    return this.humans.filter((s) => this.ready.has(s) && connected.has(s));
  }

  /** Humans still connected: the `of` of the broadcast. */
  of(connected: ReadonlySet<SeatId>): number {
    return this.humans.filter((s) => connected.has(s)).length;
  }

  /**
   * Decides once; afterwards `wait` is never returned again. `connected` are the seats counted (network audit r5 H1:
   * a ready seat away from the screen too); `present` those on the screen now or within a reconnect window, of which
   * at least one ready seat must be there for a start (a rematch nobody present asked for does not start).
   */
  decide(
    now: number,
    connected: ReadonlySet<SeatId>,
    present: ReadonlySet<SeatId> = connected,
  ): RematchOutcome {
    if (this.resolved) return { kind: 'none' };
    const ready = this.readyOf(connected);
    const of = this.of(connected);
    const here = this.readyOf(present).length > 0;
    if (this.deadline === null) {
      if (now < this.closesAt && of > 0) return { kind: 'wait' };
      this.resolved = true;
      return { kind: 'none' };
    }
    if (here && ready.length === of) {
      this.resolved = true;
      return { kind: 'start', ready };
    }
    if (now < this.deadline && of > 0) return { kind: 'wait' };
    this.resolved = true;
    if (here) return { kind: 'start', ready };
    this.nobody = true;
    return { kind: 'none' };
  }
}
