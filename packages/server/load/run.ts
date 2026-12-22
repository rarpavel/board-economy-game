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
import { newHttpStats, openApp, visitHub, type HttpStats } from './hub.ts';
import { guestToken, LoadPlayer, newStats, type PlayerStats } from './player.ts';
import {
  judgeHttp,
  judgeStep,
  markdownReport,
  NON_GAME_REJECTS,
  parsePrometheus,
  type Scrape,
  type StepResult,
} from './report.ts';

const SEATS = 4;
const STEPS = [25, 50, 100, 200, 400, 800];
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function scrape(url: string | null): Promise<Scrape> {
  if (url === null) return new Map();
  try {
    const res = await fetch(url);
    return parsePrometheus(await res.text());
  } catch (e) {
    console.error(`metrics scrape failed: ${(e as Error).message}`);
    return new Map();
  }
}

interface RunningMatch {
  readonly players: LoadPlayer[];
  /** Session tokens of the load clients (null = a server without auth). */
  readonly tokens: (string | null)[];
}

/** `play` = the room only (#76); `release` = the full player path around it (#127 decision 2). */
export type Scenario = 'play' | 'release';

/**
 * Two load clients (host + one by code) and two room bots; every 10th match (the first of each ten) gets a spectator.
 * A match that does not reach the table is a start failure; its sockets are closed before the error goes up.
 */
async function startMatch(
  endpoint: string,
  n: number,
  stats: PlayerStats,
  thinkMs: readonly [number, number],
  http: HttpStats | null,
): Promise<RunningMatch> {
  const players: LoadPlayer[] = [];
  const tokens: (string | null)[] = [];
  const make = async (): Promise<LoadPlayer> => {
    const token = await guestToken(endpoint, process.env['LOAD_ORIGIN'] ?? endpoint);
    if (http !== null && token !== null) await openApp(http, endpoint, token);
    const p = new LoadPlayer({ endpoint, token, thinkMs, stats });
    players.push(p);
    tokens.push(token);
    return p;
  };
  try {
    const host = await make();
    await host.create(SEATS);
    for (let i = 0; i < 300 && host.code === null; i++) await sleep(10);
    if (host.code === null) throw new Error('no room code');
    const guest = await make();
    await guest.join(host.code);
    host.start();
    for (let i = 0; i < 500 && !(host.started && guest.started); i++) await sleep(10);
    if (!host.started || !guest.started || host.matchId === null)
      throw new Error('match did not start');
    if (n % 10 === 0) await (await make()).spectate(host.matchId);
    return { players, tokens };
  } catch (e) {
    await Promise.all(players.map((p) => p.leave()));
    throw e;
  }
}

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
  // Spec #127 decision 4: in the release scenario the HTTP calls are part of the step's verdict.
  const judged = http === null ? result : judgeHttp(result, httpP95Ms, httpErrors);
  return { ...judged, policyErrors: stats.policyErrors, httpErrors, httpP95Ms };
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

/**
 * Waits until the previous step's matches are gone (left matches play on with bots until everyone is away for
 * ALL_GONE_MS), so they do not load the next step. Gives up after 5 min and says so.
 */
async function drained(metricsUrl: string): Promise<void> {
  for (let i = 0; i < 60; i++) {
    const active = (await scrape(metricsUrl)).get('matches_active');
    if (active === 0) return;
    await sleep(5_000);
  }
  console.error('matches of the previous step still active after 5 min; starting anyway');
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
    await drained(args.metrics);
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
} else {
  console.error(
    'usage: run.ts smoke|steps [--max N] [--seconds S] [--vm-mb MB] [--scenario play|release] [--keep-going]',
  );
  code = 2;
}
process.exit(code);
