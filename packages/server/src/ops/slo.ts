/**
 * Error budget (#128 decision 1): four weekly SLOs on production, judged per calendar week (Monday–Sunday,
 * Europe/Kyiv). Pure: the sources (Fly Prometheus, Sentry) are read by slo-sources.ts; this module only judges.
 */

export const SLO_TIME_ZONE = 'Europe/Kyiv';
/** Below this many matches a ratio is noise: the lost-matches row then allows at most 1 lost match. */
export const SMALL_WEEK_MATCHES = 200;
export const LOST_MAX_BP = 50; // 0.5% in basis points
export const UPTIME_MIN_BP = 9950; // 99.5%
export const ACTION_P95_MAX_MS = 100;
export const SLOW_ALERTS_MAX = 1;
/** «Slow actions» alert (docs/ops/README.md): 5-min p95 above 250 ms for 10 min in a row. */
export const SLOW_P95_S = 0.25;
export const SLOW_FOR_MIN = 10;
/** Client crashes ≤ 1 per 100 matches. */
export const CRASHES_PER_MATCHES = 100;

export interface Week {
  /** Monday 00:00 Kyiv, inclusive (unix ms). */
  readonly start: number;
  /** Next Monday 00:00 Kyiv, exclusive (unix ms). */
  readonly end: number;
  /** Monday's date in Kyiv, YYYY-MM-DD. */
  readonly label: string;
}

/** Offset of the time zone from UTC at `t`, ms (Kyiv: +2 h winter, +3 h summer). */
function zoneOffsetMs(t: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(t));
  const n = (type: string): number => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second'));
  return asUtc - Math.floor(t / 1000) * 1000;
}

/** Unix ms of local midnight of the Kyiv calendar date y-m-d. */
function kyivMidnight(y: number, m: number, d: number): number {
  const guess = Date.UTC(y, m - 1, d);
  // Two passes settle a DST change between the guess and the answer.
  let t = guess - zoneOffsetMs(guess, SLO_TIME_ZONE);
  t = guess - zoneOffsetMs(t, SLO_TIME_ZONE);
  return t;
}

function kyivDate(t: number): { y: number; m: number; d: number; weekday: number } {
  const local = new Date(t + zoneOffsetMs(t, SLO_TIME_ZONE));
  return {
    y: local.getUTCFullYear(),
    m: local.getUTCMonth() + 1,
    d: local.getUTCDate(),
    weekday: (local.getUTCDay() + 6) % 7, // Monday = 0
  };
}

/** The last `count` full weeks before `now`, oldest first. */
export function lastFullWeeks(now: number, count: number): Week[] {
  const today = kyivDate(now);
  const monday = new Date(Date.UTC(today.y, today.m - 1, today.d - today.weekday));
  const weeks: Week[] = [];
  for (let i = count; i >= 1; i--) {
    const s = new Date(monday);
    s.setUTCDate(s.getUTCDate() - 7 * i);
    const e = new Date(s);
    e.setUTCDate(e.getUTCDate() + 7);
    weeks.push({
      start: kyivMidnight(s.getUTCFullYear(), s.getUTCMonth() + 1, s.getUTCDate()),
      end: kyivMidnight(e.getUTCFullYear(), e.getUTCMonth() + 1, e.getUTCDate()),
      label: s.toISOString().slice(0, 10),
    });
  }
  return weeks;
}

/** One uptime-monitor bucket: its start, length and whether any check in it failed. */
export interface UptimeBucket {
  readonly at: number;
  readonly ms: number;
  readonly checks: number;
  readonly failed: boolean;
}

export interface WeekInput {
  readonly week: Week;
  /** Matches that ended in the week, by how (`matches_finished_total`). */
  readonly finished: {
    readonly normal: number;
    readonly noHumans: number;
    readonly abandoned: number;
  };
  /** p95 of `action_latency_seconds` over the week; null = no actions measured. */
  readonly actionP95S: number | null;
  /** 1-min samples of the 5-min p95 (seconds) through the week, for the «Slow actions» alert count. */
  readonly p95Series: readonly (number | null)[];
  readonly uptime: readonly UptimeBucket[];
  /** Planned drain deploys (#72): failed checks inside them are not downtime. */
  readonly planned: readonly { readonly from: number; readonly to: number }[];
  /** React error-boundary events in Sentry; null = not measured (no client project yet). */
  readonly clientCrashes: number | null;
}

export type RowId = 'lost' | 'uptime' | 'latency' | 'crashes';

export interface Row {
  readonly id: RowId;
  readonly sli: string;
  readonly value: string;
  readonly target: string;
  /** null = no data: a week without data does not count toward «2 weeks in a row». */
  readonly pass: boolean | null;
}

