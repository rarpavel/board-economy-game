/**
 * Age gate 13+ (#94 decision 2, spec §12 «Вік», D148, Р5-К5). Only month and year are asked, and the answer is never
 * stored: the client keeps just a «retry after» mark when the player is blocked. Months are 1–12, dates are local.
 */

export const MIN_AGE = 13;
export const ADULT_AGE = 18;
/** Р5-К5: a blocked player may try again after 24 hours. */
export const RETRY_MS = 24 * 60 * 60 * 1000;
export const AGE_RETRY_KEY = 'rl.ageRetryAfter';
/** How far back the year list goes (decision 2). */
export const YEARS_BACK = 100;

export interface BirthMonth {
  readonly year: number;
  readonly month: number;
}

/** The first day of the month after the birth month, `years` later: the day that age counts as reached. */
function monthAfter(birth: BirthMonth, years: number): Date {
  // Date rolls month 13 over into January of the next year.
  return new Date(birth.year + years, birth.month, 1);
}

/** D148: allowed from the first day of the month after the birth month, 13 years later. */
export function ageAllowed(birth: BirthMonth, today: Date): boolean {
  return today.getTime() >= monthAfter(birth, MIN_AGE).getTime();
}

/**
 * Decision 3: for 13–17 the sign-in carries the first day of the month after the 18th birthday month
 * (`YYYY-MM-01`, a month and never the birth date); null for adults.
 */
export function minorUntil(birth: BirthMonth, today: Date): string | null {
  const until = monthAfter(birth, ADULT_AGE);
  if (today.getTime() >= until.getTime()) return null;
  const mm = String(until.getMonth() + 1).padStart(2, '0');
  return `${until.getFullYear()}-${mm}-01`;
}

/** Years for the list: this year back `YEARS_BACK`, newest first. */
export function yearChoices(today: Date): number[] {
  const now = today.getFullYear();
  return Array.from({ length: YEARS_BACK + 1 }, (_, i) => now - i);
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** The «retry after» mark while it is in the future; a past or broken mark is cleared. */
export function blockedUntil(storage: Store, now: number): number | null {
  try {
    const raw = storage.getItem(AGE_RETRY_KEY);
    if (raw === null) return null;
    const until = Number(raw);
    if (Number.isFinite(until) && until > now) return until;
    storage.removeItem(AGE_RETRY_KEY);
  } catch {
    // Storage blocked: nothing to remember either way.
  }
  return null;
}

export function markBlocked(storage: Store, now: number): number {
  const until = now + RETRY_MS;
  try {
    storage.setItem(AGE_RETRY_KEY, String(until));
  } catch {
    // Private mode: the block holds for this page only.
  }
  return until;
}
