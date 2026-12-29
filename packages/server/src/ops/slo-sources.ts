/**
 * Reads the error-budget inputs (#128 decision 2) for one week: Fly's managed Prometheus (query API,
 * `https://api.fly.io/prometheus/<org>/api/v1/…`, read-only token from `fly tokens create readonly`, header
 * `Authorization: FlyV1 <token>`) and the Sentry API (uptime-stats and error events, token with org:read).
 * Every call is a read; nothing here writes anywhere.
 */
import type { UptimeBucket, Week, WeekInput } from './slo.ts';

export interface SentryConfig {
  readonly sentryOrg: string;
  readonly sentryToken: string;
  readonly fetch?: typeof fetch;
}

export interface SourceConfig extends SentryConfig {
  readonly flyOrg: string;
  readonly flyApp: string;
  readonly flyToken: string;
  /** Uptime monitor (detector) id of `GET /healthz`. */
  readonly uptimeMonitorId: string;
  /** Client project slug; null until the client part of #74 ships (crash row = no data). */
  readonly clientProject: string | null;
  /** Sentry search for React error-boundary events. */
  readonly crashQuery: string;
  /** Planned drain deploys (#72). */
  readonly planned: readonly { readonly from: number; readonly to: number }[];
}

interface PromVector {
  readonly metric: Readonly<Record<string, string>>;
  readonly value: readonly [number, string];
}
interface PromMatrix {
  readonly metric: Readonly<Record<string, string>>;
  readonly values: readonly (readonly [number, string])[];
}

async function getJson(f: typeof fetch, url: string, auth: string): Promise<unknown> {
  const res = await f(url, { headers: { authorization: auth, accept: 'application/json' } });
  if (!res.ok) throw new Error(`${new URL(url).host}${new URL(url).pathname}: HTTP ${res.status}`);
  return res.json();
}

function flyAuth(token: string): string {
  // `fly tokens create …` tokens already start with «FlyV1 »; a bare token gets the scheme.
  return token.startsWith('FlyV1 ') ? token : `FlyV1 ${token}`;
}

async function promQuery(c: SourceConfig, query: string, at: number): Promise<PromVector[]> {
  const u = new URL(`https://api.fly.io/prometheus/${encodeURIComponent(c.flyOrg)}/api/v1/query`);
  u.searchParams.set('query', query);
  u.searchParams.set('time', String(at / 1000));
  const body = (await getJson(c.fetch ?? fetch, u.toString(), flyAuth(c.flyToken))) as {
    data: { result: PromVector[] };
  };
  return body.data.result;
}

async function promRange(
  c: SourceConfig,
  query: string,
  from: number,
  to: number,
  stepS: number,
): Promise<PromMatrix[]> {
  const u = new URL(
    `https://api.fly.io/prometheus/${encodeURIComponent(c.flyOrg)}/api/v1/query_range`,
  );
  u.searchParams.set('query', query);
  u.searchParams.set('start', String(from / 1000));
  u.searchParams.set('end', String(to / 1000));
  u.searchParams.set('step', `${stepS}s`);
  const body = (await getJson(c.fetch ?? fetch, u.toString(), flyAuth(c.flyToken))) as {
    data: { result: PromMatrix[] };
  };
  return body.data.result;
}

const num = (s: string | undefined): number | null => {
  const v = Number(s);
  return s === undefined || !Number.isFinite(v) ? null : v;
};

/** Sentry uptime-stats buckets: a bucket failed when any check in it failed. */
export function parseUptimeStats(
  body: unknown,
  monitorId: string,
  bucketMs: number,
): UptimeBucket[] {
  const series = (body as Record<string, unknown>)[monitorId];
  if (!Array.isArray(series)) return [];
  const out: UptimeBucket[] = [];
  for (const item of series) {
    if (!Array.isArray(item) || typeof item[0] !== 'number') continue;
    const counts = (item[1] ?? {}) as Record<string, unknown>;
    let checks = 0;
    let failures = 0;
    for (const [k, v] of Object.entries(counts)) {
      if (typeof v !== 'number') continue;
      checks += v;
      if (k.startsWith('failure')) failures += v;
    }
    out.push({ at: item[0] * 1000, ms: bucketMs, checks, failed: failures > 0 });
  }
  return out;
}

/** The outside view of a week: Sentry's uptime monitor, one bucket a minute. */
export async function readUptime(
  c: SentryConfig,
  monitorId: string,
  week: Week,
): Promise<UptimeBucket[]> {
  const u = new URL(
    `https://sentry.io/api/0/organizations/${encodeURIComponent(c.sentryOrg)}/uptime-stats/`,
  );
  u.searchParams.set('uptimeDetectorId', monitorId);
  u.searchParams.set('since', String(Math.floor(week.start / 1000)));
  u.searchParams.set('until', String(Math.floor(week.end / 1000)));
  u.searchParams.set('resolution', '1m');
  const body = await getJson(c.fetch ?? fetch, u.toString(), `Bearer ${c.sentryToken}`);
  return parseUptimeStats(body, monitorId, 60_000);
}

/** React error-boundary events of the client project in a week. */
export async function readCrashes(
  c: SentryConfig,
  clientProject: string,
  crashQuery: string,
  week: Week,
): Promise<number> {
  const u = new URL(
    `https://sentry.io/api/0/organizations/${encodeURIComponent(c.sentryOrg)}/events/`,
  );
  u.searchParams.set('field', 'count()');
  u.searchParams.set('dataset', 'errors');
  u.searchParams.set('query', `project:${clientProject} ${crashQuery}`);
  u.searchParams.set('start', new Date(week.start).toISOString());
  u.searchParams.set('end', new Date(week.end).toISOString());
  const body = (await getJson(c.fetch ?? fetch, u.toString(), `Bearer ${c.sentryToken}`)) as {
    data?: { 'count()'?: number }[];
  };
  return body.data?.[0]?.['count()'] ?? 0;
}

export async function readWeek(c: SourceConfig, week: Week): Promise<WeekInput> {
  const app = `app="${c.flyApp.replace(/["\\]/g, '')}"`;
  const span = `${Math.round((week.end - week.start) / 1000)}s`;

  const finished = { normal: 0, noHumans: 0, abandoned: 0 };
  for (const r of await promQuery(
    c,
    `sum by (how) (increase(matches_finished_total{${app}}[${span}]))`,
    week.end,
  )) {
    const v = Math.round(num(r.value[1]) ?? 0);
    if (r.metric['how'] === 'normal') finished.normal += v;
    else if (r.metric['how'] === 'no_humans') finished.noHumans += v;
    else if (r.metric['how'] === 'abandoned') finished.abandoned += v;
  }

  const p95 = await promQuery(
    c,
    `histogram_quantile(0.95, sum by (le) (increase(action_latency_seconds_bucket{${app}}[${span}])))`,
    week.end,
  );
  const series = await promRange(
    c,
    `histogram_quantile(0.95, sum by (le) (rate(action_latency_seconds_bucket{${app}}[5m])))`,
    week.start,
    week.end - 60_000,
    60,
  );
  const p95Series = (series[0]?.values ?? []).map(([, v]) => num(v));

  const uptime = await readUptime(c, c.uptimeMonitorId, week);
  const clientCrashes =
    c.clientProject === null ? null : await readCrashes(c, c.clientProject, c.crashQuery, week);

  return {
    week,
    finished,
    actionP95S: num(p95[0]?.value[1]),
    p95Series,
    uptime,
    planned: c.planned.filter((p) => p.to > week.start && p.from < week.end),
    clientCrashes,
  };
}