export interface WeekResult {
  readonly week: Week;
  readonly matches: number;
  readonly rows: readonly Row[];
  readonly pass: boolean;
}

/** Episodes of the «Slow actions» alert: runs of ≥ SLOW_FOR_MIN consecutive 1-min samples above SLOW_P95_S. */
export function slowAlerts(series: readonly (number | null)[]): number {
  let run = 0;
  let fired = 0;
  for (const v of series) {
    if (v !== null && v > SLOW_P95_S) {
      run += 1;
      if (run === SLOW_FOR_MIN) fired += 1;
    } else run = 0;
  }
  return fired;
}

const pct = (bp: number): string => `${(bp / 100).toFixed(2)}%`;

export function judgeWeek(w: WeekInput): WeekResult {
  const matches = w.finished.normal + w.finished.noHumans + w.finished.abandoned;
  const lost = w.finished.abandoned;
  const rows: Row[] = [];

  // Lost matches: ratio, or ≤ 1 in a small week (Risks of spec 128).
  const lostBp = matches === 0 ? 0 : Math.floor((lost * 10_000) / matches);
  rows.push({
    id: 'lost',
    sli: 'Lost matches',
    value: matches === 0 ? 'no matches' : `${lost} of ${matches} (${pct(lostBp)})`,
    target:
      matches < SMALL_WEEK_MATCHES ? `≤ 1 (fewer than ${SMALL_WEEK_MATCHES} matches)` : '≤ 0.50%',
    pass:
      matches === 0
        ? null
        : matches < SMALL_WEEK_MATCHES
          ? lost <= 1
          : lost * 10_000 <= LOST_MAX_BP * matches,
  });

  // Availability: share of monitor time whose checks passed; planned drains are not downtime.
  let total = 0;
  let down = 0;
  for (const b of w.uptime) {
    if (b.checks === 0) continue;
    total += b.ms;
    const planned = w.planned.some((p) => b.at < p.to && b.at + b.ms > p.from);
    if (b.failed && !planned) down += b.ms;
  }
  const upBp = total === 0 ? 0 : Math.floor(((total - down) * 10_000) / total);
  rows.push({
    id: 'uptime',
    sli: 'Availability',
    value: total === 0 ? 'no checks' : `${pct(upBp)} (${Math.round(down / 60_000)} min down)`,
    target: '≥ 99.50%',
    pass: total === 0 ? null : (total - down) * 10_000 >= UPTIME_MIN_BP * total,
  });

  // Action latency: weekly p95 and how often the «Slow actions» alert would have fired.
  const alerts = slowAlerts(w.p95Series);
  const p95Ms = w.actionP95S === null ? null : Math.round(w.actionP95S * 1000);
  rows.push({
    id: 'latency',
    sli: 'Action latency',
    value: p95Ms === null ? 'no actions' : `p95 ${p95Ms} ms, «Slow actions» ×${alerts}`,
    target: `p95 ≤ ${ACTION_P95_MAX_MS} ms, alert ≤ ${SLOW_ALERTS_MAX}`,
    pass: p95Ms === null ? null : p95Ms <= ACTION_P95_MAX_MS && alerts <= SLOW_ALERTS_MAX,
  });

  // Client crashes per 100 matches.
  rows.push({
    id: 'crashes',
    sli: 'Client crashes',
    value: w.clientCrashes === null ? 'not measured' : `${w.clientCrashes} per ${matches} matches`,
    target: `≤ 1 per ${CRASHES_PER_MATCHES} matches`,
    pass:
      w.clientCrashes === null || matches === 0
        ? null
        : w.clientCrashes * CRASHES_PER_MATCHES <= matches,
  });

  return { week: w.week, matches, rows, pass: rows.every((r) => r.pass === true) };
}

/** Consecutive passing weeks at the end of the list (the gate needs 2). */
export function passingStreak(results: readonly WeekResult[]): number {
  let n = 0;
  for (let i = results.length - 1; i >= 0 && results[i]?.pass === true; i--) n += 1;
  return n;
}

const mark = (p: boolean | null): string => (p === null ? 'no data' : p ? 'pass' : 'FAIL');

export function markdownWeeks(results: readonly WeekResult[]): string {
  const out: string[] = ['# Error budget', ''];
  for (const r of results) {
    out.push(`## Week of ${r.week.label} (Kyiv): ${r.pass ? 'pass' : 'not met'}`, '');
    out.push('| SLI | Value | Target | Result |', '| --- | --- | --- | --- |');
    for (const row of r.rows)
      out.push(`| ${row.sli} | ${row.value} | ${row.target} | ${mark(row.pass)} |`);
    out.push('');
  }
  out.push(
    `Weeks in a row met: ${passingStreak(results)} (the release gate needs 2). A row without data does not pass.`,
    '',
  );
  return out.join('\n');
}
