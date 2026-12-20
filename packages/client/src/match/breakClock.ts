/**
 * Break reminder for 13–17 (D191, spec 121 decision 7): the client counts continuous play on match screens; a gap of
 * 15 min or more starts the count again, hub time does not count. Each full block of `breakReminderMin` gives one
 * toast in the match and one card on the next results screen. Pure; the device keeps the clock between pages.
 */
export const BREAK_GAP_MS = 15 * 60_000;
/** How often the match screen adds its time. */
export const BREAK_TICK_MS = 60_000;

export interface BreakClock {
  /** Continuous play counted so far. */
  readonly playedMs: number;
  /** When play was last counted; null = never. */
  readonly lastAt: number | null;
  /** Blocks the toast and the card were already shown for. */
  readonly toasted: number;
  readonly carded: number;
}

export const EMPTY_CLOCK: BreakClock = { playedMs: 0, lastAt: null, toasted: 0, carded: 0 };

/** Adds the time since the last tick on a match screen; a gap of 15 min or more starts again from zero. */
export function tickClock(c: BreakClock, now: number): BreakClock {
  if (c.lastAt === null || now - c.lastAt >= BREAK_GAP_MS || now < c.lastAt)
    return { ...EMPTY_CLOCK, lastAt: now };
  return { ...c, playedMs: c.playedMs + (now - c.lastAt), lastAt: now };
}

/**
 * The first tick of a match screen: time since the last tick was spent outside a match (hub, waiting room), so it is
 * not counted; under 15 min the count goes on, at 15 min or more it starts again.
 */
export function resumeClock(c: BreakClock, now: number): BreakClock {
  if (c.lastAt === null || now - c.lastAt >= BREAK_GAP_MS || now < c.lastAt)
    return { ...EMPTY_CLOCK, lastAt: now };
  return { ...c, lastAt: now };
}

const blocks = (c: BreakClock, minutes: number): number =>
  Math.floor(c.playedMs / (minutes * 60_000));

export const toastDue = (c: BreakClock, minutes: number): boolean => blocks(c, minutes) > c.toasted;
export const cardDue = (c: BreakClock, minutes: number): boolean => blocks(c, minutes) > c.carded;

export const markToasted = (c: BreakClock, minutes: number): BreakClock => ({
  ...c,
  toasted: blocks(c, minutes),
});
export const markCarded = (c: BreakClock, minutes: number): BreakClock => ({
  ...c,
  carded: blocks(c, minutes),
});

const KEY = 'rl.breakClock';

export function loadClock(storage: Pick<Storage, 'getItem'>): BreakClock {
  try {
    const v = JSON.parse(storage.getItem(KEY) ?? 'null') as Partial<BreakClock> | null;
    const n = (x: unknown): number =>
      Number.isSafeInteger(x) && (x as number) >= 0 ? (x as number) : 0;
    if (v === null || typeof v !== 'object') return EMPTY_CLOCK;
    return {
      playedMs: n(v.playedMs),
      lastAt: Number.isSafeInteger(v.lastAt) ? (v.lastAt as number) : null,
      toasted: n(v.toasted),
      carded: n(v.carded),
    };
  } catch {
    return EMPTY_CLOCK;
  }
}

export function saveClock(storage: Pick<Storage, 'setItem'>, c: BreakClock): void {
  try {
    storage.setItem(KEY, JSON.stringify(c));
  } catch {
    // Private mode: the clock lasts for this page only.
  }
}
