/**
 * #100 decision 7: spec §12 targets (D74/D187) against the last 8 weeks of the dashboard views, and the D187
 * 8-week rule. Rates are basis points (integers); `null` = nothing to measure yet.
 */
import { sql, type SQL } from 'drizzle-orm';
import type { Db } from '../db/client.ts';

export const WINDOW_WEEKS = 8;

export interface Target {
  readonly key: string;
  readonly label: string;
  /** Basis points for rates, minutes for the median, hundredths for invitees per host. */
  readonly value: number | null;
  readonly min: number;
  readonly max?: number;
  readonly unit: 'bp' | 'min' | 'x100';
  /** What the value is out of (cohort, matches, hosts…). */
  readonly base: number;
}

export interface Metrics {
  readonly from: string;
  readonly weeksWithData: number;
  readonly targets: readonly Target[];
  readonly verdict: 'notEnoughData' | 'stop' | 'continue';
}

/** Raw sums over the window, as read from the views. */
export interface Sums {
  readonly weeksWithData: number;
  readonly cohortD1: number;
  readonly d1: number;
  readonly cohortD7: number;
  readonly d7: number;
  readonly firstStarted: number;
  readonly firstFinished: number;
  readonly matches: number;
  readonly withHumans: number;
  readonly humanMatchesEnded: number;
  readonly rematched: number;
  readonly hosts: number;
  readonly inviteesFirstRoll: number;
  readonly medianRealMin: number | null;
}

const rate = (part: number, whole: number): number | null =>
  whole === 0 ? null : Math.floor((part * 10_000) / whole);

/** D187: D7 < 4% and matches with ≥2 humans < 15% after 8 weeks of data → new features stop, change the core. */
export function evaluate(from: string, s: Sums): Metrics {
  const d7 = rate(s.d7, s.cohortD7);
  const humans = rate(s.withHumans, s.matches);
  const targets: Target[] = [
    {
      key: 'firstMatch',
      label: 'Дограна перша партія',
      value: rate(s.firstFinished, s.firstStarted),
      min: 6000,
      unit: 'bp',
      base: s.firstStarted,
    },
    {
      key: 'd1',
      label: 'D1',
      value: rate(s.d1, s.cohortD1),
      min: 2500,
      unit: 'bp',
      base: s.cohortD1,
    },
    { key: 'd7', label: 'D7', value: d7, min: 800, unit: 'bp', base: s.cohortD7 },
    {
      key: 'humans',
      label: 'Партій з ≥2 людьми',
      value: humans,
      min: 3000,
      unit: 'bp',
      base: s.matches,
    },
    {
      key: 'rematch',
      label: 'Реванш після партії з людьми',
      value: rate(s.rematched, s.humanMatchesEnded),
      min: 3500,
      unit: 'bp',
      base: s.humanMatchesEnded,
    },
    {
      key: 'invitees',
      label: 'Запрошених з першим кидком на хоста',
      value: s.hosts === 0 ? null : Math.floor((s.inviteesFirstRoll * 100) / s.hosts),
      min: 150,
      unit: 'x100',
      base: s.hosts,
    },
    {
      key: 'duration',
      label: 'Медіана партії',
      value: s.medianRealMin,
      min: 35,
      max: 60,
      unit: 'min',
      base: s.matches,
    },
  ];
  let verdict: Metrics['verdict'] = 'continue';
  if (s.weeksWithData < WINDOW_WEEKS || d7 === null || humans === null) verdict = 'notEnoughData';
  else if (d7 < 400 && humans < 1500) verdict = 'stop';
  return { from, weeksWithData: s.weeksWithData, targets, verdict };
}

/** Monday (UTC) of the week 7 weeks before `now`'s week: the window is that week through the current one. */
export function windowStart(now: Date): string {
  const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const monday = day.getTime() - ((day.getUTCDay() + 6) % 7) * 86_400_000;
  return new Date(monday - (WINDOW_WEEKS - 1) * 7 * 86_400_000).toISOString().slice(0, 10);
}

