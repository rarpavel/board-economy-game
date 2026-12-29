/**
 * Load test report (spec #76 decisions 3 and 6): Prometheus text parsing, histogram quantiles from bucket deltas,
 * client latency percentiles, pass/fail per step. Pure functions, no I/O.
 */

/** One scrape: series (`name{labels}`) → value. */
export type Scrape = ReadonlyMap<string, number>;

export function parsePrometheus(text: string): Scrape {
  const out = new Map<string, number>();
  for (const line of text.split('\n')) {
    if (line === '' || line.startsWith('#')) continue;
    const i = line.lastIndexOf(' ');
    if (i <= 0) continue;
    const raw = line.slice(i + 1);
    const v = raw === '+Inf' ? Infinity : Number(raw);
    if (!Number.isNaN(v)) out.set(line.slice(0, i), v);
  }
  return out;
}

/** q-quantile (0..1) of a histogram over the change between two scrapes; null when nothing was observed. */
export function histogramQuantile(
  before: Scrape,
  after: Scrape,
  name: string,
  q: number,
): number | null {
  const buckets: { le: number; n: number }[] = [];
  for (const [series, v] of after) {
    const m = new RegExp(`^${name}_bucket\\{le="([^"]+)"\\}$`).exec(series);
    if (m === null) continue;
    const le = m[1] === '+Inf' ? Infinity : Number(m[1]);
    buckets.push({ le, n: v - (before.get(series) ?? 0) });
  }
  buckets.sort((a, b) => a.le - b.le);
  const total = buckets[buckets.length - 1]?.n ?? 0;
  if (total <= 0) return null;
  const rank = q * total;
  let prevLe = 0;
  let prevN = 0;
  for (const b of buckets) {
    if (b.n >= rank) {
      // Linear inside the bucket, like Prometheus; the +Inf bucket answers its lower bound.
      if (b.le === Infinity) return prevLe;
      const inBucket = b.n - prevN;
      return inBucket <= 0 ? b.le : prevLe + ((b.le - prevLe) * (rank - prevN)) / inBucket;
    }
    prevLe = b.le;
    prevN = b.n;
  }
  return prevLe;
}

/** Nearest-rank percentile (0..100) of raw samples; null when empty. */
export function percentile(samples: readonly number[], p: number): number | null {
  if (samples.length === 0) return null;
  const sorted = [...samples].sort((a, b) => a - b);
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[i] ?? null;
}

/** Rejection codes that are not the game saying no: they fail a step (#76 acceptance). */
export const NON_GAME_REJECTS: ReadonlySet<string> = new Set([
  'INTERNAL_ERROR',
  'RATE_LIMITED',
  'INVALID_MESSAGE',
  'FRAME_TOO_LARGE',
  'STORAGE_PAUSED',
]);

export interface StepInput {
  readonly matches: number;
  readonly sockets: number;
  readonly seconds: number;
  /** Client send → accepted, ms. */
  readonly clientLatencyMs: readonly number[];
  readonly rejects: ReadonlyMap<string, number>;
  readonly droppedSockets: number;
  /** Matches that never reached the table (their sockets are closed, not dropped). */
  readonly startFailures: number;
  readonly before: Scrape;
  readonly after: Scrape;
  /** Maxima of gauges sampled during the step (journal lag, storage pause, loop lag); the end value counts too. */
  readonly peak: Scrape;
  /** VM memory for the 75% rule; null = not checked (local smoke). */
  readonly vmMemoryBytes: number | null;
  /** A server metric that was not measured fails the step (staging); the smoke judges what it has. */
  readonly requireServer: boolean;
}

