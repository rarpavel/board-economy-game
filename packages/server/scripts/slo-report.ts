/**
 * Weekly error-budget report (#128 decision 2): judges the last full weeks (Europe/Kyiv) and prints the four SLOs per
 * week as Markdown. Exit 0 always when the sources answered (a failing week, or one without data, is a result, not an
 * error); exit 2 when a source could not be read or a setting is missing.
 *
 *   pnpm --filter @rollisle/server slo-report --samples samples.tsv [--weeks 2] [--out report.md]
 *     production, one VPS (ADR 0009): the file is `rollisle-slo print` of the VPS
 *   FLY_ORG=… FLY_APP=… FLY_METRICS_TOKEN=… SENTRY_ORG=… SENTRY_READ_TOKEN=… SENTRY_UPTIME_MONITOR_ID=… \
 *     pnpm --filter @rollisle/server slo-report
 *     the unused Fly setup
 *
 * Optional with --samples: SENTRY_ORG and SENTRY_READ_TOKEN, with them SENTRY_UPTIME_MONITOR_ID (availability seen
 * from outside instead of the VPS's own samples) and SENTRY_CLIENT_PROJECT (crash row; without it «no data»).
 * Optional always: SENTRY_CRASH_QUERY (default `boundary:react`), SLO_PLANNED_WINDOWS (JSON
 * `[{"from":"ISO","to":"ISO"}]`, planned downtime).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import {
  readCrashes,
  readUptime,
  readWeek,
  type SentryConfig,
  type SourceConfig,
} from '../src/ops/slo-sources.ts';
import {
  countersCover,
  coversWeek,
  parseSamples,
  peakLoad,
  weekFromSamples,
} from '../src/ops/slo-vps.ts';
import {
  judgeWeek,
  lastFullWeeks,
  markdownWeeks,
  passingStreak,
  type Week,
  type WeekInput,
} from '../src/ops/slo.ts';

const { values } = parseArgs({
  options: {
    weeks: { type: 'string', default: '2' },
    out: { type: 'string' },
    samples: { type: 'string' },
  },
});

const optional = (k: string): string | null => process.env[k]?.trim() || null;
const need = (k: string): string => {
  const v = optional(k);
  if (v === null) {
    console.error(`${k} is not set (docs/ops/README.md, error budget)`);
    process.exit(2);
  }
  return v;
};

function planned(): SourceConfig['planned'] {
  const raw = optional('SLO_PLANNED_WINDOWS');
  if (raw === null) return [];
  const list = JSON.parse(raw) as { from: string; to: string }[];
  return list.map((p) => ({ from: Date.parse(p.from), to: Date.parse(p.to) }));
}

const crashQuery = optional('SENTRY_CRASH_QUERY') ?? 'boundary:react';
/** Why a row has no data; under the tables, so that nobody takes a missing source for a quiet week. */
const notes: string[] = [];

function fromFly(): (week: Week) => Promise<WeekInput> {
  const config: SourceConfig = {
    flyOrg: need('FLY_ORG'),
    flyApp: need('FLY_APP'),
    flyToken: need('FLY_METRICS_TOKEN'),
    sentryOrg: need('SENTRY_ORG'),
    sentryToken: need('SENTRY_READ_TOKEN'),
    uptimeMonitorId: need('SENTRY_UPTIME_MONITOR_ID'),
    clientProject: optional('SENTRY_CLIENT_PROJECT'),
    crashQuery,
    planned: planned(),
  };
  return (week) => readWeek(config, week);
}

function fromVps(file: string): (week: Week) => Promise<WeekInput> {
  const text = readFileSync(file, 'utf8');
  const samples = parseSamples(text);
  const first = samples.up[0];
  if (first === undefined)
    notes.push(
      'The server has no samples yet: `rollisle-slo` starts with the next run of deploy/playtest/install.sh.',
    );
  const org = optional('SENTRY_ORG');
  const token = optional('SENTRY_READ_TOKEN');
  const sentry: SentryConfig | null =
    org === null || token === null ? null : { sentryOrg: org, sentryToken: token };
  const monitor = optional('SENTRY_UPTIME_MONITOR_ID');
  const project = optional('SENTRY_CLIENT_PROJECT');
  if (sentry === null || project === null)
    notes.push(
      'Client crashes are not measured: the secret `SENTRY_READ_TOKEN` and the variables `SENTRY_ORG` and `SENTRY_CLIENT_PROJECT` are needed (docs/ops/README.md, one-time setup 6).',
    );
  if (sentry === null || monitor === null)
    notes.push(
      'Availability is measured on the server itself, through its public address; a failure of the network in front of it is not seen.',
    );
  return async (week) => {
    const peak = peakLoad(text, week);
    if (peak !== null)
      notes.push(
        `Week of ${week.label}: at the busiest minute ${peak.matches} matches and ${peak.people} people` +
          (peak.capacity === null ? '' : `, of about ${peak.capacity} matches the server holds`) +
          ' (docs/ops/capacity.md).',
      );
    if (first !== undefined && !coversWeek(samples, week))
      notes.push(
        `Week of ${week.label}: not judged, the samples begin on ${new Date(first.at).toISOString()}.`,
      );
    else if (first !== undefined && !countersCover(samples, week))
      notes.push(
        `Week of ${week.label}: matches and latency are not judged, a game slot did not give its counters for more than 5% of the week.`,
      );
    const own = weekFromSamples(samples, week);
    return {
      week,
      ...own,
      uptime:
        sentry === null || monitor === null ? own.uptime : await readUptime(sentry, monitor, week),
      planned: planned().filter((p) => p.to > week.start && p.from < week.end),
      clientCrashes:
        sentry === null || project === null
          ? null
          : await readCrashes(sentry, project, crashQuery, week),
    };
  };
}

const count = Math.max(1, Math.min(8, Number(values.weeks)));
try {
  const read = values.samples === undefined ? fromFly() : fromVps(values.samples);
  const results = [];
  for (const week of lastFullWeeks(Date.now(), count)) results.push(judgeWeek(await read(week)));
  const md = [markdownWeeks(results), ...notes.map((n) => `- ${n}\n`)].join(
    notes.length > 0 ? '\n' : '',
  );
  console.log(md);
  if (values.out !== undefined) writeFileSync(values.out, md);
  console.log(`streak=${passingStreak(results)}`);
} catch (e) {
  console.error(`slo-report: ${(e as Error).message}`);
  process.exit(2);
}
