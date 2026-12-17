/** #48: components take colors only from tokens; no hex or rgb() literals outside src/design. */
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('..', import.meta.url));
const RAW_COLOR = /#[0-9a-fA-F]{3,8}\b|\b0x[0-9a-fA-F]{6}\b|\brgba?\(|\bhsla?\(/;

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return files(p);
    return /\.(ts|tsx|css)$/.test(e.name) ? [p] : [];
  });
}

describe('no raw colors outside tokens', () => {
  it('src/** except src/design and tests', () => {
    const offenders = files(SRC)
      .filter((f) => !relative(SRC, f).startsWith('design'))
      .filter((f) => !/\.test\.tsx?$/.test(f))
      .flatMap((f) =>
        readFileSync(f, 'utf8')
          .split('\n')
          .map((line, i) => ({ line, at: `${relative(SRC, f)}:${i + 1}` }))
          .filter(({ line }) => RAW_COLOR.test(line))
          .map(({ at, line }) => `${at}: ${line.trim()}`),
      );
    expect(offenders).toEqual([]);
  });
});
