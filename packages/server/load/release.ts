/**
 * Release run (spec #127 decision 3): one long soak at the release target with a spike, a deploy and a restart of the
 * game server under it. The pool keeps `matches` matches running: a finished match is followed by the hub calls and
 * a new match, like players who stay for another game. The deploy and the restart are commands of the operator's
 * side (LOAD_DEPLOY_CMD, LOAD_RESTART_CMD: deploy/loadtest); this client only sees what players would see.
 *
 * Every SAMPLE_MS one row of the timeline is kept (client counters and each server slot's gauges); the verdict of
 * each phase is computed from the rows by `judgeRelease` (pure, release.test.ts).
 */
import { exec } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { type HttpStats, newHttpStats, visitHub } from './hub.ts';
import { drained, type RunningMatch, scrape, sleep, startMatch } from './match.ts';
import { LoadPlayer, newStats, type PlayerStats } from './player.ts';
import { HTTP_P95_LIMIT_MS, NON_GAME_REJECTS, percentile } from './report.ts';

const SAMPLE_MS = 5_000;
/** A match whose clients got no state for this long is counted as stalled and left. */
const STALL_MS = 300_000;
/** How long the spike's matches take to arrive (decision 3: +50 matches in 2 min). */
const SPIKE_RAMP_S = 120;
/** After the deploy command ended: Caddy needs a health interval (3 s) to see the old slot refuse new players. */
const ROUTE_PROBE_AFTER_S = 10;
/** Every slot silent for this many samples: the stack is gone (the watchdog stopped it), nothing left to measure. */
const GONE_SAMPLES = 12;
/** Memory of a server process may grow this much over the quiet part of the soak (decision 3). */
const MEMORY_GROWTH_LIMIT = 0.1;
const ROUTE_PROBES = 3;

export interface ReleaseArgs {
  readonly target: string;
  /** One metrics URL per server slot. */
  readonly metrics: readonly string[];
  readonly matches: number;
  readonly seconds: number;
  readonly thinkMs: readonly [number, number];
  /** Time limit of every match, minutes: the short mode, so that seats cycle and a drained slot empties (#127). */
  readonly limitMin: number;
  readonly spike: { readonly at: number; readonly matches: number } | null;
  readonly deploy: { readonly at: number; readonly cmd: string } | null;
  readonly restart: { readonly at: number; readonly cmd: string } | null;
  readonly vmMemoryBytes: number;
  readonly out: string;
}

/** One server slot at one sample; `up` = its metrics answered. */
export interface SlotSample {
  readonly up: boolean;
  readonly matches: number;
  readonly lagMs: number | null;
  readonly rssBytes: number | null;
}

/** Counters are totals since the start of the run; `latency` and `http` are how many samples existed. */
export interface Row {
  readonly t: number;
  readonly live: number;
  readonly started: number;
  readonly finished: number;
  readonly startFailures: number;
  readonly stalled: number;
  readonly dropped: number;
  readonly rejoined: number;
  readonly lostSeats: number;
  readonly nonGameRejects: number;
  readonly latency: number;
  readonly http: number;
  readonly httpErrors: number;
  /** CPU of this generator process, share of one core over the sample. */
  readonly generatorCpu: number;
  readonly slots: readonly SlotSample[];
}

export interface CommandResult {
  /** When the command was started and when it returned (null = still running), seconds of the run. */
  readonly at: number;
  readonly doneAt: number | null;
  readonly code: number;
  readonly output: string;
}

export interface ReleaseData {
  readonly args: Omit<ReleaseArgs, 'target' | 'metrics' | 'out'>;
  readonly rows: readonly Row[];
  readonly latencyMs: readonly number[];
  readonly httpMs: readonly number[];
  readonly rejoinMs: readonly number[];
  readonly deploy: (CommandResult & { probes: number; probesFailed: number }) | null;
  readonly restart: CommandResult | null;
  /** Median of a few `/healthz` calls before the load: what the network alone adds to every number seen from here. */
  readonly networkMs: number | null;
  /** The run ended early because no slot answered any more. */
  readonly stackGone: boolean;
}

