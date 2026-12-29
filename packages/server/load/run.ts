/**
 * Load runner (spec #76): `steps` drives a target server through concurrency steps and writes a JSON + Markdown
 * report; `smoke` starts a local server (with DATABASE_URL when set) and plays a few matches, failing on any
 * non-game rejection, dropped socket or a run without accepted actions. Randomness only via crypto.
 *
 *   pnpm --filter @rollisle/server load:smoke [--scenario release]
 *   LOAD_TARGET=https://<staging>.fly.dev LOAD_METRICS=http://<machine>.vm.<app>.internal:9091/metrics \
 *     pnpm --filter @rollisle/server load:steps --max 800
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { newHttpStats, visitHub } from './hub.ts';
import { drained, type RunningMatch, type Scenario, scrape, sleep, startMatch } from './match.ts';
import { newStats } from './player.ts';
import { release } from './release.ts';
import { missingTimes, serverTimes } from './server-times.ts';
import {
  judgeHttp,
  judgeStep,
  markdownReport,
  NON_GAME_REJECTS,
  percentile,
  type Scrape,
  type StepResult,
} from './report.ts';

const STEPS = [25, 50, 100, 200, 400, 800];

/** Gauges that must hold during the whole step, not only at its end (decision 3): sampled, the maximum kept. */
const PEAK_SERIES = [
  'journal_oldest_unwritten_seconds',
  'storage_paused_matches',
  'nodejs_eventloop_lag_p99_seconds',
] as const;
const SAMPLE_MS = 5_000;

export interface StepOptions {
  readonly endpoint: string;
  readonly metricsUrl: string | null;
  readonly matches: number;
  readonly seconds: number;
  readonly thinkMs: readonly [number, number];
  readonly vmMemoryBytes: number | null;
  /** Staging steps: a server metric that was not measured fails the step instead of passing it. */
  readonly requireServer: boolean;
  readonly scenario?: Scenario;
}

export async function runStep(
  o: StepOptions,
): Promise<StepResult & { policyErrors: number; httpErrors: number; httpP95Ms: number | null }> {
  const stats = newStats();
  const http = o.scenario === 'release' ? newHttpStats() : null;
  const before = await scrape(o.metricsUrl);
  const t0 = performance.now();
  const peak = new Map<string, number>();
  const keepPeaks = (sc: Scrape): void => {
    for (const k of PEAK_SERIES) {
      const v = sc.get(k);
      if (v !== undefined) peak.set(k, Math.max(peak.get(k) ?? v, v));
    }
  };
  let sampling = o.metricsUrl !== null;
  const sampler = (async () => {
    while (sampling) {
      await sleep(SAMPLE_MS);
      if (sampling) keepPeaks(await scrape(o.metricsUrl));
    }
  })();
  // Staggered over the first minute (or a third of a short step).
  const spread = Math.min(60_000, (o.seconds * 1000) / 3);
  const running: RunningMatch[] = [];
  const starts: Promise<void>[] = [];
  let startFailures = 0;
  for (let i = 0; i < o.matches; i++) {
    const at = (spread * i) / o.matches;
    starts.push(
      sleep(at)
        .then(() => startMatch(o.endpoint, i, stats, o.thinkMs, http))
        .then(
          (m) => {
            running.push(m);
          },
          (e: unknown) => {
            startFailures += 1;
            console.error(`match ${i} did not start: ${(e as Error).message}`);
          },
        ),
    );
  }
  await Promise.all(starts);
  const left = o.seconds * 1000 - (performance.now() - t0);
  if (left > 0) await sleep(left);
  sampling = false;
  await sampler;
  const after = await scrape(o.metricsUrl);
  keepPeaks(after);
  const sockets = running.reduce((n, m) => n + m.players.length, 0);
  await Promise.all(running.flatMap((m) => m.players.map((p) => p.leave())));
  if (http !== null) {
    // Spread like the starts: people reach the hub when their own match ends, not all in one instant, and a burst
    // of every hub call at once would measure the generator's shape instead of the server.
    const tokens = running.flatMap((m) => m.tokens.filter((tok) => tok !== null));
    await Promise.all(
      tokens.map((tok, i) =>
        sleep((spread * i) / tokens.length).then(() => visitHub(http, o.endpoint, tok)),
      ),
    );
  }
  const result = judgeStep({
    matches: o.matches,
    sockets,
    seconds: (performance.now() - t0) / 1000,
    clientLatencyMs: stats.latencyMs,
    rejects: stats.rejects,
    droppedSockets: stats.dropped,
    startFailures,
    before,
    after,
    peak,
    vmMemoryBytes: o.vmMemoryBytes,
    requireServer: o.requireServer,
  });
  if (stats.firstPolicyError !== null) console.error('first policy error:', stats.firstPolicyError);
  console.log('rejects by code:', JSON.stringify(Object.fromEntries(stats.rejects)));
  const httpErrors = http === null ? 0 : [...http.httpErrors.values()].reduce((a, b) => a + b, 0);
  const httpP95Ms = http === null || http.httpMs.length === 0 ? null : p95(http.httpMs);
  if (http !== null)
    console.log(
      `http: ${http.httpMs.length} calls, p95 ${httpP95Ms?.toFixed(0) ?? '-'} ms, errors`,
      JSON.stringify(Object.fromEntries(http.httpErrors)),
    );
  if (http === null) return { ...result, policyErrors: stats.policyErrors, httpErrors, httpP95Ms };
  // Spec #127 decision 4: in the release scenario the HTTP calls are part of the step's verdict. The limit reads the
  // time on the server; without an access log (local runs) the generator's.
  const times = await serverTimes();
  const calls = http.calls.map((c) => ({ ...c, serverMs: times?.get(c.id) ?? null }));
  const own = calls.flatMap((c) => (c.serverMs === null ? [] : [c.serverMs]));
  const missing = times === undefined ? null : missingTimes(calls);
  const httpServerP95Ms = times === undefined ? null : percentile(own, 95);
  const judged = judgeHttp(result, times === undefined ? httpP95Ms : httpServerP95Ms, httpErrors);
  const failures = missing === null ? judged.failures : [...judged.failures, missing];
  return {
    ...judged,
    failures,
    pass: failures.length === 0,
    http: { serverP95Ms: httpServerP95Ms, withNetworkP95Ms: httpP95Ms },
    policyErrors: stats.policyErrors,
    httpErrors,
    httpP95Ms,
  };
}

