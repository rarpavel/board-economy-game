// A server test's port `base + (process.pid % 1000)` must be one fetch may reach: Node's fetch (undici) refuses the
// Fetch standard's "bad ports" with «bad port». Base 10_000 met 10080 whenever pid % 1000 was 80, and the test failed
// on a deploy (29.12, critical / unit). Together with ports.test.ts: no base range holds a bad port.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const BASE = /\b(\d{1,2}_\d{3}|\d{4,5}) \+ \(?process\.pid % 1000\)?/g;
/** https://fetch.spec.whatwg.org/#bad-port */
const BAD_PORTS = [
  0, 1, 7, 9, 11, 13, 15, 17, 19, 20, 21, 22, 23, 25, 37, 42, 43, 53, 69, 77, 79, 87, 95, 101, 102,
  103, 104, 109, 110, 111, 113, 115, 117, 119, 123, 135, 137, 139, 143, 161, 179, 389, 427, 465,
  512, 513, 514, 515, 526, 530, 531, 532, 540, 548, 554, 556, 563, 587, 601, 636, 989, 990, 993,
  995, 1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668,
  6669, 6679, 6697, 10080,
];

const files = execFileSync('git', ['grep', '-l', '-E', 'process\\.pid % 1000', '--', 'packages'], {
  cwd: ROOT,
  encoding: 'utf8',
})
  .split('\n')
  .filter((f) => f.endsWith('.ts'));

const bases = files.flatMap((file) =>
  [...readFileSync(`${ROOT}/${file}`, 'utf8').matchAll(BASE)].map((m) => ({
    file,
    base: Number((m[1] ?? '').replace('_', '')),
  })),
);

describe('fixed test ports are ones fetch may reach', () => {
  it('finds the fixed-port tests', () => {
    expect(bases.length).toBeGreaterThan(10);
  });

  it.each(bases.map((b) => [b.file, b.base] as const))('%s (base %i)', (_, base) => {
    expect(BAD_PORTS.filter((p) => p >= base && p <= base + 999)).toEqual([]);
  });
});
