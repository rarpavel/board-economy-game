/**
 * Re-audit r5 u5 L1: closes the ways round 5 found around no-raw-type.test.ts (which stays as it is).
 * - Every file is read lower-cased and without comments: `Z-INDEX`, `44PX` and a `44px` in a comment no longer slip
 *   through or fail the build.
 * - src/design/ is scanned too (only the generated tokens.css is the place that declares tokens).
 * - z-index: the `--z-*` name must exist in tokens.css, a calc may step 1–3 off it, no sheet declares its own `--z-*`,
 *   and no script sets `zIndex` in a style object.
 * - Control sizes: 44/48/52/64 px also as `44.0px` or a px-only calc that sums to them, and 2.75rem (the 44 px target,
 *   now `var(--control-sm-text)`). Margins, paddings and offsets are not controls and are not checked.
 * - Type: a `font` / `font-size` whose value is not a `var(--text-*)` token or `inherit` counts as literal, whatever it
 *   is (a number, a keyword, a local variable, a non-type token); the per-file limit is raw-type.json as before.
 *   No `.tsx` sets `fontSize` in a style object. (The island's PixiJS text in board/*.ts is drawn on canvas, not CSS.)
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import listed from '../../raw-type.json' with { type: 'json' };

const PKG = fileURLToPath(new URL('../..', import.meta.url));
const SRC = join(PKG, 'src');
const TOKENS_CSS = join(SRC, 'design', 'tokens.css');

function files(dir: string, ext: RegExp): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return files(path, ext);
    return ext.test(e.name) && !/\.(test|spec)\./.test(e.name) ? [path] : [];
  });
}

const rel = (f: string): string => relative(PKG, f).split('\\').join('/');
const sheets = (): string[] => files(SRC, /\.css$/).filter((f) => f !== TOKENS_CSS);

/** The sheet lower-cased, comments blanked (line numbers kept). */
function source(f: string): string {
  return readFileSync(f, 'utf8')
    .toLowerCase()
    .replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
}

/** Every `prop: value` declaration (prop matched as a whole name), with its line. */
function declarations(css: string, prop: string): { prop: string; value: string; line: number }[] {
  const re = new RegExp(`(?<![-\\w])(${prop})\\s*:([^;{}]*)`, 'g');
  return [...css.matchAll(re)].map((m) => ({
    prop: m[1] ?? '',
    value: (m[2] ?? '').trim().replace(/\s*!important$/, ''),
    line: css.slice(0, m.index).split('\n').length,
  }));
}

const declaredZ = new Set(
  [...readFileSync(TOKENS_CSS, 'utf8').matchAll(/^\s*(--z-[\w-]+)\s*:/gm)].map((m) => m[1]),
);

/** Script sources (no tests), comments dropped. */
function scripts(ext: RegExp): { file: string; text: string }[] {
  return files(SRC, ext).map((f) => ({
    file: rel(f),
    text: readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|(?<![:'"`\w])\/\/[^\n]*/g, ''),
  }));
}

const CONTROL_PX = new Set([44, 48, 52, 64]);

/** A px length that is a control size, written plainly (`44px`, `44.0px`) or as a px-only sum (`calc(40px + 4px)`). */
function controlSize(value: string): string | undefined {
  for (const m of value.matchAll(/(?<![\w.-])(\d+(?:\.\d+)?)px\b/g)) {
    if (CONTROL_PX.has(Number(m[1]))) return m[0];
  }
  for (const m of value.matchAll(/calc\(([\d.\spx+-]+)\)/g)) {
    const terms = (m[1] ?? '').replace(/\s+/g, '').match(/[+-]?\d+(?:\.\d+)?px/g);
    const sum = terms?.reduce((s, t) => s + Number(t.slice(0, -2)), 0);
    if (sum !== undefined && CONTROL_PX.has(sum)) return m[0];
  }
  if (/(?<![\w.-])2\.75rem\b/.test(value)) return '2.75rem';
  return undefined;
}

/** Spacing and offsets: not a control's size. */
const NOT_A_SIZE =
  /^(margin|padding|inset|top|right|bottom|left|translate|transform|scroll-|gap|row-gap|column-gap)/;

describe('no raw values, strict (r5 u5 L1)', () => {
  it('z-index is a declared var(--z-*) token, at most 3 steps off in calc', () => {
    const bad = sheets().flatMap((f) => {
      const css = source(f);
      const own = [...css.matchAll(/(?<![-\w])(--z-[\w-]+)\s*:/g)].map(
        (m) => `${rel(f)}: declares ${m[1]} outside tokens.css`,
      );
      const uses = declarations(css, 'z-index')
        .filter(({ value }) => {
          const m = /^(?:var\((--z-[\w-]+)\)|calc\(var\((--z-[\w-]+)\) [+-] [1-3]\))$/.exec(value);
          const name = m?.[1] ?? m?.[2];
          return !name || !declaredZ.has(name);
        })
        .map(({ value, line }) => `${rel(f)}:${line}: z-index: ${value}`);
      return [...own, ...uses];
    });
    const inline = scripts(/\.tsx?$/).flatMap(({ file, text }) =>
      [...text.matchAll(/(?<![.\w])zIndex\s*:|['"]z-index['"]/gi)].map((m) => `${file}: ${m[0]}`),
    );
    expect([...bad, ...inline]).toEqual([]);
  });

  it('control sizes are var(--control*) tokens in any spelling', () => {
    const bad = sheets().flatMap((f) =>
      declarations(source(f), '-?-?[a-z][\\w-]*')
        .filter(({ prop }) => !NOT_A_SIZE.test(prop))
        .flatMap(({ prop, value, line }) => {
          const hit = controlSize(value);
          return hit ? [`${rel(f)}:${line}: ${prop}: ${value}`] : [];
        }),
    );
    const inline = scripts(/\.tsx$/).flatMap(({ file, text }) =>
      [
        ...text.matchAll(
          /\b(?:min|max)?(?:height|width|Height|Width)\s*:\s*['"]?(44|48|52|64)(?:px)?['"]?\s*[,}]/g,
        ),
      ].map((m) => `${file}: ${m[0]}`),
    );
    expect([...bad, ...inline]).toEqual([]);
  });

  it('every non-token font / font-size counts against raw-type.json', () => {
    const found: Record<string, number> = {};
    for (const f of sheets()) {
      const css = source(f);
      const n = declarations(css, 'font|font-size').filter(
        ({ value }) => !/^(var\(--text-[\w-]+\)|inherit)$/.test(value),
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
    const inline = scripts(/\.tsx$/).flatMap(({ file, text }) =>
      [...text.matchAll(/\bfontSize\s*:/g)].map((m) => `${file}: ${m[0]}`),
    );
    expect(
      [...over, ...inline],
      'use a var(--text-*) token (src/design/tokens.json) instead of a literal font',
    ).toEqual([]);
  });
});
