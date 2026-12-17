/**
 * Weekly error-budget report (#128 decision 2): reads the last full weeks (Europe/Kyiv) from Fly's Prometheus and
 * Sentry and prints the four SLOs per week as Markdown. Exit 0 always when the sources answered (a failing week is
 * a result, not an error); exit 2 when a source could not be read or a setting is missing.
 *
 *   FLY_ORG=… FLY_APP=… FLY_METRICS_TOKEN=… SENTRY_ORG=… SENTRY_READ_TOKEN=… SENTRY_UPTIME_MONITOR_ID=… \
 *     pnpm --filter @rollisle/server slo-report --weeks 2 [--out report.md]
 *
 * Optional: SENTRY_CLIENT_PROJECT (crash row; without it «no data»), SENTRY_CRASH_QUERY (default
 * `boundary:react`), SLO_PLANNED_WINDOWS (JSON `[{"from":"ISO","to":"ISO"}]`, planned drain deploys of #72).
 */
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readWeek, type SourceConfig } from '../src/ops/slo-sources.ts';
import { judgeWeek, lastFullWeeks, markdownWeeks, passingStreak } from '../src/ops/slo.ts';

const { values } = parseArgs({
  options: { weeks: { type: 'string', default: '2' }, out: { type: 'string' } },
});

const need = (k: string): string => {
  const v = process.env[k];
  if (v === undefined || v.trim() === '') {
    console.error(`${k} is not set (docs/ops/README.md, error budget)`);
    process.exit(2);
  }
  return v.trim();
};

function planned(): SourceConfig['planned'] {
  const raw = process.env['SLO_PLANNED_WINDOWS'];
  if (raw === undefined || raw.trim() === '') return [];
  const list = JSON.parse(raw) as { from: string; to: string }[];
  return list.map((p) => ({ from: Date.parse(p.from), to: Date.parse(p.to) }));
}

const config: SourceConfig = {
  flyOrg: need('FLY_ORG'),
  flyApp: need('FLY_APP'),
  flyToken: need('FLY_METRICS_TOKEN'),
  sentryOrg: need('SENTRY_ORG'),
  sentryToken: need('SENTRY_READ_TOKEN'),
  uptimeMonitorId: need('SENTRY_UPTIME_MONITOR_ID'),
  clientProject: process.env['SENTRY_CLIENT_PROJECT']?.trim() || null,
  crashQuery: process.env['SENTRY_CRASH_QUERY']?.trim() || 'boundary:react',
  planned: planned(),
};

const count = Math.max(1, Math.min(8, Number(values.weeks)));
try {
  const results = [];
  for (const week of lastFullWeeks(Date.now(), count))
    results.push(judgeWeek(await readWeek(config, week)));
  const md = markdownWeeks(results);
  console.log(md);
  if (values.out !== undefined) writeFileSync(values.out, md);
  console.log(`streak=${passingStreak(results)}`);
} catch (e) {
  console.error(`slo-report: ${(e as Error).message}`);
  process.exit(2);
}
