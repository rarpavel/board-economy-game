/**
 * UI redesign stage 0: every stylesheet outside src/design puts its rules in one of the cascade layers, in the order
 * tokens.css declares, and that file loads first. An unlayered rule would beat every layered one and bring back the
 * specificity race between screens and components; a bare element selector outside layer base would restyle every
 * new component.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CSS_LAYERS, tokensCss } from './tokens.ts';

const SRC = fileURLToPath(new URL('..', import.meta.url));

function cssFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return cssFiles(p);
    return e.name.endsWith('.css') ? [p] : [];
  });
}

/** Comments out, and braces inside quoted strings dropped, so `content: '{'` cannot fool the block parser. */
const strip = (css: string): string =>
  css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/'[^'\n]*'|"[^"\n]*"/g, (q) => q.replace(/[{}]/g, ''));

/** Top-level statements of a stylesheet: `@import …;`, `@layer name;` or a block with its body. */
function topLevel(css: string): { head: string; body: string | null }[] {
  const out: { head: string; body: string | null }[] = [];
  let i = 0;
  while (i < css.length) {
    const rest = css.slice(i);
    const lead = /^\s*/.exec(rest)?.[0].length ?? 0;
    i += lead;
    if (i >= css.length) break;
    const semi = css.indexOf(';', i);
    const open = css.indexOf('{', i);
    if (semi !== -1 && (open === -1 || semi < open)) {
      out.push({ head: css.slice(i, semi).trim(), body: null });
      i = semi + 1;
      continue;
    }
    if (open === -1) throw new Error(`unterminated: ${css.slice(i, i + 40)}`);
    let depth = 0;
    let j = open;
    for (; j < css.length; j++) {
      if (css[j] === '{') depth++;
      else if (css[j] === '}' && --depth === 0) break;
    }
    out.push({ head: css.slice(i, open).trim(), body: css.slice(open + 1, j) });
    i = j + 1;
  }
  return out;
}

const files = cssFiles(SRC).filter((f) => !relative(SRC, f).startsWith('design'));

describe('cascade layers', () => {
  it('tokens.css declares the layer order before anything else', () => {
    const first = topLevel(strip(tokensCss()))[0];
    expect(first?.head).toBe(`@layer ${CSS_LAYERS.join(', ')}`);
  });

  it('the entry points load tokens.css before any other module', () => {
    for (const entry of ['main.tsx', 'ui/kit-main.tsx']) {
      const imports = [...readFileSync(join(SRC, entry), 'utf8').matchAll(/^import .*'(.+)';$/gm)]
        .map((m) => m[1] ?? '')
        .filter((m) => m.startsWith('.'));
      expect(imports[0], entry).toMatch(/design\/tokens\.css$/);
    }
  });

  it.each(files.map((f) => [relative(SRC, f), f]))(
    '%s: only @import and known @layer blocks at the top level',
    (_, file) => {
      const statements = topLevel(strip(readFileSync(file, 'utf8')));
      expect(statements.length).toBeGreaterThan(0);
      for (const s of statements) {
        if (s.body === null) {
          expect(s.head, file).toMatch(/^@import '\.\/[\w/-]+\.css'$/);
          continue;
        }
        const layer = /^@layer ([\w-]+)$/.exec(s.head)?.[1];
        expect(CSS_LAYERS as readonly string[], `${file}: ${s.head}`).toContain(layer);
      }
    },
  );

  it('bare element selectors (button, input, :focus-visible …) live only in layer base', () => {
    /** Style rules inside a block, through nested @media/@supports (not @keyframes steps). */
    const rules = (body: string): string[] =>
      topLevel(body).flatMap((r) => {
        if (r.body === null) return [];
        if (r.head.startsWith('@keyframes')) return [];
        if (r.head.startsWith('@')) return rules(r.body);
        return r.head.split(',').map((sel) => sel.trim());
      });
    const offenders = files.flatMap((file) =>
      topLevel(strip(readFileSync(file, 'utf8')))
        .filter((s) => s.body !== null && s.head !== '@layer base')
        .flatMap((s) => rules(s.body ?? ''))
        // No class, id or attribute: the rule reaches every such element, the new components' too.
        .filter((sel) => !/[.#[]/.test(sel))
        .map((sel) => `${relative(SRC, file)}: ${sel}`),
    );
    expect(offenders).toEqual([]);
  });
});