export interface PhaseResult {
  readonly name: 'soak' | 'spike' | 'deploy' | 'restart';
  readonly pass: boolean;
  readonly failures: readonly string[];
  readonly numbers: Readonly<Record<string, number | string | null>>;
}

const QUIET_AFTER_EVENT_S = 180;

/** Decision 3 of #127, as far as a client and the server's gauges can see it. */
export function judgeRelease(d: ReleaseData): PhaseResult[] {
  const rows = d.rows;
  const last = rows[rows.length - 1];
  if (last === undefined) return [];
  const at = (t: number): Row => rows.findLast((r) => r.t <= t) ?? (rows[0] as Row);
  const delta = (k: keyof Omit<Row, 'slots'>, from: number, to: number): number =>
    at(to)[k] - at(from)[k];
  const lat = (from: number, to: number): number | null =>
    percentile(d.latencyMs.slice(at(from).latency, at(to).latency), 95);
  const events = [d.deploy?.at, d.restart?.at].filter((x): x is number => x !== undefined);
  const quiet = (t: number): boolean => events.every((e) => t < e || t > e + QUIET_AFTER_EVENT_S);
  const out: PhaseResult[] = [];
  const phase = (
    name: PhaseResult['name'],
    failures: string[],
    numbers: PhaseResult['numbers'],
  ): void => {
    out.push({ name, pass: failures.length === 0, failures, numbers });
  };
  const end = last.t;

  {
    const f: string[] = [];
    const restartDrops =
      d.restart === null ? 0 : delta('dropped', d.restart.at, d.restart.at + QUIET_AFTER_EVENT_S);
    const drops = last.dropped - restartDrops;
    const lag = Math.max(
      0,
      ...rows.filter((r) => quiet(r.t)).flatMap((r) => r.slots.map((s) => s.lagMs ?? 0)),
    );
    const rss = Math.max(0, ...rows.flatMap((r) => r.slots.map((s) => s.rssBytes ?? 0)));
    const p95 = percentile(d.latencyMs, 95);
    const http = percentile(d.httpMs, 95);
    const gen = Math.max(0, ...rows.map((r) => r.generatorCpu));
    // One process over the quiet part of the soak: from 30 min after the deploy (its matches have moved to the new
    // slot by then) to the restart, which replaces the process. The spec's «minute 30 to minute 120» fits a run
    // without them.
    const from = Math.max(1800, d.deploy === null ? 0 : d.deploy.at + 1800);
    const to = Math.min(end, d.restart === null ? end : d.restart.at - SAMPLE_MS / 1000);
    let growth: number | null = null;
    if (to - from >= 600) {
      const a = at(from).slots;
      const b = at(to).slots;
      for (let i = 0; i < a.length; i++) {
        const x = a[i]?.rssBytes ?? null;
        const y = b[i]?.rssBytes ?? null;
        if (x !== null && y !== null && x > 0) growth = Math.max(growth ?? -Infinity, y / x - 1);
      }
    }
    if (d.stackGone) f.push('the stack stopped answering: the run ended early');
    if (growth !== null && growth > MEMORY_GROWTH_LIMIT)
      f.push(`server memory grew ${(growth * 100).toFixed(0)}% from ${from} s to ${to} s`);
    if (last.latency === 0) f.push('no actions accepted');
    if (last.nonGameRejects > 0) f.push(`non-game rejects ${last.nonGameRejects}`);
    if (last.startFailures > 0) f.push(`matches not started ${last.startFailures}`);
    if (last.stalled > 0) f.push(`stalled matches ${last.stalled}`);
    if (drops > 0) f.push(`dropped sockets outside the restart ${drops}`);
    if (lag > 50) f.push(`event-loop lag p99 ms ${lag.toFixed(1)} > 50`);
    if (p95 !== null && p95 > 250) f.push(`client p95 ms ${p95.toFixed(1)} > 250`);
    if (http !== null && http > HTTP_P95_LIMIT_MS)
      f.push(`HTTP p95 ms ${http.toFixed(1)} > ${HTTP_P95_LIMIT_MS}`);
    if (last.httpErrors > 0) f.push(`HTTP errors ${last.httpErrors}`);
    if (rss > d.args.vmMemoryBytes * 0.75)
      f.push(`server memory ${(rss / 2 ** 20).toFixed(0)} MB > 75%`);
    phase('soak', f, {
      seconds: end,
      matchesStarted: last.started,
      matchesFinished: last.finished,
      actions: last.latency,
      clientP95Ms: p95,
      httpP95Ms: http,
      lagPeakMs: lag,
      serverMemoryPeakMb: rss / 2 ** 20,
      serverMemoryGrowthPct: growth === null ? null : growth * 100,
      generatorCpuPeak: gen,
      networkMs: d.networkMs,
    });
  }

  if (d.args.spike !== null) {
    const s = d.args.spike;
    const f: string[] = [];
    const to = s.at + SPIKE_RAMP_S + 300;
    const p95 = lat(s.at, to);
    const before = lat(Math.max(0, s.at - 600), s.at);
    // The spike ends when its matches do (they are not replaced): their time limit and the last round after it.
    const over = s.at + SPIKE_RAMP_S + d.args.limitMin * 60 + 120;
    const after = over + 300 <= end ? lat(over, over + 300) : null;
    const rejects = delta('nonGameRejects', s.at, to);
    const failed = delta('startFailures', s.at, to);
    if (p95 === null) f.push('not measured');
    else if (p95 > 250) f.push(`client p95 ms ${p95.toFixed(1)} > 250`);
    if (rejects > 0) f.push(`non-game rejects ${rejects}`);
    if (failed > 0) f.push(`matches not started ${failed}`);
    // «Back to soak numbers within 5 min after the spike ends»: within a fifth (and 10 ms) of the 10 min before it.
    if (after !== null && before !== null && after > before * 1.2 + 10)
      f.push(`client p95 ms ${after.toFixed(1)} after the spike, ${before.toFixed(1)} before it`);
    phase('spike', f, {
      matches: s.matches,
      clientP95Ms: p95,
      clientP95BeforeMs: before,
      clientP95AfterMs: after,
      liveAtPeak: Math.max(0, ...rows.filter((r) => r.t >= s.at && r.t <= to).map((r) => r.live)),
    });
  }

  if (d.args.deploy !== null) {
    const f: string[] = [];
    const dep = d.deploy;
    if (dep === null) f.push('the deploy did not run');
    else {
      if (dep.code !== 0) f.push(`deploy command exited ${dep.code}`);
      const before = at(dep.at);
      // The slot that held the matches before the command is the old one; the new one comes up after it.
      const old = before.slots.reduce(
        (b, s, i, a) => (s.matches > (a[b]?.matches ?? -1) ? i : b),
        0,
      );
      // The drain is the command's last step: what the old slot took before it is not counted against it.
      const drained = (dep.doneAt ?? dep.at) + ROUTE_PROBE_AFTER_S;
      // A sample without an answer has no number of matches.
      const after = rows.filter((r) => r.t > drained);
      const counted = after.filter((r) => r.slots[old]?.up === true);
      // Up to the restart: what drops there is the restart's.
      const to = Math.min(end, d.restart === null ? end : d.restart.at - SAMPLE_MS / 1000);
      const drops = delta('dropped', dep.at, to);
      const lost = delta('lostSeats', dep.at, to);
      const stalled = delta('stalled', dep.at, Math.min(end, dep.at + STALL_MS / 1000 + 60));
      let grew = 0;
      for (let i = 1; i < counted.length; i++) {
        const a = counted[i - 1]?.slots[old]?.matches ?? 0;
        const b = counted[i]?.slots[old]?.matches ?? 0;
        if (b > a) grew += b - a;
      }
      const newPeak = Math.max(
        0,
        ...after.flatMap((r) => r.slots.filter((_, i) => i !== old).map((s) => s.matches)),
      );
      // Three samples in a row without an answer: the old slot's process is gone.
      const goneAt = after.find(
        (r, i) =>
          r.slots[old]?.up === false &&
          after[i + 1]?.slots[old]?.up === false &&
          after[i + 2]?.slots[old]?.up === false,
      )?.t;
      if (drops > 0) f.push(`dropped sockets ${drops}`);
      if (lost > 0) f.push(`seats lost ${lost}`);
      if (stalled > 0) f.push(`stalled matches ${stalled}`);
      if (grew > 0) f.push(`${grew} new matches on the draining slot`);
      if (newPeak === 0) f.push('no matches on the new slot');
      if (dep.probesFailed > 0)
        f.push(`${dep.probesFailed} of ${dep.probes} joins to a match of the old slot failed`);
      if (dep.probes === 0) f.push('no join to a match of the old slot was tried');
      if (goneAt === undefined)
        f.push(`the old slot still runs ${last.slots[old]?.matches ?? 0} matches at the end`);
      phase('deploy', f, {
        at: dep.at,
        oldSlot: old,
        matchesOnOldSlot: before.slots[old]?.matches ?? 0,
        droppedSockets: drops,
        joinsToOldSlot: dep.probes,
        oldSlotGoneAfterS: goneAt === undefined ? null : goneAt - dep.at,
        matchesOnNewSlotPeak: newPeak,
        clientP95Ms: lat(dep.at, dep.at + QUIET_AFTER_EVENT_S),
      });
    }
    if (dep === null) phase('deploy', f, {});
  }

  if (d.args.restart !== null) {
    const f: string[] = [];
    const r = d.restart;
    if (r === null) {
      f.push('the restart did not run');
      phase('restart', f, {});
    } else {
      const to = Math.min(end, r.at + QUIET_AFTER_EVENT_S);
      const drops = delta('dropped', r.at, to);
      const back = delta('rejoined', r.at, to);
      const lost = delta('lostSeats', r.at, end);
      const stalled = delta('stalled', r.at, Math.min(end, r.at + STALL_MS / 1000 + 60));
      const times = d.rejoinMs.slice(at(r.at).rejoined, at(to).rejoined);
      const p95 = percentile(times, 95);
      if (r.code !== 0) f.push(`restart command exited ${r.code}`);
      if (drops === 0) f.push('no socket dropped: the restart did not reach the clients');
      if (back < drops) f.push(`${drops - back} of ${drops} clients not back in ${to - r.at} s`);
      if (lost > 0) f.push(`seats lost ${lost}`);
      if (stalled > 0) f.push(`stalled matches ${stalled}`);
      if (p95 !== null && p95 > 20_000)
        f.push(`back in the seat p95 s ${(p95 / 1000).toFixed(1)} > 20`);
      phase('restart', f, {
        at: r.at,
        droppedSockets: drops,
        clientsBack: back,
        backP50S: ((x) => (x === null ? null : x / 1000))(percentile(times, 50)),
        backP95S: p95 === null ? null : p95 / 1000,
        backMaxS: times.length === 0 ? null : Math.max(...times) / 1000,
        liveBefore: at(r.at).live,
        liveAfter: at(to).live,
      });
    }
  }
  return out;
}

