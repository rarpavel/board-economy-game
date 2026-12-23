// Tech-lead audit r1 M1: server tests listen on `base + (process.pid % 1000)`. Linux hands out outgoing ports from
// 32768-60999, so a base in that range let a test's own client socket (ws, Postgres) take the port first
// (EADDRINUSE). Every base stays below it, and is a multiple of 1000 so two bases never share a port.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const EPHEMERAL_FIRST = 32_768;
const BASE = /\b(\d{1,2}_\d{3}|\d{4,5}) \+ \(?process\.pid % 1000\)?/g;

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

describe('fixed test ports stay out of the outgoing port range', () => {
  it('finds the fixed-port tests', () => {
    expect(bases.length).toBeGreaterThan(10);
  });

  it.each(bases.map((b) => [b.file, b.base] as const))('%s (base %i)', (_, base) => {
    expect(base % 1000).toBe(0);
    expect(base + 999).toBeLessThan(EPHEMERAL_FIRST);
  });
});
