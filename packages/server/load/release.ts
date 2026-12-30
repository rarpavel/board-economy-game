/**
 * Release run (spec #127 decision 3): one long soak at the release target with a spike, a deploy and a restart of the
 * game server under it. The pool keeps `matches` matches running: a finished match is followed by the hub calls and
 * a new match, like players who stay for another game. After the soak nothing new starts and the matches in play end
 * on their own time (the wind-down). The deploy and the restart are commands of the operator's
 * side (LOAD_DEPLOY_CMD, LOAD_RESTART_CMD: deploy/loadtest); this client only sees what players would see.
 *
 * Every SAMPLE_MS one row of the timeline is kept (client counters and each server slot's gauges); the verdict of
 * each phase is computed from the rows by `judgeRelease` (pure, release.test.ts).
 */
import { exec } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { type HttpCall, type HttpStats, newHttpStats, visitHub } from './hub.ts';
import { drained, type RunningMatch, scrape, sleep, startMatch } from './match.ts';
import { type DropRecord, LoadPlayer, newStats, type PlayerStats } from './player.ts';
import { HTTP_P95_LIMIT_MS, NON_GAME_REJECTS, percentile } from './report.ts';
import { missingTimes, serverTimes } from './server-times.ts';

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
  /**
   * The first `matches` matches arrive evenly over this many seconds. Over a whole time limit, their ends and the
   * new matches after them stay spread like players' are; started together, all of them end and start again in the
   * same minute every time limit (27.12 run: the loop-lag peaks, docs/ops/release-capacity.md).
   */
  readonly rampS?: number;
  /**
   * How long after `seconds` the matches in play may take to end by themselves; default: a whole generation. Left all
   * at once instead, their players open the hub in the same second (29.12 run: HTTP p95 8.4 s that no server made).
   * The limits are judged on `seconds`; drops, rejections, stalls and errors count to the last match.
   */
  readonly windDownS?: number;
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
  /** Drops of sockets whose match had not started (part of `dropped`). */
  readonly lobbyDrops?: number;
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
  /** Every HTTP call with its time: the verdicts place them (quiet soak or an event's window). Absent = all quiet. */
  readonly httpCalls?: readonly TimedCall[];
  /** The calls carry the server's own time and the limit reads it; otherwise the generator's (no access log). */
  readonly httpOnServer?: boolean;
  readonly rejoinMs: readonly number[];
  readonly deploy: (CommandResult & { probes: number; probesFailed: number }) | null;
  readonly restart: CommandResult | null;
  /** Median of a few `/healthz` calls before the load: what the network alone adds to every number seen from here. */
  readonly networkMs: number | null;
  /** The run ended early because no slot answered any more. */
  readonly stackGone: boolean;
  /** Every counted drop of a socket and what came of it; `t` = seconds of the run. */
  readonly drops?: readonly TimedDrop[];
  /** Matches that did not end by themselves in the wind-down. */
  readonly leftInPlay?: number;
}

export type TimedDrop = Omit<DropRecord, 'at'> & { readonly t: number };

/** An HTTP call, `t` = seconds of the run when it was sent. */
export interface TimedCall {
  readonly t: number;
  readonly method: string;
  readonly path: string;
  readonly ms: number;
  readonly status: number;
  /** Time on the server, from the access log; null = not in it. */
  readonly serverMs?: number | null;
  /** The id in the access log (server-times.ts). */
  readonly id?: string;
}

export interface PhaseResult {
  readonly name: 'soak' | 'spike' | 'deploy' | 'restart';
  readonly pass: boolean;
  readonly failures: readonly string[];
  readonly numbers: Readonly<Record<string, number | string | null>>;
}

const QUIET_AFTER_EVENT_S = 180;
/** After a match's time limit the round in play is finished (the spike's end uses the same 2 min). */
const LAST_ROUND_S = 120;
/** One generation of matches: the time limit and the last round after it. */
const generationOf = (limitMin: number): number => limitMin * 60 + LAST_ROUND_S;
/** Matches still in play after the wind-down are left evenly over this long, like the capacity steps' (run.ts). */
const LEAVE_S = 60;

