/**
 * Re-audit u5 M5: screens build form controls from the kit (src/ui), not from bare `<select>` and `<input>`. The files
 * listed here predate the rule (text, e-mail and date fields the kit has no part for yet); a new screen that needs a
 * native control gets a kit part instead, or is added here on purpose.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('..', import.meta.url));

const ALLOWED: Readonly<Record<'select' | 'input', readonly string[]>> = {
  select: ['onboarding/Onboarding.tsx'],
  input: [
    'account/LinkEmail.tsx',
    'onboarding/Onboarding.tsx',
    'screens/Friends.tsx',
    'screens/Home.tsx',
  ],
};

function screenFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return path === join(SRC, 'ui') ? [] : screenFiles(path);
    return e.name.endsWith('.tsx') && !e.name.includes('.test.') ? [path] : [];
  });
}

for (const tag of ['select', 'input'] as const) {
  it(`no bare <${tag}> outside src/ui but the listed files`, () => {
    const found = screenFiles(SRC)
      .filter((f) => new RegExp(`<${tag}[\\s>]`).test(readFileSync(f, 'utf8')))
      .map((f) => relative(SRC, f).split('\\').join('/'))
      .sort();
    expect(found).toEqual(ALLOWED[tag]);
  });
}
