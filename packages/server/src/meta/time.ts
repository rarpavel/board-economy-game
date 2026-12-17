/**
 * Local day and ISO week keys of an instant in a user's time zone (spec #111 decision 7, D184). #114 and #115 use
 * the same keys. An unknown or invalid zone falls back to UTC.
 */
const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (f === undefined) {
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    formatters.set(timeZone, f);
  }
  return f;
}

function localDate(at: Date, timeZone: string | null): { y: number; m: number; d: number } {
  let f: Intl.DateTimeFormat;
  try {
    f = formatter(timeZone ?? 'UTC');
  } catch {
    f = formatter('UTC');
  }
  const parts = Object.fromEntries(f.formatToParts(at).map((p) => [p.type, p.value]));
  return { y: Number(parts['year']), m: Number(parts['month']), d: Number(parts['day']) };
}

/** `YYYY-MM-DD` of the local day. */
export function dayKey(at: Date, timeZone: string | null): string {
  const { y, m, d } = localDate(at, timeZone);
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** ISO 8601 week `YYYY-Www` of the local day (weeks start on Monday 00:00 local time). */
export function weekKey(at: Date, timeZone: string | null): string {
  const { y, m, d } = localDate(at, timeZone);
  const date = new Date(Date.UTC(y, m - 1, d));
  const dow = (date.getUTCDay() + 6) % 7; // Monday = 0
  date.setUTCDate(date.getUTCDate() - dow + 3); // Thursday of this week decides the year
  const isoYear = date.getUTCFullYear();
  const week = 1 + Math.floor((date.getTime() - Date.UTC(isoYear, 0, 1)) / (7 * 86_400_000));
  return `${isoYear}-W${String(week).padStart(2, '0')}`;
}
