/**
 * Error-budget inputs from the VPS (#128 decision 2, ADR 0009): the samples that `rollisle-slo` takes every minute
 * (deploy/playtest/rollisle-slo has the line format). Counters start at 0 in every container, so the increases are
 * counted per container and added up. Pure: the script reads the file.
 */
import type { UptimeBucket, Week, WeekInput } from './slo.ts';

const MINUTE_MS = 60_000;
/** A gap this long is downtime (the machine, or its timer, stood still); a shorter one is the timer's jitter. */
const GAP_MINUTES = 3;
/** Window of the «Slow actions» alert's p95 (docs/ops/README.md). */
const P95_WINDOW_MIN = 5;
/** Samples may start this late into a week and still judge it. */
const START_SLACK_MS = 10 * MINUTE_MS;
/**
 * Minutes without the counters of a running slot, in percent of the week. Counters only grow, so a missed minute
 * during an update loses nothing; a slot that cannot be read for hours would hide lost matches.
 */
const MAX_UNREAD_PERCENT = 5;

/** Cumulative counts by upper bound, as Prometheus gives them: `[[0.005, 3], …, [Infinity, 9]]`. */
export type Buckets = readonly (readonly [number, number])[];

interface SlotSample {
  readonly at: number;
  readonly container: string;
  readonly normal: number;
  readonly noHumans: number;
  readonly abandoned: number;
  readonly latency: Buckets;
}

export interface Samples {
  readonly up: readonly { readonly at: number; readonly ok: boolean }[];
  readonly slots: readonly SlotSample[];
  /** Times when a running slot did not give its counters. */
  readonly misses: readonly number[];
}

/** Lines that are cut or unknown are skipped: a crash in the middle of a write must not stop the report. */
export function parseSamples(text: string): Samples {
  const up: { at: number; ok: boolean }[] = [];
  const slots: SlotSample[] = [];
  const misses: number[] = [];
  for (const line of text.split('\n')) {
    const f = line.split('\t');
    const at = Number(f[1]) * 1000;
    if (!Number.isInteger(at) || at <= 0) continue;
    if (f[0] === 'up' && (f[2] === '0' || f[2] === '1')) up.push({ at, ok: f[2] === '1' });
    if (f[0] === 'miss') misses.push(at);
    if (f[0] !== 'srv' || f.length !== 7) continue;
    const [normal, noHumans, abandoned] = f.slice(3, 6).map(Number);
    const latency = (f[6] ?? '').split(',').map((b): [number, number] => {
      const [le, n] = b.split('=');
      return [le === '+Inf' ? Infinity : Number(le), Number(n)];
    });
    if (normal === undefined || noHumans === undefined || abandoned === undefined) continue;
    if ([normal, noHumans, abandoned, ...latency.flat()].some(Number.isNaN)) continue;
    slots.push({ at, container: f[2] ?? '', normal, noHumans, abandoned, latency });
  }
  up.sort((a, b) => a.at - b.at);
  slots.sort((a, b) => a.at - b.at);
  return { up, slots, misses };
}

export interface PeakLoad {
  readonly at: number;
  readonly matches: number;
  readonly people: number;
  /** What one server process holds (packages/server/src/capacity.ts); null = its version did not say. */
  readonly capacity: number | null;
}

/** The busiest minute of a week, from the `cap` lines; null without any. */
export function peakLoad(text: string, week: Week): PeakLoad | null {
  let peak: PeakLoad | null = null;
  for (const line of text.split('\n')) {
    const f = line.split('\t');
    if (f[0] !== 'cap' || f.length !== 14) continue;
    const [at, matches, people, capacity] = f.slice(1, 5).map(Number);
    if (at === undefined || matches === undefined || people === undefined) continue;
    if ([at, matches, people].some(Number.isNaN)) continue;
    if (at * 1000 < week.start || at * 1000 >= week.end) continue;
    if (
      peak !== null &&
      (matches < peak.matches || (matches === peak.matches && people <= peak.people))
    )
      continue;
    const known = capacity !== undefined && capacity > 0;
    peak = { at: at * 1000, matches, people, capacity: known ? capacity : null };
  }
  return peak;
}

/** p95 the way `histogram_quantile` computes it: linear inside the bucket; null without observations. */
export function p95(buckets: Buckets): number | null {
  const total = buckets[buckets.length - 1]?.[1] ?? 0;
  if (total <= 0) return null;
  const rank = 0.95 * total;
  let below = 0;
  let from = 0;
  for (const [le, n] of buckets) {
    if (n >= rank)
      return le === Infinity ? from : from + ((le - from) * (rank - below)) / (n - below);
    below = n;
    from = le;
  }
  return from;
}

const add = (a: Buckets, b: Buckets): Buckets =>
  a.length === 0 ? b : a.map(([le, n], i) => [le, n + (b[i]?.[1] ?? 0)]);