const n = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v));

export async function readMetrics(db: Db, now: Date): Promise<Metrics> {
  const from = windowStart(now);
  const one = async <K extends string>(q: SQL): Promise<Partial<Record<K, unknown>>> =>
    ((await db.execute(q)).rows[0] ?? {}) as Partial<Record<K, unknown>>;
  const weeks = await one<'w'>(sql`
    select count(distinct date_trunc('week', ts at time zone 'UTC'))::int as w
    from analytics_events where ts >= ${from}::date`);
  const r = await one<'c1' | 'd1' | 'c7' | 'd7'>(sql`
    select sum(cohort_d1) c1, sum(d1) d1, sum(cohort_d7) c7, sum(d7) d7 from v_d1_d7 where week >= ${from}::date`);
  const f = await one<'s' | 'f'>(sql`
    select sum(started) s, sum(finished) f from v_first_match_finished where week >= ${from}::date`);
  const h = await one<'m' | 'h'>(sql`
    select sum(matches) m, sum(with_humans) h from v_humans_ge2 where week >= ${from}::date`);
  const re = await one<'m' | 'r'>(sql`
    select sum(matches) m, sum(rematched) r from v_rematch where week >= ${from}::date`);
  const inv = await one<'hosts' | 'rolls'>(sql`
    select count(distinct inviter_pid) hosts, coalesce(sum(first_rolls), 0) rolls
    from v_invite_funnel where week >= ${from}::date`);
  const d = await one<'med'>(sql`
    select percentile_disc(0.5) within group (order by real_min) med
    from v_match_duration where week >= ${from}::date`);
  return evaluate(from, {
    weeksWithData: n(weeks.w),
    cohortD1: n(r.c1),
    d1: n(r.d1),
    cohortD7: n(r.c7),
    d7: n(r.d7),
    firstStarted: n(f.s),
    firstFinished: n(f.f),
    matches: n(h.m),
    withHumans: n(h.h),
    humanMatchesEnded: n(re.m),
    rematched: n(re.r),
    hosts: n(inv.hosts),
    inviteesFirstRoll: n(inv.rolls),
    medianRealMin: d.med === null || d.med === undefined ? null : Number(d.med),
  });
}

const show = (t: Target): string => {
  if (t.value === null) return '—';
  if (t.unit === 'bp') return `${(t.value / 100).toFixed(1)}%`;
  if (t.unit === 'x100') return (t.value / 100).toFixed(2);
  return `${t.value} хв`;
};
const goal = (t: Target): string => {
  if (t.unit === 'bp') return `≥${t.min / 100}%`;
  if (t.unit === 'x100') return `≥${(t.min / 100).toFixed(1)}`;
  return `${t.min}–${t.max ?? t.min} хв`;
};
const ok = (t: Target): string =>
  t.value === null
    ? '·'
    : t.value >= t.min && (t.max === undefined || t.value <= t.max)
      ? '✓'
      : '✗';

/** Plain-text report (one line per target, then the D187 verdict). */
export function formatMetrics(m: Metrics): string {
  const lines = [
    `Метрики з ${m.from} (${m.weeksWithData} з ${WINDOW_WEEKS} тижнів з даними), серед гравців зі згодою:`,
  ];
  for (const t of m.targets)
    lines.push(`${ok(t)} ${t.label}: ${show(t)} (ціль ${goal(t)}, база ${t.base})`);
  const verdict = {
    notEnoughData: `Правило 8 тижнів (D187): ще замало даних`,
    stop: 'Правило 8 тижнів (D187): СТОП нових фіч, міняємо ядро (D7 <4% і партій з ≥2 людьми <15%)',
    continue: 'Правило 8 тижнів (D187): продовжуємо',
  }[m.verdict];
  lines.push(verdict);
  return lines.join('\n');
}