export interface StepResult {
  readonly matches: number;
  readonly sockets: number;
  readonly actions: number;
  readonly server: { p50: number | null; p95: number | null; p99: number | null };
  readonly client: { p50: number | null; p95: number | null; p99: number | null };
  readonly journalWriteP95Ms: number | null;
  readonly eventLoopLagP99Ms: number | null;
  readonly journalOldestUnwrittenS: number | null;
  readonly storagePaused: number;
  readonly cpuShare: number | null;
  readonly memoryShare: number | null;
  readonly nonGameRejects: number;
  readonly droppedSockets: number;
  readonly startFailures: number;
  /** HTTP calls of the `release` scenario; `serverP95Ms` null = no access log, the time with the network is judged. */
  readonly http?: { readonly serverP95Ms: number | null; readonly withNetworkP95Ms: number | null };
  readonly failures: readonly string[];
  readonly pass: boolean;
}

const ms = (s: number | null): number | null => (s === null ? null : s * 1000);

/** Decision 3 of #76: every criterion must hold. */
export function judgeStep(s: StepInput): StepResult {
  const q = (name: string, p: number): number | null =>
    ms(histogramQuantile(s.before, s.after, name, p));
  const server = {
    p50: q('action_latency_seconds', 0.5),
    p95: q('action_latency_seconds', 0.95),
    p99: q('action_latency_seconds', 0.99),
  };
  const client = {
    p50: percentile(s.clientLatencyMs, 50),
    p95: percentile(s.clientLatencyMs, 95),
    p99: percentile(s.clientLatencyMs, 99),
  };
  const peakOf = (k: string): number | undefined => {
    const a = s.after.get(k);
    const p = s.peak.get(k);
    return a === undefined ? p : p === undefined ? a : Math.max(a, p);
  };
  const lag = peakOf('nodejs_eventloop_lag_p99_seconds');
  const oldest = peakOf('journal_oldest_unwritten_seconds');
  const cpuDelta =
    (s.after.get('process_cpu_seconds_total') ?? NaN) -
    (s.before.get('process_cpu_seconds_total') ?? NaN);
  const rss = s.after.get('process_resident_memory_bytes');
  const nonGame = [...s.rejects].reduce(
    (n, [code, c]) => (NON_GAME_REJECTS.has(code) ? n + c : n),
    0,
  );
  const r = {
    matches: s.matches,
    sockets: s.sockets,
    actions: s.clientLatencyMs.length,
    server,
    client,
    journalWriteP95Ms: q('journal_write_seconds', 0.95),
    eventLoopLagP99Ms: lag === undefined ? null : lag * 1000,
    journalOldestUnwrittenS: oldest ?? null,
    storagePaused: peakOf('storage_paused_matches') ?? 0,
    cpuShare: Number.isFinite(cpuDelta) && s.seconds > 0 ? cpuDelta / s.seconds : null,
    memoryShare: rss === undefined || s.vmMemoryBytes === null ? null : rss / s.vmMemoryBytes,
    nonGameRejects: nonGame,
    droppedSockets: s.droppedSockets,
    startFailures: s.startFailures,
  };
  const failures: string[] = [];
  const over = (v: number | null, limit: number, what: string): void => {
    if (v !== null && v > limit) failures.push(`${what} ${v.toFixed(1)} > ${limit}`);
  };
  over(r.server.p95, 100, 'server p95 ms');
  over(r.server.p99, 250, 'server p99 ms');
  over(r.eventLoopLagP99Ms, 50, 'event-loop lag p99 ms');
  over(r.journalOldestUnwrittenS, 2, 'oldest unwritten s');
  over(r.client.p95, 250, 'client p95 ms');
  over(r.cpuShare === null ? null : r.cpuShare * 100, 75, 'CPU %');
  over(r.memoryShare === null ? null : r.memoryShare * 100, 75, 'memory %');
  if (r.storagePaused > 0) failures.push(`storage paused matches ${r.storagePaused}`);
  if (nonGame > 0) failures.push(`non-game rejects ${nonGame}`);
  if (s.droppedSockets > 0) failures.push(`dropped sockets ${s.droppedSockets}`);
  if (s.startFailures > 0) failures.push(`matches not started ${s.startFailures}`);
  if (r.actions === 0) failures.push('no actions accepted');
  if (s.requireServer) {
    const missing = [
      ['server latency', r.server.p95],
      ['event-loop lag', r.eventLoopLagP99Ms],
      ['oldest unwritten', r.journalOldestUnwrittenS],
      ['CPU', r.cpuShare],
      ['memory', r.memoryShare],
    ].filter(([, v]) => v === null);
    if (missing.length > 0) failures.push(`not measured: ${missing.map(([w]) => w).join(', ')}`);
  }
  return { ...r, failures, pass: failures.length === 0 };
}