/** What each sample adds to the one before it from the same container. */
function increases(slots: readonly SlotSample[]): SlotSample[] {
  const before = new Map<string, SlotSample>();
  const first = slots[0]?.at ?? 0;
  const out: SlotSample[] = [];
  for (const s of slots) {
    const prev = before.get(s.container);
    before.set(s.container, s);
    // Already running when the sampling began: what it counted until then belongs to no known week.
    if (prev === undefined && s.at - first < MINUTE_MS) continue;
    // The same container started again: its counters are back at 0.
    const total = (x: SlotSample): number => x.latency[x.latency.length - 1]?.[1] ?? 0;
    const again =
      prev !== undefined &&
      (total(s) < total(prev) ||
        s.normal < prev.normal ||
        s.noHumans < prev.noHumans ||
        s.abandoned < prev.abandoned);
    const base = again ? undefined : prev;
    out.push({
      ...s,
      normal: s.normal - (base?.normal ?? 0),
      noHumans: s.noHumans - (base?.noHumans ?? 0),
      abandoned: s.abandoned - (base?.abandoned ?? 0),
      latency: s.latency.map(([le, n], i) => [le, n - (base?.latency[i]?.[1] ?? 0)]),
    });
  }
  return out;
}

/** The first sample and whether it comes early enough to judge the week. */
export function coversWeek(samples: Samples, week: Week): boolean {
  const first = samples.up[0];
  return first !== undefined && first.at <= week.start + START_SLACK_MS;
}

/** Whether the counters were read for (almost) every minute in which the site answered. */
export function countersCover(samples: Samples, week: Week): boolean {
  const minutes = (times: readonly number[]): Set<number> =>
    new Set(
      times.filter((t) => t >= week.start && t < week.end).map((t) => Math.floor(t / MINUTE_MS)),
    );
  const read = minutes(samples.slots.map((s) => s.at));
  const missed = minutes(samples.misses);
  const answered = [...minutes(samples.up.filter((u) => u.ok).map((u) => u.at))];
  const unread = answered.filter((m) => !read.has(m) || missed.has(m)).length;
  return unread * MINUTE_MS * 100 <= MAX_UNREAD_PERCENT * (week.end - week.start);
}

function uptime(samples: Samples, week: Week): UptimeBucket[] {
  const byMinute = new Map<number, boolean>();
  for (const u of samples.up) {
    const minute = Math.floor(u.at / MINUTE_MS);
    byMinute.set(minute, u.ok && (byMinute.get(minute) ?? true));
  }
  const out: UptimeBucket[] = [];
  let gap: number[] = [];
  const closeGap = (): void => {
    const failed = gap.length >= GAP_MINUTES;
    for (const m of gap)
      out.push({ at: m * MINUTE_MS, ms: MINUTE_MS, checks: failed ? 1 : 0, failed });
    gap = [];
  };
  for (let m = week.start / MINUTE_MS; m < week.end / MINUTE_MS; m++) {
    const ok = byMinute.get(m);
    if (ok === undefined) {
      gap.push(m);
      continue;
    }
    closeGap();
    out.push({ at: m * MINUTE_MS, ms: MINUTE_MS, checks: 1, failed: !ok });
  }
  closeGap();
  return out;
}

/**
 * One week from the samples. A week that began before the sampling has no input at all (every row «no data»): half a
 * week must not pass for a whole one. The same for matches and latency when the counters were not read.
 */
export function weekFromSamples(
  samples: Samples,
  week: Week,
): Pick<WeekInput, 'finished' | 'actionP95S' | 'p95Series' | 'uptime'> {
  const finished = { normal: 0, noHumans: 0, abandoned: 0 };
  if (!coversWeek(samples, week)) return { finished, actionP95S: null, p95Series: [], uptime: [] };
  if (!countersCover(samples, week))
    return { finished, actionP95S: null, p95Series: [], uptime: uptime(samples, week) };
  let all: Buckets = [];
  const minutes = new Map<number, Buckets>();
  for (const s of increases(samples.slots)) {
    if (s.at < week.start || s.at >= week.end) continue;
    finished.normal += s.normal;
    finished.noHumans += s.noHumans;
    finished.abandoned += s.abandoned;
    all = add(all, s.latency);
    const minute = Math.floor(s.at / MINUTE_MS);
    minutes.set(minute, add(minutes.get(minute) ?? [], s.latency));
  }
  const p95Series: (number | null)[] = [];
  for (let m = week.start / MINUTE_MS; m < week.end / MINUTE_MS; m++) {
    let window: Buckets = [];
    for (let i = m - P95_WINDOW_MIN + 1; i <= m; i++) window = add(window, minutes.get(i) ?? []);
    p95Series.push(p95(window));
  }
  return { finished, actionP95S: p95(all), p95Series, uptime: uptime(samples, week) };
}
