/**
 * The account's time zone (#109 decision 6, D184): the weekly meta (#111, #114, #115) counts days and weeks in it.
 * Set once at creation from the client; a change is allowed once per 30 days and takes effect from the next local
 * Monday 00:00 of the old zone, so a week is never cut short or counted twice.
 */
export const DEFAULT_TIME_ZONE = 'Europe/Kyiv';
export const TIME_ZONE_CHANGE_EVERY_MS = 30 * 24 * 60 * 60 * 1000;

/** IANA names only (`Area/Location`, `UTC`): no raw offsets like `+02:00`. */
const IANA_NAME = /^[A-Za-z][A-Za-z_]*(?:\/[A-Za-z0-9_+-]+){0,2}$/;

/**
 * The zone if ICU knows the IANA name, else null. Aliases count (`Europe/Kyiv` is listed by some ICU versions only
 * as `Europe/Kiev`), so this asks the formatter instead of `Intl.supportedValuesOf`.
 */
export function validTimeZone(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > 64 || !IANA_NAME.test(v)) return null;
  try {
    // Stored by its canonical name, so one zone is never two; ICU's old `Europe/Kiev` is stored as today's name.
    const zone = new Intl.DateTimeFormat('en-US', { timeZone: v }).resolvedOptions().timeZone;
    return zone === 'Europe/Kiev' ? 'Europe/Kyiv' : zone;
  } catch {
    return null;
  }
}

const formatters = new Map<string, Intl.DateTimeFormat>();

/** Local wall-clock fields of `at` in `zone`. */
function wall(
  at: Date,
  zone: string,
): { y: number; m: number; d: number; h: number; min: number; s: number } {
  let f = formatters.get(zone);
  if (f === undefined) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
    formatters.set(zone, f);
  }
  const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, Number(x.value)]));
  return {
    y: p['year'] ?? 0,
    m: p['month'] ?? 0,
    d: p['day'] ?? 0,
    h: p['hour'] ?? 0,
    min: p['minute'] ?? 0,
    s: p['second'] ?? 0,
  };
}

/** Zone offset at `at`, ms (local − UTC). */
function offsetMs(at: Date, zone: string): number {
  const w = wall(at, zone);
  const asUtc = Date.UTC(w.y, w.m - 1, w.d, w.h, w.min, w.s);
  return asUtc - Math.floor(at.getTime() / 1000) * 1000;
}

/** The instant of the next local Monday 00:00 in `zone`, strictly after `now`. */
export function nextLocalMonday(now: Date, zone: string): Date {
  const w = wall(now, zone);
  const today = new Date(Date.UTC(w.y, w.m - 1, w.d));
  const dow = (today.getUTCDay() + 6) % 7; // Monday = 0
  const midnight = Date.UTC(w.y, w.m - 1, w.d + (7 - dow));
  // Local midnight as UTC: subtract the offset, then once more with the offset at that instant (DST edge).
  let at = midnight - offsetMs(new Date(midnight), zone);
  at = midnight - offsetMs(new Date(at), zone);
  return new Date(at);
}

/** #120: the local hour (0–23) of `at` in `zone`. */
export function localHour(at: Date, zone: string): number {
  return wall(at, zone).h;
}

/** #120: the next instant strictly after `now` when the local time in `zone` is `hour`:00. */
export function nextLocalHour(now: Date, zone: string, hour: number): Date {
  const w = wall(now, zone);
  for (const day of [w.d, w.d + 1, w.d + 2]) {
    const local = Date.UTC(w.y, w.m - 1, day, hour);
    // Local time as UTC: subtract the offset, then once more with the offset at that instant (DST edge).
    let at = local - offsetMs(new Date(local), zone);
    at = local - offsetMs(new Date(at), zone);
    if (at > now.getTime()) return new Date(at);
  }
  return new Date(now.getTime() + 24 * 60 * 60 * 1000);
}

export interface TimeZoneRow {
  readonly timeZone: string;
  readonly timeZoneNext: string | null;
  readonly timeZoneNextAt: Date | null;
}

/**
 * The zone that counts at `now`: the pending one once its Monday has come. `users.time_zone` is brought up to date
 * only by the next change, so the weekly meta (#111, #114, #115) must read the zone through this function.
 */
export function effectiveTimeZone(row: TimeZoneRow, now: Date): string {
  if (row.timeZoneNext !== null && row.timeZoneNextAt !== null && now >= row.timeZoneNextAt) {
    return row.timeZoneNext;
  }
  return row.timeZone;
}