const n = (v: number | string | null): string =>
  v === null ? '–' : typeof v === 'string' ? v : Number.isInteger(v) ? String(v) : v.toFixed(1);

export function releaseMarkdown(d: ReleaseData, phases: readonly PhaseResult[]): string {
  const lines = [
    '# Load test: release run',
    '',
    `${d.args.matches} matches of ${d.args.limitMin} min for ${d.args.seconds} s` +
      (d.args.spike === null ? '' : `, +${d.args.spike.matches} at ${d.args.spike.at} s`) +
      (d.args.deploy === null ? '' : `, deploy at ${d.args.deploy.at} s`) +
      (d.args.restart === null ? '' : `, restart at ${d.args.restart.at} s`) +
      '.',
    '',
    '| Phase | Result | Numbers |',
    '| --- | --- | --- |',
    ...phases.map(
      (p) =>
        `| ${p.name} | ${p.pass ? 'pass' : `fail: ${p.failures.join('; ')}`} | ` +
        `${Object.entries(p.numbers)
          .map(([k, v]) => `${k} ${n(v)}`)
          .join(', ')} |`,
    ),
    '',
    'Client numbers are seen from the generator and include the network (networkMs = median of plain calls before the load).',
    '',
  ];
  return lines.join('\n');
}

function timelineTsv(rows: readonly Row[]): string {
  const slots = rows[0]?.slots.length ?? 0;
  const head = [
    't',
    'live',
    'started',
    'finished',
    'start_failures',
    'stalled',
    'dropped',
    'rejoined',
    'lost_seats',
    'non_game_rejects',
    'actions',
    'http_calls',
    'http_errors',
    'generator_cpu',
    ...Array.from({ length: slots }, (_, i) => [
      `slot${i}_up`,
      `slot${i}_matches`,
      `slot${i}_lag_ms`,
      `slot${i}_rss_mb`,
    ]).flat(),
  ];
  const body = rows.map((r) =>
    [
      r.t,
      r.live,
      r.started,
      r.finished,
      r.startFailures,
      r.stalled,
      r.dropped,
      r.rejoined,
      r.lostSeats,
      r.nonGameRejects,
      r.latency,
      r.http,
      r.httpErrors,
      r.generatorCpu.toFixed(2),
      ...r.slots.flatMap((s) => [
        s.up ? 1 : 0,
        s.matches,
        s.lagMs === null ? '' : s.lagMs.toFixed(1),
        s.rssBytes === null ? '' : (s.rssBytes / 2 ** 20).toFixed(0),
      ]),
    ].join('\t'),
  );
  return [head.join('\t'), ...body, ''].join('\n');
}

