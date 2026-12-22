/**
 * Re-audit r4 u5 M1/M2: the style sheets take layers, control sizes and type from tokens (tokens.json).
 * - `z-index` is a `var(--z-*)` (or one step off it in calc): the app's layers (scene, hud, sheet, modal, toast) or a
 *   local step inside a component (z-under, z-raise…).
 * - 44/48/52/64 px are the control sizes: `var(--control-sm)`, `--control-md`, `--control`, `--control-hero`, never the bare number.
 * - Type: a `font:` or `font-size:` with a literal value predates the scale. raw-type.json lists, per file, how many
 *   such lines it may still have; a file may only go down (lower its number when it does), a file not listed has none.
 *   New type is a `var(--text-*)` token, or a new token in tokens.json (`pnpm --filter @rollisle/client tokens`).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import listed from '../../raw-type.json' with { type: 'json' };

const PKG = fileURLToPath(new URL('../..', import.meta.url));
const SRC = join(PKG, 'src');
const DESIGN = join(SRC, 'design');

function files(dir: string, ext: RegExp): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return path === DESIGN ? [] : files(path, ext);
    return ext.test(e.name) && !e.name.includes('.test.') ? [path] : [];
  });
}

const rel = (f: string): string => relative(PKG, f).split('\\').join('/');

/** Each `prop: value` declaration of a style sheet, with its line, outside comments. */
function declarations(css: string, prop: string): { value: string; line: number }[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
  const re = new RegExp(`(?<![-\\w])${prop}\\s*:([^;{}]*)`, 'g');
  return [...text.matchAll(re)].map((m) => ({
    value: (m[1] ?? '').trim(),
    line: text.slice(0, m.index).split('\n').length,
  }));
}

describe('tokens only in style sheets', () => {
  it('z-index is a var(--z-*) token', () => {
    const bad = files(SRC, /\.css$/).flatMap((f) =>
      declarations(readFileSync(f, 'utf8'), 'z-index')
        .filter(
          ({ value }) => !/^(var\(--z-[\w-]+\)|calc\(var\(--z-[\w-]+\) [+-] \d\))$/.test(value),
        )
        .map(({ value, line }) => `${rel(f)}:${line}: z-index: ${value}`),
    );
    const inline = files(SRC, /\.tsx$/).flatMap((f) =>
      [...readFileSync(f, 'utf8').matchAll(/\bzIndex\s*:\s*-?\d/g)].map(
        (m) => `${rel(f)}: ${m[0]}`,
      ),
    );
    expect([...bad, ...inline]).toEqual([]);
  });

  it('control sizes 44/48/52/64 px are var(--control*) tokens', () => {
    const bad = files(SRC, /\.css$/).flatMap((f) =>
      readFileSync(f, 'utf8')
        .split('\n')
        .map((line, i) => ({ line, at: `${rel(f)}:${i + 1}` }))
        .filter(({ line }) => !/@(media|container)/.test(line))
        .filter(({ line }) => /(?<![\w.-])(44|48|52|64)px\b/.test(line))
        .map(({ at, line }) => `${at}: ${line.trim()}`),
    );
    expect(bad).toEqual([]);
  });

  it('literal font / font-size lines per file stay within raw-type.json', () => {
    const found: Record<string, number> = {};
    for (const f of files(SRC, /\.css$/)) {
      const css = readFileSync(f, 'utf8');
      const n = [...declarations(css, 'font'), ...declarations(css, 'font-size')].filter(
        ({ value }) => /\d/.test(value) && !/^var\(--text-[\w-]+\)$/.test(value),
      ).length;
      if (n > 0) found[rel(f)] = n;
    }
    const allowed: Record<string, number> = listed;
    const over = Object.entries(found)
      .filter(([file, n]) => n > (allowed[file] ?? 0))
      .map(
        ([file, n]) =>
          `${file}: ${n} literal font lines, raw-type.json allows ${allowed[file] ?? 0}`,
      );
    expect(
      over,
      'use a var(--text-*) token (src/design/tokens.json) instead of a literal font',
    ).toEqual([]);
  });
});