function writeReport(dir: string, title: string, steps: readonly StepResult[]): void {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'report.json'), JSON.stringify(steps, null, 2));
  writeFileSync(join(dir, 'report.md'), markdownReport(title, steps));
  console.log(markdownReport(title, steps));
}

async function waitHealthy(endpoint: string, child: ChildProcess): Promise<void> {
  for (let i = 0; i < 300; i++) {
    if (child.exitCode !== null) throw new Error(`server exited ${child.exitCode}`);
    try {
      if ((await fetch(`${endpoint}/healthz`)).ok) return;
    } catch {
      // not up yet
    }
    await sleep(100);
  }
  throw new Error('server did not become healthy');
}

const p95 = (xs: readonly number[]): number => {
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? 0;
};

/**
 * Smoke: local server, 5 matches, short think times. Fails only on what is never a game answer; the `release`
 * scenario (#127) also fails on any error answer of the HTTP calls around the match.
 */
async function smoke(seconds: number, scenario: Scenario): Promise<number> {
  const port = 20_000 + (process.pid % 10_000);
  const metricsPort = port + 1;
  const endpoint = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [join(import.meta.dirname, '..', 'src', 'main.ts')], {
    env: {
      ...process.env,
      PORT: String(port),
      METRICS_PORT: String(metricsPort),
      METRICS_HOST: '127.0.0.1',
      BETTER_AUTH_SECRET:
        process.env['BETTER_AUTH_SECRET'] ?? 'load-smoke-only-not-a-secret-0123456789',
    },
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  try {
    await waitHealthy(endpoint, child);
    const r = await runStep({
      endpoint,
      metricsUrl: `http://127.0.0.1:${metricsPort}/metrics`,
      matches: 5,
      seconds,
      thinkMs: [200, 800],
      vmMemoryBytes: null,
      requireServer: false,
      scenario,
    });
    writeReport(join(import.meta.dirname, 'out', `smoke-${scenario}`), `Load smoke (${scenario})`, [
      r,
    ]);
    // A server without auth gives no session, so the release calls would not run at all: not a pass.
    const noHttp = scenario === 'release' && r.httpP95Ms === null ? 1 : 0;
    const bad = r.nonGameRejects + r.droppedSockets + r.policyErrors + r.httpErrors + noHttp;
    if (bad > 0 || r.actions === 0) {
      console.error(
        `load smoke failed: non-game rejects ${r.nonGameRejects}, dropped ${r.droppedSockets}, ` +
          `policy errors ${r.policyErrors}, http errors ${r.httpErrors}${noHttp > 0 ? ' (no http calls)' : ''}, actions ${r.actions} (non-game codes: ${[...NON_GAME_REJECTS].join(', ')})`,
      );
      return 1;
    }
    console.log(`load smoke passed: ${r.actions} actions accepted`);
    return 0;
  } finally {
    child.kill('SIGKILL');
  }
}

async function steps(args: {
  target: string;
  metrics: string;
  max: number;
  seconds: number;
  vmMb: number;
  /** Run every step up to `max` even after a failing one: shows how the numbers grow past the first failure. */
  keepGoing: boolean;
}): Promise<number> {
  const results: StepResult[] = [];
  for (const matches of STEPS.filter((s) => s <= args.max)) {
    await drained([args.metrics]);
    console.log(`step: ${matches} matches for ${args.seconds} s`);
    const r = await runStep({
      endpoint: args.target,
      metricsUrl: args.metrics,
      matches,
      seconds: args.seconds,
      thinkMs: [2000, 8000],
      vmMemoryBytes: args.vmMb * 1024 * 1024,
      requireServer: true,
      scenario,
    });
    results.push(r);
    if (!r.pass && !args.keepGoing) break;
  }
  writeReport(
    join(import.meta.dirname, 'out', 'steps'),
    'Load test: capacity of one machine',
    results,
  );
  return 0;
}

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    max: { type: 'string', default: '800' },
    seconds: { type: 'string' },
    'vm-mb': { type: 'string' },
    scenario: { type: 'string', default: 'play' },
    'keep-going': { type: 'boolean', default: false },
    // release: the soak's size, and when (seconds from the start) the spike, the deploy and the restart happen
    matches: { type: 'string', default: '100' },
    spike: { type: 'string', default: '50' },
    'spike-at': { type: 'string' },
    'deploy-at': { type: 'string' },
    'restart-at': { type: 'string' },
    think: { type: 'string', default: '2000-8000' },
    'limit-min': { type: 'string', default: '20' },
    // release: the first matches arrive evenly over this many seconds (default: the first minute)
    ramp: { type: 'string' },
    // release: seconds the last matches may take to end by themselves after the soak (default: a whole time limit)
    'wind-down': { type: 'string' },
  },
});
const mode = positionals[0];
let code: number;
if (values.scenario !== 'play' && values.scenario !== 'release')
  throw new Error('--scenario play|release');