function run(cmd: string): Promise<{ code: number; output: string }> {
  return new Promise((resolve) => {
    exec(cmd, { timeout: 300_000 }, (err, stdout, stderr) => {
      const code = err === null ? 0 : typeof err.code === 'number' ? err.code : 1;
      resolve({ code, output: `${stdout}${stderr}`.trim().slice(-2000) });
    });
  });
}

async function networkBaseline(target: string): Promise<number | null> {
  const ms: number[] = [];
  for (let i = 0; i < 12; i++) {
    const t0 = performance.now();
    try {
      await (await fetch(`${target}/healthz`)).arrayBuffer();
      ms.push(performance.now() - t0);
    } catch {
      // counted as missing
    }
  }
  // The first calls open the connection; the median is a call on a warm one, as most of the run's calls are.
  return percentile(ms, 50);
}

interface Live extends RunningMatch {
  readonly startedAt: number;
  readonly spike: boolean;
}

export async function release(a: ReleaseArgs): Promise<number> {
  const stats: PlayerStats = newStats();
  const http: HttpStats = newHttpStats();
  const live = new Set<Live>();
  const pending = new Set<Promise<void>>();
  let started = 0;
  let finished = 0;
  let startFailures = 0;
  let stalled = 0;
  let seq = 0;
  const track = (p: Promise<void>): void => {
    pending.add(p);
    void p.finally(() => pending.delete(p));
  };
  // Matches that capacity steps left on the stack would be counted as the soak's.
  await drained(a.metrics);
  const networkMs = await networkBaseline(a.target);
  const t0 = performance.now();
  const now = (): number => (performance.now() - t0) / 1000;

  const open = (spike: boolean): void => {
    const i = seq++;
    track(
      startMatch(a.target, i, stats, a.thinkMs, http, true, a.limitMin).then(
        (m) => {
          started += 1;
          live.add({ ...m, startedAt: performance.now(), spike });
        },
        (e: unknown) => {
          startFailures += 1;
          console.error(`match ${i} did not start: ${(e as Error).message}`);
        },
      ),
    );
  };
  const close = (m: Live): void => {
    live.delete(m);
    track(
      Promise.all(m.players.map((p) => p.leave())).then(async () => {
        await Promise.all(
          m.tokens.filter((t) => t !== null).map((t) => visitHub(http, a.target, t)),
        );
      }),
    );
  };
  /** The seats' clients (host, guest); spectators come after them in the list. */
  const seats = (m: Live): LoadPlayer[] => m.players.slice(0, 2);

  // Ramp: the first minute, like the capacity steps.
  const rampS = Math.min(60, a.seconds / 3);
  for (let i = 0; i < a.matches; i++)
    track(sleep(((rampS * i) / a.matches) * 1000).then(() => open(false)));

  const rows: Row[] = [];
  let deploy: ReleaseData['deploy'] = null;
  let restart: ReleaseData['restart'] = null;
  let spiked = false;
  let probed = false;
  let cpu = process.cpuUsage();
  let cpuAt = performance.now();
  let nextSample = 0;
  let silent = 0;
  let stackGone = false;

  while (now() < a.seconds && !stackGone) {
    const t = now();
    // Matches that ended make room for the next ones; the spike's matches are not replaced.
    for (const m of [...live]) {
      const heard = Math.max(m.startedAt, ...m.players.map((p) => p.lastStateAt ?? 0));
      const done = seats(m).every((p) => p.finished);
      if (!done && performance.now() - heard < STALL_MS) continue;
      if (done) finished += 1;
      else {
        stalled += 1;
        console.error(`a match stalled at ${t.toFixed(0)} s (no state for ${STALL_MS / 1000} s)`);
      }
      close(m);
      // No new match in the last minutes: it would only be cut off.
      if (!m.spike && t < a.seconds - 120) open(false);
    }
    if (a.spike !== null && !spiked && t >= a.spike.at) {
      spiked = true;
      console.log(`spike: +${a.spike.matches} matches at ${t.toFixed(0)} s`);
      for (let i = 0; i < a.spike.matches; i++)
        track(sleep(((SPIKE_RAMP_S * i) / a.spike.matches) * 1000).then(() => open(true)));
    }
    if (a.deploy !== null && deploy === null && t >= a.deploy.at) {
      console.log(`deploy at ${t.toFixed(0)} s: ${a.deploy.cmd}`);
      deploy = { at: t, doneAt: null, code: -1, output: '', probes: 0, probesFailed: 0 };
      const d = deploy;
      track(
        run(a.deploy.cmd).then((r) => {
          deploy = { ...(deploy ?? d), doneAt: now(), code: r.code, output: r.output };
          console.log(`deploy command exited ${r.code}: ${r.output}`);
        }),
      );
    }
    // A player who opens an old match after the deploy (a spectator here) must reach the slot that holds it.
    if (
      deploy !== null &&
      deploy.code === 0 &&
      deploy.doneAt !== null &&
      !probed &&
      t >= deploy.doneAt + ROUTE_PROBE_AFTER_S
    ) {
      probed = true;
      const before = deploy.at;
      const old = [...live]
        .filter((m) => (m.startedAt - t0) / 1000 < before && !seats(m).every((p) => p.finished))
        .slice(0, ROUTE_PROBES);
      for (const m of old) {
        const matchId = m.players[0]?.matchId;
        if (matchId === null || matchId === undefined) continue;
        const p = new LoadPlayer({
          endpoint: a.target,
          token: null,
          thinkMs: a.thinkMs,
          stats,
          rejoin: true,
        });
        deploy = { ...deploy, probes: deploy.probes + 1 };
        track(
          p.spectate(matchId).then(
            () => {
              m.players.push(p);
            },
            (e: unknown) => {
              if (deploy !== null) deploy = { ...deploy, probesFailed: deploy.probesFailed + 1 };
              console.error(`join to a match of the old slot failed: ${(e as Error).message}`);
            },
          ),
        );
      }
    }
    if (a.restart !== null && restart === null && t >= a.restart.at) {
      console.log(`restart at ${t.toFixed(0)} s: ${a.restart.cmd}`);
      restart = { at: t, doneAt: null, code: -1, output: '' };
      const at = t;
      track(
        run(a.restart.cmd).then((r) => {
          restart = { at, doneAt: now(), code: r.code, output: r.output };
          console.log(`restart command exited ${r.code}: ${r.output}`);
        }),
      );
    }
    if (t >= nextSample) {
      nextSample = t + SAMPLE_MS / 1000;
      const scrapes = await Promise.all(a.metrics.map((u) => scrape(u, true)));
      silent = scrapes.some((s) => s.size > 0) ? 0 : silent + 1;
      if (silent >= GONE_SAMPLES) {
        stackGone = true;
        console.error(`no slot answers for ${(GONE_SAMPLES * SAMPLE_MS) / 1000} s: ending the run`);
      }
      const used = process.cpuUsage(cpu);
      const wall = performance.now() - cpuAt;
      cpu = process.cpuUsage();
      cpuAt = performance.now();
      rows.push({
        t: Math.round(t),
        live: live.size,
        started,
        finished,
        startFailures,
        stalled,
        dropped: stats.dropped,
        rejoined: stats.rejoinMs.length,
        lostSeats: stats.lostSeats,
        nonGameRejects: [...stats.rejects].reduce(
          (s, [code, c]) => (NON_GAME_REJECTS.has(code) ? s + c : s),
          0,
        ),
        latency: stats.latencyMs.length,
        http: http.httpMs.length,
        httpErrors: [...http.httpErrors.values()].reduce((x, y) => x + y, 0),
        generatorCpu: wall > 0 ? (used.user + used.system) / 1000 / wall : 0,
        slots: scrapes.map((s) => {
          const lag = s.get('nodejs_eventloop_lag_p99_seconds');
          return {
            up: s.size > 0,
            matches: s.get('matches_active') ?? 0,
            lagMs: lag === undefined ? null : lag * 1000,
            rssBytes: s.get('process_resident_memory_bytes') ?? null,
          };
        }),
      });
    }
    await sleep(1000);
  }
  for (const m of [...live]) close(m);
  await Promise.race([Promise.all([...pending]), sleep(60_000)]);

  const data: ReleaseData = {
    args: {
      matches: a.matches,
      seconds: a.seconds,
      thinkMs: a.thinkMs,
      limitMin: a.limitMin,
      spike: a.spike,
      deploy: a.deploy,
      restart: a.restart,
      vmMemoryBytes: a.vmMemoryBytes,
    },
    rows,
    latencyMs: stats.latencyMs,
    httpMs: http.httpMs,
    rejoinMs: stats.rejoinMs,
    deploy,
    restart,
    networkMs,
    stackGone,
  };
  const phases = judgeRelease(data);
  mkdirSync(a.out, { recursive: true });
  writeFileSync(
    join(a.out, 'report.json'),
    JSON.stringify({ phases, deploy, restart, networkMs }, null, 2),
  );
  writeFileSync(join(a.out, 'report.md'), releaseMarkdown(data, phases));
  writeFileSync(join(a.out, 'timeline.tsv'), timelineTsv(rows));
  console.log(releaseMarkdown(data, phases));
  if (stats.firstPolicyError !== null) console.error('first policy error:', stats.firstPolicyError);
  console.log('rejects by code:', JSON.stringify(Object.fromEntries(stats.rejects)));
  console.log('http errors:', JSON.stringify(Object.fromEntries(http.httpErrors)));
  return phases.every((p) => p.pass) ? 0 : 1;
}
