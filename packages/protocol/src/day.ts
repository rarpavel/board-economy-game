/**
 * The day of a daily challenge (spec §25 З1020): the date on the player's own calendar, so it turns at their midnight
 * and one date is one challenge everywhere. Apart from the tables (`daily.ts`): the hub needs only this.
 */

/** `2026-12-31`. */
export type DayId = `${number}-${number}-${number}`;

const two = (n: number): string => String(n).padStart(2, '0');

export function dayOf(at: Date): DayId {
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}` as DayId;
}

export function isDay(x: unknown): x is DayId {
  if (typeof x !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(x)) return false;
  const at = new Date(`${x}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().startsWith(x);
}
