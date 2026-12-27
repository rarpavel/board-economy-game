// Daily health of the pull-request path to main (tech-lead 27.12): a flaky e2e-scripted test or a job that keeps
// growing was seen only days later (tablet-baselines retried on almost every run from 23.12 to 27.12). The CI job
// annotates each test that passed only on retry (`::warning title=flaky test::<test>`); this reads the last day of
// pull-request CI runs and names what needs a look. Pure helpers are exported for test/lint/ci-health.test.ts.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

/** A test retried in this many runs of a day is reported. */
export const FLAKY_RUNS = 2;
/** An e2e-scripted shard whose median run is longer than this many minutes is reported. */
export const SLOW_SHARD_MIN = 12;

/**
 * @param {readonly { title?: string | null; message?: string | null }[]} annotations of one check run
 * @returns {string[]} the tests that passed only on retry
 */
export function flakyTests(annotations) {
  return (
    annotations
      .filter(
        (a) => a.title === 'flaky test' && typeof a.message === 'string' && a.message.trim() !== '',
      )
      // Without the line and column: branches that edit the same spec file still count as the same test.
      .map((a) =>
        String(a.message)
          .trim()
          .replace(/(\.e2e\.ts):\d+:\d+/, '$1'),
      )
  );
}

/** @param {readonly number[]} values */
export function median(values) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * @param {readonly { run: number; minutes: number; flaky: readonly string[] }[]} jobs e2e-scripted jobs of one day
 * @returns {{ findings: string[]; runs: number; medianMin: number; slowestMin: number }}
 */
export function judge(jobs) {
  /** @type {Map<string, Set<number>>} */
  const flaky = new Map();
  for (const job of jobs)
    for (const test of job.flaky) {
      const runs = flaky.get(test) ?? new Set();
      runs.add(job.run);
      flaky.set(test, runs);
    }
  const findings = [];
  for (const [test, runs] of [...flaky].sort(
    (a, b) => b[1].size - a[1].size || a[0].localeCompare(b[0]),
  ))
    if (runs.size >= FLAKY_RUNS) findings.push(`flaky in ${runs.size} runs: ${test}`);
  const minutes = jobs.map((j) => j.minutes);
  const medianMin = median(minutes);
  if (medianMin > SLOW_SHARD_MIN)
    findings.push(
      `e2e-scripted shards took ${medianMin.toFixed(1)} min (median), over ${SLOW_SHARD_MIN} min`,
    );
  return {
    findings,
    runs: new Set(jobs.map((j) => j.run)).size,
    medianMin,
    slowestMin: minutes.length === 0 ? 0 : Math.max(...minutes),
  };
}

/** @param {string} path */
function api(path) {
  return JSON.parse(
    execFileSync('gh', ['api', path], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }),
  );
}

function main() {
  const repo = process.env.REPO;
  if (repo === undefined || repo === '') throw new Error('REPO is not set');
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString().slice(0, 19) + 'Z';
  /** @type {{ run: number; minutes: number; flaky: string[] }[]} */
  const jobs = [];
  for (let page = 1; page <= 10; page++) {
    // The CI workflow's own runs: a page of all runs holds the other workflows too and would end the paging early.
    const runs = api(
      `repos/${repo}/actions/workflows/ci.yml/runs?event=pull_request&status=completed&per_page=100&page=${page}&created=%3E${since}`,
    ).workflow_runs;
    for (const run of runs)
      for (const job of api(`repos/${repo}/actions/runs/${run.id}/jobs?per_page=100`).jobs) {
        if (
          !job.name.startsWith('e2e-scripted') ||
          job.started_at === null ||
          job.completed_at === null
        )
          continue;
        if (job.conclusion === 'skipped' || job.conclusion === 'cancelled') continue;
        const minutes = (Date.parse(job.completed_at) - Date.parse(job.started_at)) / 60000;
        const annotations = api(`repos/${repo}/check-runs/${job.id}/annotations?per_page=100`);
        jobs.push({ run: run.id, minutes, flaky: flakyTests(annotations) });
      }
    if (runs.length < 100) break;
  }
  const verdict = judge(jobs);
  console.log(
    `${verdict.runs} pull-request runs, ${jobs.length} e2e-scripted jobs, median ${verdict.medianMin.toFixed(1)} min, slowest ${verdict.slowestMin.toFixed(1)} min`,
  );
  for (const f of verdict.findings) console.log(`- ${f}`);
  // OUT: where the workflow reads the findings from; empty when the day was healthy.
  if (process.env.OUT !== undefined)
    writeFileSync(process.env.OUT, verdict.findings.map((f) => `- ${f}\n`).join(''));
}

if (import.meta.url === `file://${process.argv[1]}`) main();