/** Decision 3 of #127, as far as a client and the server's gauges can see it. */
export function judgeRelease(d: ReleaseData): PhaseResult[] {
  const rows = d.rows;
  const last = rows[rows.length - 1];
  if (last === undefined) return [];
  const at = (t: number): Row => rows.findLast((r) => r.t <= t) ?? (rows[0] as Row);
  const delta = (k: keyof Omit<Row, 'slots'>, from: number, to: number): number =>
    (at(to)[k] ?? 0) - (at(from)[k] ?? 0);
  const lat = (from: number, to: number): number | null =>
    percentile(d.latencyMs.slice(at(from).latency, at(to).latency), 95);
  const events = [d.deploy?.at, d.restart?.at].filter((x): x is number => x !== undefined);
  // The wind-down is not under the target load: its times would only flatter the soak's.
  const soakEnd = d.args.seconds;
  const quiet = (t: number): boolean =>
    t <= soakEnd && events.every((e) => t < e || t > e + QUIET_AFTER_EVENT_S);
  const out: PhaseResult[] = [];
  const phase = (
    name: PhaseResult['name'],
    failures: string[],
    numbers: PhaseResult['numbers'],
  ): void => {
    out.push({ name, pass: failures.length === 0, failures, numbers });
  };
  const end = last.t;
  // What happens in the minutes after a deploy or a restart is that event's: its phase judges it, the soak does not.
  // Windows that overlap count once.
  const eventWindows = [...events]
    .sort((x, y) => x - y)
    .reduce<[number, number][]>((w, e) => {
      const prev = w[w.length - 1];
      const until = Math.min(end, e + QUIET_AFTER_EVENT_S);
      if (prev !== undefined && e <= prev[1]) prev[1] = Math.max(prev[1], until);
      else w.push([e, until]);
      return w;
    }, []);
  const inEvents = (k: keyof Omit<Row, 'slots'>): number =>
    eventWindows.reduce((s, [from, to]) => s + delta(k, from, to), 0);
  const calls = d.httpCalls;
  /** With the generator's network. */
  const httpSeenP95 = (keep: (t: number) => boolean): number | null =>
    calls === undefined
      ? percentile(d.httpMs, 95)
      : percentile(
          calls.filter((c) => keep(c.t)).map((c) => c.ms),
          95,
        );
  /** The number the limit reads: the time on the server when the run has it. */
  const httpP95 = (keep: (t: number) => boolean): number | null =>
    d.httpOnServer === true
      ? percentile(
          (calls ?? []).flatMap((c) =>
            keep(c.t) && typeof c.serverMs === 'number' ? [c.serverMs] : [],
          ),
          95,
        )
      : httpSeenP95(keep);
  const httpMissing = (keep: (t: number) => boolean): string | null =>
    d.httpOnServer === true ? missingTimes((calls ?? []).filter((c) => keep(c.t))) : null;
  const within = (from: number, to: number) => (t: number) => t >= from && t <= to;
  // The slot that held the matches before the deploy, and when its process was gone (null: never seen gone).
  const oldSlotOf = (dep: CommandResult): number =>
    at(dep.at).slots.reduce((b, s, i, a) => (s.matches > (a[b]?.matches ?? -1) ? i : b), 0);
  const oldGoneAt = (dep: CommandResult, old: number): number | null => {
    // The drain is the command's last step: what the old slot took before it is not counted against it.
    const after = rows.filter((r) => r.t > (dep.doneAt ?? dep.at) + ROUTE_PROBE_AFTER_S);
    // Three samples in a row without an answer: the old slot's process is gone.
    return (
      after.find(
        (r, i) =>
          r.slots[old]?.up === false &&
          after[i + 1]?.slots[old]?.up === false &&
          after[i + 2]?.slots[old]?.up === false,
      )?.t ?? null
    );
  };
  const generationS = generationOf(d.args.limitMin);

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
    const p95 = percentile(d.latencyMs.slice(0, at(soakEnd).latency), 95);
    const http = httpP95(quiet);
    const startFailures = last.startFailures - inEvents('startFailures');
    const httpErrors = last.httpErrors - inEvents('httpErrors');
    const gen = Math.max(0, ...rows.map((r) => r.generatorCpu));
    // One warm process over the quiet part of the soak, up to the restart, which replaces the process. A process
    // grows while its first generation of matches plays and then stays (27.12: 263–267 MB over the next
    // generation), so the window starts one generation after the process got its matches: after the ramp, and after
    // the old slot is gone when there is a deploy (30 min after the command was inside the new slot's warm-up).
    // Never before minute 30 (spec: «minute 30 to minute 120»).
    const gone = d.deploy === null ? null : oldGoneAt(d.deploy, oldSlotOf(d.deploy));
    const warm =
      d.deploy === null
        ? (d.args.rampS ?? 0) + generationS
        : gone === null
          ? d.deploy.at + 1800
          : gone + generationS;
    const from = Math.max(1800, warm);
    const to = Math.min(end, soakEnd, d.restart === null ? end : d.restart.at - SAMPLE_MS / 1000);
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
    // A release run (with a deploy, an hour or more) must judge memory: a late drain or an early restart that leaves
    // less than 10 min of warm process would otherwise switch the check off without a word.
    if (growth === null && d.deploy !== null && Math.min(end, soakEnd) >= 3600)
      f.push(`server memory not judged: warm window ${from}–${to} s is under 10 min`);
    if (last.latency === 0) f.push('no actions accepted');
    if (last.nonGameRejects > 0) f.push(`non-game rejects ${last.nonGameRejects}`);
    if (startFailures > 0) f.push(`matches not started ${startFailures}`);
    if (last.stalled > 0) f.push(`stalled matches ${last.stalled}`);
    if (drops > 0) f.push(`dropped sockets outside the restart ${drops}`);
    // A shorter wind-down (local runs) leaves matches in play on purpose.
    const left = d.leftInPlay ?? 0;
    if (left > 0 && (d.args.windDownS ?? 0) >= generationS)
      f.push(`matches still in play after their time limit ${left}`);
    if (lag > 50) f.push(`event-loop lag p99 ms ${lag.toFixed(1)} > 50`);
    if (p95 !== null && p95 > 250) f.push(`client p95 ms ${p95.toFixed(1)} > 250`);
    if (http !== null && http > HTTP_P95_LIMIT_MS)
      f.push(`HTTP p95 ms ${http.toFixed(1)} > ${HTTP_P95_LIMIT_MS}`);
    const missing = httpMissing(quiet);
    if (missing !== null) f.push(missing);
    if (httpErrors > 0) f.push(`HTTP errors ${httpErrors}`);
    if (rss > d.args.vmMemoryBytes * 0.75)
      f.push(`server memory ${(rss / 2 ** 20).toFixed(0)} MB > 75%`);
    phase('soak', f, {
      seconds: Math.min(end, soakEnd),
      windDownS: Math.max(0, end - soakEnd),
      leftInPlay: d.leftInPlay ?? null,
      matchesStarted: last.started,
      matchesFinished: last.finished,
      actions: last.latency,
      clientP95Ms: p95,
      httpP95Ms: http,
      httpWithNetworkP95Ms: httpSeenP95(quiet),
      lagPeakMs: lag,
      serverMemoryPeakMb: rss / 2 ** 20,
      serverMemoryGrowthPct: growth === null ? null : growth * 100,
      memoryFromS: from,
      memoryToS: to,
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
    const over = s.at + SPIKE_RAMP_S + generationS;
    const after = over + 300 <= Math.min(end, soakEnd) ? lat(over, over + 300) : null;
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
      const old = oldSlotOf(dep);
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
      const goneAt = oldGoneAt(dep, old) ?? undefined;
      const window = Math.min(end, dep.at + QUIET_AFTER_EVENT_S);
      const failedStarts = delta('startFailures', dep.at, window);
      const errors = delta('httpErrors', dep.at, window);
      // Both slots are up during the switch: its calls keep the soak's limit (the restart's cannot, nothing answers).
      const depHttp = httpP95(within(dep.at, window));
      if (drops > 0) f.push(`dropped sockets ${drops}`);
      if (failedStarts > 0) f.push(`matches not started ${failedStarts}`);
      if (errors > 0) f.push(`HTTP errors ${errors}`);
      if (calls !== undefined && depHttp !== null && depHttp > HTTP_P95_LIMIT_MS)
        f.push(`HTTP p95 ms ${depHttp.toFixed(1)} > ${HTTP_P95_LIMIT_MS}`);
      const missing = httpMissing(within(dep.at, window));
      if (missing !== null) f.push(missing);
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
        httpP95Ms: depHttp,
        httpWithNetworkP95Ms: httpSeenP95(within(dep.at, window)),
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
      // A socket in a room whose match had not started has no seat to come back to: its match is a start failure,
      // which fails this phase on its own.
      const lobby = delta('lobbyDrops', r.at, to);
      const inMatch = drops - lobby;
      const failedStarts = delta('startFailures', r.at, to);
      const errors = delta('httpErrors', r.at, to);
      const times = d.rejoinMs.slice(at(r.at).rejoined, at(to).rejoined);
      const p95 = percentile(times, 95);
      if (r.code !== 0) f.push(`restart command exited ${r.code}`);
      if (drops === 0) f.push('no socket dropped: the restart did not reach the clients');
      if (back < inMatch)
        f.push(`${inMatch - back} of ${inMatch} clients not back in ${to - r.at} s`);
      if (failedStarts > 0) f.push(`matches not started ${failedStarts}`);
      if (errors > 0) f.push(`HTTP errors ${errors}`);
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
        lobbyDrops: lobby,
        liveBefore: at(r.at).live,
        liveAfter: at(to).live,
        httpP95Ms: httpP95(within(r.at, to)),
        httpWithNetworkP95Ms: httpSeenP95(within(r.at, to)),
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
    ...lagLines(d),
    ...httpLines(d),
    ...dropLines(d),
  ];
  return lines.join('\n');
}

/** When and on which slot the event loop paused longest, with what went on then (timeline.tsv: all). */
export function lagLines(d: ReleaseData): string[] {
  const after = (t: number, at: number | undefined): boolean =>
    at !== undefined && t >= at && t <= at + QUIET_AFTER_EVENT_S;
  const partOf = (t: number): string =>
    after(t, d.deploy?.at)
      ? 'deploy'
      : after(t, d.restart?.at)
        ? 'restart'
        : t > d.args.seconds
          ? 'wind-down'
          : 'soak';
  const samples = d.rows.flatMap((r, i) =>
    r.slots.flatMap((s, slot) => {
      if (s.lagMs === null) return [];
      const before = d.rows[i - 1];
      const ends = r.finished - (before?.finished ?? 0);
      const others = r.slots.reduce((sum, o, j) => (j === slot ? sum : sum + o.matches), 0);
      return [
        { t: r.t, part: partOf(r.t), slot, lagMs: s.lagMs, matches: s.matches, others, ends },
      ];
    }),
  );
  if (samples.length === 0) return [];
  const over = samples.filter((s) => s.lagMs > 50);
  return [
    '## Event-loop lag',
    '',
    `${over.length} of ${samples.length} samples over 50 ms, ${over.filter((s) => s.part === 'soak').length} of them in the soak, the only part whose lag is judged. The highest:`,
    '',
    '| At, s | Part | Slot | Lag p99 ms | Matches on it | On the other slot | Matches ended in this sample |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...[...samples]
      .sort((a, b) => b.lagMs - a.lagMs)
      .slice(0, 15)
      .map(
        (s) =>
          `| ${s.t.toFixed(0)} | ${s.part} | ${s.slot} | ${n(s.lagMs)} | ${s.matches} | ${s.others} | ${s.ends} |`,
      ),
    '',
  ];
}

const failedCall = (c: TimedCall): boolean => c.status === 0 || c.status >= 400;

/** Where the HTTP time went: by part of the run, by path, and the slowest calls with their time (http.tsv: all). */
export function httpLines(d: ReleaseData): string[] {
  const calls = d.httpCalls ?? [];
  if (calls.length === 0) return [];
  const events: [string, number][] = [];
  if (d.deploy !== null) events.push(['deploy', d.deploy.at]);
  if (d.restart !== null) events.push(['restart', d.restart.at]);
  const eventOf = (t: number): string | null =>
    events.find(([, e]) => t >= e && t <= e + QUIET_AFTER_EVENT_S)?.[0] ?? null;
  const onServer = d.httpOnServer === true;
  const serverCells = (cs: readonly TimedCall[]): string => {
    const own = cs.flatMap((c) => (typeof c.serverMs === 'number' ? [c.serverMs] : []));
    return ` ${n(percentile(own, 50))} | ${n(percentile(own, 95))} |`;
  };
  const row = (name: string, cs: readonly TimedCall[]): string => {
    const ms = cs.map((c) => c.ms);
    return `| ${name} | ${cs.length} | ${n(percentile(ms, 50))} | ${n(percentile(ms, 95))} | ${n(ms.length === 0 ? null : Math.max(...ms))} | ${cs.filter(failedCall).length} |${onServer ? serverCells(cs) : ''}`;
  };
  const quiet = calls.filter((c) => eventOf(c.t) === null && c.t <= d.args.seconds);
  const windDown = calls.filter((c) => eventOf(c.t) === null && c.t > d.args.seconds);
  const paths = [...new Set(quiet.map((c) => `${c.method} ${c.path}`))].sort();
  const slowest = [...calls].sort((x, y) => y.ms - x.ms).slice(0, 10);
  return [
    '## HTTP calls',
    '',
    `Seen from the generator: each includes the network (networkMs ${n(d.networkMs)}, a call on a warm connection).` +
      (onServer
        ? ` The limit of ${HTTP_P95_LIMIT_MS} ms reads the last column: the time on the server, from the access log.`
        : ''),
    '',
    `| Part | Calls | p50 ms | p95 ms | Max ms | Errors |${onServer ? ' Server p50 ms | Server p95 ms |' : ''}`,
    `| --- | --- | --- | --- | --- | --- |${onServer ? ' --- | --- |' : ''}`,
    row('soak outside the events', quiet),
    ...events.map(([name, e]) =>
      row(
        `${name} (${e.toFixed(0)}–${(e + QUIET_AFTER_EVENT_S).toFixed(0)} s)`,
        calls.filter((c) => eventOf(c.t) === name),
      ),
    ),
    ...(windDown.length === 0 ? [] : [row('wind-down, after the soak', windDown)]),
    ...paths.map((p) =>
      row(
        `${p}, outside the events`,
        quiet.filter((c) => `${c.method} ${c.path}` === p),
      ),
    ),
    '',
    `Slowest calls (sent at, s · path · ms · status): ${slowest
      .map((c) => `${c.t.toFixed(0)} · ${c.method} ${c.path} · ${c.ms.toFixed(0)} · ${c.status}`)
      .join('; ')}`,
    '',
  ];
}

/** The drops that did not end with the client back in its place (drops.tsv: all). */
export function dropLines(d: ReleaseData): string[] {
  const drops = d.drops ?? [];
  if (drops.length === 0) return [];
  const notBack = drops.filter((x) => x.outcome !== 'back');
  const count = (o: TimedDrop['outcome']): number => drops.filter((x) => x.outcome === o).length;
  return [
    '## Dropped sockets',
    '',
    `${drops.length} drops: back ${count('back')}, lost ${count('lost')}, closed by the run while coming back ${count('closed')}, ` +
      `never back ${count('open')}; in a room whose match had not started ${drops.filter((x) => x.role === 'lobby').length}.`,
    '',
    ...(notBack.length === 0
      ? []
      : [
          '| At, s | Role | Match | Outcome | Tries | Last error |',
          '| --- | --- | --- | --- | --- | --- |',
          ...notBack
            .slice(0, 30)
            .map(
              (x) =>
                `| ${x.t.toFixed(0)} | ${x.role} | ${x.matchId ?? '–'} | ${x.outcome} | ${x.tries} | ${(x.lastError ?? '–').replaceAll(/\s+/g, ' ').replaceAll('|', '/')} |`,
            ),
          '',
        ]),
  ];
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

function timed(c: HttpCall, t0: number, times: Map<string, number> | undefined): TimedCall {
  return {
    t: (c.at - t0) / 1000,
    method: c.method,
    path: c.path,
    ms: c.ms,
    status: c.status,
    id: c.id,
    ...(times === undefined ? {} : { serverMs: times.get(c.id) ?? null }),
  };
}

function httpTsv(calls: readonly TimedCall[]): string {
  const body = [...calls]
    .sort((x, y) => x.t - y.t)
    .map((c) =>
      [
        c.t.toFixed(1),
        c.method,
        c.path,
        c.ms.toFixed(0),
        c.status,
        c.serverMs?.toFixed(0) ?? '',
        c.id ?? '',
      ].join('\t'),
    );
  return ['t\tmethod\tpath\tms\tstatus\tserver_ms\tid', ...body, ''].join('\n');
}

function dropsTsv(drops: readonly TimedDrop[]): string {
  const body = drops.map((x) =>
    [
      x.t.toFixed(1),
      x.role,
      x.matchId ?? '',
      x.outcome,
      x.backMs === null ? '' : x.backMs.toFixed(0),
      x.tries,
      (x.lastError ?? '').replaceAll(/\s+/g, ' '),
    ].join('\t'),
  );
  return ['t\trole\tmatch\toutcome\tback_ms\ttries\tlast_error', ...body, ''].join('\n');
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

  // Ramp: evenly over `rampS` (default the first minute, like the capacity steps).
  const rampS = a.rampS ?? Math.min(60, a.seconds / 3);
  for (let i = 0; i < a.matches; i++)
    track(
      sleep(((rampS * i) / a.matches) * 1000).then(() => {
        if (now() < a.seconds) open(false);
      }),
    );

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

  const sample = async (t: number): Promise<void> => {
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
      lobbyDrops: stats.lobbyDrops,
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
  };

  const windDownS = a.windDownS ?? generationOf(a.limitMin) + LAST_ROUND_S;
  const inPlay = (): boolean => live.size > 0 || pending.size > 0;
  while ((now() < a.seconds || (inPlay() && now() < a.seconds + windDownS)) && !stackGone) {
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
      // After the soak nothing new starts: the matches in play end one by one.
      if (!m.spike && t < a.seconds) open(false);
    }
    if (a.spike !== null && !spiked && t >= a.spike.at && t < a.seconds) {
      spiked = true;
      console.log(`spike: +${a.spike.matches} matches at ${t.toFixed(0)} s`);
      for (let i = 0; i < a.spike.matches; i++)
        track(sleep(((SPIKE_RAMP_S * i) / a.spike.matches) * 1000).then(() => open(true)));
    }
    if (a.deploy !== null && deploy === null && t >= a.deploy.at && t < a.seconds) {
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
    if (a.restart !== null && restart === null && t >= a.restart.at && t < a.seconds) {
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
      await sample(t);
    }
    await sleep(1000);
  }
  const rest = [...live];
  const leaveS = stackGone ? 0 : LEAVE_S;
  rest.forEach((m, i) => track(sleep(((leaveS * i) / rest.length) * 1000).then(() => close(m))));
  await sleep(leaveS * 1000 * (rest.length > 0 ? 1 : 0));
  await Promise.race([Promise.all([...pending]), sleep(60_000)]);
  // What the last matches' ends left behind (drops, HTTP errors) is in no row yet.
  await sample(now());

  // First what is known already: the access log comes over ssh and may take minutes.
  const drops = stats.drops.map(({ at, ...rest }) => ({ ...rest, t: (at - t0) / 1000 }));
  mkdirSync(a.out, { recursive: true });
  writeFileSync(join(a.out, 'timeline.tsv'), timelineTsv(rows));
  writeFileSync(join(a.out, 'drops.tsv'), dropsTsv(drops));
  const times = await serverTimes();

  const data: ReleaseData = {
    args: {
      matches: a.matches,
      seconds: a.seconds,
      thinkMs: a.thinkMs,
      limitMin: a.limitMin,
      rampS,
      windDownS,
      spike: a.spike,
      deploy: a.deploy,
      restart: a.restart,
      vmMemoryBytes: a.vmMemoryBytes,
    },
    rows,
    latencyMs: stats.latencyMs,
    httpMs: http.httpMs,
    httpCalls: http.calls.map((c) => timed(c, t0, times)),
    httpOnServer: times !== undefined,
    rejoinMs: stats.rejoinMs,
    deploy,
    restart,
    networkMs,
    stackGone,
    leftInPlay: stackGone ? 0 : rest.length,
    drops,
  };
  const phases = judgeRelease(data);
  writeFileSync(
    join(a.out, 'report.json'),
    JSON.stringify({ phases, deploy, restart, networkMs }, null, 2),
  );
  writeFileSync(join(a.out, 'report.md'), releaseMarkdown(data, phases));
  writeFileSync(join(a.out, 'http.tsv'), httpTsv(data.httpCalls ?? []));
  console.log(releaseMarkdown(data, phases));
  if (stats.firstPolicyError !== null) console.error('first policy error:', stats.firstPolicyError);
  console.log('rejects by code:', JSON.stringify(Object.fromEntries(stats.rejects)));
  console.log('http errors:', JSON.stringify(Object.fromEntries(http.httpErrors)));
  return phases.every((p) => p.pass) ? 0 : 1;
}
