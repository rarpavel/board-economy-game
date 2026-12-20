/**
 * Issue 107 decision 1: UI type is in rem, so «Розмір тексту» (the root font size) scales every DOM text. No `px` in
 * `font`, `font-size` or `line-height` of the client's style sheets or inline styles.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('..', import.meta.url));

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.(css|tsx)$/.test(name) && !/\.test\.tsx$/.test(name) ? [path] : [];
  });
}

describe('type sizes', () => {
  it('no px font sizes in client CSS and TSX', () => {
    const bad: string[] = [];
    for (const file of files(SRC)) {
      const text = readFileSync(file, 'utf8');
      const css = /(?<![-\w])(font(?:-size)?|line-height)\s*:[^;{}]*\d+px/g;
      const jsx = /\b(fontSize|lineHeight)\s*:\s*['"`]?\d+(px)?\b/g;
      for (const m of text.matchAll(file.endsWith('.css') ? css : jsx)) {
        bad.push(`${file.slice(SRC.length)}: ${m[0]}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
