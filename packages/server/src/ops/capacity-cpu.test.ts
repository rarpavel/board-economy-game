/** З882: `rollisle-slo` reads a container's CPU limit from its cgroup, and a slot's CPU against one core. */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';

const SCRIPT = join(import.meta.dirname, '../../../../deploy/playtest/rollisle-slo');
const SLOT = 'a'.repeat(64);
const DB = 'd'.repeat(64);

let dir: string;
const file = (name: string, text: string, mode = 0o644): void =>
  writeFileSync(join(dir, name), text, { mode });
const scope = (id: string): string => `cgroup/system.slice/docker-${id}.scope`;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'slo-cpu-'));
  mkdirSync(join(dir, 'bin'));
  // Docker answers everything but the question about the limit, as when it is too busy to do so in time.
  file(
    'bin/docker',
    `#!/bin/bash
case "$*" in
  *rollisle-load*) ;;
  ps*) echo '${SLOT.slice(0, 12)} server-a'; echo '${DB.slice(0, 12)} db' ;;
  *IPAddress*) echo '2026-12-29T10:00:00.123456789Z 10.0.0.1 ' ;;
  *) exit 1 ;;
esac
`,
    0o755,
  );
  file('bin/curl', `#!/bin/bash\ncase "$*" in *10.0.0.1:*) cat '${dir}/metrics' ;; esac\n`, 0o755);
  file(
    'bin/date',
    `#!/bin/bash\n[ "$*" = +%s ] && exec cat '${dir}/now'\nexec /bin/date "$@"\n`,
    0o755,
  );
  file('alert', '#!/bin/bash\n', 0o755);
  file(
    'metrics',
    'matches_active 3\nmatches_capacity 50\naction_latency_seconds_bucket{le="+Inf"} 0\n',
  );
  for (const id of [SLOT, DB]) mkdirSync(join(dir, scope(id)), { recursive: true });
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** The CPU columns (slot, database) after one more minute in which each container used this many seconds of CPU. */
function shares(slotMax: string, dbMax: string, slotSec: number, dbSec: number): string[] {
  let last: string[] = [];
  for (const [minute, part] of [
    [1, 0],
    [2, 1],
  ] as const) {
    file('now', `${1_798_580_000 + minute * 60}\n`);
    for (const [id, max, sec] of [
      [SLOT, slotMax, slotSec],
      [DB, dbMax, dbSec],
    ] as const) {
      file(`${scope(id)}/cpu.stat`, `usage_usec ${100_000_000 + part * sec * 1_000_000}\n`);
      file(`${scope(id)}/cpu.max`, `${max}\n`);
      file(`${scope(id)}/memory.stat`, 'anon 1048576\n');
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
    const day = new Date((1_798_580_000 + minute * 60) * 1000).toISOString().slice(0, 10);
    last =
      readFileSync(join(dir, 'slo', `${day}.tsv`), 'utf8')
        .trimEnd()
        .split('\n')
        .at(-1)
        ?.split('\t') ?? [];
  }
  return last.slice(6, 8);
}

it('a slot under a ceiling of two cores is full at one core; the database at its own limit', () => {
  expect(shares('200000 100000', '100000 100000', 54, 30)).toEqual(['90', '50']);
});

it('a ceiling under one core counts as it is', () => {
  expect(shares('50000 100000', '50000 100000', 15, 15)).toEqual(['50', '50']);
});

it('no limit in the cgroup and no answer of Docker: not known, and the sample is written all the same', () => {
  expect(shares('max 100000', '100000 100000', 54, 30)).toEqual(['-', '50']);
});