/** Spec #127 decision 4: the `release` scenario's HTTP calls answer within p95 300 ms and never with an error. */
export const HTTP_P95_LIMIT_MS = 300;

export function judgeHttp(r: StepResult, httpP95Ms: number | null, httpErrors: number): StepResult {
  const failures = [...r.failures];
  if (httpP95Ms === null) failures.push('not measured: HTTP');
  else if (httpP95Ms > HTTP_P95_LIMIT_MS)
    failures.push(`HTTP p95 ms ${httpP95Ms.toFixed(1)} > ${HTTP_P95_LIMIT_MS}`);
  if (httpErrors > 0) failures.push(`HTTP errors ${httpErrors}`);
  return { ...r, failures, pass: failures.length === 0 };
}

/** Capacity = the largest passing step × 0.7 (decision 3); null when no step passed. */
export function capacity(steps: readonly StepResult[]): number | null {
  let best: number | null = null;
  for (const s of steps) {
    if (!s.pass) break;
    best = s.matches;
  }
  return best === null ? null : Math.floor(best * 0.7);
}

const f = (v: number | null, digits = 0): string => (v === null ? '–' : v.toFixed(digits));

/** The two HTTP times next to each other; the limit reads the server's when there is one. */
function httpTable(steps: readonly StepResult[]): string[] {
  const rows = steps.flatMap((s) =>
    s.http === undefined
      ? []
      : [`| ${s.matches} | ${f(s.http.serverP95Ms)} | ${f(s.http.withNetworkP95Ms)} |`],
  );
  if (rows.length === 0) return [];
  return [
    '| Matches | HTTP p95 on the server, ms (limit 300) | HTTP p95 with the network, ms |',
    '| --- | --- | --- |',
    ...rows,
    '',
  ];
}

export function markdownReport(title: string, steps: readonly StepResult[]): string {
  const rows = steps.map(
    (s) =>
      `| ${s.matches} | ${s.sockets} | ${s.actions} | ${f(s.server.p50)} / ${f(s.server.p95)} / ${f(s.server.p99)} | ` +
      `${f(s.client.p50)} / ${f(s.client.p95)} / ${f(s.client.p99)} | ${f(s.journalWriteP95Ms)} | ` +
      `${f(s.journalOldestUnwrittenS, 1)} | ` +
      `${f(s.eventLoopLagP99Ms)} | ${f(s.cpuShare === null ? null : s.cpuShare * 100)} | ` +
      `${f(s.memoryShare === null ? null : s.memoryShare * 100)} | ${s.pass ? 'pass' : `fail: ${s.failures.join('; ')}`} |`,
  );
  const cap = capacity(steps);
  return [
    `# ${title}`,
    '',
    '| Matches | Sockets | Actions | Server p50/p95/p99 ms | Client p50/p95/p99 ms | Journal write p95 ms | Oldest unwritten s | Loop lag p99 ms | CPU % | Memory % | Result |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    ...rows,
    '',
    `Capacity (largest passing step × 0.7): ${cap === null ? 'none' : `${cap} matches`}`,
    '',
    'CPU % is process CPU time per wall-clock second (100 = one full core); the 75% rule reads it against one core.',
    '',
    ...httpTable(steps),
  ].join('\n');
}
