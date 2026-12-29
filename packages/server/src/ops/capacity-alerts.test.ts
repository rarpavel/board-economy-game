/** З881: `rollisle-slo sample` on the VPS, with stand-ins for Docker, curl, the cgroup files and rollisle-alert. */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseSamples, peakLoad } from './slo-vps.ts';

const SCRIPT = join(import.meta.dirname, '../../../../deploy/playtest/rollisle-slo');

let dir: string;
let clock: number;

const file = (name: string, text: string, mode = 0o644): void =>
  writeFileSync(join(dir, name), text, { mode });

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'slo-'));
  mkdirSync(join(dir, 'bin'));
  file('load', '');
  file('slots', 'aaa server-a\n');
  file('alerts', '');
  // Slot `aaa` and the database `ddd`, one core and half a core.
  file(
    'bin/docker',
    `#!/bin/bash
case "$*" in
  *rollisle-load*) cat '${dir}/load' ;;
  ps*) cat '${dir}/slots'; printf 'ddd db\\nwww web\\n' ;;
  *IPAddress*aaa) echo '2026-12-29T10:00:00.123456789Z 10.0.0.1 ' ;;
  *IPAddress*bbb) echo '2026-12-29T10:00:00.123456789Z 10.0.0.2 ' ;;
  *NanoCpus*aaa) echo 'aaa 1000000000' ;;
  *NanoCpus*bbb) echo 'bbb 1000000000' ;;
  *NanoCpus*ddd) echo 'ddd 500000000' ;;
esac
`,
    0o755,
  );
  file(
    'bin/curl',
    `#!/bin/bash\ncase "$*" in *10.0.0.1:*) cat '${dir}/metrics' ;; *10.0.0.2:*) cat '${dir}/metrics-b' ;; esac\n`,
    0o755,
  );
  file(
    'bin/date',
    `#!/bin/bash\n[ "$*" = +%s ] && exec cat '${dir}/now'\nexec /bin/date "$@"\n`,
    0o755,
  );
  file('alert', `#!/bin/bash\necho "$*" >> '${dir}/alerts'\n`, 0o755);
  for (const id of ['aaa', 'ddd']) mkdirSync(join(dir, 'cgroup/docker', id), { recursive: true });
  clock = Math.floor(Date.parse('2026-12-29T23:50:00Z') / 1000);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

interface Minute {
  matches?: number;
  people?: number;
  lagMs?: number;
  refused?: number;
  /** CPU time of the slot and of the database so far, seconds. */
  cpu?: number;
  db?: number;
  /** Actions so far, and those answered within 250 ms. */
  actions?: number;
  quick?: number;
}

const metricsOf = (m: Minute): string => `matches_active ${m.matches ?? 0}
matches_capacity 50
matches_refused_total ${m.refused ?? 0}
clients_connected ${m.people ?? 0}
nodejs_eventloop_lag_p99_seconds ${(m.lagMs ?? 12) / 1000}
matches_finished_total{how="normal"} 0
action_latency_seconds_bucket{le="0.25"} ${m.quick ?? 0}
action_latency_seconds_bucket{le="+Inf"} ${m.actions ?? 0}
action_latency_seconds_count ${m.actions ?? 0}
`;

function minute(m: Minute): void {
  file('metrics', metricsOf(m));
  sample(m);
}