const scenario: Scenario = values.scenario;
if (mode === 'smoke') {
  code = await smoke(Number(values.seconds ?? '90'), scenario);
} else if (mode === 'steps') {
  const target = process.env['LOAD_TARGET'];
  const metrics = process.env['LOAD_METRICS'];
  const vmMb = Number(values['vm-mb']);
  // Decision 3 judges the server too: without its metrics and VM size a step could pass on client numbers alone.
  if (target === undefined || target === '') throw new Error('LOAD_TARGET is not set');
  if (metrics === undefined || metrics === '') throw new Error('LOAD_METRICS is not set');
  if (!(vmMb > 0)) throw new Error('--vm-mb <VM memory in MB> is required');
  code = await steps({
    // The SDK takes either form; guest sign-in needs HTTP(S).
    target: target.replace(/^ws(s?):/, 'http$1:'),
    metrics,
    max: Number(values.max),
    seconds: Number(values.seconds ?? '600'),
    vmMb,
    keepGoing: values['keep-going'],
  });
} else if (mode === 'release') {
  const target = process.env['LOAD_TARGET'];
  const metrics = (process.env['LOAD_METRICS'] ?? '').split(',').filter((u) => u !== '');
  const vmMb = Number(values['vm-mb']);
  const second = (v: string | undefined): number | null => (v === undefined ? null : Number(v));
  const [lo, hi] = values.think.split('-').map(Number);
  const deployAt = second(values['deploy-at']);
  const restartAt = second(values['restart-at']);
  const spikeAt = second(values['spike-at']);
  const rampS = second(values.ramp);
  const windDownS = second(values['wind-down']);
  const deployCmd = process.env['LOAD_DEPLOY_CMD'] ?? '';
  const restartCmd = process.env['LOAD_RESTART_CMD'] ?? '';
  if (target === undefined || target === '') throw new Error('LOAD_TARGET is not set');
  if (metrics.length === 0) throw new Error('LOAD_METRICS is not set (one URL per server slot)');
  if (!(vmMb > 0)) throw new Error('--vm-mb <memory of one server in MB> is required');
  if (lo === undefined || hi === undefined || !(lo >= 0) || !(hi >= lo))
    throw new Error('--think <min>-<max> ms');
  if (deployAt !== null && deployCmd === '') throw new Error('LOAD_DEPLOY_CMD is not set');
  if (restartAt !== null && restartCmd === '') throw new Error('LOAD_RESTART_CMD is not set');
  if ([deployAt, restartAt, spikeAt].some((v) => v !== null && !(v >= 0)))
    throw new Error('--spike-at, --deploy-at, --restart-at take seconds from the start');
  if (rampS !== null && !(rampS >= 0)) throw new Error('--ramp takes seconds');
  if (windDownS !== null && !(windDownS >= 0)) throw new Error('--wind-down takes seconds');
  code = await release({
    target: target.replace(/^ws(s?):/, 'http$1:'),
    metrics,
    matches: Number(values.matches),
    seconds: Number(values.seconds ?? '7200'),
    thinkMs: [lo, hi],
    limitMin: Number(values['limit-min']),
    ...(rampS === null ? {} : { rampS }),
    ...(windDownS === null ? {} : { windDownS }),
    spike: spikeAt === null ? null : { at: spikeAt, matches: Number(values.spike) },
    deploy: deployAt === null ? null : { at: deployAt, cmd: deployCmd },
    restart: restartAt === null ? null : { at: restartAt, cmd: restartCmd },
    vmMemoryBytes: vmMb * 1024 * 1024,
    out: join(import.meta.dirname, 'out', 'release'),
  });
} else {
  console.error(
    'usage: run.ts smoke|steps|release [--max N] [--seconds S] [--vm-mb MB] [--scenario play|release] [--keep-going]\n' +
      '  release: [--matches N] [--ramp S] [--wind-down S] [--spike N --spike-at S] [--deploy-at S] [--restart-at S] [--think MIN-MAX] [--limit-min M]',
  );
  code = 2;
}
process.exit(code);
