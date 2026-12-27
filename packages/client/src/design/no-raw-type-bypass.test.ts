/**
 * UI re-audit r6 design system L1 (r5 L1), spec §25 З424: the guard of no-raw-type.test.ts could be walked around.
 * A size kept in a local custom property (`font-size: var(--my-size)`) has no digit in the declaration, and a
 * `fontSize` in an inline style is not a style sheet. Neither is in the code today; this keeps it so.
 * - In a style sheet, `font` / `font-size` take only `var(--text-*)` sizes and `var(--font-*)` families.
 * - In a component, an inline style sets no `fontSize` and no `font`.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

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
const lineOf = (text: string, at: number): number => text.slice(0, at).split('\n').length;

describe('type tokens cannot be walked around', () => {
  it('font and font-size in style sheets use only --text-* and --font-* custom properties', () => {
    const bad = files(SRC, /\.css$/).flatMap((f) => {
      const css = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, (c) =>
        c.replace(/[^\n]/g, ' '),
      );
      return [...css.matchAll(/(?<![-\w])(font|font-size)\s*:([^;{}]*)/g)].flatMap((m) =>
        [...(m[2] ?? '').matchAll(/var\(\s*--([\w-]+)/g)]
          .filter((v) => !/^(text|font)-/.test(v[1] ?? ''))
          .map((v) => `${rel(f)}:${lineOf(css, m.index)}: ${m[1]}: … var(--${v[1]})`),
      );
    });
    expect(bad).toEqual([]);
  });

  it('no inline fontSize or font in components', () => {
    const bad = files(SRC, /\.tsx$/).flatMap((f) => {
      const src = readFileSync(f, 'utf8');
      return [...src.matchAll(/\b(fontSize|font)\s*:\s*[^,}\n]+/g)].map(
        (m) => `${rel(f)}:${lineOf(src, m.index)}: ${m[0]}`,
      );
    });
    expect(bad).toEqual([]);
  });
});