function sample(m: Minute = {}): void {
  clock += 60;
  file('now', `${clock}\n`);
  for (const [id, s] of [
    ['aaa', m.cpu ?? 0],
    ['ddd', m.db ?? 0],
  ] as const) {
    file(`cgroup/docker/${id}/cpu.stat`, `usage_usec ${s * 1_000_000}\nuser_usec 1\n`);
    file(`cgroup/docker/${id}/memory.stat`, `anon ${200 * 2 ** 20}\nfile 5\n`);
  }
  execFileSync('bash', [SCRIPT, 'sample'], {
    env: {
      PATH: `${join(dir, 'bin')}:${process.env['PATH'] ?? ''}`,
      STATE_DIR: dir,
      SLO_URL: 'http://site',
      ALERT: join(dir, 'alert'),
      CGROUP: join(dir, 'cgroup'),
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
}

const tsv = (): string =>
  readdirSync(join(dir, 'slo'))
    .filter((f) => f.endsWith('.tsv'))
    .sort()
    .map((f) => readFileSync(join(dir, 'slo', f), 'utf8'))
    .join('');
const caps = (): string[][] =>
  tsv()
    .split('\n')
    .filter((l) => l.startsWith('cap'))
    .map((l) => l.split('\t').slice(2));
const sent = (kind: string): string[] =>
  readFileSync(join(dir, 'alerts'), 'utf8')
    .split('\n')
    .filter((l) => l.startsWith(`${kind} `));
const cleared = (kind: string): boolean =>
  readFileSync(join(dir, 'alerts'), 'utf8').includes(`--ok ${kind}\n`);

describe('rollisle-slo: how full the server is', { timeout: 60_000 }, () => {
  it('writes matches, people, lag, CPU of the slot and the database, memory', () => {
    minute({ matches: 10, people: 21, cpu: 100, db: 50 });
    minute({ matches: 11, people: 23, cpu: 112, db: 53, lagMs: 14 });
    const [first, second] = caps();
    // No CPU share without a sample before it.
    expect(first?.slice(0, 8)).toEqual(['10', '21', '50', '12', '-', '-', '200', '200']);
    // 12 s of one core and 3 s of half a core in a minute.
    expect(second?.slice(0, 8)).toEqual(['11', '23', '50', '14', '20', '10', '200', '200']);
    expect(second?.slice(9)).toEqual(['0', '0', '0']);
    expect(sent('ops.capacity')).toEqual([]);
    expect(sent('ops.overload')).toEqual([]);
    // The weekly report reads the same file.
    expect(parseSamples(tsv()).slots).toHaveLength(2);
  });

  it('early alert: 70% of the capacity for most of ten minutes, over midnight too', () => {
    for (let i = 0; i < 7; i++) minute({ matches: 35, people: 74 });
    expect(sent('ops.capacity')).toEqual([]);
    for (let i = 0; i < 5; i++) minute({ matches: 35, people: 74 });
    expect(sent('ops.capacity')[0]).toContain('зараз 35 партій і 74 людей');
    expect(sent('ops.capacity')[0]).toContain('на 50 партій');
    expect(sent('ops.overload')).toEqual([]);
  });

  it('34 matches are not 70%, and a short spike is no alert', () => {
    for (let i = 0; i < 12; i++) minute({ matches: 34 });
    for (let i = 0; i < 3; i++) minute({ matches: 45, lagMs: 90 });
    expect(sent('ops.capacity')).toEqual([]);
    expect(sent('ops.overload')).toEqual([]);
  });

  it.each<[string, (i: number) => Minute]>([
    ['the event loop stalls', () => ({ lagMs: 80 })],
    ['the slot is at its CPU limit', (i) => ({ cpu: 100 + i * 58 })],
    ['the database is at its CPU limit', (i) => ({ db: 100 + i * 28 })],
    ['actions are slow', (i) => ({ actions: i * 100, quick: i * 90 })],
  ])('late alert: %s', (_what, at) => {
    for (let i = 1; i <= 10; i++) minute(at(i));
    expect(sent('ops.overload').length).toBeGreaterThan(0);
    expect(sent('ops.capacity')).toEqual([]);
  });

  it('late alert at once when new matches are refused, and it is over only after a calm hour', () => {
    minute({ matches: 49, refused: 2 });
    minute({ matches: 50, refused: 3 });
    expect(sent('ops.overload').at(-1)).toContain('нові партії вже не починаються');
    file('alerts', '');
    minute({ matches: 5, refused: 3 });
    expect(sent('ops.overload')).toEqual([]);
    expect(cleared('ops.overload')).toBe(false);
    for (let i = 0; i < 61; i++) minute({ matches: 5, refused: 3 });
    expect(cleared('ops.overload')).toBe(true);
  });

  it('a server that does not answer for minutes is an overload', () => {
    file('metrics', '');
    for (let i = 0; i < 7; i++) sample();
    expect(sent('ops.overload')).toEqual([]);
    sample();
    expect(sent('ops.overload')[0]).toContain('не відповідає');
    expect(caps().at(-1)?.slice(0, 4)).toEqual(['-', '-', '-', '-']);
  });

  it('refusals of hours ago do not come back when one slot of two misses a sample', () => {
    file('slots', 'aaa server-a\nbbb server-b\n');
    file('metrics-b', metricsOf({ matches: 4, people: 8, refused: 7, actions: 500, quick: 100 }));
    minute({ matches: 2, people: 4 });
    expect(caps().at(-1)?.slice(0, 2)).toEqual(['6', '12']);
    minute({ matches: 2 });
    const b = readFileSync(join(dir, 'metrics-b'), 'utf8');
    file('metrics-b', '');
    minute({ matches: 2 });
    file('metrics-b', b);
    minute({ matches: 2 });
    expect(caps().at(-1)?.slice(-3)).toEqual(['0', '0', '0']);
    expect(sent('ops.overload')).toEqual([]);
  });

  it('without rollisle-alert the sample is still taken', () => {
    rmSync(join(dir, 'alert'));
    minute({ matches: 3 });
    expect(caps()).toHaveLength(1);
  });

  it('the load test on the same machine is not an overload', () => {
    file('load', 'eee\n');
    for (let i = 0; i < 10; i++) minute({ lagMs: 200 });
    expect(sent('ops.overload')).toEqual([]);
  });

  it('the week’s busiest minute', () => {
    minute({ matches: 10, people: 21 });
    minute({ matches: 12, people: 25 });
    minute({ matches: 9, people: 30 });
    const start = Date.parse('2026-12-28T00:00:00Z');
    const week = { label: 'x', start, end: start + 7 * 86_400_000 };
    expect(peakLoad(tsv(), week)).toMatchObject({ matches: 12, people: 25, capacity: 50 });
    expect(peakLoad(tsv(), { ...week, start: week.end, end: week.end * 2 })).toBeNull();
  });
});
